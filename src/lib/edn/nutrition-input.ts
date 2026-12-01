/**
 * NU-02 — Entrada única de nutrição.
 *
 * Monta a MESMA entrada de `computeNutritionTargets` para todas as rotas
 * (autopilot, generate-nutrition, nutrition-coach, calibration). Antes cada rota
 * montava a entrada de um jeito (peso canônico, treino real) e as metas divergiam.
 * Fonte única: peso canônico (Athlete Data Hub) + treino real dos últimos 7 dias.
 */
import { resolveMeasurement } from '@/lib/athlete-data';
import { collectBodyMeasurements } from '@/lib/athlete-data/athlete-measurements-repo';
import type { NutritionAutopilotInput } from './nutrition-autopilot';

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function buildNutritionInput(supabase: any, userId: string): Promise<NutritionAutopilotInput | null> {
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7)); // segunda-feira
  weekStart.setHours(0, 0, 0, 0);
  const d7 = new Date(Date.now() - 7 * 86400000);

  const bodyMeasP = collectBodyMeasurements(supabase, userId);
  const [{ data: profile }, { data: bio }, { data: sessions7 }, { data: cardioWeek }, { data: sessions14v }] = await Promise.all([
    supabase.from('profiles')
      .select('weight_kg, height_cm, age, gender, main_goal, weekly_frequency, work_type, cardio_frequency, meals_per_day')
      .eq('id', userId).maybeSingle(),
    supabase.from('bioimpedance_data')
      .select('weight_kg, body_fat_pct, lean_mass_kg, basal_metabolic_rate_kcal, measured_at')
      .eq('user_id', userId).order('measured_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('workout_sessions')
      .select('id, started_at').eq('user_id', userId).gte('started_at', d7.toISOString()),
    supabase.from('cardio_sessions')
      .select('distance_km').eq('user_id', userId).is('deleted_at', null).gte('created_at', weekStart.toISOString()),
    supabase.from('workout_sessions')
      .select('total_volume_kg').eq('user_id', userId).gte('started_at', new Date(Date.now() - 14 * 86400000).toISOString()),
  ]);

  if (!profile) return null;

  const cardioKmWeek = (cardioWeek ?? []).reduce((s: number, c: any) => s + (c.distance_km ?? 0), 0);
  const weeklyVolumeKg = (sessions14v ?? []).reduce((s: number, w: any) => s + (w.total_volume_kg ?? 0), 0) / 2;

  const bodyMeas = await bodyMeasP;
  if ((profile as any)?.weight_kg != null) bodyMeas.push({ metric: 'weight', value: (profile as any).weight_kg, source: 'profile', measuredAt: null });
  const canonicalWeight = resolveMeasurement('weight', bodyMeas, Date.now());

  return {
    canonicalWeightKg: canonicalWeight?.value ?? null,
    weightIsAssumed: canonicalWeight?.source === 'profile',
    bio: bio ?? null,
    training: {
      sessionsLast7: sessions7?.length ?? null,
      weeklyVolumeKg,
      cardioKmThisWeek: cardioKmWeek,
    },
    profile: {
      weight_kg: (profile as any)?.weight_kg ?? null,
      height_cm: (profile as any)?.height_cm ?? null,
      age: (profile as any)?.age ?? null,
      gender: (profile as any)?.gender ?? null,
      main_goal: (profile as any)?.main_goal ?? null,
      weekly_frequency: (profile as any)?.weekly_frequency ?? null,
      work_type: (profile as any)?.work_type ?? null,
      cardio_frequency: (profile as any)?.cardio_frequency ?? null,
      meals_per_day: (profile as any)?.meals_per_day ?? null,
    },
  };
}
