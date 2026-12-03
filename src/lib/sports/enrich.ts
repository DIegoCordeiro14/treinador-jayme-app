/**
 * Enriquecimento / reclassificação de uma atividade pelo atleta (docs/multisport-intelligence/07 §5, telas M08/M15).
 * PURO: recebe a linha atual (legada + colunas da Fase 1) e o que o atleta informou; devolve os patches.
 * Regras: cada campo informado é marcado em provenance.editedByAthlete; o valor medido original nunca é
 * sobrescrito (fica em provenance.original); a carga é recalculada com RPE/tipo de sessão; a preferência
 * lembrada é devolvida para o chamador gravar.
 */
import { candidatesInFamily, familyOf, getModality, labelOf, metricsFamilyOf, type ModalityId } from './catalog';
import { assessDataQuality, stripUndefined } from './derive-metrics';
import { computeMultisportLoad, LOAD_VERSION } from './load-engine';
import { legacySportTypeOf } from './legacy-map';
import type { MultisportColumns, Provenance } from './to-activity';

export interface EnrichableRow {
  id: string;
  type: string | null;
  duration_min: number | null;
  distance_km?: number | null;
  avg_hr?: number | null;
  avg_heart_rate?: number | null;
  elevation_gain_m?: number | null;
  perceived_effort?: number | null;
  notes?: string | null;
  ms: Partial<MultisportColumns> | null;
}

export interface AthleteEdits {
  modalityId?: ModalityId | null;
  sessionType?: string | null;
  rpe?: number | null;
  /** Campos específicos da família informados (rounds, roundSec, restSec, format, loadKg, poolLengthM, strokeStyle…). */
  specific?: Record<string, number | string | null | undefined> | null;
  notes?: string | null;
  rememberPreference?: boolean;
}

export interface EnrichResult {
  legacyPatch: Record<string, unknown>;
  multisportPatch: Partial<MultisportColumns>;
  preference: { key: string; modalityId: ModalityId } | null;
  changed: string[];
}

/** Tipos de sessão oferecidos por família (06 §modulação). */
export function sessionTypesFor(modalityId: ModalityId | null | undefined): { id: string; label: string }[] {
  const fam = metricsFamilyOf(modalityId);
  if (fam === 'combat') {
    const grapple = modalityId === 'combat.bjj' || modalityId === 'combat.judo' || modalityId === 'combat.wrestling';
    return [
      { id: 'technical', label: 'Aula técnica' }, { id: 'drilling', label: 'Drill' },
      ...(grapple ? [{ id: 'positional', label: 'Posicional' }, { id: 'rolling', label: 'Rola / randori' }] : [{ id: 'bag', label: 'Saco' }, { id: 'pads', label: 'Aparador' }, { id: 'sparring', label: 'Sparring' }]),
      { id: 'class', label: 'Aula geral' }, { id: 'competition', label: 'Competição' },
    ];
  }
  if (fam === 'functional') return [{ id: 'class', label: 'Aula' }, { id: 'circuit', label: 'Circuito' }, { id: 'for_time', label: 'For time' }, { id: 'amrap', label: 'AMRAP' }, { id: 'emom', label: 'EMOM' }, { id: 'competition', label: 'Competição' }];
  if (fam === 'running' || fam === 'cycling' || fam === 'swim') return [{ id: 'easy', label: 'Leve / regenerativo' }, { id: 'long', label: 'Longo' }, { id: 'interval', label: 'Intervalado' }, { id: 'tempo', label: 'Ritmo / limiar' }, { id: 'race', label: 'Prova' }];
  if (fam === 'team' || fam === 'racket') return [{ id: 'training', label: 'Treino' }, { id: 'friendly', label: 'Amistoso' }, { id: 'official', label: 'Jogo oficial' }];
  if (fam === 'strength') return [{ id: 'training', label: 'Treino' }, { id: 'technique', label: 'Técnica' }];
  return [];
}

/** Campos específicos que a folha oferece para a família (só o que faz sentido; nunca default numérico). */
export function specificFieldsFor(modalityId: ModalityId | null | undefined): { key: string; label: string; kind: 'int' | 'sec' | 'kg' | 'm' | 'choice'; choices?: string[] }[] {
  const fam = metricsFamilyOf(modalityId);
  if (fam === 'combat') return [{ key: 'rounds', label: 'Rounds', kind: 'int' }, { key: 'roundSec', label: 'Duração do round (s)', kind: 'sec' }, { key: 'restSec', label: 'Descanso (s)', kind: 'sec' }];
  if (fam === 'functional') return [{ key: 'rounds', label: 'Rounds', kind: 'int' }, { key: 'loadKg', label: 'Carga externa (kg)', kind: 'kg' }];
  if (fam === 'swim') return [{ key: 'poolLengthM', label: 'Piscina (m)', kind: 'm' }, { key: 'strokeStyle', label: 'Estilo', kind: 'choice', choices: ['freestyle', 'backstroke', 'breaststroke', 'butterfly', 'mixed'] }];
  return [];
}

/** Candidatas para a tela "qual?": a atual primeiro, depois as da família. */
export function classificationChoices(modalityId: ModalityId | null | undefined): ModalityId[] {
  const cur = modalityId && getModality(modalityId) ? modalityId : 'other.unknown';
  const fam = familyOf(cur);
  const list = fam === 'other' ? [] : candidatesInFamily(fam);
  return [cur, ...list.filter((m) => m !== cur)];
}

export function applyAthleteEdits(row: EnrichableRow, edits: AthleteEdits, nowIso = new Date().toISOString()): EnrichResult {
  const ms = row.ms ?? {};
  const changed: string[] = [];
  const legacyPatch: Record<string, unknown> = {};
  const patch: Partial<MultisportColumns> = {};

  const prevModality = ms.modality_id ?? null;
  const modalityId: ModalityId = edits.modalityId && getModality(edits.modalityId) ? edits.modalityId : (prevModality ?? 'other.unknown');
  if (edits.modalityId && (edits.modalityId !== prevModality || ms.modality_confirmed !== true)) {
    patch.modality_id = modalityId; patch.modality_confirmed = true; changed.push('modality_id');
    legacyPatch.type = labelOf(modalityId); legacyPatch.sport_type = legacySportTypeOf(modalityId);
    legacyPatch.uses_gps = !!getModality(modalityId)?.usesGps;
  }
  if (edits.sessionType !== undefined && edits.sessionType !== (ms.session_type ?? null)) { patch.session_type = edits.sessionType ?? null; changed.push('session_type'); }
  const rpe = edits.rpe != null && edits.rpe >= 1 && edits.rpe <= 10 ? Math.round(edits.rpe) : null;
  if (rpe != null && rpe !== (row.perceived_effort ?? null)) { legacyPatch.perceived_effort = rpe; patch.rpe_source = 'athlete'; changed.push('rpe'); }
  if (edits.notes !== undefined && (edits.notes ?? null) !== (row.notes ?? null)) { legacyPatch.notes = edits.notes ?? null; changed.push('notes'); }

  // métricas específicas: só o que foi informado; preserva o medido em provenance.original
  const prevSpecific = (ms.specific_metrics ?? null) as Record<string, unknown> | null;
  const informed = Object.fromEntries(Object.entries(edits.specific ?? {}).filter(([, v]) => v != null && v !== ''));
  let specific = prevSpecific;
  const original: Record<string, unknown> = {};
  if (Object.keys(informed).length) {
    specific = { ...(prevSpecific ?? {}), family: metricsFamilyOf(modalityId) };
    for (const [k, v] of Object.entries(informed)) {
      if (prevSpecific && prevSpecific[k] != null && prevSpecific[k] !== v) original[k] = prevSpecific[k];
      specific[k] = typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
      changed.push(`specific.${k}`);
    }
    patch.specific_metrics = stripUndefined(specific);
  }
  if (patch.session_type !== undefined && specific && metricsFamilyOf(modalityId) === 'combat') patch.specific_metrics = stripUndefined({ ...specific, sessionType: patch.session_type });

  if (!changed.length) return { legacyPatch, multisportPatch: patch, preference: null, changed };

  // carga recalculada com o que existe agora (RPE/tipo de sessão entram; FC continua mandando se houver)
  const durationMin = row.duration_min ?? 0;
  const avgHr = row.avg_hr ?? row.avg_heart_rate ?? null;
  const prevLoad = ms.load ?? null;
  const maxHrRef = null; // FCmáx de referência não é conhecida aqui; sem ela não há TRIMP novo (a carga por FC já gravada é preservada abaixo)
  const load = computeMultisportLoad({
    modalityId, sessionType: patch.session_type ?? ms.session_type ?? null, durationMin, rpe: rpe ?? row.perceived_effort ?? null,
    distanceKm: row.distance_km ?? null, elevationGainM: row.elevation_gain_m ?? null,
    hr: avgHr ? { avgBpm: avgHr, maxHrRef } : null,
    format: typeof specific?.format === 'string' ? specific.format : null, hasExternalLoad: typeof specific?.loadKg === 'number' ? specific.loadKg > 0 : null,
  });
  // se já havia carga por FC (Edwards/Banister) e agora só temos sRPE, mantém a medida e registra a alternativa
  if (prevLoad && (prevLoad.method === 'trimp_edwards' || prevLoad.method === 'trimp_banister') && load.method !== prevLoad.method) {
    patch.load = { ...prevLoad, alternatives: [...prevLoad.alternatives.filter((a) => a.method !== load.method), { method: load.method, value: load.internal.value }], limits: [...new Set([...prevLoad.limits, ...load.limits])] };
  } else patch.load = load;
  patch.load_version = LOAD_VERSION;

  const needsConfirmation = patch.modality_confirmed ? false : !!getModality(modalityId)?.needsConfirmation && ms.modality_confirmed !== true;
  patch.data_quality = assessDataQuality({
    modalityId, durationMin, hasHr: avgHr != null, hrCoveragePct: ms.data_quality?.hrCoveragePct ?? null, hasDistance: (row.distance_km ?? 0) > 0,
    hasRpe: (rpe ?? row.perceived_effort) != null, specificMetrics: (patch.specific_metrics ?? prevSpecific) as Record<string, unknown> | null, needsConfirmation,
    energyKind: (ms.energy_kind as MultisportColumns['energy_kind']) ?? null,
  });
  if (ms.data_quality?.flags?.includes('intensity_estimated') && !(rpe ?? row.perceived_effort)) patch.data_quality.flags.push('intensity_estimated');
  patch.confidence = modalityId === 'other.unknown' ? 'low' : patch.load.internal.confidence === 'high' ? 'high' : 'medium';

  const prevProv = (ms.provenance ?? null) as Provenance | null;
  const edited = new Set([...(prevProv?.editedByAthlete ?? []), ...changed]);
  patch.provenance = {
    ...(prevProv ?? { provider: 'manual', transport: 'manual', dataOrigin: null, device: null, recordingMethod: null, lastModifiedAtSource: null, importedAt: nowIso, sourceTypeRaw: null, sourceTitle: null, normalization: { confidence: 'unknown', reason: 'linha sem proveniência', preferenceKey: '' } }),
    editedByAthlete: [...edited],
    ...(Object.keys(original).length ? { original: { ...(prevProv?.original ?? {}), ...original } } : {}),
    editedAt: nowIso,
  };

  const key = prevProv?.normalization?.preferenceKey ?? '';
  const preference = edits.rememberPreference && patch.modality_id && key && !key.startsWith('manual|') ? { key, modalityId } : null;
  return { legacyPatch, multisportPatch: patch, preference, changed };
}
