import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { computeAthleteState } from '@/lib/edn/performance-engine';
import { RECOVERY_CATEGORY_LABELS } from '@/lib/edn/recovery-engine';
import { decide } from '@/lib/edn/decision-engine';
import { computeDataHealth } from '@/lib/edn/data-health-engine';
import { recommendSessionAdaptation } from '@/lib/edn/adaptive-session-engine';
import { readFatigueSignal, regionAdvice, regionFatigueFor } from '@/lib/sports/fatigue-signal';
import { loadMultisportColumns } from '@/lib/sports/persist';
import { weeklyLoadFromRows } from '@/lib/sports/activity-load';

export const runtime = 'nodejs';
export const maxDuration = 15;

/**
 * GET /api/pre-workout-check — V6.5 Pilar 5 (Sistema de Treino Autônomo)
 *
 * Chamado ANTES de iniciar um treino. Analisa recuperação, fadiga, sono,
 * RIR e histórico recente e devolve o ajuste do dia com justificativa:
 *
 *  - progress    → aplicar progressão de carga (~2,5% nos compostos)
 *  - maintain    → treino normal conforme o plano
 *  - reduce_10   → sem técnicas de intensificação, RIR 2-3
 *  - reduce_25   → cortar últimas séries dos isolados (-25% volume)
 *  - rest        → recuperação crítica, descanso recomendado
 */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const dayId = req.nextUrl.searchParams.get('dayId');

  const state = await computeAthleteState(user.id);
  const rec = state.recovery_state;
  const r = state.raw;

  // ── PR-06e: saúde dos dados entra na decisão do dia ───────────────────────
  // Antes este número só aparecia na tela. Subir carga com base em peso de 40
  // dias atrás e zero registro alimentar é decidir no escuro — então agora a
  // confiança dos dados é entrada do decide(), que bloqueia progressão quando
  // ela está baixa (a tela continua mostrando tudo).
  let dataHealthScore: number | null = null;
  try {
    const [{ data: prof }, { data: lastW }, { data: lastBio }, { data: wear }] = await Promise.all([
      supabase.from('profiles').select('profile_completion_pct').eq('id', user.id).maybeSingle(),
      supabase.from('body_weight_logs').select('log_date').eq('user_id', user.id).order('log_date', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('bioimpedance_data').select('measured_at').eq('user_id', user.id).order('measured_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('wearable_metrics').select('recorded_at').eq('user_id', user.id).order('recorded_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    const ageDays = (d: string | null | undefined) => d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400000) : 9999;
    dataHealthScore = computeDataHealth({
      profileCompletionPct: (prof as any)?.profile_completion_pct ?? 0,
      weightAgeDays: ageDays((lastW as any)?.log_date),
      bioAgeDays: ageDays((lastBio as any)?.measured_at),
      lastWorkoutAgeDays: r.days_since_last_workout,
      nutritionLoggedDays14: r.nutrition_logged_days,
      wearableConnected: !!(wear as any)?.recorded_at,
    }).score;
  } catch { /* sem saúde de dados: o decide() segue sem o portão */ }

  // ── Sinais integrados (V8): carga de endurance (ACWR) + performance recente ──
  let cardioAcwr: number | null = null;
  // Fase 2 (13): ACWR da carga INTERNA de todas as atividades (sem km) + fadiga por região
  let acwrInternal: number | null = null;
  try {
    const since = new Date(Date.now() - 28 * 86400000).toISOString();
    const { data: cs } = await supabase.from('cardio_sessions').select('id, distance_km, duration_min, avg_hr, avg_heart_rate, perceived_effort, type, performed_at, created_at').eq('user_id', user.id).is('deleted_at', null).gte('performed_at', since);
    if (cs && cs.length) {
      try {
        const ms = await loadMultisportColumns(supabase, user.id, since);
        const msById: Record<string, any> = {}; for (const r of ms.rows) msById[r.id] = r;
        acwrInternal = weeklyLoadFromRows(cs as any[], msById, new Date().toISOString()).acwr.internal;
      } catch { /* sem carga interna */ }
      const now = Date.now();
      let acute = 0, chronic = 0;
      for (const c of cs as any[]) {
        const km = Number(c.distance_km) || 0;
        const t = new Date(c.performed_at ?? c.created_at ?? now).getTime();
        chronic += km;
        if (now - t <= 7 * 86400000) acute += km;
      }
      const chronicWeekly = chronic / 4; // média semanal em 28 dias
      if (chronicWeekly > 0) cardioAcwr = Math.round((acute / chronicWeekly) * 100) / 100;
    }
  } catch { /* sem cardio */ }

  // performance recente: top set médio das 2 últimas sessões vs 2 anteriores
  let recentPerformanceDeltaPct: number | null = null;
  try {
    const { data: ss } = await supabase.from('session_sets')
      .select('weight_kg, set_type, session:workout_sessions!inner(started_at, user_id)')
      .eq('session.user_id', user.id).order('id', { ascending: false }).limit(200);
    const bySession = new Map<string, number>();
    for (const x of (ss ?? []) as any[]) {
      const w = Number(x.weight_kg) || 0; if (!w) continue;
      const k = x.session?.started_at ?? ''; if (!k) continue;
      bySession.set(k, Math.max(bySession.get(k) ?? 0, w));
    }
    const tops = [...bySession.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(e => e[1]);
    if (tops.length >= 4) {
      const recent = (tops[0] + tops[1]) / 2, prior = (tops[2] + tops[3]) / 2;
      if (prior > 0) recentPerformanceDeltaPct = Math.round(((recent - prior) / prior) * 1000) / 10;
    }
  } catch { /* sem histórico */ }

  // dia de hoje: músculo primário + se é composto pesado
  let primaryMuscleToday: string | null = null; let todayIsHeavyCompound = false;
  if (dayId) {
    try {
      const { data: exs } = await supabase.from('workout_exercises')
        .select('exercise:exercises(muscle_group, is_compound)').eq('workout_day_id', dayId);
      const counts: Record<string, number> = {}; let compounds = 0;
      for (const e of (exs ?? []) as any[]) {
        const mg = e.exercise?.muscle_group; if (mg) counts[mg] = (counts[mg] ?? 0) + 1;
        if (e.exercise?.is_compound) compounds++;
      }
      const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
      primaryMuscleToday = top?.[0] ?? null;
      todayIsHeavyCompound = compounds >= 2 && ['legs', 'back', 'chest', 'quads', 'hamstrings'].includes(primaryMuscleToday ?? '');
    } catch { /* */ }
  }

  const decisions = decide({
    recovery: rec,
    plateauSeverity: 'none', // análise de platô completa fica no athlete-engine
    mainGoal: r.main_goal,
    weightTrend14d: r.weight_trend_14d,
    hasPrLast4Weeks: r.has_pr_last_4_weeks,
    sessionsLast28: r.sessions_last_28,
    plannedSessions28: r.planned_sessions_last_28,
    daysSinceLastWorkout: r.days_since_last_workout,
    cardioKmWeek: r.cardio_km_this_week,
    cardioGoalKm: r.cardio_goal_km,
    proteinDaysBelow: r.protein_days_below_target,
    nutritionLogged: r.nutrition_logged_days > 0,
    dataHealthScore,
  });

  // Mapeia categoria de recuperação → ajuste do treino de hoje
  type Adjustment = 'progress' | 'maintain' | 'reduce_10' | 'reduce_25' | 'rest';
  let adjustment: Adjustment =
    r.days_since_last_workout >= 999 ? 'maintain' : // primeiro treino: seguir o plano
    // IN-06: volta de pausa longa é reintrodução, não progressão — e isto vem
    // antes da categoria, porque o atleta descansado de 45 dias "parece" ótimo.
    rec.detraining ? (rec.detraining.severity === 'mild' ? 'reduce_10' : 'reduce_25') :
    rec.category === 'critical' ? 'rest' :
    rec.category === 'low' ? 'reduce_25' :
    rec.category === 'moderate' ? 'reduce_10' :
    rec.category === 'excellent' ? 'progress' :
    'maintain';

  // SF-03: segurança antes de progressão. Com uma condição física CONFIRMADA em
  // reabilitação/recuperação ativa, o dia não manda subir carga — a progressão de
  // carga sobre uma região lesionada é exatamente o que o portão de segurança evita.
  let safetyHold = false;
  try {
    const { data: pc } = await supabase
      .from('physical_conditions')
      .select('status, user_confirmed, active')
      .eq('user_id', user.id);
    safetyHold = (pc ?? []).some((c: any) =>
      c.user_confirmed === true && c.active !== false &&
      /rehab|reabil|recover|recupera|injur|lesa|acute|agud|fratura/i.test(String(c.status ?? '')));
  } catch { /* tabela pode faltar */ }
  if (safetyHold && adjustment === 'progress') adjustment = 'maintain';

  const messages: Record<Adjustment, string> = {
    progress:  `Recuperação ${RECOVERY_CATEGORY_LABELS[rec.category].toLowerCase()} (${rec.score}/100). Dia ideal para progressão: suba ~2,5% de carga nos compostos principais.`,
    maintain:  r.days_since_last_workout >= 999
      ? 'Primeiro treino: siga o plano como prescrito, com foco total na técnica.'
      : `Recuperação ${RECOVERY_CATEGORY_LABELS[rec.category].toLowerCase()} (${rec.score}/100). Execute o treino conforme o plano.`,
    reduce_10: `Recuperação moderada (${rec.score}/100). Treine normal, mas mantenha RIR 2-3 e evite técnicas de intensificação hoje.`,
    reduce_25: `Recuperação baixa (${rec.score}/100). Reduza o volume em ~25%: mantenha os compostos e corte as últimas séries dos isolados.`,
    rest:      `Recuperação crítica (${rec.score}/100). O Coach recomenda descanso hoje — treinar agora aumenta o risco de regressão e lesão.`,
  };

  const fatigueSig = await readFatigueSignal(supabase, user.id);
  const regionNotes = regionAdvice(fatigueSig);
  const todayRegion = regionFatigueFor(fatigueSig, primaryMuscleToday);
  const session = recommendSessionAdaptation({
    recoveryScore: rec.score,
    recoveryCategory: rec.category,
    cardioAcwr: cardioAcwr ?? acwrInternal,
    recentPerformanceDeltaPct,
    todayIsHeavyCompound,
    primaryMuscleToday,
    daysSinceLastWorkout: r.days_since_last_workout,
  });

  return Response.json({
    adjustment,
    message: safetyHold
      ? `${messages[adjustment]} Há uma condição física em acompanhamento: não aumente a carga sobre a região afetada hoje.`
      : messages[adjustment],
    safetyHold,
    session, // V8: adaptação integrada (recuperação + ACWR + performance + demanda do dia)
    signals: { cardioAcwr, acwrInternal, recentPerformanceDeltaPct, primaryMuscleToday, todayIsHeavyCompound },
    // Fase 2: fadiga localizada por atividade externa e o que ela muda hoje (só com intensidade conhecida)
    fatigueByRegion: fatigueSig ? { lower: fatigueSig.lower, upper: fatigueSig.upper, core: fatigueSig.core, grip: fatigueSig.grip, central: fatigueSig.central, confidence: fatigueSig.confidence, asOfDate: fatigueSig.asOfDate } : null,
    regionAdvice: regionNotes,
    todayRegionFatigue: todayRegion.value >= 55 && fatigueSig?.confidence !== 'low' ? { region: todayRegion.region, value: todayRegion.value, source: todayRegion.source, rirBump: 1, volumeCutPct: 15 } : null,
    recovery: rec,
    decisions,
    raw: {
      days_since_last_workout: r.days_since_last_workout,
      avg_rir: r.avg_rir,
      sessions_last_28: r.sessions_last_28,
    },
  });
}
