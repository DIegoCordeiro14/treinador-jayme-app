// src/lib/edn/strength-trend.ts
// ─────────────────────────────────────────────────────────────────────────────
// Tendência de FORÇA (V9 P1-03). PURO/DETERMINÍSTICO.
// Antes, o Athlete 360 chamava de "força" a variação de volume total por sessão.
// Aqui: por exercício, melhor e1RM estimado (Epley) na janela recente × anterior;
// resultado = mediana das variações dos exercícios presentes nas DUAS janelas.
// e1RM é estimativa (não medição); só séries com 1–12 reps e carga > 0 entram
// (acima de 12 reps a estimativa perde confiabilidade). Sem exercício comparável → null.
// ─────────────────────────────────────────────────────────────────────────────

export interface StrengthSetSample {
  exerciseId: string;
  weightKg: number | null;
  reps: number | null;
  performedAtMs: number;
}

export interface StrengthTrendResult {
  strengthTrendPct: number | null;
  comparableExercises: number;
}

export function epley1rm(weightKg: number, reps: number): number {
  return weightKg * (1 + reps / 30);
}

const MAX_REPS_FOR_E1RM = 12;

export function computeStrengthTrend(
  sets: StrengthSetSample[],
  nowMs: number,
  windowDays = 30,
  minComparable = 2,
): StrengthTrendResult {
  const windowMs = windowDays * 86400000;
  const recent = new Map<string, number>();
  const prior = new Map<string, number>();
  for (const s of sets) {
    if (s.weightKg == null || s.reps == null || s.weightKg <= 0 || s.reps < 1 || s.reps > MAX_REPS_FOR_E1RM) continue;
    const age = nowMs - s.performedAtMs;
    if (age < 0 || age >= 2 * windowMs) continue;
    const bucket = age < windowMs ? recent : prior;
    const e = epley1rm(s.weightKg, s.reps);
    if (e > (bucket.get(s.exerciseId) ?? 0)) bucket.set(s.exerciseId, e);
  }
  const deltas: number[] = [];
  for (const [ex, r] of recent) {
    const p = prior.get(ex);
    if (p != null && p > 0) deltas.push(((r - p) / p) * 100);
  }
  if (deltas.length < minComparable) return { strengthTrendPct: null, comparableExercises: deltas.length };
  deltas.sort((a, b) => a - b);
  const m = deltas.length / 2;
  const median = deltas.length % 2 ? deltas[Math.floor(m)] : (deltas[m - 1] + deltas[m]) / 2;
  return { strengthTrendPct: Math.round(median * 10) / 10, comparableExercises: deltas.length };
}
