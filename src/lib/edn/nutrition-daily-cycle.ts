// nutrition-daily-cycle.ts
// ─────────────────────────────────────────────────────────────────────────────
// NU-03 / NU-04 / NU-05 / NU-06 / NU-08 — O CICLO DIÁRIO DE NUTRIÇÃO, UMA VEZ SÓ.
//
// Antes, cada rota montava a sua própria versão deste ciclo: lia o peso de um
// jeito, calculava a tendência como "última − primeira", escolhia um periodDays
// fixo e chamava os motores em ordens diferentes. Mesmo atleta, mesmo instante,
// quatro números distintos na tela.
//
// Aqui o ciclo é UM:
//   1. tendência robusta de peso (Theil–Sen)            → weight-trend
//   2. metas a partir do peso de TENDÊNCIA               → nutrition-autopilot
//   3. diagnóstico com o span REAL das pesagens          → nutrition-decision-engine
//   4. TDEE observado com a variação robusta             → metabolic-calibration-engine
//   5. proposta de meta com banda morta e passo gradual  → nutrition-target-stability
//
// Puro/determinístico: recebe séries e devolve números. Quem fala com o banco é
// a rota; quem confirma a meta é o atleta.
// ─────────────────────────────────────────────────────────────────────────────

import { computeNutritionTargets, type NutritionAutopilotInput, type NutritionTargets } from './nutrition-autopilot';
import { decideNutrition, type NutritionDecision, type Trend } from './nutrition-decision-engine';
import { calibrateMetabolism, type MetabolicCalibration } from './metabolic-calibration-engine';
import { proposeTarget, type TargetProposal } from './nutrition-target-stability';
import { robustWeightTrend, type WeighIn, type WeightTrend } from './weight-trend';
import type { CanonicalGoal } from './nutrition-goal-map';

export interface DailyCycleInput {
  /** Série de pesagens (manual + bioimpedância), em qualquer ordem. */
  weighIns: WeighIn[];
  nowMs?: number;
  /** Janela de leitura corporal, em dias (default 28). */
  windowDays?: number;

  bio: NutritionAutopilotInput['bio'];
  profile: NutritionAutopilotInput['profile'];
  training?: NutritionAutopilotInput['training'];

  /**
   * Peso canônico do Athlete Data Hub, para quem ainda não tem série de
   * pesagens (só perfil, ou só uma bioimpedância). Sem isto, quem nunca usou a
   * tela de peso ficaria sem prescrição nenhuma.
   */
  fallbackWeightKg?: number | null;
  fallbackWeightIsAssumed?: boolean;

  goal: CanonicalGoal;

  // ── ingestão (para o TDEE observado) ──
  avgDailyIntakeKcal?: number | null;
  loggedDays?: number;

  // ── meta vigente confirmada ──
  standingKcal?: number | null;
  standingSinceMs?: number | null;

  // ── sinais de treino/recuperação/aderência (iguais aos do decision engine) ──
  bodyFatTrendPct?: number | null;
  leanMassTrendKg?: number | null;
  strengthTrendPct?: number | null;
  volumeTrendPct?: number | null;
  cardioLoad?: number | null;
  recoveryScore?: number | null;
  hrvTrend?: Trend;
  sleepTrend?: Trend;
  loggingAdherence?: number | null;
  targetAdherence?: number | null;
  dataConfidence?: number | null;
}

export interface DailyCycle {
  trend: WeightTrend;
  /** Peso usado na prescrição e de onde ele veio. */
  weightKg: number | null;
  weightSource: 'trend' | 'last_weigh_in' | 'bio_or_profile';
  targets: NutritionTargets | null;
  decision: NutritionDecision | null;
  calibration: MetabolicCalibration | null;
  proposal: TargetProposal | null;
  /** Meta a exibir hoje: vigente, ou a nova quando não havia vigente. */
  displayKcal: number | null;
}

/** Janelas candidatas para o TDEE observado, da mais curta para a mais longa. */
export const CALIBRATION_WINDOWS_DAYS = [28, 42, 56, 90];
/**
 * Erro-padrão máximo do ritmo (kg/sem) que ainda sustenta um TDEE observado.
 * 0,07 kg/sem ≈ ±77 kcal/dia de incerteza no gasto — a fronteira do útil.
 */
export const MAX_RATE_SE_FOR_CALIBRATION = 0.07;

/** Escolhe a menor janela cujo erro de tendência sustenta o gasto observado. */
export function calibrationTrend(weighIns: WeighIn[], nowMs: number):
  { trend: WeightTrend; spanDays: number; windowDays: number; usable: boolean } {
  let best = robustWeightTrend(weighIns, { nowMs, windowDays: CALIBRATION_WINDOWS_DAYS[0] });
  let windowDays = CALIBRATION_WINDOWS_DAYS[0];
  for (const w of CALIBRATION_WINDOWS_DAYS) {
    const t = robustWeightTrend(weighIns, { nowMs, windowDays: w });
    best = t; windowDays = w;
    if (t.trendKg != null && t.rateStdErrKg != null && t.rateStdErrKg <= MAX_RATE_SE_FOR_CALIBRATION) break;
  }
  const usable = best.trendKg != null && best.rateStdErrKg != null && best.rateStdErrKg <= MAX_RATE_SE_FOR_CALIBRATION;
  return { trend: best, spanDays: best.spanDays, windowDays, usable };
}

export function runNutritionDailyCycle(i: DailyCycleInput): DailyCycle {
  const nowMs = i.nowMs ?? Date.now();
  const windowDays = i.windowDays ?? 28;

  // 1. Tendência robusta — NU-06. Uma pesagem fora da curva não move a reta.
  const trend = robustWeightTrend(i.weighIns, { nowMs, windowDays });

  // 2. Peso de tendência na prescrição, não a última pesagem — NU-05.
  const weightSource: DailyCycle['weightSource'] =
    trend.trendKg != null ? 'trend' : trend.smoothedKg != null ? 'last_weigh_in' : 'bio_or_profile';
  const weightKg = trend.smoothedKg ?? i.fallbackWeightKg ?? null;

  const targets = computeNutritionTargets({
    canonicalWeightKg: weightKg,
    weightIsAssumed: trend.smoothedKg == null && i.fallbackWeightIsAssumed === true,
    bio: i.bio,
    profile: i.profile,
    training: i.training ?? null,
  });
  if (!targets) {
    return { trend, weightKg, weightSource, targets: null, decision: null, calibration: null, proposal: null, displayKcal: null };
  }

  // 3. Diagnóstico com o span REAL coberto pelas pesagens — NU-08.
  const decision = decideNutrition({
    goal: i.goal,
    periodDays: trend.spanDays,
    weightTrendKg: trend.trendKg,
    bodyFatTrendPct: i.bodyFatTrendPct ?? null,
    leanMassTrendKg: i.leanMassTrendKg ?? null,
    strengthTrendPct: i.strengthTrendPct ?? null,
    volumeTrendPct: i.volumeTrendPct ?? null,
    cardioLoad: i.cardioLoad ?? null,
    recoveryScore: i.recoveryScore ?? null,
    hrvTrend: i.hrvTrend ?? 'unknown',
    sleepTrend: i.sleepTrend ?? 'unknown',
    loggingAdherence: i.loggingAdherence ?? null,
    targetAdherence: i.targetAdherence ?? null,
    // A confiança do diagnóstico herda a da tendência de peso — NU-07.
    dataConfidence: i.dataConfidence ?? trend.confidence,
  });

  // 4. TDEE observado — NU-06/07.
  //
  // O gasto observado é ingestão − energia estocada, e a energia estocada vem da
  // tendência de peso. Logo o erro do TDEE é o erro da tendência × 7700 ÷ dias:
  // com ±1,2 kg de ruído de pesagem, 28 dias dão uma incerteza de centenas de
  // kcal/dia. A janela de 28 dias não é um dogma — é um mínimo. Aqui ela cresce
  // até a precisão sustentar o número; se nem a maior janela sustentar, a rota
  // devolve "dados insuficientes" em vez de cravar um gasto que oscila 500 kcal
  // por causa da balança.
  const calTrend = calibrationTrend(i.weighIns, nowMs);
  const calibration = calibrateMetabolism({
    avgDailyIntakeKcal: i.avgDailyIntakeKcal ?? null,
    loggedDays: i.loggedDays ?? 0,
    periodDays: calTrend.spanDays,
    weightChangeKg: calTrend.usable ? calTrend.trend.trendKg : null,
    loggingAdherence: i.loggedDays != null && calTrend.spanDays > 0 ? Math.min(1, i.loggedDays / calTrend.spanDays) : 0,
    predictedTdee: targets.tdeeKcal,
  });

  // 5. Proposta estável — NU-04/05. O piso de segurança (NU-01) continua valendo.
  const sexFloor = i.profile.gender === 'female' ? 1200 : 1500;
  const floorKcal = Math.max(targets.tmbKcal, sexFloor);

  const proposal = proposeTarget({
    standingKcal: i.standingKcal ?? null,
    standingSinceMs: i.standingSinceMs ?? null,
    computedKcal: targets.targetKcal,
    action: decision.recommendedAction,
    adjustmentAllowed: decision.adjustmentAllowed,
    calibratedTdee: calibration.applyAdjustment ? calibration.estimatedTdee : null,
    predictedTdee: targets.tdeeKcal,
    floorKcal,
    nowMs,
  });

  return { trend, weightKg, weightSource, targets, decision, calibration, proposal, displayKcal: proposal.kcal };
}
