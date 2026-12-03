/**
 * Métricas derivadas por família — puras (docs/multisport-intelligence/07 §4, 05).
 * Regra única: métrica ausente nunca vira número. Sem braçadas → `swolf = null`; sem distância → sem ritmo.
 * Os objetos devolvidos nunca carregam chaves com `undefined` (invariante 4).
 */
import { getModality, metricsFamilyOf, type ModalityId } from './catalog';

export interface Lap { startedAt: string; endedAt: string; lengthMeters?: number | null }
export interface Segment { type: string; startedAt: string; endedAt: string; repetitions?: number | null }
export interface HrSample { timestamp: string; bpm: number }

const ms = (iso: string) => new Date(iso).getTime();
const r1 = (x: number) => Math.round(x * 10) / 10;

/** Remove chaves undefined (nunca persistir "chave: undefined"). */
export function stripUndefined<T extends object>(o: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) out[k] = v;
  return out as T;
}

// ── Natação ─────────────────────────────────────────────────────────────────
export interface SwimInput { durationSec: number; distanceM?: number | null; laps?: Lap[] | null; poolLengthM?: number | null; strokes?: number | null; strokeStyle?: string | null }
export interface SwimMetrics { family: 'swim'; poolLengthM?: number; laps?: number; pace100mSec?: number; strokes?: number; swolf?: number | null; strokeStyle?: string }

export function deriveSwim(i: SwimInput): SwimMetrics {
  const m: SwimMetrics = { family: 'swim' };
  const lapsArr = i.laps ?? [];
  const poolFromLaps = lapsArr.find((l) => l.lengthMeters && l.lengthMeters > 0)?.lengthMeters ?? null;
  const pool = i.poolLengthM ?? poolFromLaps ?? null;
  if (pool && pool > 0) m.poolLengthM = pool;
  const dist = i.distanceM && i.distanceM > 0 ? i.distanceM : null;
  if (lapsArr.length) m.laps = lapsArr.length;
  else if (dist && m.poolLengthM) m.laps = Math.round(dist / m.poolLengthM);
  if (dist && i.durationSec > 0) m.pace100mSec = Math.round(i.durationSec / (dist / 100));
  if (i.strokes && i.strokes > 0) m.strokes = i.strokes;
  // SWOLF = tempo por piscina + braçadas por piscina; só existe com braçadas E número de piscinas
  if (m.strokes && m.laps && m.laps > 0 && i.durationSec > 0) m.swolf = Math.round(i.durationSec / m.laps + m.strokes / m.laps);
  else m.swolf = null;
  if (i.strokeStyle) m.strokeStyle = i.strokeStyle;
  return stripUndefined(m);
}

// ── Corrida / caminhada ─────────────────────────────────────────────────────
export interface RunInput { durationSec: number; distanceM?: number | null; steps?: number | null; cadenceSpm?: number | null; splits?: { km: number; sec: number }[] | null }
export interface RunMetrics { family: 'running'; paceSecPerKm?: number; cadenceSpm?: number; splits?: { km: number; sec: number }[] }

export function deriveRunning(i: RunInput): RunMetrics {
  const m: RunMetrics = { family: 'running' };
  if (i.distanceM && i.distanceM > 0 && i.durationSec > 0) m.paceSecPerKm = Math.round(i.durationSec / (i.distanceM / 1000));
  if (i.cadenceSpm && i.cadenceSpm > 0) m.cadenceSpm = Math.round(i.cadenceSpm);
  else if (i.steps && i.steps > 0 && i.durationSec > 0) m.cadenceSpm = Math.round(i.steps / (i.durationSec / 60));
  if (i.splits && i.splits.length) m.splits = i.splits;
  return stripUndefined(m);
}

// ── Ciclismo ────────────────────────────────────────────────────────────────
export interface CyclingInput { durationSec: number; distanceM?: number | null; powerAvgW?: number | null; cadenceRpm?: number | null; elevationGainM?: number | null }
export interface CyclingMetrics { family: 'cycling'; avgSpeedKmh?: number; avgPowerW?: number; cadenceRpm?: number; elevationGainM?: number }

export function deriveCycling(i: CyclingInput): CyclingMetrics {
  const m: CyclingMetrics = { family: 'cycling' };
  if (i.distanceM && i.distanceM > 0 && i.durationSec > 0) m.avgSpeedKmh = r1((i.distanceM / 1000) / (i.durationSec / 3600));
  if (i.powerAvgW && i.powerAvgW > 0) m.avgPowerW = Math.round(i.powerAvgW);
  if (i.cadenceRpm && i.cadenceRpm > 0) m.cadenceRpm = Math.round(i.cadenceRpm);
  if (i.elevationGainM != null && i.elevationGainM >= 0) m.elevationGainM = Math.round(i.elevationGainM);
  return stripUndefined(m);
}

// ── Luta: rounds a partir de segmentos ──────────────────────────────────────
export interface CombatMetrics { family: 'combat'; rounds?: number; roundSec?: number; restSec?: number; sessionType?: string }

/** Segmentos alternados (trabalho/descanso) → rounds, duração média do round e do descanso. Sem segmentos → só a família. */
export function deriveCombatRounds(segments: Segment[] | null | undefined, sessionType?: string | null): CombatMetrics {
  const m: CombatMetrics = { family: 'combat' };
  if (sessionType) m.sessionType = sessionType;
  if (!segments || !segments.length) return stripUndefined(m);
  const work = segments.filter((s) => !/rest|pause|descanso/i.test(s.type));
  const rest = segments.filter((s) => /rest|pause|descanso/i.test(s.type));
  if (work.length) {
    m.rounds = work.length;
    m.roundSec = Math.round(work.reduce((a, s) => a + (ms(s.endedAt) - ms(s.startedAt)) / 1000, 0) / work.length);
  }
  if (rest.length) m.restSec = Math.round(rest.reduce((a, s) => a + (ms(s.endedAt) - ms(s.startedAt)) / 1000, 0) / rest.length);
  return stripUndefined(m);
}

// ── FC ──────────────────────────────────────────────────────────────────────
/** % da duração coberta por amostras de FC: minutos com ≥ 1 amostra / minutos totais. */
export function hrCoveragePct(samples: HrSample[] | null | undefined, startIso: string, endIso: string): number | null {
  if (!samples || !samples.length) return null;
  const s = ms(startIso), e = ms(endIso);
  if (!(e > s)) return null;
  const totalMin = Math.max(1, Math.ceil((e - s) / 60000));
  const seen = new Set<number>();
  for (const x of samples) { const t = ms(x.timestamp); if (t >= s && t <= e) seen.add(Math.floor((t - s) / 60000)); }
  return Math.round(Math.min(100, (seen.size / totalMin) * 100));
}

export function hrSummary(samples: HrSample[] | null | undefined): { avg: number; max: number } | null {
  const v = (samples ?? []).map((x) => x.bpm).filter((b) => Number.isFinite(b) && b > 25 && b < 240);
  if (!v.length) return null;
  return { avg: Math.round(v.reduce((a, b) => a + b, 0) / v.length), max: Math.max(...v) };
}

// ── Qualidade do dado ───────────────────────────────────────────────────────
export interface DataQuality { completeness: number; hrCoveragePct: number | null; hasDistance: boolean; hasRpe: boolean; hasSpecificMetrics: boolean; flags: string[] }

export interface QualityInput {
  modalityId: ModalityId; durationMin: number | null; hasHr: boolean; hrCoveragePct: number | null; hasDistance: boolean; hasRpe: boolean;
  specificMetrics: Record<string, unknown> | null; needsConfirmation: boolean; energyKind: 'measured_active' | 'measured_total' | 'estimated_met' | 'estimated_hr' | null;
}

/** Completude = fração das métricas que a modalidade espera (catálogo) e que existem; flags explicam o que falta. */
export function assessDataQuality(i: QualityInput): DataQuality {
  const def = getModality(i.modalityId);
  const expected = def?.specificMetrics ?? [];
  const present = new Set<string>();
  if (i.durationMin && i.durationMin > 0) present.add('duration');
  if (i.hasHr) present.add('hr');
  if (i.hasDistance) present.add('distance');
  if (i.hasRpe) present.add('rpe');
  for (const [k, v] of Object.entries(i.specificMetrics ?? {})) if (v != null && k !== 'family') present.add(k.replace(/([A-Z])/g, '_$1').toLowerCase());
  const norm = (s: string) => s.replace(/\(.*\)/, '').replace(/^pace_?\d*m?$/, 'pace').trim();
  const exp = expected.length ? expected.map(norm) : ['duration', 'hr'];
  const hit = exp.filter((e) => [...present].some((p) => p === e || p.startsWith(e) || e.startsWith(p))).length;
  const completeness = Math.round((hit / exp.length) * 100) / 100;
  const flags: string[] = [];
  const specific = Object.entries(i.specificMetrics ?? {}).filter(([k, v]) => k !== 'family' && v != null).length > 0;
  if (!i.hasHr && !i.hasDistance && !i.hasRpe && !specific) flags.push('duration_only');
  if (i.energyKind === 'measured_total') flags.push('calories_total_only');
  if (i.needsConfirmation) flags.push('modality_unconfirmed');
  if (i.hasHr && i.hrCoveragePct != null && i.hrCoveragePct < 60) flags.push('hr_low_coverage');
  if (def?.usesGps && !i.hasDistance) flags.push('no_distance');
  if (i.modalityId === 'other.unknown') flags.push('no_profile');
  return { completeness, hrCoveragePct: i.hrCoveragePct, hasDistance: i.hasDistance, hasRpe: i.hasRpe, hasSpecificMetrics: specific, flags };
}

/** Família de métricas específicas que a tela de enriquecimento deve oferecer para a modalidade. */
export function enrichmentFamily(modalityId: ModalityId): ReturnType<typeof metricsFamilyOf> { return metricsFamilyOf(modalityId); }
