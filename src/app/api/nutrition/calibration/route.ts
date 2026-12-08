import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { computeNutritionTargets } from '@/lib/edn/nutrition-autopilot';
import { calibrateMetabolism } from '@/lib/edn/metabolic-calibration-engine';
import { buildNutritionInput } from '@/lib/edn/nutrition-input';
import { calibrationTrend } from '@/lib/edn/nutrition-daily-cycle';
import { logNutritionTelemetry } from '@/lib/edn/nutrition-telemetry';
import { nutritionErrorPayload } from '@/lib/edn/nutrition-error-handler';
import { summarizeIntakeDays, completeDays } from '@/lib/nutrition/nutrition-days';
import { localDayISO } from '@/lib/edn/local-day';

export const runtime = 'nodejs';
export const maxDuration = 15;

/**
 * GET /api/nutrition/calibration — TDEE OBSERVADO (§5).
 * Compara ingestão média × variação de peso nos últimos 28 dias para estimar o
 * gasto real, com faixa e confiança. Determinístico. Só sugere ajuste com critério.
 */
export async function GET(_req: NextRequest) {
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const now = Date.now();
    const sinceIso = new Date(now - 28 * 86400000).toISOString();
    // NU-07: a janela de pesagens pode crescer até 90 dias quando a balança do
    // atleta é ruidosa — a série vem completa e `calibrationTrend` escolhe.
    const weighSinceIso = new Date(now - 90 * 86400000).toISOString();
    const [{ data: logs }, { data: profile }, { data: bio }, { data: wl }] = await Promise.all([
      supabase.from('food_logs').select('logged_at, log_date, meal, source, confidence, calories_kcal').eq('user_id', user.id).gte('logged_at', sinceIso),
      supabase.from('profiles').select('weight_kg, height_cm, age, gender, main_goal, weekly_frequency, work_type, cardio_frequency, meals_per_day').eq('id', user.id).maybeSingle(),
      supabase.from('bioimpedance_data').select('weight_kg, body_fat_pct, lean_mass_kg, basal_metabolic_rate_kcal, measured_at').eq('user_id', user.id).order('measured_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('body_weight_logs').select('log_date, weight_kg').eq('user_id', user.id).gte('log_date', weighSinceIso.slice(0, 10)).order('log_date', { ascending: true }),
    ]);

    // ingestão média por DIA COMPLETO (NV3 §3): dia parcial (hoje, ou poucas refeições) puxava a média para baixo
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const fullDays = completeDays(summarizeIntakeDays((logs ?? []) as any[], { today: localDayISO(new Date(now)), mealsPerDay: profile?.meals_per_day ?? null }));
    const loggedDays = fullDays.length;
    const avgDailyIntakeKcal = loggedDays ? Math.round(fullDays.reduce((a, d) => a + d.calories, 0) / loggedDays) : null;

    // NU-06/07: variação de peso pela tendência ROBUSTA, e em janela à altura do
    // ruído da balança. Era "última − primeira" em 28 dias fixos: uma pesagem de
    // retenção hídrica mudava o gasto observado em ~500 kcal/dia, e o motor
    // chegava a "aplicar ajuste" com base nisso.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const weighIns = ((wl ?? []) as any[])
      .filter((w) => w.weight_kg != null)
      .map((w) => ({ t: new Date(`${w.log_date}T12:00:00Z`).getTime(), kg: Number(w.weight_kg) }));
    const calTrend = calibrationTrend(weighIns, now);
    const weightChangeKg = calTrend.usable ? calTrend.trend.trendKg : null;

    // TDEE previsto: entrada ÚNICA, igual à do /api/autopilot (NU-03). Antes
    // esta rota não passava treino nenhum, então comparava o gasto observado
    // contra um TDEE previsto de sedentário — e divergia em ~230 kcal.
    const nutritionInput = await buildNutritionInput(supabase, user.id);
    const targets = nutritionInput ? computeNutritionTargets(nutritionInput) : null;
    const predictedTdee = targets?.tdeeKcal ?? null;

    if (predictedTdee == null) return Response.json({ calibration: null, note: 'Sem dados de perfil para prever o TDEE.' });

    const periodDays = calTrend.spanDays > 0 ? calTrend.spanDays : 28;
    const loggingAdherence = Math.min(1, loggedDays / 28);
    const calibration = calibrateMetabolism({
      avgDailyIntakeKcal, loggedDays, periodDays, weightChangeKg, loggingAdherence, predictedTdee,
    });

    await logNutritionTelemetry(supabase, user.id, 'recalibration', { trend: calibration.trend, confidence: calibration.confidence, applied: calibration.applyAdjustment });
    return Response.json({ calibration, predictedTdee });
  } catch (err) {
    return Response.json(nutritionErrorPayload('NUTRITION_CONTEXT_UNAVAILABLE', err instanceof Error ? err.message : 'Erro interno', null), { status: 200 });
  }
}
