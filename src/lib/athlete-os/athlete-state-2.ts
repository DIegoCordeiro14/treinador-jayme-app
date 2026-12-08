/**
 * AthleteState 2.0 (V9) — superset canônico. Compõe o AthleteState existente e
 * acrescenta os blocos que faltavam (condições, desconfortos, sono, calendário,
 * prova, aderência, limitador, pontos fortes/fracos, tendências, risco), para que
 * NENHUM módulo precise reconstruir o estado do atleta. Determinístico e puro.
 */
import type { AthleteState } from './athlete-state';
import type { SafetyStatus } from '../edn/physical-condition-engine';

export interface ConditionSnapshot { id: string; region: string; side: string; status: string; restricted: string[]; confirmed: boolean }
export interface DiscomfortSnapshot { region: string; count: number; recommend: boolean }

export type BodyConfidence = 'high' | 'medium' | 'low' | 'unknown';
export interface BodyStateBlock {
  currentWeightKg: number | null;
  bodyFatPct: number | null;
  leanMassKg: number | null;
  muscleMassKg: number | null;
  restingHeartRate: number | null;
  latestMeasurementAt: string | null;
  confidence: BodyConfidence;
  weightSource: string | null;      // proveniência do peso canônico
  weightAgeDays: number | null;     // frescor
}

export interface AthleteStateV2Extras {
  conditions: ConditionSnapshot[];
  discomforts: DiscomfortSnapshot[];
  sleep: { hours: number | null; quality: string | null };
  calendar: { plannedThisWeek: number; doneThisWeek: number; nextWorkoutLabel: string | null };
  race: { date: string | null; weeksAway: number | null; name: string | null };
  adherence: { training: number | null; nutrition: number | null; overall: number | null };
  strengths: string[];
  trends: { strengthPct: number | null; volumePct: number | null; weightKgPerWeek: number | null; cardioAcwr: number | null };
  nutritionToday?: { kcal: number; protein: number; carbs: number; fat: number } | null;
  body?: BodyStateBlock | null;
  /** NV3 · Onda 6: qualidade do dado nutricional — separada da aderência à meta (adherence.nutrition) */
  dataQuality?: { nutrition: NutritionDataQualityBlock | null } | null;
  /** aderência ao REGISTRO (dias com refeição / período) — não confundir com aderência à meta */
  loggingAdherence?: { nutritionDaysPct: number | null; nutritionCompleteDays: number | null; periodDays: number } | null;
}

export interface NutritionDataQualityBlock { completeDays: number; partialDays: number; avgConfidence: number | null; estimatedSharePct: number | null; label: 'alta' | 'moderada' | 'baixa' | 'sem_dados' }

export type SafetyLevel = 'none' | 'watch' | 'intervene' | 'block';

export interface AthleteStateV2 extends AthleteState {
  conditions: ConditionSnapshot[];
  discomforts: DiscomfortSnapshot[];
  sleep: { hours: number | null; quality: string | null };
  calendar: { plannedThisWeek: number; doneThisWeek: number; nextWorkoutLabel: string | null };
  race: { date: string | null; weeksAway: number | null; name: string | null };
  adherence: { training: number | null; nutrition: number | null; overall: number | null };
  strengths: string[];
  limiter: { key: string; label: string; nextAction: string } | null;
  trends: { strengthPct: number | null; volumePct: number | null; weightKgPerWeek: number | null; cardioAcwr: number | null };
  safetyLevel: SafetyLevel;
  nutritionToday: { kcal: number; protein: number; carbs: number; fat: number } | null;
  body: BodyStateBlock | null;
  dataQuality: { nutrition: NutritionDataQualityBlock | null } | null;
  loggingAdherence: { nutritionDaysPct: number | null; nutritionCompleteDays: number | null; periodDays: number } | null;
}

/** Deriva o nível de segurança a partir de condições + desconfortos + risco de lesão. */
export function deriveSafetyLevel(extras: Pick<AthleteStateV2Extras, 'conditions' | 'discomforts'>, injuryRisk: string): SafetyLevel {
  const hardCondition = extras.conditions.some(c => c.confirmed && (c.status === 'recovering' || c.status === 'rehab' || c.restricted.length > 0));
  const recurringDiscomfort = extras.discomforts.some(d => d.recommend);
  if (hardCondition || recurringDiscomfort) return 'block';
  if (extras.conditions.some(c => c.confirmed) || injuryRisk === 'high') return 'intervene';
  if (injuryRisk === 'low') return 'watch';
  return 'none';
}

/** Detecta o principal limitador de forma determinística (prioridade: segurança > recuperação > sono > aderência > cardio > força > nutrição). */
export function detectLimiter(base: AthleteState, extras: AthleteStateV2Extras, safety: SafetyLevel): { key: string; label: string; nextAction: string } | null {
  if (safety === 'block') return { key: 'safety', label: 'Segurança física', nextAction: 'Revise as restrições cadastradas antes de progredir; evite os movimentos em conflito.' };
  if (base.recovery.category === 'critical' || base.recovery.category === 'low') return { key: 'recovery', label: 'Recuperação', nextAction: 'Reduza a demanda de hoje e priorize sono; não aprofunde o déficit.' };
  if ((extras.sleep.hours ?? 8) < 6) return { key: 'sleep', label: 'Sono', nextAction: 'Priorize dormir mais; a recuperação e a performance dependem disso.' };
  if ((extras.adherence.nutrition ?? 100) < 60) return { key: 'nutrition_adherence', label: 'Aderência nutricional', nextAction: 'Retome o registro/consistência da dieta para destravar a evolução.' };
  if (extras.trends.cardioAcwr != null && extras.trends.cardioAcwr >= 1.5) return { key: 'cardio_load', label: 'Carga de cardio', nextAction: 'Reduza o volume de endurance nesta semana para não comprometer a recuperação.' };
  if (extras.trends.strengthPct != null && extras.trends.strengthPct <= -3) return { key: 'strength', label: 'Força em queda', nextAction: 'Considere consolidar carga ou um deload — a performance está caindo.' };
  if ((base.nutrition.adherencePct ?? 100) < 70) return { key: 'nutrition', label: 'Nutrição', nextAction: 'Ajuste a aderência aos macros do plano atual.' };
  return null;
}

// PR-08i: a versão do V2 precisa mudar quando a SEGURANÇA/condições mudam — não só
// quando o base muda. Sem isso, confirmar uma lesão que não altera injuryRisk deixava
// a versão idêntica e os consumidores não reavaliavam. Hash determinístico.
function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; }
  return h >>> 0;
}
export function stateVersionV2(baseVersion: number, extras: Pick<AthleteStateV2Extras, 'conditions' | 'discomforts'>, safetyLevel: SafetyLevel, limiterKey: string | null): number {
  const condSig = [...extras.conditions]
    .map(c => `${c.region}:${c.side}:${c.status}:${c.confirmed ? 1 : 0}:${[...c.restricted].sort().join(',')}`)
    .sort()
    .join('|');
  const discSig = [...extras.discomforts].map(d => `${d.region}:${d.count}:${d.recommend ? 1 : 0}`).sort().join('|');
  return hashStr(`${baseVersion}~${safetyLevel}~${limiterKey ?? ''}~${condSig}~${discSig}`);
}

export function buildAthleteStateV2(base: AthleteState, extras: AthleteStateV2Extras): AthleteStateV2 {
  const safetyLevel = deriveSafetyLevel(extras, base.injuryRisk);
  const limiter = detectLimiter(base, extras, safetyLevel);
  return {
    ...base,
    version: stateVersionV2(base.version, extras, safetyLevel, limiter?.key ?? null),
    conditions: extras.conditions,
    discomforts: extras.discomforts,
    sleep: extras.sleep,
    calendar: extras.calendar,
    race: extras.race,
    adherence: extras.adherence,
    strengths: extras.strengths,
    trends: extras.trends,
    limiter,
    safetyLevel,
    nutritionToday: extras.nutritionToday ?? null,
    body: extras.body ?? null,
    dataQuality: extras.dataQuality ?? null,
    loggingAdherence: extras.loggingAdherence ?? null,
  };
}

// Re-export para consumidores tiparem sem importar de dois lugares
export type { SafetyStatus };
