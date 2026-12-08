/**
 * EDN Athlete Context — V6.0
 * Única fonte de verdade. Nenhum agente consulta tabelas diretamente.
 * Todos os módulos consomem AthleteContext ou sua serialização.
 *
 * V6.0: Adicionados workoutPlans e exerciseLibrary para o Coach EDN
 * ter acesso completo a planos, dias, exercícios e catálogo para
 * sugestões de substituição e modificação de treinos.
 */

import { createClient } from '@/lib/supabase/server';
import { loadMultisportColumns } from '@/lib/sports/persist';
import { weeklyLoadFromRows, loadForRow, modalityOfRow } from '@/lib/sports/activity-load';
import { readFatigueSignal } from '@/lib/sports/fatigue-signal';
import { labelOf } from '@/lib/sports/catalog';
import { formatActivitiesBlock, type ActivitiesContext } from '@/lib/sports/coach-context';
import { loadWindow } from '@/lib/sports/calendar-io';
import { getProfile } from '@/lib/sports/profiles';
import { analyzeConcurrent, type SessionSlot } from '@/lib/edn/concurrent-training-engine';
import { cardioKindFromType } from '@/lib/edn/cardio-schedule-slots';
import { subDays, differenceInDays, parseISO, startOfWeek, format } from 'date-fns';

// ─────────────────────────────────────────────────────────────────────────────
//  Types
// ─────────────────────────────────────────────────────────────────────────────

import { canonicalGoal, goalLabel, goalCalorieAdjustment } from './goal';
import { summarizeIntakeDays, completeDays, type FoodLogRowLike } from '@/lib/nutrition/nutrition-days';
import { localDayISO } from './local-day';
import { assessEnergyLoad } from './energy-availability-engine';
import { collectBodyMeasurements } from '@/lib/athlete-data/athlete-measurements-repo';
import { canonicalWeight } from '@/lib/athlete-data';
import { computeRecoveryState, type RecoveryCategory, type RecoveryConfidence } from './recovery-engine';
import { applySessionTrashFilter } from '@/lib/workouts/session-trash';

export interface BodyComposition {
  weightKg: number | null;
  bodyFatPct: number | null;
  muscleKg: number | null;
  visceralLevel: number | null;
  waterPct: number | null;
  tmb: number | null;
  bmi: number | null;
  proteinPct: number | null;
  lastMeasuredAt: string | null;
  weightTrend14d: number | null;
  weightTrend7d: number | null;
}

export interface TrainingState {
  sessionsLast28: number;
  plannedSessionsLast28: number;
  adherencePct: number;
  daysSinceLastWorkout: number;
  weeklyVolumeKg: number;
  prevWeekVolumeKg: number;
  volumeDeltaPct: number | null;
  avgRir: number | null;
  hasPrLast4Weeks: boolean;
  plateauDetected: boolean;
  streak: number;
  activePlanName: string | null;
  activePlanGoal: string | null;
  daysPerWeek: number;
  topExercises: { name: string; topSetKg: number }[];
  avgHrRecent: number | null;
}

export interface NutritionState {
  daysLoggedLast14: number;
  adherencePct: number;
  avgCalories: number | null;
  targetCalories: number | null;
  avgProteinG: number | null;
  targetProteinG: number | null;
  proteinGapG: number | null;
  carbsG: number | null;
  fatG: number | null;
  tdee: number | null;
  deficit: number | null;
  weightChangePer14d: number | null;
  plateauCaloric: boolean;
  /** NV3 · Onda 6: qualidade do dado nutricional (aderência ao REGISTRO ≠ aderência à META) */
  dataQuality: NutritionDataQuality;
  /** últimas refeições com itens, fontes, métodos e incertezas — o coach fala do que foi registrado, não inventa */
  recentMeals: RecentMeal[];
}

export interface NutritionDataQuality {
  completeDays: number; partialDays: number;
  /** confiança média dos itens (0–1) quando a coluna existe */
  avgConfidence: number | null;
  /** % de itens com porção estimada por IA (visual_ai / ai_estimate / foto sem método) */
  estimatedSharePct: number | null;
  label: 'alta' | 'moderada' | 'baixa' | 'sem_dados';
}
export interface RecentMeal {
  date: string; meal: string; items: string[]; kcal: number; proteinG: number;
  sources: string[]; methods: string[]; lowConfidenceItems: number;
}

export interface CardioState {
  sessionsLast14: number;
  kmLast7d: number;
  kmLast14d: number;
  avgDurationMin: number | null;
  avgIntensity: string | null;
  goalKmWeekly: number;
  adherencePct: number;
  trend: 'increasing' | 'stable' | 'decreasing' | 'none';
}

export interface RecoveryState {
  score: number;
  daysSinceLastWorkout: number;
  avgRir: number | null;
  sleepSignal: 'ok' | 'low' | 'unknown';
  /** IN-04e — categoria e confiança vêm do motor único de recuperação. */
  category?: RecoveryCategory;
  confidence?: RecoveryConfidence;
  deloadRecommended: boolean;
}

export interface GoalState {
  primary: string;
  aesthetic: string | null;
  weakPoint: string | null;
  targetWeightKg: number | null;
  experience: string;
  daysPerWeek: number;
  gender: 'male' | 'female' | null;
}

export interface ScoreState {
  overall: number;
  training: number;
  nutrition: number;
  cardio: number;
  recovery: number;
  consistency: number;
  progression: number;
  league: string;
}

// ── V6.0: Workout Plans ────────────────────────────────────────────────────────

export interface WorkoutExerciseInPlan {
  exerciseId: string;
  exerciseName: string;
  muscleGroup: string;
  equipment: string;
  difficulty: string;
  isCompound: boolean;
  sets: number;
  repsMin: number;
  repsMax: number;
  restSeconds: number;
  notes: string;
  orderIndex: number;
}

export interface WorkoutDayInPlan {
  id: string;
  name: string;
  orderIndex: number;
  exercises: WorkoutExerciseInPlan[];
}

export interface WorkoutPlanDetail {
  id: string;
  name: string;
  goal: string;
  daysPerWeek: number;
  isActive: boolean;
  days: WorkoutDayInPlan[];
}

// ── V6.0: Exercise Library ─────────────────────────────────────────────────────

export interface ExerciseInLibrary {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  difficulty: string;
  isCompound: boolean;
  isMetabolic: boolean;
  isIsometric: boolean;
}

// ── Main Context ───────────────────────────────────────────────────────────────

export interface AthleteContext {
  userId: string;
  profile: { name: string; age: number | null };
  bodyComposition: BodyComposition;
  training: TrainingState;
  nutrition: NutritionState;
  cardio: CardioState;
  /** Fase 2 (17 §1): bloco [ATIVIDADES] — carga interna e fadiga por região dos motores multiesporte. */
  activities: ActivitiesContext | null;
  recovery: RecoveryState;
  goals: GoalState;
  scores: ScoreState;
  // V6.0 additions
  workoutPlans: WorkoutPlanDetail[];
  exerciseLibrary: ExerciseInLibrary[];
  computedAt: string;
}

// ── Serialize options ──────────────────────────────────────────────────────────

export interface SerializeOptions {
  /** Include full workout plans (days + exercises). Default: false */
  includeWorkoutPlans?: boolean;
  /** Include exercise library for substitution suggestions. Default: false */
  includeExerciseLibrary?: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Helper: compute TDEE
// ─────────────────────────────────────────────────────────────────────────────
function estimateTdee(tmb: number, weeklyWorkouts: number, weeklyCardioKm: number): number {
  const activityMult = weeklyWorkouts >= 5 ? 1.55 : weeklyWorkouts >= 3 ? 1.45 : 1.35;
  return Math.round(tmb * activityMult + weeklyCardioKm * 60);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Main: buildAthleteContext
// ─────────────────────────────────────────────────────────────────────────────
export async function buildAthleteContext(userId: string): Promise<AthleteContext> {
  const supabase = createClient();
  const now = new Date();
  const d7  = subDays(now, 7);
  const d14 = subDays(now, 14);
  const d28 = subDays(now, 28);
  const weekStart = startOfWeek(now, { weekStartsOn: 1 });
  const prevWeekStart = subDays(weekStart, 7);

  // ── Parallel fetch de TODOS os dados ──────────────────────────────────────
  const [
    profileResult,
    bioResult,
    weightLogsResult,
    sessions28Result,
    activePlanResult,
    progressions14dResult,
    foodLogs14Result,
    cardio14Result,
    deloadsResult,
    workoutPlansResult,
    exerciseLibraryResult,
    lastSessionResult,
  ] = await Promise.allSettled([
    supabase.from('profiles')
      .select('name, age, gender, goal, experience_level, weekly_frequency, target_weight_kg, calorie_target, aesthetic_goal, main_goal, weak_point, sleep_hours, sleep_quality, stress_level, work_type')
      .eq('id', userId).single(),

    supabase.from('bioimpedance_data')
      .select('weight_kg, body_fat_pct, skeletal_muscle_mass_kg, visceral_fat_level, water_pct, basal_metabolic_rate_kcal, bmi, protein_pct, measured_at')
      .eq('user_id', userId).order('measured_at', { ascending: false }).limit(1).maybeSingle(),

    supabase.from('body_weight_logs')
      .select('weight_kg, log_date')
      .eq('user_id', userId).gte('log_date', format(d14, 'yyyy-MM-dd'))
      .order('log_date', { ascending: true }),

    applySessionTrashFilter(supabase.from('workout_sessions')
      .select('id, started_at, total_volume_kg, avg_hr, max_hr'))
      .eq('user_id', userId).gte('started_at', d28.toISOString())
      .order('started_at', { ascending: false }),

    supabase.from('workout_plans')
      .select('name, goal, days_per_week')
      .eq('user_id', userId).eq('is_active', true).maybeSingle(),

    supabase.from('progressions')
      .select('exercise_id, weight_kg, recorded_at, set_type, rir')
      .eq('user_id', userId).gte('recorded_at', d14.toISOString())
      .order('recorded_at', { ascending: false }),

    supabase.from('food_logs')
      .select('logged_at, log_date, meal, name, source, confidence, calories_kcal, protein_g, carbs_g, fat_g, target_protein_g')
      .eq('user_id', userId).gte('logged_at', format(d14, 'yyyy-MM-dd')),

    supabase.from('cardio_sessions')
      .select('id, distance_km, duration_min, intensity, type, avg_hr, avg_heart_rate, perceived_effort, performed_at, created_at')
      .eq('user_id', userId).gte('created_at', d14.toISOString())
      .order('created_at', { ascending: false }),

    supabase.from('deloads')
      .select('start_date, is_active').eq('user_id', userId).eq('is_active', true).maybeSingle(),

    // V6.0: Todos os planos do usuário com dias + exercícios + detalhes do exercício
    supabase.from('workout_plans')
      .select(`
        id, name, goal, days_per_week, is_active,
        workout_days(
          id, name, order_index,
          workout_exercises(
            exercise_id, sets, reps_min, reps_max, rest_seconds, notes, order_index,
            exercises(id, name, muscle_group, equipment, difficulty, is_compound, is_isometric)
          )
        )
      `)
      .eq('user_id', userId)
      .order('is_active', { ascending: false })
      .order('created_at', { ascending: false }),

    // V6.0: Biblioteca completa de exercícios públicos
    supabase.from('exercises')
      .select('id, name, muscle_group, equipment, difficulty, is_compound, is_metabolic, is_isometric')
      .eq('is_public', true)
      .order('muscle_group')
      .order('name'),

    // Último treino de TODOS os tempos (a janela de 28 dias acima tratava "parado há 30 dias" como "nunca treinou")
    applySessionTrashFilter(supabase.from('workout_sessions')
      .select('started_at'))
      .eq('user_id', userId).order('started_at', { ascending: false }).limit(1).maybeSingle(),
  ]);

  // ── Extract settled results safely ─────────────────────────────────────────
  const profile    = profileResult.status      === 'fulfilled' ? profileResult.value.data        : null;
  const bio        = bioResult.status          === 'fulfilled' ? bioResult.value.data             : null;
  const weightLogs = weightLogsResult.status   === 'fulfilled' ? weightLogsResult.value.data      : null;
  const sessions28 = sessions28Result.status   === 'fulfilled' ? sessions28Result.value.data      : null;
  const activePlan = activePlanResult.status   === 'fulfilled' ? activePlanResult.value.data      : null;
  const progressions14d = progressions14dResult.status === 'fulfilled' ? progressions14dResult.value.data : null;
  const foodLogs14 = foodLogs14Result.status   === 'fulfilled' ? foodLogs14Result.value.data      : null;
  const cardio14   = cardio14Result.status     === 'fulfilled' ? cardio14Result.value.data        : null;
  const deloads    = deloadsResult.status      === 'fulfilled' ? deloadsResult.value.data         : null;
  const rawPlans   = workoutPlansResult.status === 'fulfilled' ? workoutPlansResult.value.data    : null;
  const rawLibrary = exerciseLibraryResult.status === 'fulfilled' ? exerciseLibraryResult.value.data : null;

  // ── V6.0: Normalize workout plans ─────────────────────────────────────────
  const workoutPlans: WorkoutPlanDetail[] = (rawPlans ?? []).map((plan: any) => ({
    id: plan.id,
    name: plan.name,
    goal: plan.goal,
    daysPerWeek: plan.days_per_week,
    isActive: plan.is_active,
    days: (plan.workout_days ?? [])
      .sort((a: any, b: any) => a.order_index - b.order_index)
      .map((day: any) => ({
        id: day.id,
        name: day.name,
        orderIndex: day.order_index,
        exercises: (day.workout_exercises ?? [])
          .sort((a: any, b: any) => a.order_index - b.order_index)
          .map((we: any) => ({
            exerciseId: we.exercise_id,
            exerciseName: we.exercises?.name ?? 'Desconhecido',
            muscleGroup: we.exercises?.muscle_group ?? '',
            equipment: we.exercises?.equipment ?? '',
            difficulty: we.exercises?.difficulty ?? 'intermediate',
            isCompound: we.exercises?.is_compound ?? false,
            isIsometric: we.exercises?.is_isometric ?? false,
            sets: we.sets,
            repsMin: we.reps_min,
            repsMax: we.reps_max,
            restSeconds: we.rest_seconds,
            notes: we.notes ?? '',
            orderIndex: we.order_index,
          })),
      })),
  }));

  // ── V6.0: Normalize exercise library ──────────────────────────────────────
  const exerciseLibrary: ExerciseInLibrary[] = (rawLibrary ?? []).map((ex: any) => ({
    id: ex.id,
    name: ex.name,
    muscleGroup: ex.muscle_group,
    equipment: ex.equipment,
    difficulty: ex.difficulty,
    isCompound: ex.is_compound,
    isMetabolic: ex.is_metabolic,
    isIsometric: ex.is_isometric ?? false,
  }));

  // ── Body Composition ──────────────────────────────────────────────────────
  const wLogs = weightLogs ?? [];
  const wLogs7d = wLogs.filter((l: any) => l.log_date >= format(d7, 'yyyy-MM-dd'));
  // IN-05: peso CANÔNICO — mesmo resolvedor do /api/autopilot e do Athlete 360, para o
  // Coach, o gerador e a nutrição usarem UM só peso (antes cada um escolhia o seu).
  const bodyMeas = await collectBodyMeasurements(supabase as any, userId);
  const canonW = canonicalWeight(bodyMeas, (profile as any)?.weight_kg ?? null, Date.now());
  const currentWeight = canonW.kg ?? wLogs[wLogs.length - 1]?.weight_kg ?? bio?.weight_kg ?? (profile as any)?.weight_kg ?? null;
  const weightTrend14d = wLogs.length >= 2
    ? parseFloat((wLogs[wLogs.length - 1].weight_kg - wLogs[0].weight_kg).toFixed(2))
    : null;
  const weightTrend7d = wLogs7d.length >= 2
    ? parseFloat((wLogs7d[wLogs7d.length - 1].weight_kg - wLogs7d[0].weight_kg).toFixed(2))
    : null;
  const tmb = bio?.basal_metabolic_rate_kcal ?? (currentWeight ? Math.round(currentWeight * ((profile as any)?.gender === 'female' ? 22 : 24)) : null);

  // ── Training ──────────────────────────────────────────────────────────────
  const allSessions = sessions28 ?? [];
  const thisWeekSessions = allSessions.filter((s: any) => new Date(s.started_at) >= weekStart);
  const prevWeekSessions = allSessions.filter((s: any) => new Date(s.started_at) >= prevWeekStart && new Date(s.started_at) < weekStart);
  const weekVol = thisWeekSessions.reduce((s: number, r: any) => s + (r.total_volume_kg ?? 0), 0);
  const prevVol = prevWeekSessions.reduce((s: number, r: any) => s + (r.total_volume_kg ?? 0), 0);
  const volDelta = prevVol > 0 ? parseFloat((((weekVol - prevVol) / prevVol) * 100).toFixed(1)) : null;
  // 999 = nunca treinou (sentinela). Usa o último treino de todos os tempos, não só da janela de 28 dias.
  const lastSessionEver = lastSessionResult.status === 'fulfilled' ? (lastSessionResult.value.data as { started_at?: string } | null) : null;
  const lastStartedAt = allSessions[0]?.started_at ?? lastSessionEver?.started_at ?? null;
  const daysSinceLast = lastStartedAt ? differenceInDays(now, parseISO(lastStartedAt)) : 999;
  const daysPerWeekPlan = activePlan?.days_per_week ?? (profile as any)?.weekly_frequency ?? 3;
  const plannedLast28 = daysPerWeekPlan * 4;
  const adherenceTrain = Math.min(100, Math.round((allSessions.length / plannedLast28) * 100));

  // Streak
  let streak = 0;
  const sessionDays = new Set(allSessions.map((s: any) => s.started_at.slice(0, 10)));
  for (let i = 0; i < 28; i++) {
    const d = format(subDays(now, i), 'yyyy-MM-dd');
    if (sessionDays.has(d)) streak++;
    else if (i > 0) break;
  }

  // RIR avg + plateau
  const p14 = progressions14d ?? [];
  const avgRir = p14.length > 0
    ? parseFloat((p14.reduce((s: number, p: any) => s + (p.rir ?? 2), 0) / p14.length).toFixed(1))
    : null;
  const hasPrLast4Weeks = p14.some((p: any) => p.set_type === 'topset');
  const plateauWeight = Math.abs(weightTrend14d ?? 0) < 0.3 && wLogs.length >= 3;

  // Top exercises
  const exMap = new Map<string, number>();
  for (const p of p14) {
    if ((p as any).set_type === 'topset') {
      if (!exMap.has((p as any).exercise_id) || exMap.get((p as any).exercise_id)! < (p as any).weight_kg) {
        exMap.set((p as any).exercise_id, (p as any).weight_kg);
      }
    }
  }
  const topExercises = Array.from(exMap.entries()).slice(0, 3).map(([id, kg]) => ({ name: id, topSetKg: kg }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hrVals = (allSessions as any[]).map(x => Number(x?.avg_hr)).filter(x => Number.isFinite(x) && x > 0);
  const avgHrRecent = hrVals.length ? Math.round(hrVals.reduce((a, b) => a + b, 0) / hrVals.length) : null;

  // ── Nutrition ─────────────────────────────────────────────────────────────
  const food = foodLogs14 ?? [];
  // dias distintos por DIA (log_date = dia local; antes contava timestamps → 3 itens = 3 "dias")
  const daysLogged = new Set(food.map((l: any) => String(l.log_date ?? l.logged_at ?? '').slice(0, 10))).size;
  const nutritionAdherence = Math.min(100, Math.round((daysLogged / 14) * 100));
  const avgCal = food.length > 0 ? Math.round(food.reduce((s: number, l: any) => s + (l.calories_kcal ?? 0), 0) / Math.max(daysLogged, 1)) : null;
  const avgProt = food.length > 0 ? Math.round(food.reduce((s: number, l: any) => s + (l.protein_g ?? 0), 0) / Math.max(daysLogged, 1)) : null;
  const targetProt = currentWeight ? Math.round(currentWeight * 2.0) : null;
  // NV3 · Onda 6: dias completos × parciais e confiança (nutrition-days) + últimas 3 refeições com proveniência.
  // Colunas da migração 02 (food_source, quantity_method) são opcionais: tenta o select estendido, cai para o básico.
  const daySummaries = summarizeIntakeDays(food as FoodLogRowLike[], { today: localDayISO(), mealsPerDay: (profile as any)?.meals_per_day ?? null });
  const fullDays = completeDays(daySummaries);
  const confVals = (food as any[]).map((l) => Number(l.confidence)).filter((c) => Number.isFinite(c));
  const estimatedItems = daySummaries.reduce((a, d) => a + d.estimatedItems, 0);
  const nutritionDataQuality: NutritionDataQuality = {
    completeDays: fullDays.length, partialDays: daySummaries.length - fullDays.length,
    avgConfidence: confVals.length ? Math.round((confVals.reduce((a, b) => a + b, 0) / confVals.length) * 100) / 100 : null,
    estimatedSharePct: food.length ? Math.round((estimatedItems / food.length) * 100) : null,
    label: !food.length ? 'sem_dados' : fullDays.length >= 5 && (confVals.length ? confVals.reduce((a, b) => a + b, 0) / confVals.length >= 0.7 : true) ? 'alta' : fullDays.length >= 2 ? 'moderada' : 'baixa',
  };
  let recentMeals: RecentMeal[] = [];
  try {
    const since = format(subDays(new Date(), 3), 'yyyy-MM-dd');
    const basic = 'log_date, logged_at, meal, name, calories_kcal, protein_g, source, confidence';
    let rows: any[] | null = null;
    const ext = await supabase.from('food_logs').select(`${basic}, food_source, quantity_method`).eq('user_id', userId).gte('log_date', since).order('logged_at', { ascending: false }).limit(60);
    if (!ext.error) rows = ext.data as any[];
    else { const b = await supabase.from('food_logs').select(basic).eq('user_id', userId).gte('log_date', since).order('logged_at', { ascending: false }).limit(60); rows = (b.data ?? []) as any[]; }
    const groups = new Map<string, any[]>();
    for (const r of rows ?? []) { const k = `${String(r.log_date ?? r.logged_at ?? '').slice(0, 10)}|${r.meal ?? 'outro'}`; const g = groups.get(k) ?? []; g.push(r); groups.set(k, g); }
    recentMeals = [...groups.entries()].slice(0, 3).map(([k, g]) => {
      const [date, meal] = k.split('|');
      const srcOf = (r: any) => r.food_source ?? (r.source === 'photo' || r.source === 'text' || r.source === 'voice' ? 'base (via IA)' : 'base');
      const methodOf = (r: any) => r.quantity_method ?? (r.source === 'photo' ? 'visual' : r.source === 'manual' ? 'informado' : 'texto');
      return { date, meal, items: g.map((r) => r.name).slice(0, 8), kcal: Math.round(g.reduce((a, r) => a + Number(r.calories_kcal ?? 0), 0)), proteinG: Math.round(g.reduce((a, r) => a + Number(r.protein_g ?? 0), 0)),
        sources: [...new Set(g.map(srcOf))], methods: [...new Set(g.map(methodOf))], lowConfidenceItems: g.filter((r) => r.confidence != null && Number(r.confidence) < 0.55).length };
    });
  } catch { /* sem food_logs ou colunas — o bloco fica vazio */ }
  const tdeeEst = tmb ? estimateTdee(tmb, allSessions.length / 4, (cardio14 ?? []).reduce((s: number, c: any) => s + (c.distance_km ?? 0), 0) / 2) : null;
  const primaryGoal = canonicalGoal((profile as any)?.main_goal ?? (profile as any)?.goal);
  // IN-01b: o déficit sugerido ao Coach IA é contido pela carga total. O cálculo
  // fica logo abaixo, depois da recuperação (que é entrada dele) — aqui só a
  // declaração, para não inverter a ordem do arquivo.
  let calorieAdj = 0;
  let targetCal: number | null = (profile as any)?.calorie_target ?? null;

  // ── Cardio ────────────────────────────────────────────────────────────────
  const cardioSessions = cardio14 ?? [];
  const cardio7d = cardioSessions.filter((s: any) => new Date(s.created_at) >= d7);
  const km7d = parseFloat(cardio7d.reduce((s: number, c: any) => s + (c.distance_km ?? 0), 0).toFixed(1));
  const km14d = parseFloat(cardioSessions.reduce((s: number, c: any) => s + (c.distance_km ?? 0), 0).toFixed(1));
  // Fase 2 (12 §1/F16): meta em km só para quem tem objetivo de corrida/endurance; para os demais a meta é
  // estímulo cardiovascular (sessões), e o Coach não fala em km.
  const runningGoal = /endur|corr|run|race|prova|maratona|5k|10k|21k/i.test(String((profile as any)?.athlete_sport ?? '') + ' ' + String((profile as any)?.main_goal ?? '')) || !!(profile as any)?.target_race_date;
  const cardioGoalKm = runningGoal ? 20 : 0;
  const cardioAdherence = runningGoal ? Math.min(100, Math.round((km7d / 20) * 100)) : Math.min(100, Math.round((cardio7d.length / 3) * 100));
  // Fase 2 (17 §1): bloco [ATIVIDADES] — carga interna por família e fadiga por região, dos motores (nunca da IA)
  let activities: AthleteContext['activities'] = null;
  try {
    const msCols = await loadMultisportColumns(supabase, userId, d14.toISOString());
    const msById: Record<string, any> = {}; for (const r of msCols.rows) msById[r.id] = r;
    const weekly = weeklyLoadFromRows(cardioSessions as any[], msById, new Date().toISOString());
    const sig = await readFatigueSignal(supabase, userId);
    const items = (cardioSessions as any[]).slice(0, 8).map((c) => {
      const ms = c.id ? msById[c.id] : null; const mid = modalityOfRow(c, ms); const load = loadForRow(c, ms);
      return { at: c.performed_at ?? c.created_at, label: labelOf(mid), modalityId: mid, durationMin: c.duration_min ?? null, rpe: c.perceived_effort ?? null, avgHr: c.avg_hr ?? c.avg_heart_rate ?? null, loadAu: load.internal.value, loadConfidence: load.internal.confidence, sessionType: ms?.session_type ?? null, grip: load.dims.muscular.grip, lower: load.dims.muscular.lower, upper: load.dims.muscular.upper, plannedNote: null as string | null };
    });
    // Fase 5: próximas 7 dias (planejadas + séries) e conflitos da semana pelo motor concorrente (slots com demanda real)
    let upcoming: NonNullable<ActivitiesContext['upcoming']> = [];
    let conflicts: { reason: string }[] = [];
    try {
      const nowMs = Date.now();
      const win = await loadWindow(supabase, userId, new Date(nowMs - 7 * 86400000).toISOString(), new Date(nowMs + 7 * 86400000).toISOString(), { scheduleCfg: null });
      upcoming = win.activities.filter((a) => (a.kind === 'planned' || a.kind === 'virtual') && new Date(a.startAt).getTime() >= nowMs - 3600000 && a.status !== 'cancelled' && !a.realized)
        .slice(0, 6).map((a) => ({ at: a.startAt, label: a.label, modalityId: a.modalityId, durationMin: a.durationMin, priority: a.planned?.priority ?? null, flexibility: a.planned?.flexibility ?? null, recurring: !!a.planned?.recurrenceId, status: a.status }));
      const slots: SessionSlot[] = [];
      for (const a of win.activities) {
        const t = new Date(a.startAt).getTime(); if (t < nowMs - 3 * 86400000 || t > nowMs + 7 * 86400000 || a.status === 'cancelled') continue;
        const weekday = new Date(a.startAt).getDay();
        if (a.realized?.table === 'workout_sessions' || (a.kind === 'legacy' && a.family === 'strength')) { slots.push({ weekday, kind: /perna|leg|quadr|posterior|gl[uú]teo|panturr/i.test(a.label) ? 'strength_legs' : 'strength_upper', intensity: 'high' }); continue; }
        const prof = getProfile(a.modalityId); if (!prof) continue;
        const load = a.realized?.load; const known = !!load || !!a.planned?.intensity;
        const mult = a.planned?.intensity === 'high' ? 1.1 : a.planned?.intensity === 'low' ? 0.7 : 0.9;
        const demand = load ? { lower: load.dims.muscular.lower, upper: load.dims.muscular.upper, grip: load.dims.muscular.grip, systemic: load.dims.systemic, known } : { lower: Math.round(prof.muscular.lower * mult), upper: Math.round(prof.muscular.upper * mult), grip: Math.round(prof.muscular.grip * mult), systemic: Math.round(Math.max(prof.anaerobic, prof.aerobic * 0.7) * mult), known };
        slots.push({ weekday, kind: cardioKindFromType(a.label, false, a.modalityId), intensity: (['low', 'moderate', 'high'].includes(String(a.planned?.intensity)) ? a.planned!.intensity : load?.intensity === 'high' ? 'high' : load?.intensity === 'low' ? 'low' : 'moderate') as 'low' | 'moderate' | 'high', modalityId: a.modalityId, demand, label: a.label });
      }
      if (slots.length) conflicts = analyzeConcurrent({ sessions: slots, priority: 'balanced' }).conflicts.map((c) => ({ reason: c.reason }));
      // realizada ligada a uma planejada: o Coach vê que o agendado foi cumprido e de onde veio o registro
      const linked: Record<string, string> = {};
      for (const a of win.activities) if (a.realized && a.planned) linked[a.realized.id] = `agendada (${a.planned.customName || a.label}) feita${a.realized.provider && a.realized.provider !== 'manual' ? ' · registrada no relógio' : ''}`;
      for (const it of items) { const c = (cardioSessions as any[]).find((x) => (x.performed_at ?? x.created_at) === it.at); if (c?.id && linked[c.id]) it.plannedNote = linked[c.id]; }
    } catch { /* sem janela: bloco segue sem próximas/conflitos */ }
    activities = { internalAu7: weekly.internalAu, acwrInternal: weekly.acwr.internal, byFamily: weekly.byFamily, items, fatigue: sig ? { lower: sig.lower, upper: sig.upper, core: sig.core, grip: sig.grip, central: sig.central, confidence: sig.confidence } : null, upcoming, conflicts };
  } catch { activities = null; }
  const avgDurMin = cardioSessions.length > 0
    ? Math.round(cardioSessions.reduce((s: number, c: any) => s + (c.duration_min ?? 30), 0) / cardioSessions.length)
    : null;
  const cardioTrend = cardioSessions.length === 0 ? 'none'
    : km7d > km14d / 2 + 2 ? 'increasing'
    : km7d < km14d / 2 - 2 ? 'decreasing'
    : 'stable';

  // ── Recovery (IN-04e) ─────────────────────────────────────────────────────
  // Aqui existia uma SEGUNDA fórmula de recuperação, só com dias desde o último
  // treino e RIR: o Coach IA recebia 90/100 para o mesmo atleta que a tela de
  // pré-treino via com 52/100. Dois números para a mesma pergunta, e o Coach
  // falava em cima do seu. Agora é o mesmo motor de todas as telas, e o texto
  // leva a confiança junto — quando não há evidência, o Coach sabe que não há.
  const sessionsLast7 = allSessions.filter((x: any) => new Date(x.started_at).getTime() >= Date.now() - 7 * 86400000).length;
  const recoveryState = computeRecoveryState({
    sleepHours: (profile as any)?.sleep_hours ?? null,
    sleepQuality: (profile as any)?.sleep_quality ?? null,
    stressLevel: (profile as any)?.stress_level ?? null,
    workType: (profile as any)?.work_type ?? null,
    daysSinceLastWorkout: daysSinceLast,
    avgRir,
    sessionsLast7,
    plannedPerWeek: daysPerWeekPlan,
  });
  const recoveryScore = recoveryState.score;
  // IN-01b: agora com a recuperação em mão, o ajuste calórico sai contido quando
  // a carga total está alta — antes era -468 kcal independentemente do estado.
  if (tdeeEst) {
    const energy = assessEnergyLoad({
      goalIsCut: primaryGoal === 'fat_loss' || primaryGoal === 'definition',
      deficitPctOfTdee: (profile as any)?.calorie_target != null ? Math.max(0, (tdeeEst - (profile as any).calorie_target) / tdeeEst) : null,
      weeklyRatePctBw: weightTrend7d != null && currentWeight ? Math.abs(Math.min(0, weightTrend7d)) / currentWeight : null,
      sessionsLast7, plannedPerWeek: daysPerWeekPlan,
      cardioKmWeek: km7d, cardioGoalKm,
      recoveryScore, strengthTrendPct: null,
    });
    calorieAdj = goalCalorieAdjustment(primaryGoal, tdeeEst, { deficitFactor: energy.deficitFactor, recoveryCategory: recoveryState.category });
    if (targetCal == null) targetCal = tdeeEst + calorieAdj;
  }
  const deloadRec = (!!deloads) || (allSessions.length > 12 && !hasPrLast4Weeks);

  // ── Scores ────────────────────────────────────────────────────────────────
  const consistencyScore = adherenceTrain;
  const effectiveDays = daysSinceLast >= 100 ? 0 : daysSinceLast;
  const progressionScore = hasPrLast4Weeks ? 85 : Math.max(20, 70 - effectiveDays * 3);
  const nutritionScore   = Math.max(20, nutritionAdherence);
  const cardioScore      = cardioAdherence;
  const overallScore     = Math.round(
    consistencyScore * 0.30 + progressionScore * 0.25 +
    nutritionScore * 0.20 + cardioScore * 0.15 + recoveryScore * 0.10
  );
  const league =
    overallScore >= 95 ? 'elite' : overallScore >= 85 ? 'diamante' :
    overallScore >= 75 ? 'platina' : overallScore >= 60 ? 'ouro' :
    overallScore >= 40 ? 'prata' : 'bronze';

  return {
    userId,
    profile: { name: (profile as any)?.name ?? 'Atleta', age: (profile as any)?.age ?? null },
    bodyComposition: {
      weightKg: currentWeight,
      bodyFatPct: bio?.body_fat_pct ?? null,
      muscleKg: bio?.skeletal_muscle_mass_kg ?? null,
      visceralLevel: bio?.visceral_fat_level ?? null,
      waterPct: bio?.water_pct ?? null,
      tmb,
      bmi: bio?.bmi ?? null,
      proteinPct: bio?.protein_pct ?? null,
      lastMeasuredAt: bio?.measured_at ?? null,
      weightTrend14d,
      weightTrend7d,
    },
    training: {
      sessionsLast28: allSessions.length,
      plannedSessionsLast28: plannedLast28,
      adherencePct: adherenceTrain,
      daysSinceLastWorkout: daysSinceLast,
      weeklyVolumeKg: parseFloat(weekVol.toFixed(1)),
      prevWeekVolumeKg: parseFloat(prevVol.toFixed(1)),
      volumeDeltaPct: volDelta,
      avgRir,
      hasPrLast4Weeks,
      plateauDetected: plateauWeight,
      streak,
      activePlanName: activePlan?.name ?? null,
      activePlanGoal: activePlan?.goal ?? null,
      daysPerWeek: daysPerWeekPlan,
      topExercises,
      avgHrRecent,
    },
    nutrition: {
      daysLoggedLast14: daysLogged,
      adherencePct: nutritionAdherence,
      avgCalories: avgCal,
      targetCalories: targetCal,
      avgProteinG: avgProt,
      targetProteinG: targetProt,
      proteinGapG: avgProt && targetProt ? avgProt - targetProt : null,
      carbsG: food.length > 0 ? Math.round(food.reduce((s: number, l: any) => s + (l.carbs_g ?? 0), 0) / Math.max(daysLogged, 1)) : null,
      fatG: food.length > 0 ? Math.round(food.reduce((s: number, l: any) => s + (l.fat_g ?? 0), 0) / Math.max(daysLogged, 1)) : null,
      tdee: tdeeEst,
      deficit: avgCal && tdeeEst ? avgCal - tdeeEst : null,
      weightChangePer14d: weightTrend14d,
      plateauCaloric: plateauWeight && (avgCal ?? 0) > (tdeeEst ?? 9999),
      dataQuality: nutritionDataQuality,
      recentMeals,
    },
    activities,
    cardio: {
      sessionsLast14: cardioSessions.length,
      kmLast7d: km7d,
      kmLast14d: km14d,
      avgDurationMin: avgDurMin,
      avgIntensity: cardioSessions.length > 0 ? (cardioSessions[0].intensity ?? 'moderada') : null,
      goalKmWeekly: cardioGoalKm,
      adherencePct: cardioAdherence,
      trend: cardioTrend as CardioState['trend'],
    },
    recovery: {
      score: recoveryScore,
      daysSinceLastWorkout: daysSinceLast,
      avgRir,
      // o sinal de sono vinha do RIR (!) — agora vem da anamnese, via motor
      sleepSignal: recoveryState.confidence === 'none' ? 'unknown'
        : (recoveryState.category === 'low' || recoveryState.category === 'critical') ? 'low' : 'ok',
      category: recoveryState.category,
      confidence: recoveryState.confidence,
      deloadRecommended: deloadRec,
    },
    goals: {
      primary: primaryGoal,
      aesthetic: (profile as any)?.aesthetic_goal ?? null,
      weakPoint: (profile as any)?.weak_point ?? null,
      targetWeightKg: (profile as any)?.target_weight_kg ?? null,
      experience: (profile as any)?.experience_level ?? 'beginner',
      daysPerWeek: daysPerWeekPlan,
      gender: (profile as any)?.gender ?? null,
    },
    scores: {
      overall: overallScore,
      training: progressionScore,
      nutrition: nutritionScore,
      cardio: cardioScore,
      recovery: recoveryScore,
      consistency: consistencyScore,
      progression: progressionScore,
      league,
    },
    workoutPlans,
    exerciseLibrary,
    computedAt: now.toISOString(),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  serializeAthleteContext — compact string para todos os agentes
// ─────────────────────────────────────────────────────────────────────────────

const GOAL_LABELS: Record<string, string> = {
  hypertrophy: 'Hipertrofia', weight_loss: 'Emagrecimento',
  definition: 'Definição', strength: 'Força', recomposition: 'Recomposição',
  fat_loss: 'Emagrecimento', performance: 'Performance', health: 'Saúde',
};

const MUSCLE_LABELS: Record<string, string> = {
  chest: 'Peito', back: 'Costas', shoulders: 'Ombros',
  biceps: 'Bíceps', triceps: 'Tríceps', legs: 'Pernas',
  glutes: 'Glúteos', abs: 'Abdômen', calves: 'Panturrilha',
  forearms: 'Antebraço', full_body: 'Corpo Todo',
};

export function serializeAthleteContext(ctx: AthleteContext, options: SerializeOptions = {}): string {
  const b = ctx.bodyComposition;
  const t = ctx.training;
  const n = ctx.nutrition;
  const c = ctx.cardio;
  const r = ctx.recovery;
  const g = ctx.goals;
  const s = ctx.scores;

  const lines: (string | null)[] = [
    `=== ATLETA: ${ctx.profile.name} | Score EDN: ${s.overall}/100 (${s.league.toUpperCase()}) ===`,
    ``,
    `[COMPOSIÇÃO CORPORAL]`,
    b.weightKg ? `Peso: ${b.weightKg}kg${b.weightTrend14d !== null ? ` (14d: ${b.weightTrend14d > 0 ? '+' : ''}${b.weightTrend14d}kg)` : ''}` : null,
    b.bodyFatPct ? `Gordura corporal: ${b.bodyFatPct}%${b.bodyFatPct >= 28 ? ' (ALTA)' : b.bodyFatPct >= 20 ? ' (moderada)' : ' (normal)'}` : null,
    b.muscleKg ? `Músculo esquelético: ${b.muscleKg}kg` : null,
    b.tmb ? `TMB: ${b.tmb}kcal | TDEE estimado: ${n.tdee ?? '?'}kcal` : null,
    b.visceralLevel ? `Gordura visceral: nível ${b.visceralLevel}${b.visceralLevel >= 10 ? ' (ALTA — priorizar compostos)' : ''}` : null,
    b.bmi ? `IMC: ${b.bmi}${b.bmi >= 30 ? ' (obeso)' : b.bmi >= 25 ? ' (sobrepeso)' : ''}` : null,
    ``,
    `[TREINO]`,
    `Sessões 28d: ${t.sessionsLast28}/${t.plannedSessionsLast28} (${t.adherencePct}% aderência)`,
    `Último treino: ${t.daysSinceLastWorkout === 0 ? 'hoje' : t.daysSinceLastWorkout >= 999 ? 'nunca (primeiro treino — novo usuário)' : 'há ' + t.daysSinceLastWorkout + ' dia(s)'}`,
    `Volume semana: ${t.weeklyVolumeKg}kg | semana anterior: ${t.prevWeekVolumeKg}kg${t.volumeDeltaPct !== null ? ` (${t.volumeDeltaPct > 0 ? '+' : ''}${t.volumeDeltaPct}%)` : ''}`,
    t.avgRir !== null ? `RIR médio: ${t.avgRir} ${t.avgRir < 1 ? '(MUITO PRÓXIMO DA FALHA)' : ''}` : null,
    t.avgHrRecent !== null ? `FC média recente (relógio): ${t.avgHrRecent} bpm` : null,
    t.plateauDetected ? `⚠️ PLATÔ DE PESO DETECTADO (14d sem variação significativa)` : null,
    t.activePlanName ? `Plano ativo: ${t.activePlanName} (${GOAL_LABELS[t.activePlanGoal ?? ''] ?? t.activePlanGoal ?? ''}, ${t.daysPerWeek}x/sem)` : null,
    ``,
    `[NUTRIÇÃO]`,
    `Registro alimentar: ${n.daysLoggedLast14}/14 dias (${n.adherencePct}%)`,
    n.avgCalories ? `Calorias médias: ${n.avgCalories}kcal | Meta: ${n.targetCalories ?? '?'}kcal | Déficit: ${n.deficit !== null ? (n.deficit < 0 ? n.deficit : '+' + n.deficit) + 'kcal' : '?'}` : 'Sem dados de calorias registrados',
    n.avgProteinG ? `Proteína média: ${n.avgProteinG}g | Meta: ${n.targetProteinG ?? '?'}g${n.proteinGapG !== null && n.proteinGapG < -15 ? ' ⚠️ ABAIXO DA META' : ''}` : 'Sem dados de proteína registrados',
    n.plateauCaloric ? `⚠️ PLATÔ CALÓRICO: peso estável mesmo com déficit adequado` : null,
    n.dataQuality ? `Qualidade do registro: ${n.dataQuality.label.replace('_', ' ')} | dias completos: ${n.dataQuality.completeDays} | parciais: ${n.dataQuality.partialDays}${n.dataQuality.avgConfidence != null ? ` | confiança média dos itens: ${Math.round(n.dataQuality.avgConfidence * 100)}%` : ''}${n.dataQuality.estimatedSharePct != null ? ` | porções estimadas por IA: ${n.dataQuality.estimatedSharePct}%` : ''}` : null,
    n.dataQuality && n.dataQuality.label !== 'alta' && n.dataQuality.label !== 'sem_dados' ? `Médias acima vêm de registro ${n.dataQuality.label}: trate como indicativo, não como medida. Não afirme "meta batida" nem "comeu pouco" com base nelas.` : null,
    ...(n.recentMeals?.length ? [`Últimas refeições registradas (o atleta confirmou cada item; a IA só interpretou):`, ...n.recentMeals.map((m) => `- ${m.date} ${m.meal}: ${m.items.join(', ')} → ${m.kcal} kcal, ${m.proteinG} g P | fontes: ${m.sources.join('/')} | quantidade: ${m.methods.join('/')}${m.lowConfidenceItems ? ` | ${m.lowConfidenceItems} item(ns) com porção incerta` : ''}`)] : []),
    ``,
    `[CÁRDIO]`,
    `Sessões 14d: ${c.sessionsLast14} | km 7d: ${c.kmLast7d} | km 14d: ${c.kmLast14d}`,
    c.goalKmWeekly > 0 ? `Meta semanal: ${c.goalKmWeekly}km (${c.adherencePct}%) | Tendência: ${c.trend}` : `Sem meta em km (objetivo não é corrida) — meta de estímulo: 3 sessões/sem (${c.adherencePct}%) | Tendência: ${c.trend}`,
    ``,
    ...(ctx.activities ? [...formatActivitiesBlock(ctx.activities), ``] : []),
    `[RECUPERAÇÃO]`,
    `Score: ${r.score}/100 | Deload recomendado: ${r.deloadRecommended ? 'SIM' : 'não'}`,
    ``,
    `[OBJETIVOS]`,
    `Principal (OFICIAL — do perfil): ${goalLabel(g.primary)}`,
    g.aesthetic ? `Estético: ${g.aesthetic}` : null,
    g.weakPoint ? `Ponto fraco prioritário: ${g.weakPoint}` : null,
    g.targetWeightKg ? `Meta de peso: ${g.targetWeightKg}kg` : null,
    `Experiência: ${g.experience} | ${g.daysPerWeek}x/semana | Gênero: ${g.gender ?? 'não informado'}`,
    ``,
    `[SCORES EDN 360°]`,
    `Consistência: ${s.consistency} | Progressão: ${s.progression} | Nutrição: ${s.nutrition} | Cárdio: ${s.cardio} | Recuperação: ${s.recovery}`,
    `SCORE GERAL: ${s.overall}/100 — Liga ${s.league.toUpperCase()}`,
  ];

  // ── V6.0: Planos de Treino completos ──────────────────────────────────────
  if (options.includeWorkoutPlans && ctx.workoutPlans.length > 0) {
    lines.push(``, `[PLANOS DE TREINO DO USUÁRIO — ${ctx.workoutPlans.length} plano(s)]`);
    lines.push(`INSTRUÇÃO: Use os IDs de exercício abaixo para referenciar substituições e modificações.`);

    for (const plan of ctx.workoutPlans) {
      lines.push(``, `▸ Plano: "${plan.name}"${plan.isActive ? ' [ATIVO]' : ''} | ${plan.daysPerWeek}x/sem | foco do plano: ${goalLabel(plan.goal)} (o objetivo OFICIAL é o do perfil acima) | ID: ${plan.id}`);

      for (const day of plan.days) {
        const exCount = day.exercises.length;
        if (exCount === 0) {
          lines.push(`  ${day.name} | DAY_ID: ${day.id}: (sem exercícios cadastrados)`);
          continue;
        }
        lines.push(`  ${day.name} | DAY_ID: ${day.id}: ${exCount} exercício(s)`);
        for (const ex of day.exercises) {
          const muscle = MUSCLE_LABELS[ex.muscleGroup] ?? ex.muscleGroup;
          const compound = ex.isCompound ? '★' : '○';
          lines.push(
            `    ${ex.orderIndex + 1}. [${ex.exerciseId}] ${ex.exerciseName} ` +
            `[${muscle} · ${ex.equipment}${ex.isCompound ? ' · composto' : ''}] ${compound} ` +
            ((ex as any).isIsometric ? `${ex.sets}×${ex.repsMin}-${ex.repsMax}s sustentação (ISOMÉTRICO — sem carga)` : `${ex.sets}×${ex.repsMin}-${ex.repsMax}rep ${ex.restSeconds}s descanso`) +
            (ex.notes ? ` | "${ex.notes}"` : '')
          );
        }
      }
    }
  }

  // ── V6.0: Biblioteca de exercícios para substituição ──────────────────────
  if (options.includeExerciseLibrary && ctx.exerciseLibrary.length > 0) {
    lines.push(``, `[BIBLIOTECA DE EXERCÍCIOS — ${ctx.exerciseLibrary.length} disponíveis para substituição]`);
    lines.push(`Formato: [ID] Nome (equipment, dificuldade) ★=composto [ISO=tempo]=isométrico (prescrever em segundos, sem carga)`);

    const byMuscle = new Map<string, ExerciseInLibrary[]>();
    for (const ex of ctx.exerciseLibrary) {
      if (!byMuscle.has(ex.muscleGroup)) byMuscle.set(ex.muscleGroup, []);
      byMuscle.get(ex.muscleGroup)!.push(ex);
    }

    for (const [muscle, exercises] of byMuscle) {
      const label = MUSCLE_LABELS[muscle] ?? muscle;
      const items = exercises.map(ex =>
        `[${ex.id}] ${ex.name} (${ex.equipment}, ${ex.difficulty})${ex.isCompound ? '★' : ''}${(ex as any).isIsometric ? ' [ISO=tempo]' : ''}`
      ).join(' | ');
      lines.push(`${label.toUpperCase()}: ${items}`);
    }
  }

  return (lines.filter(l => l !== null) as string[]).join('\n');
}

// ─────────────────────────────────────────────────────────────────────────────
//  Cache (TTL 20min)
// ─────────────────────────────────────────────────────────────────────────────
const ctxCache = new Map<string, { data: AthleteContext; exp: number }>();

export async function getCachedAthleteContext(userId: string, forceRefresh = false): Promise<AthleteContext> {
  const hit = ctxCache.get(userId);
  if (!forceRefresh && hit && Date.now() < hit.exp) return hit.data;
  const ctx = await buildAthleteContext(userId);
  ctxCache.set(userId, { data: ctx, exp: Date.now() + 20 * 60 * 1000 });
  return ctx;
}

export function invalidateAthleteContext(userId: string) {
  ctxCache.delete(userId);
}