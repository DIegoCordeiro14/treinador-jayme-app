/**
 * Mutações do plano de treino pela interface (UX Evolution · Onda 3 · T-01/T-03/T-06).
 * Só escreve nas tabelas que já existem (workout_plans, workout_days, workout_exercises,
 * workout_exercise_sets) e registra versão em workout_plan_versions com o MESMO formato
 * que a execução usa (`executar/page.tsx`, "Estrutura de séries alterada na execução").
 * Nenhum motor (prescrição, descanso, geração) é tocado aqui.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkoutDay, WorkoutExerciseWithExercise, WorkoutPlan } from "@/types";
import { applySessionTrashFilter } from "@/lib/workouts/session-trash";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = SupabaseClient<any, any, any>;

/** Mesmas faixas do import (`importar/page.tsx`) e do clamp das ações do Coach (descanso 10–600 s). */
export const PLAN_LIMITS = {
  sets: { min: 1, max: 10 },
  reps: { min: 1, max: 30 },
  rest: { min: 15, max: 600, step: 15 },
} as const;

export interface ExerciseFields {
  sets: number;
  reps_min: number;
  reps_max: number;
  rest_seconds: number;
  notes: string;
}

/** Devolve a mensagem de erro em PT-BR ou null quando os campos estão válidos. */
export function validateExerciseFields(f: Pick<ExerciseFields, "sets" | "reps_min" | "reps_max" | "rest_seconds">): string | null {
  const { sets, reps_min, reps_max, rest_seconds } = f;
  if (!Number.isInteger(sets) || sets < PLAN_LIMITS.sets.min || sets > PLAN_LIMITS.sets.max) return `Séries entre ${PLAN_LIMITS.sets.min} e ${PLAN_LIMITS.sets.max}.`;
  if (!Number.isInteger(reps_min) || reps_min < PLAN_LIMITS.reps.min || reps_min > PLAN_LIMITS.reps.max) return `Repetições mínimas entre ${PLAN_LIMITS.reps.min} e ${PLAN_LIMITS.reps.max}.`;
  if (!Number.isInteger(reps_max) || reps_max < PLAN_LIMITS.reps.min || reps_max > PLAN_LIMITS.reps.max) return `Repetições máximas entre ${PLAN_LIMITS.reps.min} e ${PLAN_LIMITS.reps.max}.`;
  if (reps_min > reps_max) return "O mínimo de repetições não pode passar do máximo.";
  if (!Number.isInteger(rest_seconds) || rest_seconds < PLAN_LIMITS.rest.min || rest_seconds > PLAN_LIMITS.rest.max) return `Descanso entre ${PLAN_LIMITS.rest.min} s e ${PLAN_LIMITS.rest.max} s.`;
  return null;
}

/** Texto curto da prescrição: "4 séries · 8–12 reps · 90 s". */
export function describePrescription(f: Pick<ExerciseFields, "sets" | "reps_min" | "reps_max" | "rest_seconds">): string {
  const reps = f.reps_min === f.reps_max ? `${f.reps_min} reps` : `${f.reps_min}–${f.reps_max} reps`;
  return `${f.sets} ${f.sets === 1 ? "série" : "séries"} · ${reps} · ${formatRest(f.rest_seconds)}`;
}

export function formatRest(sec: number): string {
  if (sec >= 60 && sec % 60 === 0) return `${sec / 60} min`;
  if (sec > 60) return `${Math.floor(sec / 60)} min ${sec % 60} s`;
  return `${sec} s`;
}

/** Registra uma versão do plano (mesmo formato da execução). Falha silenciosa: a edição já foi gravada. */
export async function recordPlanVersion(supabase: SB, userId: string, planId: string | null, snapshot: Record<string, unknown>, reason: string): Promise<void> {
  try {
    await supabase.from("workout_plan_versions").insert({ user_id: userId, plan_id: planId, version: Date.now(), snapshot, reason });
  } catch { /* versão é auditoria; não bloqueia */ }
}

/** T-01 · Edição inline de um exercício do plano. */
export async function updatePlanExercise(
  supabase: SB,
  userId: string,
  planId: string,
  we: WorkoutExerciseWithExercise,
  patch: Partial<ExerciseFields>,
): Promise<{ error: string | null }> {
  const next = { sets: we.sets, reps_min: we.reps_min, reps_max: we.reps_max, rest_seconds: we.rest_seconds, notes: we.notes ?? "", ...patch };
  const invalid = validateExerciseFields(next);
  if (invalid) return { error: invalid };
  const { error } = await supabase.from("workout_exercises").update(patch).eq("id", we.id);
  if (error) return { error: "Não foi possível salvar a alteração. Tente de novo." };
  await recordPlanVersion(supabase, userId, planId, {
    workout_exercise_id: we.id,
    exercise_id: we.exercise_id,
    before: { sets: we.sets, reps_min: we.reps_min, reps_max: we.reps_max, rest_seconds: we.rest_seconds, notes: we.notes ?? "" },
    after: next,
  }, "Exercício editado na tela do treino");
  return { error: null };
}

/**
 * "Quantas repetições ainda conseguiria" (RIR alvo). Só altera as linhas de estrutura de séries
 * que já existem para o exercício (workout_exercise_sets.is_active); não cria estrutura nova.
 */
export async function updatePlannedRir(supabase: SB, userId: string, planId: string, weId: string, rir: number): Promise<{ error: string | null; updated: number }> {
  if (!Number.isInteger(rir) || rir < 0 || rir > 5) return { error: "Use um valor entre 0 e 5.", updated: 0 };
  const { data, error } = await supabase
    .from("workout_exercise_sets")
    .update({ target_rir: rir, updated_at: new Date().toISOString() })
    .eq("workout_exercise_id", weId)
    .eq("user_id", userId)
    .eq("is_active", true)
    .select("id");
  if (error) return { error: "Não foi possível salvar. Tente de novo.", updated: 0 };
  const n = data?.length ?? 0;
  if (n) await recordPlanVersion(supabase, userId, planId, { workout_exercise_id: weId, target_rir: rir }, "RIR alvo alterado na tela do treino");
  return { error: null, updated: n };
}

/** T-03 · Arrastar para reordenar: tira o item da posição `from` e insere em `to`; regrava order_index sequencial. */
export async function reorderExercises(supabase: SB, ordered: WorkoutExerciseWithExercise[], from: number, to: number): Promise<{ error: string | null }> {
  if (from === to || from < 0 || to < 0 || from >= ordered.length || to >= ordered.length) return { error: null };
  const next = [...ordered];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  const results = await Promise.all(next.map((x, idx) => supabase.from("workout_exercises").update({ order_index: idx }).eq("id", x.id)));
  if (results.some((r) => r.error)) return { error: "Não foi possível reordenar. Tente de novo." };
  return { error: null };
}

/** T-03 · Move um exercício para cima/baixo trocando order_index com o vizinho. */
export async function moveExercise(supabase: SB, ordered: WorkoutExerciseWithExercise[], weId: string, dir: -1 | 1): Promise<{ error: string | null }> {
  const i = ordered.findIndex((x) => x.id === weId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ordered.length) return { error: null };
  // Reatribui índices sequenciais para evitar empates herdados.
  const next = [...ordered];
  [next[i], next[j]] = [next[j], next[i]];
  const results = await Promise.all(next.map((x, idx) => supabase.from("workout_exercises").update({ order_index: idx }).eq("id", x.id)));
  if (results.some((r) => r.error)) return { error: "Não foi possível reordenar. Tente de novo." };
  return { error: null };
}

/** T-03 · Duplica um exercício logo abaixo do original (sem estrutura de séries personalizada). */
export async function duplicateExercise(supabase: SB, ordered: WorkoutExerciseWithExercise[], we: WorkoutExerciseWithExercise): Promise<{ error: string | null }> {
  const i = ordered.findIndex((x) => x.id === we.id);
  // abre espaço
  const after = ordered.slice(i + 1);
  await Promise.all(after.map((x, k) => supabase.from("workout_exercises").update({ order_index: i + 2 + k }).eq("id", x.id)));
  const { error } = await supabase.from("workout_exercises").insert({
    workout_day_id: we.workout_day_id, exercise_id: we.exercise_id, sets: we.sets, reps_min: we.reps_min, reps_max: we.reps_max,
    rest_seconds: we.rest_seconds, notes: we.notes ?? "", order_index: i + 1,
  });
  return { error: error ? "Não foi possível duplicar. Tente de novo." : null };
}

/** Re-insere um exercício removido (Desfazer). Mantém a posição original. */
export async function reinsertExercise(supabase: SB, we: WorkoutExerciseWithExercise): Promise<{ error: string | null; id: string | null }> {
  const { data, error } = await supabase.from("workout_exercises").insert({
    workout_day_id: we.workout_day_id, exercise_id: we.exercise_id, sets: we.sets, reps_min: we.reps_min, reps_max: we.reps_max,
    rest_seconds: we.rest_seconds, notes: we.notes ?? "", order_index: we.order_index,
  }).select("id").single();
  return { error: error ? "Não foi possível desfazer." : null, id: (data as { id: string } | null)?.id ?? null };
}

/** T-03 · Duplica um dia com todos os exercícios, no fim do plano. */
export async function duplicateDay(supabase: SB, day: WorkoutDay, allDays: WorkoutDay[]): Promise<{ error: string | null }> {
  const maxIdx = allDays.reduce((m, d) => Math.max(m, d.order_index), -1);
  const { data: nd, error } = await supabase.from("workout_days").insert({ plan_id: day.plan_id, name: `${day.name} (cópia)`, day_of_week: null, order_index: maxIdx + 1 }).select("id").single();
  if (error || !nd) return { error: "Não foi possível duplicar o dia." };
  const exs = [...(day.workout_exercises ?? [])].sort((a, b) => a.order_index - b.order_index);
  if (exs.length) {
    const { error: e2 } = await supabase.from("workout_exercises").insert(exs.map((we, i) => ({
      workout_day_id: (nd as { id: string }).id, exercise_id: we.exercise_id, sets: we.sets, reps_min: we.reps_min, reps_max: we.reps_max,
      rest_seconds: we.rest_seconds, notes: we.notes ?? "", order_index: i,
    })));
    if (e2) return { error: "O dia foi criado, mas os exercícios não copiaram." };
  }
  return { error: null };
}

/** T-03 · Duplica o plano inteiro (inativo), com dias e exercícios. Devolve o id novo. */
export async function duplicatePlan(supabase: SB, userId: string, plan: WorkoutPlan): Promise<{ error: string | null; id: string | null }> {
  const { data: np, error } = await supabase.from("workout_plans").insert({
    user_id: userId, name: `${plan.name} (cópia)`, description: plan.description ?? "", days_per_week: plan.days_per_week, goal: plan.goal, is_active: false,
  }).select("id").single();
  if (error || !np) return { error: "Não foi possível duplicar o plano.", id: null };
  const newId = (np as { id: string }).id;
  const days = [...(plan.workout_days ?? [])].sort((a, b) => a.order_index - b.order_index);
  for (const d of days) {
    const { data: nd, error: e1 } = await supabase.from("workout_days").insert({ plan_id: newId, name: d.name, day_of_week: d.day_of_week, order_index: d.order_index }).select("id").single();
    if (e1 || !nd) return { error: "O plano foi criado, mas um dos dias não copiou.", id: newId };
    const exs = [...(d.workout_exercises ?? [])].sort((a, b) => a.order_index - b.order_index);
    if (exs.length) {
      const { error: e2 } = await supabase.from("workout_exercises").insert(exs.map((we, i) => ({
        workout_day_id: (nd as { id: string }).id, exercise_id: we.exercise_id, sets: we.sets, reps_min: we.reps_min, reps_max: we.reps_max,
        rest_seconds: we.rest_seconds, notes: we.notes ?? "", order_index: i,
      })));
      if (e2) return { error: "O plano foi criado, mas alguns exercícios não copiaram.", id: newId };
    }
  }
  await recordPlanVersion(supabase, userId, newId, { duplicated_from: plan.id }, "Plano duplicado pelo atleta");
  return { error: null, id: newId };
}

/** T-06 · Renomear plano. */
export async function renamePlan(supabase: SB, planId: string, name: string): Promise<{ error: string | null }> {
  const n = name.trim();
  if (n.length < 2) return { error: "O nome precisa ter pelo menos 2 letras." };
  const { error } = await supabase.from("workout_plans").update({ name: n }).eq("id", planId);
  return { error: error ? "Não foi possível renomear. Tente de novo." : null };
}

/** T-06 · Renomear dia. */
export async function renameDay(supabase: SB, dayId: string, name: string): Promise<{ error: string | null }> {
  const n = name.trim();
  if (n.length < 1) return { error: "Dê um nome ao dia." };
  const { error } = await supabase.from("workout_days").update({ name: n }).eq("id", dayId);
  return { error: error ? "Não foi possível renomear. Tente de novo." : null };
}

/** T-06 · Adicionar dia vazio no fim. */
export async function addDay(supabase: SB, planId: string, allDays: WorkoutDay[], name?: string): Promise<{ error: string | null; id: string | null }> {
  const maxIdx = allDays.reduce((m, d) => Math.max(m, d.order_index), -1);
  const letter = String.fromCharCode(65 + Math.min(25, allDays.length));
  const { data, error } = await supabase.from("workout_days").insert({ plan_id: planId, name: (name ?? "").trim() || `Treino ${letter}`, day_of_week: null, order_index: maxIdx + 1 }).select("id").single();
  return { error: error ? "Não foi possível adicionar o dia." : null, id: (data as { id: string } | null)?.id ?? null };
}

/** T-04 · Excluir dia (cascata do banco remove os exercícios; sessões ficam, com workout_day_id = null). */
export async function deleteDay(supabase: SB, dayId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from("workout_days").delete().eq("id", dayId);
  return { error: error ? "Não foi possível excluir o dia. Tente de novo." : null };
}

/**
 * T-06 · Arquivar plano. Com a coluna `archived_at` disponível (Onda 3 ligada) grava o carimbo;
 * sem ela, só desativa. Nunca apaga nada.
 */
export async function archivePlan(supabase: SB, planId: string, withStamp: boolean): Promise<{ error: string | null }> {
  const patch: Record<string, unknown> = { is_active: false };
  if (withStamp) patch.archived_at = new Date().toISOString();
  let { error } = await supabase.from("workout_plans").update(patch).eq("id", planId);
  if (error && withStamp) {
    // Coluna ainda não aplicada no banco: cai para o comportamento antigo.
    ({ error } = await supabase.from("workout_plans").update({ is_active: false }).eq("id", planId));
  }
  return { error: error ? "Não foi possível arquivar. Tente de novo." : null };
}

export async function restorePlan(supabase: SB, planId: string): Promise<{ error: string | null }> {
  let { error } = await supabase.from("workout_plans").update({ archived_at: null }).eq("id", planId);
  if (error) ({ error } = await supabase.from("workout_plans").update({ is_active: false }).eq("id", planId));
  return { error: error ? "Não foi possível restaurar. Tente de novo." : null };
}

/** Ativa um plano e desativa os demais do usuário (mesma regra de `treinos/page.tsx`). */
export async function activatePlan(supabase: SB, userId: string, planId: string): Promise<{ error: string | null }> {
  const a = await supabase.from("workout_plans").update({ is_active: false }).eq("user_id", userId);
  const b = await supabase.from("workout_plans").update({ is_active: true }).eq("id", planId);
  return { error: a.error || b.error ? "Não foi possível ativar o plano." : null };
}

/** Lê a data da última sessão de um plano (texto do cabeçalho "última: ter 05/12"). */
export async function lastSessionOfPlan(supabase: SB, userId: string, planId: string): Promise<string | null> {
  const { data } = await applySessionTrashFilter(supabase.from("workout_sessions").select("started_at")).eq("user_id", userId).eq("plan_id", planId).order("started_at", { ascending: false }).limit(1).maybeSingle();
  return (data as { started_at: string } | null)?.started_at ?? null;
}

export function isArchived(plan: WorkoutPlan): boolean {
  return !!(plan as WorkoutPlan & { archived_at?: string | null }).archived_at;
}
