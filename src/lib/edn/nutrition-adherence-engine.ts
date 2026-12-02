// nutrition-adherence-engine.ts
// ─────────────────────────────────────────────────────────────────────────────
// v-Nutrição §9 e §10 — Aderência (logging vs target) + tolerância dinâmica.
//
// Separa REGISTRAR (logging adherence) de SEGUIR (target adherence por macro),
// com tolerâncias que variam por objetivo/fase/modalidade (§10). "Registrou" não
// é o mesmo que "aderiu". Puro/determinístico.
// ─────────────────────────────────────────────────────────────────────────────

import type { CanonicalGoal } from './nutrition-goal-map';

export interface DailyIntake {
  dateISO: string;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
}

export interface MacroTargets { calories: number; protein: number; carbs: number; fat: number; }

export type MacroKey = 'calories' | 'protein' | 'carbs' | 'fat';

export interface AdherenceTolerance { calories: number; protein: number; carbs: number; fat: number; }

// §10 — tolerâncias por objetivo (fração ± do alvo dentro da qual conta como "no alvo").
// Ex.: cutting prioriza proteína e calorias (tolerância menor); endurance libera carbo.
export function toleranceFor(goal: CanonicalGoal): AdherenceTolerance {
  switch (goal) {
    case 'weight_loss':
    case 'definition':
      return { calories: 0.10, protein: 0.08, carbs: 0.25, fat: 0.20 };
    case 'performance':
      return { calories: 0.12, protein: 0.12, carbs: 0.12, fat: 0.20 };
    case 'hypertrophy':
    case 'lean_bulk':
      return { calories: 0.12, protein: 0.10, carbs: 0.18, fat: 0.18 };
    case 'recomposition':
      return { calories: 0.10, protein: 0.08, carbs: 0.20, fat: 0.18 };
    case 'maintenance':
    default:
      return { calories: 0.12, protein: 0.10, carbs: 0.20, fat: 0.18 };
  }
}

export interface MacroAdherence { key: MacroKey; adherence: number; avgConsumed: number; target: number; withinToleranceDays: number; loggedDays: number; }

export interface AdherenceResult {
  loggingAdherence: number;            // dias com registro / período
  loggedDays: number;
  periodDays: number;
  perMacro: Record<MacroKey, MacroAdherence>;
  targetAdherence: number;             // média das aderências por macro (só dias logados)
  weakestMacro: MacroKey | null;
  note: string;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function analyzeNutritionAdherence(
  intake: DailyIntake[],
  targets: MacroTargets,
  goal: CanonicalGoal,
  periodDays: number
): AdherenceResult {
  const tol = toleranceFor(goal);
  const byDay = new Map<string, DailyIntake>();
  for (const d of intake) if (d.dateISO) byDay.set(d.dateISO.slice(0, 10), d);
  const days = [...byDay.values()];
  const loggedDays = days.length;

  const loggingAdherence = periodDays > 0 ? clamp01(loggedDays / periodDays) : 0;

  const macros: MacroKey[] = ['calories', 'protein', 'carbs', 'fat'];
  const perMacro = {} as Record<MacroKey, MacroAdherence>;
  for (const m of macros) {
    const target = targets[m];
    const vals = days.map((d) => d[m]).filter((v): v is number => v != null);
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    let within = 0;
    for (const v of vals) {
      if (target <= 0) { within++; continue; }
      const ratio = v / target;
      // proteína: ficar ABAIXO penaliza; acima é tolerado (não conta como falha)
      if (m === 'protein') { if (ratio >= 1 - tol[m]) within++; }
      else if (Math.abs(ratio - 1) <= tol[m]) within++;
    }
    const adherence = vals.length ? clamp01(within / vals.length) : 0;
    perMacro[m] = { key: m, adherence: Math.round(adherence * 100) / 100, avgConsumed: Math.round(avg), target, withinToleranceDays: within, loggedDays: vals.length };
  }

  const targetAdherence = Math.round((macros.reduce((a, m) => a + perMacro[m].adherence, 0) / macros.length) * 100) / 100;
  let weakestMacro: MacroKey | null = null;
  if (loggedDays > 0) weakestMacro = macros.reduce((w, m) => (perMacro[m].adherence < perMacro[w].adherence ? m : w), macros[0]);

  const note = loggedDays === 0
    ? 'Sem registros no período.'
    : loggingAdherence < 0.6
      ? `Registro baixo (${Math.round(loggingAdherence * 100)}%) — melhorar a consistência de registro antes de julgar as metas.`
      : `Registro ${Math.round(loggingAdherence * 100)}% · aderência às metas ${Math.round(targetAdherence * 100)}%${weakestMacro ? ` (mais fraco: ${weakestMacro})` : ''}.`;

  return { loggingAdherence: Math.round(loggingAdherence * 100) / 100, loggedDays, periodDays, perMacro, targetAdherence, weakestMacro, note };
}

// ─── NU-09: saldo SEMANAL de nutrição ────────────────────────────────────────
// Avalia a aderência por semana (segunda a domingo), em vez de um bloco único, e
// expõe a tendência entre semanas e o macro fraco RECORRENTE. Assim um atleta que
// estoura carbo no começo da semana e corta no fim é visto no agregado semanal, e
// um ponto fraco persistente (ex.: proteína sempre baixa) aparece. Puro.

/** Segunda-feira (UTC) da semana de uma data ISO. */
function mondayOf(dateISO: string): string {
  const d = new Date(dateISO.slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return dateISO.slice(0, 10);
  const dow = (d.getUTCDay() + 6) % 7;     // 0 = segunda
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

export interface WeeklyBalance { weekStartISO: string; result: AdherenceResult; }
export interface WeeklyNutritionBalance {
  weeks: WeeklyBalance[];
  trendTargetAdherence: number | null;   // última − primeira semana logada (−1..1)
  persistentWeakMacro: MacroKey | null;   // macro mais fraco na MAIORIA das semanas logadas
  note: string;
}

export function analyzeWeeklyNutritionBalance(
  intake: DailyIntake[],
  targets: MacroTargets,
  goal: CanonicalGoal,
  maxWeeks = 4,
): WeeklyNutritionBalance {
  const byWeek = new Map<string, DailyIntake[]>();
  for (const d of intake) {
    if (!d.dateISO) continue;
    const wk = mondayOf(d.dateISO);
    if (!byWeek.has(wk)) byWeek.set(wk, []);
    byWeek.get(wk)!.push(d);
  }
  const weekKeys = [...byWeek.keys()].sort().slice(-maxWeeks);
  const weeks: WeeklyBalance[] = weekKeys.map((wk) => ({
    weekStartISO: wk,
    result: analyzeNutritionAdherence(byWeek.get(wk)!, targets, goal, 7),
  }));

  const withLog = weeks.filter((w) => w.result.loggedDays > 0);
  const trendTargetAdherence = withLog.length >= 2
    ? Math.round((withLog[withLog.length - 1].result.targetAdherence - withLog[0].result.targetAdherence) * 100) / 100
    : null;

  const weakCounts = {} as Record<MacroKey, number>;
  for (const w of withLog) {
    const wk = w.result.weakestMacro;
    if (wk) weakCounts[wk] = (weakCounts[wk] ?? 0) + 1;
  }
  let persistentWeakMacro: MacroKey | null = null;
  let bestCount = 0;
  for (const k of Object.keys(weakCounts) as MacroKey[]) {
    if (weakCounts[k] > bestCount) { bestCount = weakCounts[k]; persistentWeakMacro = k; }
  }
  // só é "recorrente" se aparece na maioria das semanas logadas
  if (persistentWeakMacro && bestCount < Math.ceil(withLog.length / 2)) persistentWeakMacro = null;

  const note = withLog.length === 0
    ? 'Sem registros nas últimas semanas.'
    : `${withLog.length} semana(s) com registro · tendência de aderência ${trendTargetAdherence != null ? `${trendTargetAdherence >= 0 ? '+' : ''}${Math.round(trendTargetAdherence * 100)}pp` : 'n/d'}${persistentWeakMacro ? ` · ponto fraco recorrente: ${persistentWeakMacro}` : ''}.`;

  return { weeks, trendTargetAdherence, persistentWeakMacro, note };
}
