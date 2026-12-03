/**
 * Normalizador ÚNICO de modalidade (docs/multisport-intelligence/07).
 * Substitui, por derivação do catálogo, as cinco traduções hoje divergentes (SportMap.kt, sport-types.ts,
 * normalizeModality, ActivityKind, SportKey). Fase 0: puro, ainda sem consumidores de produção.
 *
 * Regras: preservar o original (sourceTypeRaw/sourceTitle); confiança por origem (exact > category > guess > unknown);
 * nunca inventar especificidade (MARTIAL_ARTS nunca vira combat.bjj sem título/confirmação);
 * a preferência confirmada do atleta pré-seleciona, mas não confirma.
 */
import {
  HC_PRIMARY, HK_PRIMARY, STRAVA_PRIMARY, candidatesInFamily, familyOf, getModality, hcTypeName, matchKeyword, matchXiaomiS4,
  type Category, type ModalityId,
} from './catalog';

export type Confidence = 'exact' | 'category' | 'guess' | 'unknown';

export interface Normalized {
  modalityId: ModalityId;
  confidence: Confidence;
  needsConfirmation: boolean;
  /** Modalidades concretas da família para a tela "qual?" (vazio quando exact). */
  candidates: ModalityId[];
  /** Preferência lembrada do atleta para (provider, tipo, título): pré-selecionada, ainda não confirmada. */
  preferred: ModalityId | null;
  sourceTypeRaw: string;
  sourceTitle: string | null;
  /** Explica a decisão (auditoria/UI). */
  reason: string;
}

export interface NormalizeOptions {
  /** Preferência gravada em profiles.modality_preferences para esta chave de origem. */
  preference?: ModalityId | null;
  /** Pacote/app de origem (com.xiaomi.wearable, com.huami.watch, com.sec.android.app.shealth…). */
  dataOrigin?: string | null;
}

function out(p: Omit<Normalized, 'candidates' | 'preferred'> & { candidates?: ModalityId[]; preferred?: ModalityId | null }): Normalized {
  return { candidates: [], preferred: null, ...p };
}

function familyCandidates(modalityId: ModalityId): ModalityId[] {
  const fam: Category = familyOf(modalityId);
  const c = candidatesInFamily(fam);
  return c.length ? c : [];
}

/** Pista textual compatível com a família da origem (ou qualquer, quando a origem é genérica). */
function titleGuess(title: string | null | undefined, familyLock: Category | null): ModalityId | null {
  const g = matchKeyword(title);
  if (!g) return null;
  if (familyLock && familyOf(g) !== familyLock) return null;
  return g;
}

function applyPreference(n: Normalized, preference: ModalityId | null | undefined): Normalized {
  if (!preference || !getModality(preference) || n.confidence === 'exact') return n;
  // só dentro da família da origem (ou origem genérica)
  if (n.confidence !== 'unknown' && familyOf(preference) !== familyOf(n.modalityId)) return n;
  return { ...n, preferred: preference, reason: `${n.reason}; preferência lembrada: ${preference} (a confirmar)` };
}

/**
 * Health Connect: `exerciseType` (Int) + `title` opcional.
 * - Título igual a um modo do Xiaomi Watch S4 → modalidade do modo (exact quando o modo é específico).
 * - Tipo específico → exact. Tipo de família → category + candidatas (+ guess por título dentro da família).
 * - OTHER_WORKOUT/desconhecido → unknown, ou guess por título.
 */
export function fromHealthConnect(exerciseType: number, title?: string | null, opts: NormalizeOptions = {}): Normalized {
  const name = hcTypeName(exerciseType);
  const raw = `EXERCISE_TYPE_${exerciseType}`;
  const t = title?.trim() || null;

  const s4 = matchXiaomiS4(t);
  if (s4) {
    const generic = /\.(other|general|unknown|custom)$/.test(s4.modalityId);
    const base = out({
      modalityId: s4.modalityId, confidence: generic ? 'category' : 'exact', needsConfirmation: generic,
      candidates: generic ? familyCandidates(s4.modalityId) : [], sourceTypeRaw: raw, sourceTitle: t,
      reason: `título é modo do Xiaomi Watch S4 ("${t}")`,
    });
    return applyPreference(base, opts.preference);
  }

  const prim = name ? HC_PRIMARY[name] : undefined;
  if (!prim || prim.confidence === 'unknown') {
    const g = titleGuess(t, null);
    if (g) return applyPreference(out({ modalityId: g, confidence: 'guess', needsConfirmation: true, candidates: familyCandidates(g), sourceTypeRaw: raw, sourceTitle: t, reason: `${name ?? 'tipo desconhecido'} + pista no título` }), opts.preference);
    return applyPreference(out({ modalityId: 'other.unknown', confidence: 'unknown', needsConfirmation: true, sourceTypeRaw: raw, sourceTitle: t, reason: name ? `${name} sem título reconhecível` : `exerciseType ${exerciseType} não mapeado` }), opts.preference);
  }
  if (prim.confidence === 'exact') {
    // título pode especializar dentro da mesma família (BIKING + "MTB" → cardio.mtb; SOCCER + "futsal" → team.futsal)
    const g = titleGuess(t, familyOf(prim.modalityId));
    if (g && g !== prim.modalityId && getModality(g)?.needsConfirmation && getModality(g)?.metricsFamily === getModality(prim.modalityId)?.metricsFamily) {
      return applyPreference(out({ modalityId: g, confidence: 'guess', needsConfirmation: true, candidates: familyCandidates(g), sourceTypeRaw: raw, sourceTitle: t, reason: `${name} + título sugere ${g}` }), opts.preference);
    }
    return out({ modalityId: prim.modalityId, confidence: 'exact', needsConfirmation: false, sourceTypeRaw: raw, sourceTitle: t, reason: `${name} identifica a modalidade` });
  }
  // category
  const g = titleGuess(t, familyOf(prim.modalityId));
  if (g) return applyPreference(out({ modalityId: g, confidence: 'guess', needsConfirmation: true, candidates: familyCandidates(prim.modalityId), sourceTypeRaw: raw, sourceTitle: t, reason: `${name} é genérico; título sugere ${g}` }), opts.preference);
  return applyPreference(out({ modalityId: prim.modalityId, confidence: 'category', needsConfirmation: true, candidates: familyCandidates(prim.modalityId), sourceTypeRaw: raw, sourceTitle: t, reason: `${name} só identifica a família` }), opts.preference);
}

/** HealthKit: HKWorkoutActivityType (com ou sem prefixo), + título/estilo opcional. */
export function fromHealthKit(activityType: string, title?: string | null, opts: NormalizeOptions = {}): Normalized {
  const key = activityType.replace(/^HKWorkoutActivityType/, '');
  const key2 = key.charAt(0).toLowerCase() + key.slice(1);
  const t = title?.trim() || null;
  const m = HK_PRIMARY[key2] ?? HK_PRIMARY[key];
  if (!m || m === 'other.unknown') {
    const g = titleGuess(t, null);
    if (g) return applyPreference(out({ modalityId: g, confidence: 'guess', needsConfirmation: true, candidates: familyCandidates(g), sourceTypeRaw: activityType, sourceTitle: t, reason: 'tipo HK genérico + pista no título' }), opts.preference);
    return applyPreference(out({ modalityId: 'other.unknown', confidence: 'unknown', needsConfirmation: true, sourceTypeRaw: activityType, sourceTitle: t, reason: `HK ${key2} não mapeado` }), opts.preference);
  }
  const generic = /\.(other|general|custom)$/.test(m);
  if (generic) {
    const g = titleGuess(t, familyOf(m));
    if (g) return applyPreference(out({ modalityId: g, confidence: 'guess', needsConfirmation: true, candidates: familyCandidates(m), sourceTypeRaw: activityType, sourceTitle: t, reason: `HK ${key2} é de família; título sugere ${g}` }), opts.preference);
    return applyPreference(out({ modalityId: m, confidence: 'category', needsConfirmation: true, candidates: familyCandidates(m), sourceTypeRaw: activityType, sourceTitle: t, reason: `HK ${key2} só identifica a família` }), opts.preference);
  }
  return out({ modalityId: m, confidence: 'exact', needsConfirmation: false, sourceTypeRaw: activityType, sourceTitle: t, reason: `HK ${key2} identifica a modalidade` });
}

/**
 * Texto de provedor (Strava sport_type, nome digitado, rótulo legado).
 * Strava: tabela exata; "Workout" é genérico. Texto livre: pista por palavra-chave → guess (a confirmar).
 */
export function fromProviderString(raw: string | null | undefined, provider?: string | null, opts: NormalizeOptions = {}): Normalized {
  const r = (raw ?? '').trim();
  if (!r) return out({ modalityId: 'other.unknown', confidence: 'unknown', needsConfirmation: true, sourceTypeRaw: '', sourceTitle: null, reason: 'texto vazio' });
  if ((provider ?? '').toLowerCase() === 'strava' && STRAVA_PRIMARY[r]) {
    const m = STRAVA_PRIMARY[r];
    if (m === 'other.unknown') return applyPreference(out({ modalityId: m, confidence: 'unknown', needsConfirmation: true, sourceTypeRaw: r, sourceTitle: null, reason: 'Strava "Workout" é genérico' }), opts.preference);
    return out({ modalityId: m, confidence: 'exact', needsConfirmation: false, sourceTypeRaw: r, sourceTitle: null, reason: `Strava ${r}` });
  }
  const s4 = matchXiaomiS4(r);
  if (s4 && !/\.(other|general|unknown|custom)$/.test(s4.modalityId)) {
    return out({ modalityId: s4.modalityId, confidence: 'exact', needsConfirmation: false, sourceTypeRaw: r, sourceTitle: null, reason: `modo do Xiaomi Watch S4 "${r}"` });
  }
  const g = matchKeyword(r);
  if (g) {
    const def = getModality(g);
    // rótulo que nomeia exatamente uma modalidade específica (ex.: "Corrida", "Boxe") é exact; o resto é guess
    const exactLabel = def && def.labelPt.toLowerCase() === r.toLowerCase() && !def.needsConfirmation;
    return applyPreference(out({ modalityId: g, confidence: exactLabel ? 'exact' : 'guess', needsConfirmation: !exactLabel, candidates: exactLabel ? [] : familyCandidates(g), sourceTypeRaw: r, sourceTitle: null, reason: exactLabel ? 'rótulo igual ao nome da modalidade' : 'pista textual' }), opts.preference);
  }
  return applyPreference(out({ modalityId: 'other.unknown', confidence: 'unknown', needsConfirmation: true, sourceTypeRaw: r, sourceTitle: null, reason: 'nenhuma pista reconhecida' }), opts.preference);
}

/**
 * Back-fill dos registros existentes de `cardio_sessions`: `type` legado ('Corrida', 'Bicicleta', 'Eliptico', 'Outro'…)
 * + `source_sport_type` ('EXERCISE_TYPE_44', 'running', 'HKWorkoutActivityTypeMartialArts'…).
 * Prioridade: tipo HC numérico > tipo HK > rótulo legado.
 */
export function fromLegacyType(type: string | null | undefined, sourceSportType?: string | null, title?: string | null): Normalized {
  const sst = (sourceSportType ?? '').trim();
  const hc = /^EXERCISE_TYPE_(\d+)$/.exec(sst);
  if (hc) {
    const n = fromHealthConnect(Number(hc[1]), title ?? type);
    // o rótulo legado é a única pista quando o tipo é genérico
    if (n.confidence === 'unknown' || n.confidence === 'category') {
      const g = titleGuess(type, n.confidence === 'category' ? familyOf(n.modalityId) : null);
      if (g && g !== n.modalityId) return { ...n, modalityId: g, confidence: 'guess', needsConfirmation: true, candidates: familyCandidates(g), reason: `${n.reason}; rótulo legado "${type}" sugere ${g}` };
    }
    return n;
  }
  if (/^HKWorkoutActivityType/.test(sst)) return fromHealthKit(sst, title ?? type);
  const legacy = LEGACY_LABELS[(type ?? '').trim().toLowerCase()];
  if (legacy) {
    const def = getModality(legacy);
    return out({ modalityId: legacy, confidence: def?.needsConfirmation ? 'category' : 'exact', needsConfirmation: !!def?.needsConfirmation, candidates: def?.needsConfirmation ? familyCandidates(legacy) : [], sourceTypeRaw: type ?? '', sourceTitle: title ?? null, reason: `rótulo legado "${type}"` });
  }
  return fromProviderString(type, null);
}

/** Rótulos realmente vistos em produção (01 §1.3) e os 26 SportActivityType legados. */
const LEGACY_LABELS: Record<string, ModalityId> = {
  corrida: 'cardio.running', bicicleta: 'cardio.cycling', ciclismo: 'cardio.cycling', caminhada: 'cardio.walking', eliptico: 'cardio.elliptical', 'elíptico': 'cardio.elliptical',
  esteira: 'cardio.treadmill', 'natação': 'swim.pool', natacao: 'swim.pool', remo: 'cardio.rowing', trilha: 'cardio.trail', mtb: 'cardio.mtb', hiit: 'cardio.hiit',
  musculacao: 'strength.general', 'musculação': 'strength.general', crosstraining: 'functional.crossfit', funcional: 'functional.general', yoga: 'mobility.yoga', mobilidade: 'mobility.mobility',
  futebol: 'team.soccer', futsal: 'team.futsal', basquete: 'team.basketball', volei: 'team.volleyball', 'vôlei': 'team.volleyball', tenis: 'racket.tennis', 'tênis': 'racket.tennis',
  luta: 'combat.other', boxe: 'combat.boxing', muaythai: 'combat.muay_thai', 'muay thai': 'combat.muay_thai', jiujitsu: 'combat.bjj', 'jiu-jitsu': 'combat.bjj', mma: 'combat.mma',
  outro: 'other.unknown', other: 'other.unknown',
};

/** Chave da preferência lembrada (profiles.modality_preferences). */
export function preferenceKey(provider: string, sourceTypeRaw: string, title?: string | null): string {
  return `${provider}|${sourceTypeRaw}|${(title ?? '').trim().toLowerCase()}`;
}
