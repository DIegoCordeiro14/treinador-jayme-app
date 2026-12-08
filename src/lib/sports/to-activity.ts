/**
 * Constrói a linha de `cardio_sessions` (Unified Activity Model, docs/multisport-intelligence/05) a partir do
 * contrato nativo (`NativeWorkoutDetails`). PURO: sem banco, sem rede. Quem chama decide como persistir
 * (`persist.ts`): colunas legadas no insert; colunas novas da Fase 1 em um update separado enquanto a
 * migração não estiver aplicada.
 *
 * Regras (07 §2 e 22): preservar o original; nunca inventar métrica ausente; energia sempre rotulada;
 * intensidade medida > rótulo; atividade externa de força não vira série.
 */
import type { NativeWorkoutDetails, NativeWorkout } from '../../native/health/definitions';
import { getModality, labelOf, metricsFamilyOf, type ModalityId } from './catalog';
import { fromHealthConnect, fromHealthKit, fromProviderString, preferenceKey, type Normalized } from './normalize';
import { assessDataQuality, deriveCombatRounds, deriveCycling, deriveRunning, deriveSwim, hrCoveragePct, stripUndefined, type DataQuality } from './derive-metrics';
import { computeMultisportLoad, LOAD_VERSION, type MultisportLoad } from './load-engine';
import { legacySportTypeOf } from './legacy-map';
import { intensityFromHrPct } from './profiles';
import { SPORT_LABEL, sportUsesGps } from '../cardio/sport-types';

export type EnergyKind = 'measured_active' | 'measured_total' | 'estimated_met' | 'estimated_hr';

export interface Provenance {
  provider: string;
  transport: string;
  dataOrigin: string | null;
  device: { manufacturer: string | null; model: string | null; type: string | null } | null;
  recordingMethod: string | null;
  lastModifiedAtSource: string | null;
  importedAt: string;
  sourceTypeRaw: string | null;
  sourceTitle: string | null;
  editedByAthlete: string[];
  normalization: { confidence: Normalized['confidence']; reason: string; preferenceKey: string };
  /** Valores medidos que o atleta substituiu (nunca sobrescritos de verdade). */
  original?: Record<string, unknown>;
  editedAt?: string;
}

/** Colunas legadas (existem hoje no banco). */
export interface LegacyCardioRow {
  performed_at: string;
  type: string;
  sport_type: string;
  source_sport_type: string | null;
  duration_min: number;
  distance_km: number | null;
  calories_burned: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  elevation_gain_m: number | null;
  cadence: number | null;
  gps_track: { coordinates: { lat: number; lng: number }[]; max_speed_kmh: number } | null;
  source_provider: string;
  source_transport: string;
  external_id: string;
  uses_gps: boolean;
  intensity: string;
  perceived_effort?: number | null;
}

/** Colunas novas da Fase 1 (PROPOSAL_multisport_phase1.sql). */
export interface MultisportColumns {
  modality_id: ModalityId;
  modality_confirmed: boolean;
  source_title: string | null;
  session_type: string | null;
  rpe_source: 'athlete' | 'estimated' | null;
  status: 'completed';
  started_at: string;
  ended_at: string;
  calories_active_kcal: number | null;
  calories_total_kcal: number | null;
  energy_kind: EnergyKind | null;
  specific_metrics: Record<string, unknown> | null;
  load: MultisportLoad;
  load_version: typeof LOAD_VERSION;
  data_quality: DataQuality;
  confidence: 'high' | 'medium' | 'low';
  provenance: Provenance;
}

export interface ActivityBuild {
  normalized: Normalized;
  row: LegacyCardioRow;
  multisport: MultisportColumns;
  /** Chave da preferência lembrada para gravar/ler em profiles.modality_preferences. */
  preferenceKey: string;
}

export interface BuildOptions {
  nowIso?: string;
  /** Preferência lembrada do atleta para esta origem (profiles.modality_preferences[preferenceKey]). */
  preference?: ModalityId | null;
  /** FCmáx de referência do atleta (resolveMaxHr); nunca inventada aqui. */
  maxHrRef?: number | null;
  restHrRef?: number | null;
  sex?: 'male' | 'female' | null;
}

const HC_RAW = /^EXERCISE_TYPE_(\d+)$/;

/** Normaliza o tipo da origem pelo normalizador único, escolhendo a entrada certa por provider. */
export function normalizeNative(w: NativeWorkout, preference?: ModalityId | null): Normalized {
  const title = w.title ?? w.notes ?? null;
  const raw = w.sourceSportType ?? '';
  const hcInt = typeof w.exerciseType === 'number' ? w.exerciseType : (HC_RAW.exec(raw) ? Number(HC_RAW.exec(raw)![1]) : null);
  if (hcInt != null) return fromHealthConnect(hcInt, title, { preference, dataOrigin: w.dataOrigin ?? w.deviceName ?? null });
  if (/^HKWorkoutActivityType/.test(raw) || w.provider === 'healthkit' || w.provider === 'apple_health') return fromHealthKit(raw || w.sportType, title, { preference });
  // provider textual (Strava, adaptador legado com palavra-chave, texto livre)
  const n = fromProviderString(raw || w.sportType, w.provider, { preference });
  if (n.modalityId === 'other.unknown' && raw && w.sportType && w.sportType !== raw) {
    const n2 = fromProviderString(w.sportType, w.provider, { preference });
    if (n2.modalityId !== 'other.unknown') return { ...n2, sourceTypeRaw: raw, sourceTitle: title };
  }
  // tipo genérico do provedor (Strava "Workout") + título com pista ("Treino de boxe") → guess a confirmar (07 §2.2)
  if (n.modalityId === 'other.unknown' && title) {
    const g = fromProviderString(title, null, { preference });
    if (g.modalityId !== 'other.unknown') return { ...g, confidence: 'guess', needsConfirmation: true, sourceTypeRaw: raw || w.sportType, sourceTitle: title, reason: `${n.reason}; título sugere ${g.modalityId}` };
  }
  return { ...n, sourceTitle: title };
}

export function preferenceKeyFor(w: NativeWorkout): string {
  return preferenceKey(w.provider, w.sourceSportType ?? w.sportType, w.title ?? w.notes ?? null);
}

function intensityLabelPt(i: 'low' | 'moderate' | 'high' | null): string | null {
  return i === 'high' ? 'alta' : i === 'moderate' ? 'moderada' : i === 'low' ? 'leve' : null;
}

/** Métricas específicas por família, só com o que a origem trouxe (invariante 4). */
export function deriveSpecificMetrics(modalityId: ModalityId, d: NativeWorkoutDetails): Record<string, unknown> | null {
  const fam = metricsFamilyOf(modalityId);
  const dur = d.durationSeconds;
  let m: object | null = null;
  if (fam === 'swim') m = deriveSwim({ durationSec: dur, distanceM: d.distanceMeters, laps: d.laps ?? null, strokes: d.strokes ?? null, strokeStyle: d.strokeStyle ?? null });
  else if (fam === 'running') m = deriveRunning({ durationSec: dur, distanceM: d.distanceMeters, steps: d.steps ?? null, cadenceSpm: d.cadence ?? null });
  else if (fam === 'cycling') m = deriveCycling({ durationSec: dur, distanceM: d.distanceMeters, powerAvgW: d.powerAvgW ?? null, cadenceRpm: d.cadence ?? null, elevationGainM: d.elevationGainMeters ?? null });
  else if (fam === 'combat') m = deriveCombatRounds(d.segments ?? null, null);
  else if (d.segments?.length) m = stripUndefined({ family: fam, segments: d.segments.length });
  if (!m) return null;
  const rec = m as Record<string, unknown>;
  const hasValue = Object.entries(rec).some(([k, v]) => k !== 'family' && v != null);
  return hasValue ? rec : null;
}

/** Monta a linha completa. */
const roundInt = (v: number | null | undefined): number | null => (v == null || !Number.isFinite(v) ? null : Math.round(v));

export function buildActivity(d: NativeWorkoutDetails, opts: BuildOptions = {}): ActivityBuild {
  const now = opts.nowIso ?? new Date().toISOString();
  const normalized = normalizeNative(d, opts.preference);
  const modalityId = normalized.preferred ?? normalized.modalityId;
  const def = getModality(modalityId);
  const legacy = legacySportTypeOf(modalityId);
  const durationMin = Math.max(1, Math.round(d.durationSeconds / 60));
  const distanceKm = (d.distanceMeters ?? 0) > 0 ? Math.round((d.distanceMeters! / 1000) * 1000) / 1000 : null;
  const coords = (d.route ?? []).map((p) => ({ lat: p.latitude, lng: p.longitude }));
  const hrSamples = d.heartRateSamples ?? [];
  const coverage = hrCoveragePct(hrSamples, d.startedAt, d.endedAt);
  const avgHr = d.avgHeartRate ?? (hrSamples.length ? Math.round(hrSamples.reduce((a, s) => a + s.bpm, 0) / hrSamples.length) : null);
  const maxHr = d.maxHeartRate ?? (hrSamples.length ? Math.max(...hrSamples.map((s) => s.bpm)) : null);
  const specific = deriveSpecificMetrics(modalityId, d);

  const energyKind: EnergyKind | null = d.caloriesActive != null ? 'measured_active' : d.caloriesTotal != null ? 'measured_total' : null;

  const load = computeMultisportLoad({
    modalityId, durationMin, distanceKm, elevationGainM: d.elevationGainMeters ?? null, powerAvgW: d.powerAvgW ?? null,
    hr: avgHr ? { avgBpm: avgHr, maxBpm: maxHr, samples: hrSamples, coveragePct: coverage, maxHrRef: opts.maxHrRef ?? null, restHrRef: opts.restHrRef ?? null, sex: opts.sex ?? null } : null,
  });

  const quality = assessDataQuality({
    modalityId, durationMin, hasHr: avgHr != null, hrCoveragePct: coverage, hasDistance: distanceKm != null, hasRpe: false,
    specificMetrics: specific, needsConfirmation: normalized.needsConfirmation, energyKind,
  });
  const confidence: MultisportColumns['confidence'] = normalized.confidence === 'exact' && load.internal.confidence === 'high' ? 'high'
    : normalized.confidence === 'unknown' || load.internal.confidence === 'low' ? 'low' : 'medium';

  // intensidade: MEDIDA (FC média / FCmáx de referência) > nada. Nunca 'moderada' fixa (F15): sem FC o rótulo
  // legado fica 'moderada' mas a qualidade recebe a flag intensity_estimated (a UI mostra como estimada).
  const hrPct = avgHr && opts.maxHrRef ? (avgHr / opts.maxHrRef) * 100 : null;
  const intensityMeasured = hrPct != null ? intensityLabelPt(intensityFromHrPct(hrPct)) : null;
  const intensity = intensityMeasured ?? 'moderada';
  if (!intensityMeasured) quality.flags.push('intensity_estimated');

  const pk = preferenceKeyFor(d);
  const provenance: Provenance = {
    provider: d.provider, transport: d.provider === 'strava' ? 'strava' : 'health_connect',
    dataOrigin: d.dataOrigin ?? d.deviceName ?? null,
    device: d.device ? { manufacturer: d.device.manufacturer ?? null, model: d.device.model ?? null, type: d.device.type ?? null } : null,
    recordingMethod: d.recordingMethod ?? null, lastModifiedAtSource: d.lastModifiedAt ?? null, importedAt: now,
    sourceTypeRaw: d.sourceSportType ?? null, sourceTitle: d.title ?? d.notes ?? null, editedByAthlete: [],
    normalization: { confidence: normalized.confidence, reason: normalized.reason, preferenceKey: pk },
  };

  const row: LegacyCardioRow = {
    performed_at: d.startedAt,
    type: def ? labelOf(modalityId) : SPORT_LABEL[legacy],
    sport_type: legacy,
    source_sport_type: d.sourceSportType ?? null,
    duration_min: durationMin,
    distance_km: distanceKm,
    // colunas integer no banco: o Health Connect manda kcal/bpm com decimais e o PostgREST recusa (400 "Erro ao importar")
    calories_burned: roundInt(d.caloriesActive ?? d.caloriesTotal ?? null),
    avg_hr: roundInt(avgHr),
    max_hr: roundInt(maxHr),
    elevation_gain_m: d.elevationGainMeters ?? null,
    cadence: d.cadence ?? null,
    gps_track: coords.length > 1 ? { coordinates: coords, max_speed_kmh: 0 } : null,
    source_provider: d.provider,
    source_transport: provenance.transport,
    external_id: d.externalId,
    uses_gps: def ? def.usesGps : sportUsesGps(legacy),
    intensity,
  };

  const multisport: MultisportColumns = {
    modality_id: modalityId, modality_confirmed: false, source_title: d.title ?? d.notes ?? null, session_type: null, rpe_source: null,
    status: 'completed', started_at: d.startedAt, ended_at: d.endedAt,
    calories_active_kcal: d.caloriesActive ?? null, calories_total_kcal: d.caloriesTotal ?? null, energy_kind: energyKind,
    specific_metrics: specific, load, load_version: LOAD_VERSION, data_quality: quality, confidence, provenance,
  };
  return { normalized, row, multisport, preferenceKey: pk };
}
