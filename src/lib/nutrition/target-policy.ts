// src/lib/nutrition/target-policy.ts
// ─────────────────────────────────────────────────────────────────────────────
// UX Evolution · Onda 5 (N-05/N-06, 11 §6.3) — política da meta de nutrição.
//
// Hoje a meta vive em `profiles.calorie_target` e o Autopilot propõe mudanças por
// `pendingTargets`. O que faltava era o atleta poder dizer "a meta é minha" (manual),
// "não mexa agora" (pausada) ou "volta a calcular" (auto) — e o Autopilot respeitar.
//
//  mode 'auto'   → Autopilot propõe/aplica como hoje (sempre com confirmação).
//  mode 'manual' → meta digitada pelo atleta/coach; o Autopilot NÃO sobrescreve nem
//                  propõe até o atleta tocar "Usar meta calculada".
//  mode 'paused' → a meta vigente fica congelada; nenhuma proposta nasce.
//
// Colunas aditivas de PROPOSAL_ux_onda5_nutricao_peso.sql: `nutrition_target_mode`,
// `nutrition_target_set_by`, `nutrition_target_note`. Sem a migração, a leitura
// devolve 'auto' (comportamento de hoje) e a gravação cai para as colunas antigas.
//
// Isomórfica: recebe o SupabaseClient; não importa next/headers. Puro onde dá.
// ─────────────────────────────────────────────────────────────────────────────

import type { SupabaseClient } from '@supabase/supabase-js';

export type TargetMode = 'auto' | 'manual' | 'paused';
export type TargetSetBy = 'user' | 'coach' | 'autopilot';

export interface TargetPolicy {
  mode: TargetMode;
  calorieTarget: number | null;
  proteinG: number | null;
  waterMl: number | null;
  setBy: TargetSetBy | null;
  setAt: string | null;
  note: string | null;
  /** As colunas da Onda 5 existem no banco. */
  hasPolicyColumns: boolean;
}

export interface SetNutritionTargetInput {
  calorieTarget?: number | null;
  proteinG?: number | null;
  mode: TargetMode;
  setBy: TargetSetBy;
  note?: string | null;
}

export interface SafeRange { minKcal: number; maxKcal: number; basis: string }

// Limites do motor (nutrition-autopilot / NU-01): piso = TMB (nunca abaixo de 1.200 F / 1.500 M),
// teto = TDEE + 500 kcal (superávit máximo que o motor prescreve). Sem TMB/TDEE, usa o peso:
// 22 kcal/kg como gasto em repouso aproximado e 2× isso como teto. Documentado em 14 §4.3.
const FLOOR_FEMALE = 1200;
const FLOOR_MALE = 1500;
const SURPLUS_CEILING_KCAL = 500;

/** Faixa segura para a meta manual. Puro. */
export function safeRange(ctx: { tdee?: number | null; bmr?: number | null; weightKg?: number | null; gender?: string | null }): SafeRange {
  const sexFloor = ctx.gender === 'female' ? FLOOR_FEMALE : FLOOR_MALE;
  const bmr = ctx.bmr && ctx.bmr > 0 ? ctx.bmr : ctx.weightKg && ctx.weightKg > 0 ? ctx.weightKg * 22 : null;
  const tdee = ctx.tdee && ctx.tdee > 0 ? ctx.tdee : bmr ? bmr * 1.4 : null;
  const minKcal = Math.round(Math.max(sexFloor, bmr ?? sexFloor) / 10) * 10;
  const maxKcal = Math.round(Math.max(minKcal + 300, (tdee ?? minKcal * 1.6) + SURPLUS_CEILING_KCAL) / 10) * 10;
  const basis = ctx.bmr && ctx.tdee
    ? 'piso = seu gasto em repouso; teto = gasto diário estimado + 500 kcal'
    : ctx.weightKg
      ? 'faixa aproximada pelo peso (sem gasto medido)'
      : 'faixa padrão de segurança';
  return { minKcal, maxKcal, basis };
}

/** Valida uma meta manual contra a faixa: devolve o aviso a mostrar (ou null). */
export function targetWarning(kcal: number, range: SafeRange): string | null {
  if (kcal < range.minKcal) return `Abaixo do piso seguro (${range.minKcal} kcal). Comer menos que o gasto em repouso por muito tempo derruba treino e recuperação.`;
  if (kcal > range.maxKcal) return `Acima do teto (${range.maxKcal} kcal). Superávit maior que 500 kcal/dia vira gordura mais do que músculo.`;
  return null;
}

const POLICY_COLS = 'calorie_target, target_protein_g, water_target_ml, calorie_target_set_at, nutrition_target_mode, nutrition_target_set_by, nutrition_target_note';
const LEGACY_COLS = 'calorie_target, target_protein_g, water_target_ml, calorie_target_set_at';

/** Lê a política vigente. Sem as colunas novas → 'auto'. Nunca lança. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getTargetPolicy(supabase: SupabaseClient<any, any, any>, userId: string): Promise<TargetPolicy> {
  const empty: TargetPolicy = { mode: 'auto', calorieTarget: null, proteinG: null, waterMl: null, setBy: null, setAt: null, note: null, hasPolicyColumns: false };
  try {
    const full = await supabase.from('profiles').select(POLICY_COLS).eq('id', userId).maybeSingle();
    if (!full.error && full.data) {
      const d = full.data as Record<string, unknown>;
      const mode = (['auto', 'manual', 'paused'] as const).find((m) => m === d.nutrition_target_mode) ?? 'auto';
      return {
        mode, hasPolicyColumns: true,
        calorieTarget: d.calorie_target == null ? null : Number(d.calorie_target),
        proteinG: d.target_protein_g == null ? null : Number(d.target_protein_g),
        waterMl: d.water_target_ml == null ? null : Number(d.water_target_ml),
        setBy: (['user', 'coach', 'autopilot'] as const).find((s) => s === d.nutrition_target_set_by) ?? null,
        setAt: (d.calorie_target_set_at as string | null) ?? null,
        note: (d.nutrition_target_note as string | null) ?? null,
      };
    }
    const legacy = await supabase.from('profiles').select(LEGACY_COLS).eq('id', userId).maybeSingle();
    if (legacy.error || !legacy.data) return empty;
    const d = legacy.data as Record<string, unknown>;
    return {
      ...empty,
      calorieTarget: d.calorie_target == null ? null : Number(d.calorie_target),
      proteinG: d.target_protein_g == null ? null : Number(d.target_protein_g),
      waterMl: d.water_target_ml == null ? null : Number(d.water_target_ml),
      setAt: (d.calorie_target_set_at as string | null) ?? null,
    };
  } catch { return empty; }
}

/**
 * Grava meta + modo. `calorieTarget` ausente mantém a vigente (ex.: só pausar).
 * Com a migração aplicada grava mode/set_by/note; sem ela, grava só o que existe.
 */
export async function setNutritionTarget(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  userId: string,
  input: SetNutritionTargetInput,
): Promise<{ ok: boolean; message?: string; policy?: TargetPolicy }> {
  const patch: Record<string, unknown> = {};
  if (input.calorieTarget !== undefined) {
    if (input.calorieTarget != null && (!Number.isFinite(input.calorieTarget) || input.calorieTarget < 500 || input.calorieTarget > 8000)) {
      return { ok: false, message: 'Meta de calorias fora do possível (500 a 8.000 kcal).' };
    }
    patch.calorie_target = input.calorieTarget == null ? null : Math.round(input.calorieTarget);
    patch.calorie_target_set_at = new Date().toISOString();
  }
  if (input.proteinG !== undefined) {
    if (input.proteinG != null && (!Number.isFinite(input.proteinG) || input.proteinG < 20 || input.proteinG > 500)) {
      return { ok: false, message: 'Meta de proteína fora do possível (20 a 500 g).' };
    }
    patch.target_protein_g = input.proteinG == null ? null : Math.round(input.proteinG);
  }
  const policyPatch = { ...patch, nutrition_target_mode: input.mode, nutrition_target_set_by: input.setBy, nutrition_target_note: input.note ?? null };
  try {
    let { error } = await supabase.from('profiles').update(policyPatch).eq('id', userId);
    if (error) {
      // colunas da Onda 5 ainda não existem: grava o que há (a meta não se perde)
      if (Object.keys(patch).length === 0) return { ok: false, message: 'Aplique a migração da Onda 5 para pausar ou fixar a meta.' };
      ({ error } = await supabase.from('profiles').update(patch).eq('id', userId));
      if (error) ({ error } = await supabase.from('profiles').update({ calorie_target: patch.calorie_target, target_protein_g: patch.target_protein_g }).eq('id', userId));
      if (error) return { ok: false, message: error.message };
    }
    return { ok: true, policy: await getTargetPolicy(supabase, userId) };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Não foi possível salvar a meta.' };
  }
}

/** O Autopilot pode propor/aplicar meta nova? (manual/pausada travam até "Usar meta calculada".) */
export function autopilotMayPropose(policy: Pick<TargetPolicy, 'mode'>): boolean {
  return policy.mode === 'auto';
}

export const MODE_LABEL: Record<TargetMode, string> = { auto: 'calculada pelo app', manual: 'definida por você', paused: 'pausada' };
export const SET_BY_LABEL: Record<TargetSetBy, string> = { user: 'você', coach: 'o Coach', autopilot: 'o cálculo automático' };
