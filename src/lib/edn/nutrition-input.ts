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
import { weeklyCardioNetKcal } from './cardio-energy-engine';
import { energyModalityOf, modalityFromText, type EnergyModality } from '../sports/legacy-map';
import { loadMultisportColumns } from '../sports/persist';
import { pickDailyEnergySource } from '../sports/dedup';
import { applySessionTrashFilter } from '@/lib/workouts/session-trash';

/**
 * Tipos de cardio do banco → modalidade do motor de energia.
 * Fase 1: deriva do catálogo único (texto → modalityId → modalidade de energia). Quando a linha já tem
 * `modality_id`, passe-o em `modalityId` e o texto livre é ignorado.
 */
export function normalizeModality(type: string | null | undefined, modalityId?: string | null): EnergyModality {
  if (modalityId) return energyModalityOf(modalityId);
  const t = String(type ?? '').trim();
  if (!t) return 'other';
  return energyModalityOf(modalityFromText(t));
}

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
  /** Gasto LÍQUIDO de cardio nos últimos 7 dias (kcal) — NU-13. */
  cardioNetKcalWeek?: number | null;
  /** Fase 2 (11 §2): fonte de energia escolhida por dia (auditoria do invariante 7). */
  energySources?: { day: string; source: 'wearable_total' | 'sessions'; kcal: number }[] | null;
}

/**
 * Fase 2 (11 §2): por dia, usa o total ATIVO do relógio (total diário − basal) quando ele existe; senão a soma
 * líquida das sessões. Nunca os dois. Devolve `override` (kcal líquidas da semana) só quando algum dia veio do relógio.
 */
export function pickWeeklyEnergySources(
  sessions: { performed_at?: string | null; created_at?: string | null; calories_burned?: number | null; duration_min?: number | null }[],
  wearableDaily: { day: string; kcal: number }[],
  bmrKcalPerDay: number | null,
): { days: { day: string; source: 'wearable_total' | 'sessions'; kcal: number }[]; override: number | null } {
  const byDay = new Map<string, number>();
  for (const s of sessions) {
    const day = String(s.performed_at ?? s.created_at ?? '').slice(0, 10); if (!day) continue;
    const gross = s.calories_burned ?? 0;
    const basal = bmrKcalPerDay && s.duration_min ? (bmrKcalPerDay / 1440) * s.duration_min : 0;
    byDay.set(day, (byDay.get(day) ?? 0) + Math.max(0, gross - basal));
  }
  const wearByDay = new Map(wearableDaily.map((w) => [w.day, w.kcal]));
  const days = new Set([...byDay.keys(), ...wearByDay.keys()]);
  const out: { day: string; source: 'wearable_total' | 'sessions'; kcal: number }[] = [];
  let usedWearable = false;
  for (const day of [...days].sort()) {
    const wTotal = wearByDay.get(day);
    if (wTotal != null && bmrKcalPerDay && wTotal >= bmrKcalPerDay) { usedWearable = true; const pick = pickDailyEnergySource(Math.round(wTotal - bmrKcalPerDay), byDay.get(day) ?? 0); out.push({ day, ...pick }); }
    else out.push({ day, source: 'sessions', kcal: Math.round(byDay.get(day) ?? 0) });
  }
  return { days: out, override: usedWearable ? out.reduce((a, d) => a + d.kcal, 0) : null };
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
      cardioNetKcalWeek: ctx.cardioNetKcalWeek ?? null,
      energySources: ctx.energySources ?? null,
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
    applySessionTrashFilter(supabase.from('workout_sessions')
      .select('id, started_at')).eq('user_id', userId).gte('started_at', d7.toISOString()),
    supabase.from('cardio_sessions')
      // NU-13: duração/FC/modalidade entram para o gasto LÍQUIDO (não só km)
      .select('id, distance_km, duration_min, avg_heart_rate, avg_hr, calories_burned, type, intensity, performed_at, created_at')
      .eq('user_id', userId).is('deleted_at', null).gte('created_at', d7.toISOString()),
    applySessionTrashFilter(supabase.from('workout_sessions')
      .select('total_volume_kg')).eq('user_id', userId).gte('started_at', new Date(Date.now() - 14 * 86400000).toISOString()),
  ]);

  if (!profile) return null;

  // Fase 2 (11 §2): modalidade canônica, tipo de energia (ativa × total) e fonte diária — dedup de fontes antes do cálculo.
  // Colunas da Fase 1 em consulta separada (vazio sem a migração); total diário do relógio em wearable_metrics.
  const ms = await loadMultisportColumns(supabase, userId, d7.toISOString());
  const msById: Record<string, any> = {}; for (const r of ms.rows) msById[r.id] = r;
  let wearableDaily: { day: string; kcal: number }[] = [];
  try {
    const { data: wmRows } = await supabase.from('wearable_metrics').select('recorded_at, calories_kcal').eq('user_id', userId).gte('recorded_at', d7.toISOString());
    wearableDaily = (wmRows ?? []).filter((w: any) => w.calories_kcal != null && w.calories_kcal > 0).map((w: any) => ({ day: String(w.recorded_at).slice(0, 10), kcal: Number(w.calories_kcal) }));
  } catch { wearableDaily = []; }

  const cardioKmWeek = (cardioWeek ?? []).reduce((s: number, c: any) => s + (c.distance_km ?? 0), 0);
  const weeklyVolumeKg = (sessions14v ?? []).reduce((s: number, w: any) => s + (w.total_volume_kg ?? 0), 0) / 2;

  const bodyMeas = await bodyMeasP;
  if ((profile as any)?.weight_kg != null) bodyMeas.push({ metric: 'weight', value: (profile as any).weight_kg, source: 'profile', measuredAt: null });
  const canonicalWeight = resolveMeasurement('weight', bodyMeas, Date.now());

  // NU-13: gasto LÍQUIDO de cardio da semana pelo motor de energia de cardio
  // (wearable → FC → MET → distância), com a taxa basal do tempo de treino
  // descontada. Antes a nutrição estimava cardio por um bônus no fator de
  // atividade com teto de +0,12, que cobria ~55% do custo de quem corre 40 km.
  const weightForEnergy = canonicalWeight?.value ?? (bio as any)?.weight_kg ?? (profile as any)?.weight_kg ?? null;
  const bmrForEnergy = (bio as any)?.basal_metabolic_rate_kcal
    ?? (weightForEnergy != null
      ? ((profile as any)?.gender === 'female'
        ? 10 * weightForEnergy + 6.25 * ((profile as any)?.height_cm ?? 175) - 5 * ((profile as any)?.age ?? 30) - 161
        : 10 * weightForEnergy + 6.25 * ((profile as any)?.height_cm ?? 175) - 5 * ((profile as any)?.age ?? 30) + 5)
      : null);
  const cardioNet = weeklyCardioNetKcal(
    (cardioWeek ?? []).map((c: any) => ({
      wearableKcal: c.calories_burned ?? null,
      weightKg: weightForEnergy,
      age: (profile as any)?.age ?? null,
      gender: (profile as any)?.gender ?? null,
      durationMin: c.duration_min ?? null,
      distanceKm: c.distance_km ?? null,
      avgHr: c.avg_heart_rate ?? c.avg_hr ?? null,
      modality: normalizeModality(c.type, c.id ? msById[c.id]?.modality_id ?? null : null),
      modalityId: c.id ? msById[c.id]?.modality_id ?? null : null,
      energyKind: c.id ? msById[c.id]?.energy_kind ?? null : null,
      intensity: c.intensity ?? null,
    })),
    { bmrKcalPerDay: bmrForEnergy },
  );
  // Fonte do dia (invariante 7): total do relógio OU sessões, nunca os dois. Só substitui quando o relógio
  // cobriu o dia inteiro (total diário) e esse total é ≥ basal; a decisão fica registrada para auditoria.
  const energyDays = pickWeeklyEnergySources((cardioWeek ?? []) as any[], wearableDaily, bmrForEnergy);

  return buildNutritionAutopilotInput({
    canonicalWeightKg: canonicalWeight?.value ?? null,
    weightIsAssumed: canonicalWeight?.source === 'profile',
    bio: bio ?? null,
    sessionsLast7: sessions7?.length ?? null,
    weeklyVolumeKg,
    cardioKm7: cardioKmWeek,
    cardioNetKcalWeek: energyDays.override != null ? energyDays.override : cardioNet.netKcalWeek,
    energySources: energyDays.days,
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
