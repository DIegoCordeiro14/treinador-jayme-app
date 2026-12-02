// src/lib/athlete-data/athlete-timeline.ts
// ─────────────────────────────────────────────────────────────────────────────
// Athlete Timeline (§26) + detecção de interferência multi-domínio (§27). PURO.
//
// Unifica os eventos de todos os domínios num modelo único e ordenado, e detecta
// sobreposições de risco (ex.: Lower pesado + longão em dias adjacentes). Só
// sinaliza — a decisão de ajuste é do motor de treino/cardio.
// ─────────────────────────────────────────────────────────────────────────────

export type TimelineKind =
  | 'WORKOUT' | 'CARDIO' | 'BIOIMPEDANCE' | 'WEIGHT' | 'PR' | 'DELOAD'
  | 'PLAN_CHANGE' | 'NUTRITION_CHANGE' | 'PHYSICAL_CONDITION' | 'DISCOMFORT' | 'RACE';

export interface AthleteTimelineEvent {
  date: string;            // yyyy-mm-dd
  kind: TimelineKind;
  label: string;
  icon: string;
  /** Peso relativo de fadiga do evento (0..1) — usado na interferência. */
  load?: number;
  meta?: Record<string, string | number | null>;
}

const ICON: Record<TimelineKind, string> = {
  WORKOUT: '🏋️', CARDIO: '🏃', BIOIMPEDANCE: '🧬', WEIGHT: '⚖️', PR: '🏆',
  DELOAD: '🌙', PLAN_CHANGE: '🔄', NUTRITION_CHANGE: '🥗', PHYSICAL_CONDITION: '🩹',
  DISCOMFORT: '⚠️', RACE: '🎽',
};

export interface TimelineInputs {
  // CA-07: `heavy`/`long` continuam aceitos, mas o detector não depende mais deles.
  // `planned` marca o que ainda vai acontecer (semana futura).
  workouts?: { date: string; label?: string; muscleFocus?: string | null; heavy?: boolean; planned?: boolean }[];
  cardios?: { date: string; label?: string; km?: number | null; long?: boolean; intense?: boolean; planned?: boolean }[];
  weights?: { date: string; kg?: number | null }[];
  bioimpedances?: { date: string }[];
  prs?: { date: string; label?: string }[];
  deloads?: { date: string }[];
  planChanges?: { date: string; label?: string }[];
  conditions?: { date: string; label?: string }[];
  discomforts?: { date: string; region?: string }[];
  races?: { date: string; label?: string }[];
}

const ev = (date: string, kind: TimelineKind, label: string, load?: number, meta?: AthleteTimelineEvent['meta']): AthleteTimelineEvent =>
  ({ date, kind, label, icon: ICON[kind], load, meta });

/** Constrói a timeline unificada e ordenada (asc por data). */
export function buildTimeline(i: TimelineInputs): AthleteTimelineEvent[] {
  const out: AthleteTimelineEvent[] = [];
  for (const w of i.workouts ?? []) out.push(ev(w.date, 'WORKOUT', w.label ?? 'Treino', w.heavy ? 0.9 : 0.6, { muscle: w.muscleFocus ?? null, heavy: w.heavy ? 1 : 0, planned: w.planned ? 1 : 0 }));
  for (const c of i.cardios ?? []) out.push(ev(c.date, 'CARDIO', c.label ?? 'Cardio', c.long ? 0.8 : 0.4, { km: c.km ?? null, long: c.long ? 1 : 0, intense: c.intense ? 1 : 0, planned: c.planned ? 1 : 0 }));
  for (const w of i.weights ?? []) out.push(ev(w.date, 'WEIGHT', 'Peso registrado', 0, { kg: w.kg ?? null }));
  for (const b of i.bioimpedances ?? []) out.push(ev(b.date, 'BIOIMPEDANCE', 'Bioimpedância', 0));
  for (const p of i.prs ?? []) out.push(ev(p.date, 'PR', p.label ?? 'Novo PR', 0));
  for (const d of i.deloads ?? []) out.push(ev(d.date, 'DELOAD', 'Deload', 0));
  for (const p of i.planChanges ?? []) out.push(ev(p.date, 'PLAN_CHANGE', p.label ?? 'Plano ajustado', 0));
  for (const c of i.conditions ?? []) out.push(ev(c.date, 'PHYSICAL_CONDITION', c.label ?? 'Condição física', 0));
  for (const d of i.discomforts ?? []) out.push(ev(d.date, 'DISCOMFORT', d.region ? `Desconforto: ${d.region}` : 'Desconforto', 0));
  for (const r of i.races ?? []) out.push(ev(r.date, 'RACE', r.label ?? 'Prova', 0));
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export interface InterferenceWarning {
  dateA: string; dateB: string;
  kindA: TimelineKind; kindB: TimelineKind;
  severity: 'watch' | 'high';
  reason: string;
  /** CA-07: true quando o aviso é sobre a semana que vem, não sobre o passado. */
  planned?: boolean;
}

/** Cardio com km suficiente para competir com o treino de MMII. */
const CARDIO_KM_FLOOR = 4;

const median = (xs: number[]) => xs.length ? xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0;
const nums = (xs: (number | null | undefined)[]) => xs.map(Number).filter((x) => Number.isFinite(x) && x > 0);

/**
 * CA-07 — limiar de sessão "pesada" RELATIVO ao atleta (mediana das próprias
 * sessões +15%). Os 8.000 kg absolutos só valem como piso quando ainda não há
 * história: iniciante e mulher raramente passam disso e nunca eram avisados.
 */
export function heavyVolumeThreshold(volumesKg: (number | null | undefined)[]): number {
  const v = nums(volumesKg);
  if (v.length < 4) return 8000;
  return Math.max(1000, Math.round(median(v) * 1.15));
}

/** CA-07 — limiar de cardio "longo" relativo ao próprio histórico do atleta. */
export function longCardioThreshold(kms: (number | null | undefined)[]): number {
  const v = nums(kms);
  if (v.length < 4) return 12;
  return Math.max(5, Math.round(median(v) * 1.4 * 10) / 10);
}

const daysBetween = (a: string, b: string) => Math.abs((new Date(a).getTime() - new Date(b).getTime()) / 86_400_000);

/**
 * Detecta interferência concorrente (§27): treino pesado de perna + longão de
 * corrida em janela curta comprometem a recuperação. Determinístico.
 */
export function detectInterference(events: AthleteTimelineEvent[], windowDays = 1.5): InterferenceWarning[] {
  const warns: InterferenceWarning[] = [];
  // CA-07: QUALQUER dia de membros inferiores conta, não só o que passa de 8.000 kg
  // absolutos (iniciante e mulher raramente passam disso e ficavam sem aviso). O
  // volume só pesa na severidade.
  const lower = events.filter((e) => e.kind === 'WORKOUT' && /(perna|lower|inferior|quad|posterior|gl[uú]teo|panturr|leg)/i.test(String(e.meta?.muscle ?? e.label)));
  // CA-07: longão, sessão intensa ou qualquer cardio com km relevante — não só o longão
  const cardios = events.filter((e) => e.kind === 'CARDIO'
    && (e.meta?.long === 1 || e.meta?.intense === 1 || Number(e.meta?.km ?? 0) >= CARDIO_KM_FLOOR));
  for (const w of lower) {
    for (const c of cardios) {
      const d = daysBetween(w.date, c.date);
      if (d > windowDays) continue;
      const heavy = w.meta?.heavy === 1;
      const bigCardio = c.meta?.long === 1 || c.meta?.intense === 1;
      const score = (heavy ? 1 : 0) + (bigCardio ? 1 : 0) + (d < 1 ? 1 : 0);
      const planned = w.meta?.planned === 1 || c.meta?.planned === 1;
      const what = bigCardio ? (c.meta?.intense === 1 ? 'cardio intenso' : 'longão') : 'cardio';
      const when = d < 1 ? 'no mesmo dia' : 'em dias adjacentes';
      warns.push({
        dateA: w.date, dateB: c.date, kindA: 'WORKOUT', kindB: 'CARDIO',
        severity: score >= 2 ? 'high' : 'watch',
        reason: `Treino de membros inferiores${heavy ? ' pesado' : ''} e ${what} ${when} — risco de sobreposição de fadiga; espace ou reduza o volume de um deles.`,
        planned,
      });
    }
  }
  return warns;
}
