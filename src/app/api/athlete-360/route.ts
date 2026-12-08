import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCachedAthleteContext } from '@/lib/edn/athlete-context';
import { localDayISO, DEFAULT_TZ } from '@/lib/edn/local-day';
import { loadWindow } from '@/lib/sports/calendar-io';
import { computeEdn360FromState, detectWeakPoint, type MuscleVolume, type AthleteState } from '@/lib/edn/athlete-intelligence-engine';
import { computeNutritionTargets, computeNutritionScore } from '@/lib/edn/nutrition-autopilot';
import { buildNutritionAutopilotInput } from '@/lib/edn/nutrition-input';
import { computeRecoveryState } from '@/lib/edn/recovery-engine';
import { recommendSessionAdaptation } from '@/lib/edn/adaptive-session-engine';
import { buildAthleteStateV2 } from '@/lib/athlete-os/athlete-state-2';
import { computeAlerts } from '@/lib/edn/alert-severity';
import { detectRecurringDiscomfort } from '@/lib/edn/physical-condition-engine';
import { computeCardioLoad, computeCardioScore } from '@/lib/cardio/endurance-engine';
import { loadMultisportColumns } from '@/lib/sports/persist';
import { weeklyLoadFromRows } from '@/lib/sports/activity-load';
import { buildCoachAlerts } from '@/lib/edn/coach-alert-engine';
import { orchestrate, type AOSFacts } from '@/lib/athlete-os';
import { buildNotifications } from '@/lib/athlete-os/notifications';
import { mergeAthleteState } from '@/lib/athlete-os/athlete-state';
import { persistStateSnapshot } from '@/lib/athlete-os/telemetry';
import { deriveAosFacts } from '@/lib/edn/aos-facts-engine';
import { computeDataHealth } from '@/lib/edn/data-health-engine';
import { computeNextBestAction } from '@/lib/edn/next-best-action-engine';
import { resolveMeasurement } from '@/lib/athlete-data';
import { collectBodyMeasurements } from '@/lib/athlete-data/athlete-measurements-repo';
import { canonicalWeight as canonicalWeightOf } from '@/lib/athlete-data/canonical-weight';
import { collectAllMetrics } from '@/lib/athlete-data/athlete-metrics-collector';
import { resolveMetrics } from '@/lib/athlete-data/data-resolution-engine';
import { buildCurrentAthleteSnapshot } from '@/lib/athlete-data/current-athlete-snapshot';
import { computeDataQuality } from '@/lib/athlete-data/data-quality-engine';
import { detectMesocyclePhase } from '@/lib/edn/training-periodization-engine';
import { canonicalGoal } from '@/lib/edn/goal';
import { analyzeWeeklyNutritionBalance } from '@/lib/edn/nutrition-adherence-engine';
import { normalizeGoal } from '@/lib/edn/nutrition-goal-map';
import { reconcileGoals } from '@/lib/edn/goal-combination';
import { isSevereCondition } from '@/lib/edn/condition-mapping';
import { isEffectiveSetType } from '@/lib/edn/set-types';
import { computeStrengthTrend } from '@/lib/edn/strength-trend';
import { applySessionTrashFilter } from '@/lib/workouts/session-trash';

export const runtime = 'nodejs';
export const maxDuration = 15;

/**
 * GET /api/athlete-360 — Central do Atleta (determinístico).
 * EDN 360 com scores FRESCOS dos motores (nutrição, cardio, recuperação) +
 * principal limitador + próxima ação + Weak Point Engine.
 */
// Núcleo compartilhado. persist=false → READ ONLY (GET, §22). persist=true →
// grava o snapshot diário longitudinal (POST, disparado por eventos/ações).
async function computeAthlete360(persist: boolean) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const now = Date.now();
  const d60 = new Date(now - 60 * 86400000);

  const ctx = await getCachedAthleteContext(user.id);
  const s = ctx.scores;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [pr, bioR, wlR, sess14R, foodR, cardio28R, wmR, setsR] = await Promise.all([
    supabase.from('profiles').select('name, weight_kg, height_cm, age, gender, main_goal, aesthetic_goal, athlete_sport, experience_level, target_weight_kg, target_race_date, weekly_frequency, work_type, cardio_frequency, meals_per_day, sleep_hours, sleep_quality, stress_level, profile_completion_pct').eq('id', user.id).maybeSingle(), // completude: faltava → "Anamnese 0%"
    supabase.from('bioimpedance_data').select('weight_kg, body_fat_pct, lean_mass_kg, basal_metabolic_rate_kcal, measured_at').eq('user_id', user.id).order('measured_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('body_weight_logs').select('log_date, weight_kg, body_fat_pct').eq('user_id', user.id).gte('log_date', new Date(now - 30 * 86400000).toISOString().slice(0, 10)).order('log_date', { ascending: true }),
    applySessionTrashFilter(supabase.from('workout_sessions').select('started_at, total_volume_kg')).eq('user_id', user.id).gte('started_at', new Date(now - 14 * 86400000).toISOString()),
    supabase.from('food_logs').select('logged_at, log_date').eq('user_id', user.id).gte('logged_at', new Date(now - 14 * 86400000).toISOString()),
    // 90 dias: a carga crônica (km90) precisa da janela inteira (V9 P1-03)
    supabase.from('cardio_sessions').select('id, distance_km, duration_min, avg_hr, avg_heart_rate, perceived_effort, type, created_at, performed_at').eq('user_id', user.id).is('deleted_at', null).gte('created_at', new Date(now - 90 * 86400000).toISOString()),
    supabase.from('wearable_metrics').select('recorded_at, hrv_ms, hrv_baseline_ms, resting_hr, sleep_hours, body_battery, training_readiness, recovery_time_hours').eq('user_id', user.id).order('recorded_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('session_sets').select('exercise_id, weight_kg, reps_done, completed, set_type, session:workout_sessions!inner(started_at, user_id), exercise:exercises(muscle_group)').eq('session.user_id', user.id).gte('session.started_at', d60.toISOString()),
  ]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const profile: any = pr.data; const bio: any = bioR.data; const wm: any = wmR.data;
  const wl = wlR.data ?? []; const sess14 = sess14R.data ?? []; const food = foodR.data ?? [];
  const cardio28 = cardio28R.data ?? [];
  // Fase 2 (12 §2.4): estímulo cardiovascular de QUALQUER modalidade (au) + ACWR interno — boxe não vira km
  let stimulus: { cardiovascularAu7: number; internalAu7: number; acwrInternal: number | null; byFamily: Record<string, number>; counted: number } | null = null;
  try {
    const ms = await loadMultisportColumns(supabase, user.id, new Date(now - 90 * 86400000).toISOString());
    const msById: Record<string, any> = {}; for (const r of ms.rows) msById[r.id] = r;
    const w = weeklyLoadFromRows(cardio28 as any[], msById, new Date(now).toISOString());
    stimulus = { cardiovascularAu7: w.byDim.cardiovascular, internalAu7: w.internalAu, acwrInternal: w.acwr.internal, byFamily: w.byFamily, counted: w.counted };
  } catch { stimulus = null; }

  // ── Peso canônico (Athlete Data Hub, §11/§30) ─────────────────────────────
  // Coleta unificada: tabelas legadas + athlete_measurements → resolver.
  const bodyMeas = await collectBodyMeasurements(supabase, user.id);
  // CurrentAthleteSnapshot (Fase 4) — contrato canônico consumido também aqui.
  let currentSnapshot: ReturnType<typeof buildCurrentAthleteSnapshot> | null = null;
  let dataQuality: ReturnType<typeof computeDataQuality> | null = null;
  try {
    const allMetrics = await collectAllMetrics(supabase, user.id, new Date(now).toISOString());
    if (profile?.weight_kg != null) allMetrics.push({ metric: 'weight', value: profile.weight_kg, source: 'profile', measuredAt: null });
    const resolved = resolveMetrics(allMetrics, now);
    currentSnapshot = buildCurrentAthleteSnapshot({
      metrics: resolved,
      identity: { name: profile?.name ?? null, sex: profile?.gender ?? null, age: profile?.age ?? null, experience: (profile as any)?.experience_level ?? null },
      goalKey: profile?.main_goal ?? (profile as any)?.goal ?? null,
      nowISO: new Date(now).toISOString(),
    });
    dataQuality = computeDataQuality(resolved);
  } catch { /* aditivo/best-effort */ }
  // IN-05a: a cadeia do peso é uma só, em canonical-weight.ts.
  const canonW = canonicalWeightOf(bodyMeas, profile?.weight_kg ?? null, now);
  const canonicalWeight = canonW.resolved;
  const rBodyFat = resolveMeasurement('bodyFat', bodyMeas, now);
  const rLean = resolveMeasurement('leanMass', bodyMeas, now);
  const rRhr = resolveMeasurement('restingHeartRate', bodyMeas, now);
  const bodyBlock = {
    currentWeightKg: canonicalWeight?.value ?? null,
    bodyFatPct: rBodyFat?.value ?? null,
    leanMassKg: rLean?.value ?? null,
    muscleMassKg: null as number | null,
    restingHeartRate: rRhr?.value ?? null,
    latestMeasurementAt: canonicalWeight?.measuredAt ?? rBodyFat?.measuredAt ?? null,
    confidence: (canonicalWeight?.confidence ?? 'unknown') as 'high' | 'medium' | 'low' | 'unknown',
    weightSource: canonicalWeight?.source ?? null,
    weightAgeDays: canonicalWeight?.ageDays ?? null,
  };

  // ── Nutrição fresca ───────────────────────────────────────────────────────
  // NU-03: entrada montada pela função única, igual às outras quatro rotas.
  const targets = computeNutritionTargets(buildNutritionAutopilotInput({
    canonicalWeightKg: canonicalWeight?.value ?? null,
    weightIsAssumed: canonicalWeight?.source === 'profile',
    bio: bio ?? null,
    sessionsLast7: sess14.filter((w: any) => new Date(w.started_at).getTime() >= now - 7 * 86400000).length,
    weeklyVolumeKg: sess14.reduce((a: number, w: any) => a + (w.total_volume_kg ?? 0), 0) / 2,
    cardioKm7: cardio28.filter((c: any) => new Date(c.created_at).getTime() >= now - 7 * 86400000).reduce((a: number, c: any) => a + (c.distance_km ?? 0), 0),
    profile: { weight_kg: profile?.weight_kg ?? null, height_cm: profile?.height_cm ?? null, age: profile?.age ?? null, gender: profile?.gender ?? null, main_goal: profile?.main_goal ?? null, weekly_frequency: profile?.weekly_frequency ?? null, work_type: profile?.work_type ?? null, cardio_frequency: profile?.cardio_frequency ?? null, meals_per_day: profile?.meals_per_day ?? null },
  }));
  const weightTrendKg = wl.length >= 2 ? Math.round((wl[wl.length - 1].weight_kg - wl[0].weight_kg) * 10) / 10 : null;
  const loggedDays = new Set(food.map((r: any) => String(r.log_date ?? r.logged_at ?? '').slice(0, 10))).size; // dia LOCAL (log_date), não UTC
  const nutritionScore = targets ? computeNutritionScore({
    phase: targets.phase, weightTrendKg, bfTrendPct: null,
    sessionsLast7: sess14.filter((w: any) => new Date(w.started_at).getTime() >= now - 7 * 86400000).length,
    plannedPerWeek: profile?.weekly_frequency ?? null, loggedDays, periodDays: 14,
  }).score : s.nutrition;

  // ── Recuperação fresca (wearable) ─────────────────────────────────────────
  // IN-01a: o déficit real (meta vigente vs TDEE) e o ritmo de perda entram na
  // conta da recuperação — o que falta de energia não aparece no sono.
  const deficitPctOfTdee = targets && targets.tdeeKcal > 0
    ? Math.max(0, (targets.tdeeKcal - (profile?.calorie_target ?? targets.targetKcal)) / targets.tdeeKcal)
    : null;
  const weeklyRatePctBw = weightTrendKg != null && canonicalWeight?.value
    ? Math.abs(Math.min(0, weightTrendKg)) / (30 / 7) / canonicalWeight.value
    : null;
  const recovery = computeRecoveryState({
    energyDeficitPctOfTdee: deficitPctOfTdee,
    weeklyWeightRatePctBw: weeklyRatePctBw,
    sleepHours: profile?.sleep_hours ?? null, sleepQuality: profile?.sleep_quality ?? null,
    stressLevel: profile?.stress_level ?? null, workType: profile?.work_type ?? null,
    // IN-04d: isto era `daysSinceLastWorkout: 1` FIXO no código. O painel dizia
    // "recuperação boa, 79/100" para o mesmo atleta que a tela de pré-treino
    // mostrava com 52/100 e "baixa" — porque o painel fingia que ele sempre
    // havia treinado ontem. Agora vem do último treino de verdade.
    daysSinceLastWorkout: (() => {
      const last = sess14.map((w: any) => new Date(w.started_at).getTime()).filter((t: number) => Number.isFinite(t)).sort((a: number, b: number) => b - a)[0];
      return last != null ? Math.floor((now - last) / 86400000) : 999;
    })(),
    avgRir: null,
    sessionsLast7: sess14.filter((w: any) => new Date(w.started_at).getTime() >= now - 7 * 86400000).length,
    plannedPerWeek: profile?.weekly_frequency ?? 3,
    // Fase 2 (13): carga interna de todas as atividades entra na recuperação sistêmica (sem km)
    acwrInternal: stimulus?.acwrInternal ?? null,
    externalLoad7dAu: stimulus?.internalAu7 ?? null,
    // SF-04c: idade da leitura entra na conta — acima de 48 h o motor ignora.
    wearable: wm ? { recordedAtMs: (wm as any).recorded_at ? new Date((wm as any).recorded_at).getTime() : null, hrvMs: wm.hrv_ms ?? null, hrvBaselineMs: wm.hrv_baseline_ms ?? null, restingHr: wm.resting_hr ?? null, sleepHoursMeasured: wm.sleep_hours ?? null, bodyBattery: wm.body_battery ?? null, trainingReadiness: wm.training_readiness ?? null, recoveryTimeHours: wm.recovery_time_hours ?? null } : null,
  });

  // ── Cardio fresco ─────────────────────────────────────────────────────────
  const kmIn = (d: number) => cardio28.filter((c: any) => new Date(c.performed_at || c.created_at).getTime() >= now - d * 86400000).reduce((a: number, c: any) => a + (c.distance_km ?? 0), 0);
  const load = computeCardioLoad({ km7: kmIn(7), km28: kmIn(28), km90: kmIn(90), sessions7: cardio28.filter((c: any) => new Date(c.performed_at || c.created_at).getTime() >= now - 7 * 86400000).length });
  const cardioScore = computeCardioScore({ cardioSessions7: cardio28.filter((c: any) => new Date(c.performed_at || c.created_at).getTime() >= now - 7 * 86400000).length, loadRisk: load.risk });


  // ── Estado consolidado do atleta (motor central) ─────────────────────────
  const sessions7 = sess14.filter((w: any) => new Date(w.started_at).getTime() >= now - 7 * 86400000).length;
  const athleteState: AthleteState = {
    profile: { sex: profile?.gender ?? null, age: profile?.age ?? null, heightCm: profile?.height_cm ?? null, experience: (profile as any)?.experience_level ?? null, mainGoal: profile?.main_goal ?? null, aestheticGoal: (profile as any)?.aesthetic_goal ?? null, sport: (profile as any)?.athlete_sport ?? null },
    bodyComposition: { weightKg: canonicalWeight?.value ?? bio?.weight_kg ?? profile?.weight_kg ?? null, bodyFatPct: rBodyFat?.value ?? bio?.body_fat_pct ?? null, leanMassKg: rLean?.value ?? bio?.lean_mass_kg ?? null, tmbKcal: targets?.tmbKcal ?? null },
    trainingState: { score: Math.round((s.consistency + s.progression) / 2), sessionsLast7: sessions7, weeklyVolumeKg: Math.round(sess14.reduce((a: number, w: any) => a + (w.total_volume_kg ?? 0), 0) / 2), consistency: s.consistency, progression: s.progression },
    cardioState: { score: cardioScore, km7: Math.round(kmIn(7) * 10) / 10, km28: Math.round(kmIn(28) * 10) / 10, loadRisk: load.risk, ...(stimulus ? { stimulus } : {}) } as any,
    nutritionState: { score: nutritionScore, phase: targets?.phaseLabel ?? null, targetKcal: targets?.targetKcal ?? null, adherencePct: Math.round(Math.min(100, (loggedDays / 14) * 100)) },
    recoveryState: { score: recovery?.score ?? s.recovery, category: (recovery?.category ?? 'moderate'), usedWearable: recovery?.usedWearable ?? false },
    wearableState: wm ? { hrvMs: wm.hrv_ms ?? null, sleepHours: wm.sleep_hours ?? null, restingHr: wm.resting_hr ?? null, bodyBattery: wm.body_battery ?? null, trainingReadiness: wm.training_readiness ?? null } : null,
    goalState: { mainGoal: profile?.main_goal ?? null, targetRaceDate: null, weeksToRace: null },
  };
  // ── Condições físicas / desconforto (segurança física no topo da hierarquia) ─
  let pcRows: any[] = []; let dlRows: any[] = [];
  try {
    const [{ data: pcd }, { data: dld }] = await Promise.all([
      supabase.from('physical_conditions').select('id, body_region, side, status, restricted_movements, user_confirmed').eq('user_id', user.id).eq('active', true),
      supabase.from('workout_discomfort_logs').select('body_region, severity, created_at').eq('user_id', user.id).gte('created_at', new Date(now - 60 * 86400000).toISOString()),
    ]);
    pcRows = (pcd ?? []) as any[]; dlRows = (dld ?? []) as any[];
  } catch { /* tabelas podem faltar */ }
  const conditionSnaps = pcRows.map((c) => ({ id: c.id, region: c.body_region, side: c.side, status: c.status, restricted: c.restricted_movements ?? [], confirmed: c.user_confirmed === true }));
  const discomfortSignals = detectRecurringDiscomfort(dlRows.map((x) => ({ bodyRegion: x.body_region, severity: x.severity, createdAt: x.created_at })));
  const physicalRestricted = conditionSnaps.some((c) => c.confirmed && (c.status === 'recovering' || c.status === 'rehab' || (c.restricted?.length ?? 0) > 0));
  const recurringDiscomfort = discomfortSignals.some((d) => d.recommend);
  const restrictedRegions = Array.from(new Set(conditionSnaps.filter((c) => c.confirmed).map((c) => c.region)));
  // SF-02g: a segurança é TETO do EDN 360, não um pilar com nota. Com exercícios
  // restritos por condição ativa, o score não pode anunciar 85/100 e culpar a
  // recuperação — quem limita o treino é a condição.
  const safetyForScore: 'none' | 'watch' | 'restricted' | 'block' =
    physicalRestricted || recurringDiscomfort ? 'block'
      : conditionSnaps.some((c) => c.confirmed) ? 'restricted'
        : 'none';
  const edn360 = computeEdn360FromState(athleteState, safetyForScore);

  // ── Weak Point ────────────────────────────────────────────────────────────
  const acc: Record<string, { recent: number; prior: number; days: Set<string> }> = {};
  for (const row of (setsR.data ?? []) as any[]) {
    if (row.completed === false) continue;
    // TR-35: só séries efetivas — aquecimento não define ponto fraco.
    if (!isEffectiveSetType(row.set_type)) continue;
    const mg = row.exercise?.muscle_group; const startedAt = row.session?.started_at;
    if (!mg || !startedAt) continue;
    const vol = (row.weight_kg ?? 0) * (row.reps_done ?? 0);
    const recent = new Date(startedAt).getTime() >= now - 30 * 86400000;
    if (!acc[mg]) acc[mg] = { recent: 0, prior: 0, days: new Set() };
    if (recent) { acc[mg].recent += vol; acc[mg].days.add(startedAt.slice(0, 10)); } else acc[mg].prior += vol;
  }
  const muscles: MuscleVolume[] = Object.entries(acc).map(([muscle, v]) => ({ muscle, recentVolume: Math.round(v.recent), priorVolume: Math.round(v.prior), sessions: v.days.size }));
  const weakPoint = detectWeakPoint(muscles);

  // ── Alertas proativos do Coach ────────────────────────────────────────────
  const svOrdered = [...sess14].sort((a: any, b: any) => new Date(a.started_at).getTime() - new Date(b.started_at).getTime());
  // Tendência de VOLUME (total_volume_kg por sessão, 1ª metade × 2ª metade de 14 dias).
  // Força não é medida aqui: volume ≠ força (V9 P1-03) → strengthTrendPct fica desconhecido.
  let volumeTrendPct: number | null = null;
  // Força real: e1RM por exercício, 30d recentes × 30d anteriores (só séries efetivas concluídas).
  const strengthTrendPct = computeStrengthTrend(
    ((setsR.data ?? []) as any[])
      .filter(r => r.completed !== false && r.exercise_id && r.session?.started_at && !['aquecimento', 'warmup', 'feeder'].includes(r.set_type))
      .map(r => ({ exerciseId: r.exercise_id, weightKg: r.weight_kg ?? null, reps: r.reps_done ?? null, performedAtMs: new Date(r.session.started_at).getTime() })),
    now,
  ).strengthTrendPct;
  if (svOrdered.length >= 4) {
    const mid = Math.floor(svOrdered.length / 2);
    const v1 = svOrdered.slice(0, mid).reduce((a: number, b: any) => a + (b.total_volume_kg ?? 0), 0) / Math.max(1, mid);
    const v2 = svOrdered.slice(mid).reduce((a: number, b: any) => a + (b.total_volume_kg ?? 0), 0) / Math.max(1, svOrdered.length - mid);
    if (v1 > 0) volumeTrendPct = Math.round(((v2 - v1) / v1) * 100);
  }
  const hrvDropPct = wm && wm.hrv_ms && wm.hrv_baseline_ms ? Math.round(((wm.hrv_ms - wm.hrv_baseline_ms) / wm.hrv_baseline_ms) * 100) : null;
  const goalIsCut = ['fat_loss', 'definition'].includes(canonicalGoal(profile?.main_goal));
  const alerts = buildCoachAlerts({
    recoveryCategory: (recovery?.category ?? 'moderate') as any,
    hrvDropPct,
    nutritionScore,
    adherencePct: Math.round(Math.min(100, (loggedDays / 14) * 100)),
    weightTrendKg, goalIsCut, strengthTrendPct, volumeTrendPct,
    cardioLoadRisk: load.risk,
    periodDays: 30,
    // IN-01g: os sinais de carga total, para o alerta integrado existir.
    sessionsLast7: sess14.filter((w: any) => new Date(w.started_at).getTime() >= now - 7 * 86400000).length,
    plannedPerWeek: profile?.weekly_frequency ?? null,
    cardioAcwr: load.acwr ?? null,
    sleepHours: wm?.sleep_hours ?? null,
    recoveryScore: recovery?.score ?? null,
    deficitPctOfTdee,
    weeklyRatePctBw,
  });

  let nutritionToday: { kcal: number; protein: number; carbs: number; fat: number } | null = null;
  try {
    const today = localDayISO(new Date(now)); // mesmo "hoje" que o cliente grava em log_date
    const { data: fl } = await supabase.from('food_logs').select('calories_kcal, protein_g, carbs_g, fat_g').eq('user_id', user.id).eq('log_date', today);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = (fl ?? []) as any[];
    if (rows.length) nutritionToday = {
      kcal: Math.round(rows.reduce((a, r) => a + (r.calories_kcal ?? 0), 0)),
      protein: Math.round(rows.reduce((a, r) => a + (r.protein_g ?? 0), 0)),
      carbs: Math.round(rows.reduce((a, r) => a + (r.carbs_g ?? 0), 0)),
      fat: Math.round(rows.reduce((a, r) => a + (r.fat_g ?? 0), 0)),
    };
  } catch { /* food_logs pode faltar */ }
  // ── NU-09: saldo SEMANAL de nutrição (aderência por semana + macro fraco recorrente) ──
  let nutritionWeekly: ReturnType<typeof analyzeWeeklyNutritionBalance> | null = null;
  try {
    if (targets) {
      const since = new Date(now - 28 * 86400000).toISOString().slice(0, 10);
      const { data: fw } = await supabase.from('food_logs')
        .select('log_date, calories_kcal, protein_g, carbs_g, fat_g')
        .eq('user_id', user.id).gte('log_date', since);
      // soma por dia → DailyIntake
      const perDay = new Map<string, { calories: number; protein: number; carbs: number; fat: number }>();
      for (const r of ((fw ?? []) as any[])) {
        const k = String(r.log_date).slice(0, 10);
        const acc = perDay.get(k) ?? { calories: 0, protein: 0, carbs: 0, fat: 0 };
        acc.calories += r.calories_kcal ?? 0; acc.protein += r.protein_g ?? 0; acc.carbs += r.carbs_g ?? 0; acc.fat += r.fat_g ?? 0;
        perDay.set(k, acc);
      }
      const intake = [...perDay.entries()].map(([dateISO, v]) => ({ dateISO, calories: Math.round(v.calories), protein: Math.round(v.protein), carbs: Math.round(v.carbs), fat: Math.round(v.fat) }));
      if (intake.length) {
        nutritionWeekly = analyzeWeeklyNutritionBalance(
          intake,
          { calories: targets.targetKcal, protein: targets.proteinG, carbs: targets.carbsG, fat: targets.fatG },
          normalizeGoal(profile?.main_goal ?? null),
          4,
        );
      }
    }
  } catch { /* best-effort */ }

  // ── Fatos REAIS para o AOS (substitui hardcoded) ──
  let planCreatedAtISO: string | null = null;
  try {
    const { data: ap } = await supabase.from('workout_plans').select('created_at').eq('user_id', user.id).eq('is_active', true).order('created_at', { ascending: false }).limit(1).maybeSingle();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    planCreatedAtISO = (ap as any)?.created_at ?? null;
  } catch { /* opcional */ }
  // SF-02f: a severidade saiu do regex sobre o STATUS (que nunca casava 'rehab',
  // o valor que o formulário salva) para a regra compartilhada do domínio.
  const severeConditions = conditionSnaps.filter((c) => isSevereCondition({ status: c.status, confirmed: c.confirmed })).length;
  const realFacts = deriveAosFacts({
    activePhysicalConditions: conditionSnaps.filter((c) => c.confirmed).length,
    severePhysicalConditions: severeConditions,
    recurringDiscomfort,
    recoveryCategory: (recovery?.category ?? 'moderate') as any,
    deloadSignalActive: false,
    planCreatedAtISO,
    declaredExperience: (profile as any)?.experience_level ?? null,
    advancedPerformanceSignals: (strengthTrendPct ?? 0) >= 3 ? 5 : 0,
    nowMs: now,
  });

  // ── Athlete Operating System: decisão única coordenada ────────────────────
  const perWeekGain = weightTrendKg != null ? weightTrendKg / (30 / 7) : null;
  const aosFacts: AOSFacts = {
    recoveryCategory: (recovery?.category ?? 'moderate') as any,
    recoveryScore: recovery?.score ?? null,
    hrvDropPct,
    sleepHours: wm?.sleep_hours ?? null,
    injuryRisk: realFacts.injuryRisk === 'moderate' ? 'high' : realFacts.injuryRisk,
    physicalRestricted,
    recurringDiscomfort,
    restrictedRegions,
    overreaching: (strengthTrendPct != null && strengthTrendPct < -10) && load.risk === 'alto',
    plateau: goalIsCut && weightTrendKg != null && Math.abs(weightTrendKg) < 0.3,
    inDeload: realFacts.inDeload,
    cardioLoadRisk: load.risk,
    strengthTrendPct,
    weightTrendKg,
    goalIsCut,
    nutritionScore,
    adherencePct: Math.round(Math.min(100, (loggedDays / 14) * 100)),
    weakPointMuscle: weakPoint.weakest?.muscle ?? null,
    prReady: (strengthTrendPct != null && strengthTrendPct >= 3) && (recovery?.category === 'good' || recovery?.category === 'excellent') && !(perWeekGain != null && false),
  };
  const aos = orchestrate(aosFacts);
  const notifications = buildNotifications(aos);

  // ── Adaptação da sessão de hoje (V8): cruza recuperação + ACWR + performance ─
  const km7v = kmIn(7); const km28v = kmIn(28); const chronicWeekly = km28v / 4;
  const cardioAcwr = chronicWeekly > 0 ? Math.round((km7v / chronicWeekly) * 100) / 100 : null;
  const session = recommendSessionAdaptation({
    recoveryScore: recovery?.score ?? s.recovery,
    recoveryCategory: (recovery?.category ?? 'moderate') as any,
    cardioAcwr,
    recentPerformanceDeltaPct: strengthTrendPct,
    todayIsHeavyCompound: false,
    primaryMuscleToday: null,
    daysSinceLastWorkout: sessions7 > 0 ? 1 : 3,
  });

  // ── AthleteState canônico (Bloco 2) — fonte única versionada ──────────────
  const meso = detectMesocyclePhase({ weeksOnPlan: realFacts.weeksOnPlan, recentVolumeTrendPct: volumeTrendPct, recoveryCategory: (recovery?.category ?? 'moderate') as any, hadPrRecently: (strengthTrendPct ?? 0) >= 3 });
  const state = mergeAthleteState({
    profile: { name: profile?.name ?? null, sex: profile?.gender ?? null, age: profile?.age ?? null, heightCm: profile?.height_cm ?? null, experience: (profile as any)?.experience_level ?? null, sport: (profile as any)?.athlete_sport ?? null },
    goal: { main: profile?.main_goal ?? null, aesthetic: (profile as any)?.aesthetic_goal ?? null, targetWeightKg: (profile as any)?.target_weight_kg ?? null, targetRaceDate: (profile as any)?.target_race_date ?? null },
    bodyComposition: { weightKg: athleteState.bodyComposition.weightKg, bodyFatPct: athleteState.bodyComposition.bodyFatPct, leanKg: athleteState.bodyComposition.leanMassKg, tmbKcal: athleteState.bodyComposition.tmbKcal },
    training: athleteState.trainingState,
    nutrition: athleteState.nutritionState,
    cardio: athleteState.cardioState,
    recovery: athleteState.recoveryState,
    wearable: wm ? { hrvMs: wm.hrv_ms ?? null, hrvBaselineMs: wm.hrv_baseline_ms ?? null, sleepHours: wm.sleep_hours ?? null, restingHr: wm.resting_hr ?? null, bodyBattery: wm.body_battery ?? null, trainingReadiness: wm.training_readiness ?? null } : null,
    edn360: { training: edn360.scores.training, nutrition: edn360.scores.nutrition, cardio: edn360.scores.cardio, recovery: edn360.scores.recovery, overall: edn360.overall },
    weakPoints: weakPoint.weakest ? [weakPoint.weakest.muscle] : [],
    injuryRisk: aosFacts.injuryRisk,
    plateauRisk: aosFacts.plateau,
    mesocycle: meso.label,
    nextBestAction: aos.nextBestAction,
    // PR-08i: a versão do estado muda quando a segurança muda.
    safetyConditions: conditionSnaps.filter((c) => c.confirmed).map((c) => ({ region: c.region ?? null, side: c.side ?? null, status: c.status ?? null, restricted: (c.restricted ?? []) as string[] })),
    safetyLevel: safetyForScore,
  });

  if (persist) await persistStateSnapshot(supabase, user.id, state);
  // ── AthleteState 2.0 (fonte única) ────────────────────────────────────────
  let stateV2 = null;
  try {
    const discomforts = discomfortSignals.map((d) => ({ region: d.region, count: d.count, recommend: d.recommend }));
    stateV2 = buildAthleteStateV2(state, {
      conditions: conditionSnaps, discomforts,
      sleep: { hours: wm?.sleep_hours ?? null, quality: profile?.sleep_quality ?? null },
      calendar: { plannedThisWeek: profile?.weekly_frequency ?? 0, doneThisWeek: sessions7, nextWorkoutLabel: null },
      race: { date: (profile as any)?.target_race_date ?? null, weeksAway: null, name: null },
      adherence: { training: state.training?.consistency ?? null, nutrition: nutritionScore, overall: edn360.overall },
      strengths: weakPoint.strongest ? [weakPoint.strongest.muscle] : [],
      trends: { strengthPct: strengthTrendPct, volumePct: volumeTrendPct, weightKgPerWeek: perWeekGain, cardioAcwr },
      nutritionToday,
      body: bodyBlock,
      // NV3 · Onda 6: qualidade do dado e aderência ao registro (≠ aderência à meta, que é adherence.nutrition)
      dataQuality: { nutrition: ctx.nutrition?.dataQuality ?? null },
      loggingAdherence: { nutritionDaysPct: Math.round(Math.min(100, (loggedDays / 14) * 100)), nutritionCompleteDays: ctx.nutrition?.dataQuality?.completeDays ?? null, periodDays: 14 },
    });
  } catch { /* fonte única best-effort */ }

  const alertsUnified = computeAlerts({
    safetyLevel: (stateV2?.safetyLevel ?? 'none') as any,
    recoveryCategory: (recovery?.category ?? 'moderate') as any,
    cardioLoadRisk: load.risk,
    nutritionAdherencePct: nutritionScore,
    strengthTrendPct,
  });
  // ── Data Health Score ──
  const lastWorkoutAgeDays = sess14 && sess14.length ? Math.floor((now - new Date(sess14[sess14.length - 1].started_at ?? sess14[0].started_at).getTime()) / 86400000) : null;
  const weightAgeDays = weightTrendKg != null && wl && wl.length ? Math.floor((now - new Date((wl[wl.length - 1] as any).log_date ?? now).getTime()) / 86400000) : null;
  const bioAgeDays = bio?.measured_at ? Math.floor((now - new Date(bio.measured_at).getTime()) / 86400000) : null;
  const dataHealth = computeDataHealth({
    profileCompletionPct: (profile as any)?.profile_completion_pct ?? null,
    weightAgeDays, bioAgeDays, lastWorkoutAgeDays,
    nutritionLoggedDays14: loggedDays,
    wearableConnected: !!wm,
  });

  // ── Next Best Action priorizado (17-COACH-UX §DCo: horário e dia no fuso do atleta, não em UTC) ──
  const tz = DEFAULT_TZ; // perfil ainda não guarda fuso; o app é BR-first (America/Sao_Paulo)
  const nowDate = new Date(now);
  const todayLocal = localDayISO(nowDate, tz);
  const localHour = Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(nowDate));
  const proteinTarget = targets ? targets.proteinG : null;
  // Proteína só vira "ação" depois das 14h locais: de manhã o dia ainda não teve chance de bater a meta.
  const proteinBelowTarget = localHour >= 14 && !!(proteinTarget && nutritionToday && nutritionToday.protein < proteinTarget * 0.85);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const trainedTodayFlag = sess14.some((x: any) => x?.started_at && localDayISO(new Date(x.started_at), tz) === todayLocal);
  // Cardio planejado para hoje: lê o calendário real (planned_activities + séries + plano), não um `false` fixo.
  let cardioPlannedToday = false;
  try {
    const win = await loadWindow(supabase, user.id, todayLocal, todayLocal, { tz, nowIso: nowDate.toISOString() });
    cardioPlannedToday = win.activities.some(a => a.day === todayLocal && a.family !== 'strength' && (a.status === 'planned' || a.status === 'in_progress'));
  } catch { /* calendário indisponível: não inventa cardio */ }
  const nextBestAction = computeNextBestAction({
    injuryRisk: realFacts.injuryRisk,
    recoveryScore: recovery?.score ?? null,
    proteinBelowTarget,
    trainedToday: trainedTodayFlag,
    hasWorkoutToday: !!session && !aosFacts.plateau ? true : !!session,
    cardioPlannedToday,
    weightStaleDays: weightAgeDays,
    acwrHigh: load.risk === 'alto',
    plateau: aosFacts.plateau,
  });

  // ── Snapshot diário longitudinal (apenas em POST; GET é read-only, §22) ──
  if (persist) try {
    await supabase.from('athlete_daily_snapshots').upsert({
      user_id: user.id, as_of_date: new Date().toISOString().slice(0, 10),
      weight_kg: (canonicalWeight?.value ?? bio?.weight_kg ?? profile?.weight_kg ?? null),
      edn_score: Math.round((edn360 as any)?.overall ?? s.overall ?? 0),
      recovery_score: recovery?.score ?? null,
      training_score: Math.round(((s.consistency ?? 0) + (s.progression ?? 0)) / 2),
      nutrition_score: nutritionScore ?? null,
      cardio_score: null,
      data_health_score: dataHealth.score,
    }, { onConflict: 'user_id,as_of_date' });
  } catch { /* aditivo */ }

  // AthleteState único: stateV2 é o superset canônico (estende o AthleteState base
  // e carrega body/recovery/nutrition/cardio + condições/limitador/segurança).
  // athleteState e state permanecem apenas como variáveis internas (alimentam
  // edn360 e a composição do stateV2); não são mais expostos para evitar três
  // contratos concorrentes no cliente.
  // IN-07b: reconciliação objetivo principal × secundário (estético) — só interpreta.
  const goalReconciliation = reconcileGoals(profile?.main_goal ?? null, (profile as any)?.aesthetic_goal ?? null);
  return Response.json({ edn360, weakPoint, stateV2, alertsUnified, alerts, aos, notifications, session, league: s.league, usedWearable: recovery?.usedWearable ?? false, aosFactsReal: realFacts, dataHealth, nextBestAction, currentSnapshot, dataQuality, nutritionWeekly, goalReconciliation });
}

// GET é somente leitura — NUNCA persiste snapshot como efeito colateral (§22).
export async function GET(_req: NextRequest) {
  return computeAthlete360(false);
}

// POST recomputa e persiste o snapshot diário. Chamado por handlers de evento,
// ações POST e jobs de background — não durante leituras.
export async function POST(_req: NextRequest) {
  return computeAthlete360(true);
}
