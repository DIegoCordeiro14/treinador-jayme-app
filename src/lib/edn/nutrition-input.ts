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

/**
 * NU-03 — parte PURA da entrada única: dado o contexto já lido do banco, monta a
 * entrada de `computeNutritionTargets`. Fica separada do I/O para que a
 * auditoria metodológica possa medir exatamente o que as rotas usam, sem
 * replicar o mapeamento (era aí que as 4 rotas divergiam: janela de cardio,
 * peso canônico presente ou não, treino real ou frequência do perfil).
 */
export interface NutritionInputContext {
  profile: NutritionAutopilotInput['profile'];
  bio: NutritionAutopilotInput['bio'];
  canonicalWeightKg: number | null;
  weightIsAssumed: boolean;
  /** Treinos de força nos últimos 7 dias (janela móvel, nunca semana-calendário). */
  sessionsLast7: number | null;
  /** Volume semanal médio (kg) dos últimos 14 dias. */
  weeklyVolumeKg: number | null;
  /** Km de cardio nos últimos 7 dias (janela móvel — NU-14). */
  cardioKm7: number | null;
}

export function buildNutritionAutopilotInput(ctx: NutritionInputContext): NutritionAutopilotInput {
  return {
    canonicalWeightKg: ctx.canonicalWeightKg,
    weightIsAssumed: ctx.weightIsAssumed,
    bio: ctx.bio,
    training: {
      sessionsLast7: ctx.sessionsLast7,
      weeklyVolumeKg: ctx.weeklyVolumeKg,
      cardioKmThisWeek: ctx.cardioKm7,
    },
    profile: ctx.profile,
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function buildNutritionInput(supabase: any, userId: string): Promise<NutritionAutopilotInput | null> {
  // NU-14: janela MÓVEL de 7 dias para o cardio. Na semana-calendário, a meta
  // caía toda segunda-feira (o km zerava) e subia depois de correr — oscilação
  // que vinha do calendário, não do atleta.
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
      .select('distance_km').eq('user_id', userId).is('deleted_at', null).gte('created_at', d7.toISOString()),
    supabase.from('workout_sessions')
      .select('total_volume_kg').eq('user_id', userId).gte('started_at', new Date(Date.now() - 14 * 86400000).toISOString()),
  ]);

  if (!profile) return null;

  const cardioKmWeek = (cardioWeek ?? []).reduce((s: number, c: any) => s + (c.distance_km ?? 0), 0);
  const weeklyVolumeKg = (sessions14v ?? []).reduce((s: number, w: any) => s + (w.total_volume_kg ?? 0), 0) / 2;

  const bodyMeas = await bodyMeasP;
  if ((profile as any)?.weight_kg != null) bodyMeas.push({ metric: 'weight', value: (profile as any).weight_kg, source: 'profile', measuredAt: null });
  const canonicalWeight = resolveMeasurement('weight', bodyMeas, Date.now());

  return buildNutritionAutopilotInput({
    canonicalWeightKg: canonicalWeight?.value ?? null,
    weightIsAssumed: canonicalWeight?.source === 'profile',
    bio: bio ?? null,
    sessionsLast7: sessions7?.length ?? null,
    weeklyVolumeKg,
    cardioKm7: cardioKmWeek,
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
  });
}
