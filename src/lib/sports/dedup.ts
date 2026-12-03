/**
 * Deduplicação em camadas (docs/multisport-intelligence/08) — pura.
 * L0 identidade (provider, externalId) → upsert; L1 fingerprint canônico por FAMÍLIA (não por rótulo) → mesma;
 * L2 correspondência tolerante com score (≥ 0,85 auto · 0,60–0,85 sugerir · < 0,60 distinta); L3 sobreposição só reforça.
 * Regra dura: proximidade de horário sozinha nunca mescla; distâncias divergentes (> 5 %) separam.
 * Mesclagem por prioridade de fonte por campo (§4): RPE/tipo/observações sempre do atleta.
 */
import { familyOf, type ModalityId } from './catalog';

export interface ActivityKey {
  userId: string; provider: string; externalId?: string | null;
  modalityId: ModalityId; startAt: string; durationMin: number;
  distanceKm?: number | null; geoStart?: { lat: number; lon: number } | null;
}

export const AUTO_MERGE = 0.85;
export const SUGGEST_MERGE = 0.6;

const bucket = (v: number, size: number) => Math.floor(v / size);

/** L0: mesma fonte, mesmo registro. */
export function sameIdentity(a: ActivityKey, b: ActivityKey): boolean {
  return !!a.externalId && !!b.externalId && a.provider === b.provider && a.externalId === b.externalId;
}

/** L1: userId | família | início (2 min) | duração (2 min) | distância (100 m ou x) | geo (3 casas ou x). */
export function canonicalFingerprint(a: ActivityKey): string {
  const start = bucket(new Date(a.startAt).getTime() / 60000, 2);
  const dur = bucket(a.durationMin, 2);
  const dist = a.distanceKm && a.distanceKm > 0 ? String(bucket(a.distanceKm * 1000, 100)) : 'x';
  const geo = a.geoStart ? `${a.geoStart.lat.toFixed(3)},${a.geoStart.lon.toFixed(3)}` : 'x';
  return `${a.userId}|${familyOf(a.modalityId)}|${start}|${dur}|${dist}|${geo}`;
}

/** L3: fração da menor duração coberta pela sobreposição dos intervalos. */
export function overlapRatio(a: ActivityKey, b: ActivityKey): number {
  const as = new Date(a.startAt).getTime(), ae = as + a.durationMin * 60000;
  const bs = new Date(b.startAt).getTime(), be = bs + b.durationMin * 60000;
  const ov = Math.max(0, Math.min(ae, be) - Math.max(as, bs));
  const minDur = Math.min(ae - as, be - bs);
  return minDur > 0 ? ov / minDur : 0;
}

export interface MatchResult { score: number; decision: 'same' | 'suggest' | 'distinct'; reasons: string[]; layer: 'L0' | 'L1' | 'L2' | 'none' }

/** L2 (com L0/L1 antes). Devolve score, decisão e motivos legíveis. */
export function matchActivities(a: ActivityKey, b: ActivityKey): MatchResult {
  if (a.userId !== b.userId) return { score: 0, decision: 'distinct', reasons: ['usuários diferentes'], layer: 'none' };
  if (sameIdentity(a, b)) return { score: 1, decision: 'same', reasons: ['mesma origem e id externo'], layer: 'L0' };
  if (canonicalFingerprint(a) === canonicalFingerprint(b)) return { score: 1, decision: 'same', reasons: ['fingerprint canônico igual'], layer: 'L1' };
  const reasons: string[] = [];
  const fa = familyOf(a.modalityId), fb = familyOf(b.modalityId);
  const unknownA = a.modalityId === 'other.unknown', unknownB = b.modalityId === 'other.unknown';
  let s = 0;
  if (!unknownA && !unknownB && fa !== fb) return { score: 0, decision: 'distinct', reasons: ['famílias diferentes'], layer: 'L2' };
  if (!unknownA && !unknownB) { s += 0.45; reasons.push(`mesma família (${fa})`); }
  else { s += 0.24; reasons.push('uma das atividades sem modalidade identificada'); }
  const dStart = Math.abs(new Date(a.startAt).getTime() - new Date(b.startAt).getTime()) / 60000;
  if (dStart <= 2) { s += 0.3; reasons.push(`início a ${Math.round(dStart)} min`); }
  else if (dStart <= 5) { s += 0.2; reasons.push(`início a ${Math.round(dStart)} min`); }
  else if (dStart <= 10) { s += 0.1; reasons.push(`início a ${Math.round(dStart)} min`); }
  else return { score: 0, decision: 'distinct', reasons: [`início a ${Math.round(dStart)} min (> 10)`], layer: 'L2' };
  const dDur = Math.abs(a.durationMin - b.durationMin);
  const tol = Math.max(3, 0.1 * Math.max(a.durationMin, b.durationMin));
  if (dDur <= tol) { s += 0.2; reasons.push(`duração ${a.durationMin} × ${b.durationMin} min`); }
  else if (dDur <= 2 * tol) { s += 0.05; reasons.push(`duração ${a.durationMin} × ${b.durationMin} min (tolerância ampliada)`); }
  else return { score: Math.round(s * 100) / 100, decision: 'distinct', reasons: [...reasons, `duração diverge ${Math.round(dDur)} min`], layer: 'L2' };
  if (a.distanceKm && b.distanceKm) {
    const rel = Math.abs(a.distanceKm - b.distanceKm) / Math.max(a.distanceKm, b.distanceKm);
    if (rel <= 0.05) { s += 0.1; reasons.push('distância ±5 %'); }
    else return { score: 0, decision: 'distinct', reasons: [...reasons, `distância diverge ${Math.round(rel * 100)} %`], layer: 'L2' };
  }
  const ov = overlapRatio(a, b);
  // L3 só reforça quando as duas famílias são conhecidas (família incerta nunca chega a auto por proximidade)
  if (ov >= 0.7 && !unknownA && !unknownB) { s += 0.05; reasons.push(`sobreposição ${Math.round(ov * 100)} %`); }
  const score = Math.round(Math.min(1, s) * 100) / 100;
  return { score, decision: score >= AUTO_MERGE ? 'same' : score >= SUGGEST_MERGE ? 'suggest' : 'distinct', reasons, layer: 'L2' };
}

// ── Mesclagem por prioridade de fonte (08 §4) ────────────────────────────────
export type SourceKind = 'coach_gps' | 'wearable' | 'strava' | 'manual';
export type MergeField = 'hr' | 'distance' | 'duration' | 'calories' | 'rpe' | 'sessionType' | 'rounds' | 'notes' | 'discomforts' | 'modality';

const PRIORITY: Record<MergeField, SourceKind[]> = {
  hr: ['wearable', 'strava', 'manual'],
  distance: ['coach_gps', 'wearable', 'strava', 'manual'],
  duration: ['wearable', 'strava', 'manual'],
  calories: ['wearable', 'strava', 'manual'],
  rpe: ['manual'], sessionType: ['manual'], rounds: ['manual'], notes: ['manual'], discomforts: ['manual'],
  modality: ['manual', 'wearable', 'strava', 'coach_gps'],
};

export interface SourceValues { source: SourceKind; values: Partial<Record<MergeField, unknown>>; editedByAthlete?: MergeField[] }

/** Para cada campo, o valor da fonte mais prioritária que o tem; campos editados pelo atleta sempre prevalecem. */
export function mergeByPriority(sources: SourceValues[]): { merged: Partial<Record<MergeField, unknown>>; provenance: Partial<Record<MergeField, SourceKind>> } {
  const merged: Partial<Record<MergeField, unknown>> = {}; const provenance: Partial<Record<MergeField, SourceKind>> = {};
  for (const field of Object.keys(PRIORITY) as MergeField[]) {
    const edited = sources.find((s) => s.editedByAthlete?.includes(field) && s.values[field] != null);
    if (edited) { merged[field] = edited.values[field]; provenance[field] = 'manual'; continue; }
    for (const kind of PRIORITY[field]) {
      const s = sources.find((x) => x.source === kind && x.values[field] != null);
      if (s) { merged[field] = s.values[field]; provenance[field] = kind; break; }
    }
  }
  return { merged, provenance };
}

/** Energia do dia: total do relógio OU sessões — nunca os dois (BLOCO 16). */
export function pickDailyEnergySource(wearableTotalKcal: number | null | undefined, sessionsNetKcal: number): { source: 'wearable_total' | 'sessions'; kcal: number } {
  if (wearableTotalKcal != null && wearableTotalKcal > 0) return { source: 'wearable_total', kcal: wearableTotalKcal };
  return { source: 'sessions', kcal: sessionsNetKcal };
}
