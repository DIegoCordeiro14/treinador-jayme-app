import { NextRequest } from 'next/server';
import { summarizeIntakeDays, completeDays } from '@/lib/nutrition/nutrition-days';
import { localDayISO } from '@/lib/edn/local-day';
import { createClient } from '@/lib/supabase/server';
import { computeNutritionTargets, detectNutritionAdjustments, computeNutritionScore, withConfirmedTarget } from '@/lib/edn/nutrition-autopilot';
import { deriveAthleteCycle, computeTrainingDemand, recoveryNutritionAdvice, enduranceMode, simulateAdjustments, buildMoment, deriveSportProfile, type RecoveryCategory } from '@/lib/edn/nutrition-intelligence';
import { decideNutrition } from '@/lib/edn/nutrition-decision-engine';
import { buildNutritionAutopilotInput } from '@/lib/edn/nutrition-input';
import { robustWeightTrend } from '@/lib/edn/weight-trend';
import { proposeTarget } from '@/lib/edn/nutrition-target-stability';
import { normalizeGoal } from '@/lib/edn/nutrition-goal-map';
import { computeNutritionConfidence, dv } from '@/lib/edn/nutrition-confidence-system';
import { buildNutritionState } from '@/lib/athlete-os/nutrition-state';
import { conditionNutritionAdjustment } from '@/lib/edn/nutrition-condition-adjust';
import { analyzeNutritionAdherence } from '@/lib/edn/nutrition-adherence-engine';
import { logNutritionTelemetry } from '@/lib/edn/nutrition-telemetry';
import { computeCardioPrescription, STRENGTH_FIRST_GOALS } from '@/lib/edn/cardio-autopilot';
import { computeRecoveryState } from '@/lib/edn/recovery-engine';
import { computeStrengthTrend } from '@/lib/edn/strength-trend';
import { resolveMeasurement } from '@/lib/athlete-data';
import { collectBodyMeasurements } from '@/lib/athlete-data/athlete-measurements-repo';
import { canonicalWeight } from '@/lib/athlete-data/canonical-weight';
import { applySessionTrashFilter } from '@/lib/workouts/session-trash';
import { uxWave } from '@/lib/ux-flags';
import { getTargetPolicy, autopilotMayPropose, type TargetPolicy } from '@/lib/nutrition/target-policy';
import { bioValidity } from '@/lib/edn/nutrition-autopilot';

export const runtime = 'nodejs';
export const maxDuration = 15;

/**
 * /api/autopilot — V6.5 Pilares 6 e 7 (V9: confirmação + peso canônico)
 *
 * Busca os registros MAIS RECENTES (peso canônico, bioimpedância, perfil, plano,
 * recuperação) e recalcula TDEE, calorias, macros, água e a prescrição de cardio.
 *
 * GET  — somente leitura. Se o perfil ainda NÃO tem meta, grava a primeira (não
 *        sobrescreve escolha nenhuma). Se já tem e o cálculo mudou, devolve
 *        `pendingTargets` (proposta) sem alterar o perfil.
 * POST — o atleta confirmou: recalcula NO SERVIDOR e grava (números do cliente
 *        são ignorados).
 */
export async function GET(_req: NextRequest) {
  return handleAutopilot(false);
}

export async function POST(_req: NextRequest) {
  return handleAutopilot(true);
}

async function handleAutopilot(applyConfirmed: boolean) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  // NU-14: cardio em janela MOVEL de 7 dias. Na semana-calendario a meta caia
  // toda segunda (o km zerava) e subia depois de correr -- oscilacao do
  // calendario, nao do atleta.
  const d7 = new Date(Date.now() - 7 * 86400000);

  // NU-06/07: a tendencia robusta e a calibracao podem alargar a janela ate 90
  // dias quando a balanca do atleta e ruidosa, entao a serie vem completa.
  const d90 = new Date(Date.now() - 90 * 86400000);
  // APEX V14 · M-19: consultas independentes disparadas em paralelo (antes eram sequenciais)
  const bodyMeasP = collectBodyMeasurements(supabase, user.id);
  const setRowsP = supabase.from('session_sets')
    .select('exercise_id, weight_kg, reps_done, completed, set_type, session:workout_sessions!inner(started_at, user_id)')
    .eq('session.user_id', user.id).gte('session.started_at', new Date(Date.now() - 60 * 86400000).toISOString());
  const pcRowsP = supabase.from('physical_conditions').select('status, active, body_region').eq('user_id', user.id).eq('active', true);
  const [{ data: profile }, { data: bio }, { data: plan }, { data: sessions7 }, { data: cardioWeek }, { data: weightLogs90 }, { data: bios2 }, { data: sessions14v }, { data: foodDays }, { data: wearable }] = await Promise.all([
    supabase
      .from('profiles')
      .select('weight_kg, height_cm, age, gender, main_goal, weekly_frequency, work_type, cardio_frequency, meals_per_day, sleep_hours, sleep_quality, stress_level, calorie_target, water_target_ml, profile_completion_pct, experience_level, target_race_date, target_race_name, athlete_sport')
      .eq('id', user.id)
      .maybeSingle(),
    supabase
      .from('bioimpedance_data')
      .select('weight_kg, body_fat_pct, lean_mass_kg, basal_metabolic_rate_kcal, measured_at')
      .eq('user_id', user.id)
      .order('measured_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('workout_plans')
      .select('created_at, days_per_week, schedule_config')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .maybeSingle(),
    applySessionTrashFilter(supabase
      .from('workout_sessions')
      .select('id, started_at'))
      .eq('user_id', user.id)
      .gte('started_at', d7.toISOString())
      .order('started_at', { ascending: false }),
    supabase
      .from('cardio_sessions')
      .select('distance_km')
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .gte('created_at', d7.toISOString()),
    supabase
      .from('body_weight_logs')
      .select('log_date, weight_kg, body_fat_pct')
      .eq('user_id', user.id)
      .gte('log_date', d90.toISOString().slice(0, 10))
      .order('log_date', { ascending: true }),
    supabase
      .from('bioimpedance_data')
      .select('body_fat_pct, measured_at')
      .eq('user_id', user.id)
      .order('measured_at', { ascending: false })
      .limit(2),
    applySessionTrashFilter(supabase
      .from('workout_sessions')
      .select('started_at, total_volume_kg'))
      .eq('user_id', user.id)
      .gte('started_at', new Date(Date.now() - 14 * 86400000).toISOString())
      .order('started_at', { ascending: true }),
    supabase
      .from('food_logs')
      // NU-09: macros por dia, para medir a aderência À META (e não só o registro)
      .select('logged_at, log_date, meal, source, confidence, calories_kcal, protein_g, carbs_g, fat_g')
      .eq('user_id', user.id)
      .gte('logged_at', new Date(Date.now() - 14 * 86400000).toISOString()),
    supabase
      .from('wearable_metrics')
      .select('recorded_at, hrv_ms, hrv_baseline_ms, resting_hr, sleep_hours, body_battery, training_readiness, recovery_time_hours')
      .eq('user_id', user.id)
      .order('recorded_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  // ── Gate Módulo 0 ───────────────────────────────────────────────────────
  const completionPct = (profile as any)?.profile_completion_pct ?? 0;
  if (completionPct < 80) {
    return Response.json({
      error: 'profile_incomplete',
      message: `Perfil ${completionPct}% completo — complete a anamnese (mínimo 80%) para o autopilot de nutrição e cardio.`,
      completionPct,
    }, { status: 412 });
  }

  // ── Contexto de treino real (Módulo 4) ──────────────────────────────────
  const cardioKmWeek = (cardioWeek ?? []).reduce((sum, c) => sum + (c.distance_km ?? 0), 0);
  const weeklyVolumeKg = (sessions14v ?? []).reduce((sum, w) => sum + (w.total_volume_kg ?? 0), 0) / 2; // 14d -> ~semanal

  // ── Peso canônico (Athlete Data Hub) — mesmo resolvedor do Athlete 360 (V9 Bloco 32) ──
  const bodyMeas = await bodyMeasP;
  // IN-05a: uma única cadeia de peso para todo o app (canonical-weight.ts).
  const canonW = canonicalWeight(bodyMeas, profile?.weight_kg ?? null, Date.now());
  const canonicalW = canonW.resolved;

  // ── Pilar 6: Nutrição autônoma ──────────────────────────────────────────
  // NU-03: a entrada é montada pela função única (`buildNutritionAutopilotInput`),
  // a mesma usada por /nutrition-coach, /generate-nutrition, /calibration e
  // /athlete-360 — antes cada rota montava a sua e o mesmo atleta via metas
  // diferentes em telas diferentes.
  // Colunas ADITIVAS (NU-05/NU-27): lidas à parte, porque um SELECT com coluna
  // inexistente derruba a consulta inteira. Antes da migração, o app segue com
  // o comportamento de hoje; depois dela, passa a usar sem mais nenhuma mudança.
  let extraProfile: { calorie_target_set_at?: string | null; dietary_pattern?: string | null; food_restrictions?: string[] | null; disliked_foods?: string[] | null } = {};
  try {
    const { data: extra } = await supabase
      .from('profiles')
      .select('calorie_target_set_at, dietary_pattern, food_restrictions, disliked_foods')
      .eq('id', user.id)
      .maybeSingle();
    if (extra) extraProfile = extra as typeof extraProfile;
  } catch { /* colunas ainda não existem */ }

  // ── Onda 5: política da meta (auto/manual/pausada) e aceite de quebra de tendência ──
  const wave5 = uxWave(5);
  const policy: TargetPolicy | null = wave5 ? await getTargetPolicy(supabase, user.id) : null;
  // E-07: o atleta confirmou a pesagem fora da curva ("Confirmar e salvar"). Fica em
  // athlete_measurements (verified_by_user=true, status='valid'); vale se for tão ou mais
  // recente que a pesagem canônica — então ela deixa de travar a meta.
  let trendBreakAccepted = false;
  if (wave5 && canonW.needsConfirmation && canonW.measuredAt) {
    try {
      const { data: acc } = await supabase.from('athlete_measurements')
        .select('measured_at, numeric_value')
        .eq('user_id', user.id).eq('metric_type', 'weight').eq('status', 'valid').eq('verified_by_user', true)
        .order('measured_at', { ascending: false }).limit(1).maybeSingle();
      if (acc?.measured_at) {
        const dt = new Date(acc.measured_at).getTime() - new Date(canonW.measuredAt).getTime();
        trendBreakAccepted = dt >= -60_000 && (canonW.kg == null || Math.abs(Number(acc.numeric_value) - canonW.kg) < 0.05);
      }
    } catch { /* tabela unificada opcional */ }
  }
  const weightUnconfirmed = canonW.needsConfirmation && !trendBreakAccepted;

  const nutritionProfile = {
    weight_kg: profile?.weight_kg ?? null,
    height_cm: profile?.height_cm ?? null,
    age: profile?.age ?? null,
    gender: profile?.gender ?? null,
    main_goal: (profile as any)?.main_goal ?? null,
    weekly_frequency: profile?.weekly_frequency ?? null,
    work_type: (profile as any)?.work_type ?? null,
    cardio_frequency: (profile as any)?.cardio_frequency ?? null,
    meals_per_day: profile?.meals_per_day ?? null,
    // NU-27: padrão alimentar e restrições (colunas aditivas — ausentes, o motor
    // segue como omnívoro sem restrição, que é o comportamento de antes).
    dietary_pattern: extraProfile.dietary_pattern ?? null,
    food_restrictions: extraProfile.food_restrictions ?? null,
    disliked_foods: extraProfile.disliked_foods ?? null,
  };
  // NU-05/06: o peso que entra na prescrição é o de TENDÊNCIA (reta robusta de
  // Theil–Sen sobre a série de pesagens), não a última pesagem. Com a última
  // pesagem, ±0,4 kg de ruído normal mexia na TMB e a meta mudava todo dia —
  // cada mudança virando um "pendente de confirmação" que o atleta aprende a
  // ignorar. Sem série suficiente, cai no peso canônico do Data Hub.
  const weighIns = (weightLogs90 ?? [])
    .filter((w: any) => w.weight_kg != null)
    .map((w: any) => ({ t: new Date(`${w.log_date}T12:00:00Z`).getTime(), kg: Number(w.weight_kg) }));
  const weightTrend = robustWeightTrend(weighIns, { nowMs: Date.now(), windowDays: 28 });

  const calculated = computeNutritionTargets(buildNutritionAutopilotInput({
    canonicalWeightKg: weightTrend.smoothedKg ?? canonicalW?.value ?? null,
    weightIsAssumed: weightTrend.smoothedKg == null && canonicalW?.source === 'profile',
    bio: bio ?? null,
    sessionsLast7: sessions7?.length ?? null,
    weeklyVolumeKg,
    cardioKm7: cardioKmWeek,
    profile: nutritionProfile,
  }));

  // Tudo daqui em diante (telas, comparação de refeições, decisão) usa a meta
  // VIGENTE. A proposta de mudança é decidida mais abaixo, depois do
  // diagnóstico — é ele que diz se há motivo para mexer no número.
  let nutrition = calculated && profile?.calorie_target != null
    ? withConfirmedTarget(calculated, profile.calorie_target, profile?.water_target_ml ?? null)
    : calculated;
  // Onda 5: proteína fixada pelo atleta (meta manual) entra no lugar da calculada; o carbo fecha a conta.
  if (nutrition && policy?.mode === 'manual' && policy.proteinG != null && policy.proteinG > 0) {
    const proteinG = Math.round(policy.proteinG);
    const carbsG = Math.max(0, Math.round((nutrition.targetKcal - proteinG * 4 - nutrition.fatG * 9) / 4));
    nutrition = { ...nutrition, proteinG, carbsG, explanation: [...nutrition.explanation, `Proteína fixada por você em ${proteinG} g; o carboidrato fecha a meta.`] };
  }
  const bioCheck = wave5 ? bioValidity(bio ?? null, weightTrend.smoothedKg ?? canonicalW?.value ?? null) : null;

  // ── Pilar 7: Cardio autônomo ────────────────────────────────────────────
  const daysSince = sessions7?.[0]
    ? Math.floor((Date.now() - new Date(sessions7[0].started_at).getTime()) / 86400000)
    : 999;
  // IN-01a: energia disponível entra na recuperação. O déficit real (meta vs
  // TDEE) e o ritmo de perda em % do peso — recuperar custa energia, e o motor
  // não tinha como saber se o atleta estava cortando 15% ou 30%.
  const energyWeightKg = weightTrend.smoothedKg ?? canonicalW?.value ?? null;
  const deficitPctOfTdee = calculated && calculated.tdeeKcal > 0
    ? Math.max(0, (calculated.tdeeKcal - (profile?.calorie_target ?? calculated.targetKcal)) / calculated.tdeeKcal)
    : null;
  const weeklyRatePctBw = weightTrend.weeklyRateKg != null && energyWeightKg
    ? Math.abs(Math.min(0, weightTrend.weeklyRateKg)) / energyWeightKg
    : null;
  const recovery = computeRecoveryState({
    energyDeficitPctOfTdee: deficitPctOfTdee,
    weeklyWeightRatePctBw: weeklyRatePctBw,
    sleepHours: (profile as any)?.sleep_hours ?? null,
    sleepQuality: (profile as any)?.sleep_quality ?? null,
    stressLevel: (profile as any)?.stress_level ?? null,
    workType: (profile as any)?.work_type ?? null,
    daysSinceLastWorkout: daysSince,
    avgRir: null,
    sessionsLast7: sessions7?.length ?? 0,
    plannedPerWeek: plan?.days_per_week ?? profile?.weekly_frequency ?? 3,
    wearable: wearable ? {
      // SF-04c: leitura velha nao vale como leitura de hoje.
      recordedAtMs: (wearable as any).recorded_at ? new Date((wearable as any).recorded_at).getTime() : null,
      hrvMs: (wearable as any).hrv_ms ?? null,
      hrvBaselineMs: (wearable as any).hrv_baseline_ms ?? null,
      restingHr: (wearable as any).resting_hr ?? null,
      sleepHoursMeasured: (wearable as any).sleep_hours ?? null,
      bodyBattery: (wearable as any).body_battery ?? null,
      trainingReadiness: (wearable as any).training_readiness ?? null,
      recoveryTimeHours: (wearable as any).recovery_time_hours ?? null,
    } : null,
  });

  const weeksOnPlan = plan?.created_at
    ? Math.max(0, Math.floor((Date.now() - new Date(plan.created_at).getTime()) / (7 * 86400000)))
    : 0;
  const cardioKm = (cardioWeek ?? []).reduce((s, c) => s + (c.distance_km ?? 0), 0);

  const cardio = computeCardioPrescription({
    mainGoal: (profile as any)?.main_goal ?? null,
    bodyFatPct: bio?.body_fat_pct ?? null,
    gender: profile?.gender ?? null,
    weeksOnPlan,
    recovery,
    cardioKmThisWeek: cardioKm,
    cardioSessionsThisWeek: cardioWeek?.length ?? 0,
    // CA-13: a mesma prioridade que o cardio-plan usa, para as duas vias não
    // prescreverem doses diferentes para a mesma pessoa na mesma tela.
    priority: STRENGTH_FIRST_GOALS.test(String((profile as any)?.main_goal ?? '')) ? 'hypertrophy_first' : 'balanced',
  });

  // ── Módulo 7 + 11: tendências, sinais e Nutrition Score ──────────────────
  // NU-06/08: tendência robusta e período REAL coberto pelas pesagens. Era
  // "última − primeira" com periodDays fixo em 30: uma pesagem fora da curva
  // (jantar salgado, retenção) virava diagnóstico, e 9 dias de dados eram
  // apresentados como 30.
  const weightTrendKg = weightTrend.trendKg;
  const weightPeriodDays = weightTrend.spanDays > 0 ? weightTrend.spanDays : 30;
  const bfTrendPct = (bios2 && bios2.length >= 2 && bios2[0].body_fat_pct != null && bios2[1].body_fat_pct != null)
    ? Math.round((bios2[0].body_fat_pct - bios2[1].body_fat_pct) * 10) / 10
    : null;
  // tendência de VOLUME: 1ª metade vs 2ª metade dos 14d (antes era chamada de "força" — V9 P1-03)
  const sv = sessions14v ?? [];
  let volumeTrendPct: number | null = null;
  if (sv.length >= 4) {
    const mid = Math.floor(sv.length / 2);
    const v1 = sv.slice(0, mid).reduce((a, b) => a + (b.total_volume_kg ?? 0), 0) / Math.max(1, mid);
    const v2 = sv.slice(mid).reduce((a, b) => a + (b.total_volume_kg ?? 0), 0) / Math.max(1, sv.length - mid);
    if (v1 > 0) volumeTrendPct = Math.round(((v2 - v1) / v1) * 1000) / 10;
  }
  // tendência de FORÇA: e1RM por exercício, 30d × 30d anteriores (séries efetivas)
  const { data: setRows } = await setRowsP;
  const strengthTrendPct = computeStrengthTrend(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ((setRows ?? []) as any[])
      .filter(r => r.completed !== false && r.exercise_id && r.session?.started_at && !['aquecimento', 'warmup', 'feeder'].includes(r.set_type))
      .map(r => ({ exerciseId: r.exercise_id, weightKg: r.weight_kg ?? null, reps: r.reps_done ?? null, performedAtMs: new Date(r.session.started_at).getTime() })),
    Date.now(),
  ).strengthTrendPct;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const foodRows = (foodDays ?? []) as any[];
  // NV3 §3: só dias COMPLETOS contam (hoje em curso e dias com menos da metade das refeições esperadas são parciais)
  const intakeDays = summarizeIntakeDays(foodRows, { today: localDayISO(), mealsPerDay: profile?.meals_per_day ?? null });
  const fullDays = completeDays(intakeDays);
  const loggedDays = fullDays.length;
  const partialDays = intakeDays.length - fullDays.length;

  const nutritionSignals = nutrition ? detectNutritionAdjustments({
    phase: nutrition.phase,
    weightTrendKg, bfTrendPct, strengthTrendPct, periodDays: weightPeriodDays,
  }) : [];
  const nutritionScore = nutrition ? computeNutritionScore({
    phase: nutrition.phase,
    weightTrendKg, bfTrendPct,
    sessionsLast7: sessions7?.length ?? null,
    plannedPerWeek: plan?.days_per_week ?? profile?.weekly_frequency ?? null,
    loggedDays, periodDays: 14,
  }) : null;

  // ── §1/§2/§15: diagnóstico ÚNICO + confiança + estado canônico ───────────
  const loggingAdherence = Math.min(1, loggedDays / 14);
  const canonicalGoal = normalizeGoal((profile as any)?.main_goal ?? (profile as any)?.goal ?? null);
  // NU-09: aderência À META. O motor de aderência por macro existia e nunca era
  // chamado — `targetAdherence` chegava sempre nulo ao diagnóstico, que então
  // culpava a meta (platô) por quem simplesmente comia acima dela.
  // dia parcial não altera targetAdherence (NV3 §3): só dias completos entram
  const intakeByDay = new Map<string, { dateISO: string; calories: number; protein: number; carbs: number; fat: number }>();
  for (const d of fullDays) intakeByDay.set(d.dateISO, { dateISO: d.dateISO, calories: d.calories, protein: d.protein, carbs: d.carbs, fat: d.fat });
  void partialDays;
  const adherence = nutrition && intakeByDay.size >= 5
    ? analyzeNutritionAdherence([...intakeByDay.values()],
      { calories: nutrition.targetKcal, protein: nutrition.proteinG, carbs: nutrition.carbsG, fat: nutrition.fatG },
      canonicalGoal, 14)
    : null;
  const targetAdherence = adherence?.targetAdherence ?? null;
  const recScore = recovery?.score ?? (recovery?.category === 'low' || recovery?.category === 'critical' ? 35 : recovery?.category === 'moderate' ? 55 : 72);
  // §16: condição física ativa reduz treino → conter agressividade do déficit.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: pcRows } = await pcRowsP;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const conditionAdj = conditionNutritionAdjustment(((pcRows ?? []) as any[]).map((c) => ({ status: c.status, active: c.active !== false, bodyRegion: c.body_region })));
  const adjustedRecScore = Math.max(0, recScore - conditionAdj.recoveryScorePenalty);
  // IN-05a: peso pela mesma resolução canônica do bloco acima (recência > fonte),
  // mapeando a fonte do resolver para o enum de confiança da nutrição.
  const dvWeightSource = ((s: string | null | undefined): 'bioimpedance' | 'profile' | 'wearable' | 'measured' | 'estimated' =>
    s === 'bioimpedance' ? 'bioimpedance'
      : (s === 'wearable' || s === 'health_connect') ? 'wearable'
        : s === 'profile' ? 'profile'
          : s == null ? 'estimated'
            : 'measured')(canonicalW?.source);
  const nutritionConfidence = computeNutritionConfidence({ fields: {
    weight: canonicalW?.value != null ? dv(canonicalW.value, dvWeightSource) : null,
    height: profile?.height_cm != null ? dv(profile.height_cm, 'profile') : dv(175, 'estimated'),
    age: profile?.age != null ? dv(profile.age, 'profile') : dv(30, 'estimated'),
    bodyFat: bio?.body_fat_pct != null ? dv(bio.body_fat_pct, 'bioimpedance') : null,
    tmb: bio?.basal_metabolic_rate_kcal != null ? dv(bio.basal_metabolic_rate_kcal, 'bioimpedance') : null,
    activity: (sessions7?.length ?? 0) > 0 ? dv(sessions7!.length, 'measured') : dv(3, 'estimated'),
  }});
  const decision = nutrition ? decideNutrition({
    goal: canonicalGoal, periodDays: weightPeriodDays,
    weightTrendKg, bodyFatTrendPct: bfTrendPct, leanMassTrendKg: null,
    strengthTrendPct, volumeTrendPct,
    cardioLoad: cardioKmWeek ?? null,
    recoveryScore: adjustedRecScore, hrvTrend: 'unknown', sleepTrend: 'unknown',
    loggingAdherence, targetAdherence,
    dataConfidence: nutritionConfidence.score / 100,
  }) : null;
  const nutritionState = nutrition ? buildNutritionState({
    phase: nutrition.phase, calorieTarget: nutrition.targetKcal, tdee: nutrition.tdeeKcal,
    proteinAdherence: adherence?.perMacro.protein.adherence ?? null, carbVsDemand: 'unknown', hydrationStatus: 'unknown',
    loggingAdherence, targetAdherence, metabolicConfidence: null, decision,
  }) : null;
  if (decision && decision.adjustmentAllowed) { await logNutritionTelemetry(supabase, user.id, 'decision', { state: decision.state, action: decision.recommendedAction, confidence: decision.confidence, dataConfidence: nutritionConfidence.score, estimated: nutritionConfidence.estimatedFields.length }); }

  // ── NU-04/NU-05: proposta de meta estável, e que fecha o ciclo ───────────
  // Antes: qualquer diferença entre o recálculo e o perfil virava proposta
  // (inclusive de 7 kcal, vindas só do ruído da balança) e, ao mesmo tempo, um
  // "platô — recalcular as metas" podia durar meses sem mudar um único kcal.
  // Agora a meta vigente é mantida por padrão; a proposta só nasce quando passa
  // a banda morta, e o diagnóstico vira um passo gradual de 100–150 kcal com o
  // piso de segurança (NU-01) como limite. Gravar continua exigindo confirmação.
  //
  // NOTA: o intervalo mínimo de 14 dias entre propostas precisa de uma data da
  // meta vigente (coluna `calorie_target_set_at` em `profiles`). Sem ela,
  // `standingSinceMs` é nulo e só a banda morta atua.
  let persisted = false;
  let pendingTargets: { calorieTarget: { from: number | null; to: number }; waterMl: { from: number | null; to: number }; reason: string } | null = null;
  const proposal = calculated ? proposeTarget({
    standingKcal: profile?.calorie_target ?? null,
    // NU-05: com a data da meta vigente, o intervalo mínimo de 14 dias passa a
    // valer de fato (antes só a banda morta segurava a oscilação).
    standingSinceMs: extraProfile.calorie_target_set_at ? new Date(extraProfile.calorie_target_set_at).getTime() : null,
    computedKcal: calculated.targetKcal,
    action: decision?.recommendedAction ?? null,
    adjustmentAllowed: decision?.adjustmentAllowed ?? false,
    predictedTdee: calculated.tdeeKcal,
    floorKcal: Math.max(calculated.tmbKcal, profile?.gender === 'female' ? 1200 : 1500),
    weightUnconfirmed,
  }) : null;
  const waterChanged = !!calculated && profile?.water_target_ml !== calculated.waterMl;
  // Onda 5: meta manual ou pausada não recebe proposta nem é sobrescrita (até "Usar meta calculada").
  const policyBlocks = !!policy && !autopilotMayPropose(policy) && profile?.calorie_target != null;
  if (calculated && proposal && (proposal.propose || waterChanged) && !policyBlocks) {
    const firstTarget = profile?.calorie_target == null;
    if (firstTarget || applyConfirmed) {
      const patch: Record<string, unknown> = { calorie_target: proposal.kcal, water_target_ml: calculated.waterMl };
      // Onda 5: ao aplicar o cálculo, a política volta a 'auto' e a origem fica registrada
      let { error } = wave5
        ? await supabase.from('profiles').update({ ...patch, calorie_target_set_at: new Date().toISOString(), nutrition_target_mode: 'auto', nutrition_target_set_by: 'autopilot', nutrition_target_note: null }).eq('id', user.id)
        : { error: { message: 'skip' } as { message: string } | null };
      if (error) ({ error } = await supabase.from('profiles').update({ ...patch, calorie_target_set_at: new Date().toISOString() }).eq('id', user.id));
      // NU-05: se a coluna ainda não existe, grava sem ela (não perde a meta).
      if (error) ({ error } = await supabase.from('profiles').update(patch).eq('id', user.id));
      persisted = !error;
    } else if (proposal.propose) {
      pendingTargets = {
        calorieTarget: { from: profile?.calorie_target ?? null, to: proposal.kcal },
        waterMl: { from: profile?.water_target_ml ?? null, to: calculated.waterMl },
        reason: proposal.reason,
      };
    }
  }

  // ── V7.2: Nutrition Intelligence (decisão esportiva) ─────────────────────
  const raceDate = (profile as any)?.target_race_date ? new Date((profile as any).target_race_date) : null;
  const upcomingRaceWeeks = raceDate && raceDate.getTime() >= Date.now() - 86400000
    ? Math.max(0, Math.ceil((raceDate.getTime() - Date.now()) / (7 * 86400000)))
    : null;
  const recCat = (recovery?.category ?? 'moderate') as RecoveryCategory;
  // Treino de hoje (a partir do schedule do plano ativo)
  const jsDay = new Date().getDay();           // 0=Dom..6=Sáb
  const ednToday = jsDay === 0 ? 7 : jsDay;     // 1=Seg..7=Dom
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sched: any = (plan as any)?.schedule_config ?? null;
  const pattern: number[] = Array.isArray(sched?.pattern) ? sched.pattern : [];
  const isRestDay = pattern.length > 0 ? !pattern.includes(ednToday) : false;
  const todayLabel: string | null = sched?.day_assignments?.[String(ednToday)] ?? null;
  const labelLc = (todayLabel ?? '').toLowerCase();
  const todayHasCardio = /cardio|corrida|run|bike|ciclismo/.test(labelLc);

  let intelligence: Record<string, unknown> | null = null;
  if (nutrition && nutritionScore) {
    const cycle = deriveAthleteCycle({
      phase: nutrition.phase, recoveryCategory: recCat,
      bodyFatPct: bio?.body_fat_pct ?? null,
      cardioKmThisWeek: cardioKmWeek, sessionsLast7: sessions7?.length ?? 0,
      upcomingRaceWeeks,
    });
    const todayDemand = computeTrainingDemand({ isRestDay, todayLabel, todayHasCardio, cardioKmToday: null, recoveryCategory: recCat });
    const recoveryAdvice = recoveryNutritionAdvice({ recoveryCategory: recCat, recoveryScore: recovery?.score ?? 60, sessionsLast7: sessions7?.length ?? 0, phase: nutrition.phase });
    const sportProfile = deriveSportProfile((profile as any)?.athlete_sport ?? null);
    const endurance = enduranceMode({ cardioKmThisWeek: cardioKmWeek, upcomingRaceWeeks, enduranceBias: sportProfile.enduranceBias });
    const trendPerWeek = weightTrend.weeklyRateKg;
    const simulations = simulateAdjustments({ phase: nutrition.phase, tdeeKcal: nutrition.tdeeKcal, weightTrendKgPerWeek: trendPerWeek });
    const moment = buildMoment({
      phaseLabel: nutrition.phaseLabel, cycleLabel: cycle.label,
      score: nutritionScore.score, scoreLabel: nutritionScore.label,
      recoveryCategory: recCat, scoreBreakdown: nutritionScore.breakdown,
      sex: profile?.gender ?? null, experience: (profile as any)?.experience_level ?? null,
    });
    intelligence = { cycle, sport: sportProfile, todayDemand, todayLabel, isRestDay, recoveryAdvice, endurance, simulations, moment, race: raceDate ? { date: (profile as any).target_race_date, name: (profile as any).target_race_name ?? null, weeks: upcomingRaceWeeks } : null, usedWearable: recovery?.usedWearable ?? false };
  }

  return Response.json({
    nutrition,
    nutritionSignals,
    nutritionScore,
    intelligence,
    nutritionTrends: { weightTrendKg, bfTrendPct, strengthTrendPct, volumeTrendPct },
    decision,
    nutritionConfidence,
    nutritionState,
    conditionAdjustment: conditionAdj,
    cardio,
    recovery,
    persisted,
    pendingTargets,
    weightSource: canonicalW?.source ?? null,
    // PR-05c: a tela precisa poder perguntar qual pesagem vale.
    weightConflict: canonW.conflict,
    weightNeedsConfirmation: weightUnconfirmed,
    weightNote: weightUnconfirmed ? canonW.note : null,
    weightMeasuredAt: canonW.measuredAt,
    weightKg: canonW.kg,
    bioUsed: !!bio && (bioCheck ? bioCheck.usable : true),
    bioMeasuredAt: bio?.measured_at ?? null,
    // Onda 5
    bioValidity: bioCheck,
    targetPolicy: policy ? { mode: policy.mode, setBy: policy.setBy, setAt: policy.setAt, note: policy.note, hasPolicyColumns: policy.hasPolicyColumns } : null,
    proposalReason: proposal?.reason ?? null,
    proposalBlockedBy: policyBlocks ? 'policy' : proposal?.blockedBy ?? null,
    calculatedTargetKcal: calculated?.targetKcal ?? null,
  });
}
