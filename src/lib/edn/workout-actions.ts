/**
 * EDN Workout Actions — V6.6
 * Executa, de verdade, as modificações de treino que o Coach EDN confirma no chat.
 *
 * O agente Treinador emite uma diretiva machine-readable no fim da resposta
 * (ver agents.ts / ai-coach/route.ts). Este módulo aplica essas ações no banco,
 * SEMPRE validando que o plano/dia pertence ao usuário autenticado.
 *
 * Tipos de ação:
 *  - substitute_exercise : troca um exercício de um dia por outro da biblioteca
 *  - add_exercise        : adiciona um exercício a um dia
 *  - remove_exercise     : remove um exercício de um dia
 *  - reschedule_workouts : reprograma o calendário (schedule_config) do plano ativo
 */
import { invalidateAthleteContext } from '@/lib/edn/athlete-context';
import { getModality, labelOf, metricsFamilyOf } from '../sports/catalog';
import { legacySportTypeOf } from '../sports/legacy-map';
import { probeMultisportSchema } from '../sports/persist';
import { reconcileRealized, createPlannedOrSeries, cancelPlannedScoped, reclassifyActivity, linkPlannedToRealized, unlinkPlanned, T_PLANNED, T_RECURRENCES, T_OVERRIDES } from '../sports/calendar-io';
import { logTimeline } from '@/lib/athlete-os/timeline';
import { logDecision } from '@/lib/edn/decision-log';
import { computeExerciseDeload, deloadSignal, type DeloadSetRecord } from '@/lib/edn/deload-engine';
import { computeFingerprint } from '@/lib/cardio/activity-fingerprint';
import { computeCardioRecommendationPatch } from '@/lib/edn/cardio-recommendation';
import { evaluateExerciseSafety } from '@/lib/edn/physical-condition-engine';
import { normalizeRegion, type PhysicalCondition, type ConditionStatus } from '@/lib/edn/condition-mapping';

import type { WorkoutAction, WorkoutActionType } from './workout-action-types';
import { blockModulation } from './training-block-engine';
// UX Onda 6 (17 CO-07): peso e meta de nutrição passam pelo mesmo portão, usando as portas
// únicas da Onda 5 (logWeight / setNutritionTarget). Atrás de uxWave(6) também no servidor.
import { uxWave } from '@/lib/ux-flags';
import { logWeight } from '@/lib/weight/log-weight';
import { setNutritionTarget, getTargetPolicy, safeRange, targetWarning } from '@/lib/nutrition/target-policy';
export type { WorkoutAction, WorkoutActionType } from './workout-action-types';

export interface WorkoutActionResult {
  ok: boolean;
  message: string;
}

const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

/** Confirma que o dia pertence a um plano do usuário; retorna plan_id ou null. */
async function ownsDay(supabase: any, userId: string, dayId: string): Promise<string | null> {
  const { data } = await supabase
    .from('workout_days')
    .select('id, plan_id, workout_plans!inner(user_id)')
    .eq('id', dayId)
    .maybeSingle();
  if (!data) return null;
  const ownerId = (data as any).workout_plans?.user_id;
  return ownerId === userId ? (data as any).plan_id : null;
}

/** Confirma que o plano pertence ao usuário. */
async function ownsPlan(supabase: any, userId: string, planId: string): Promise<boolean> {
  const { data } = await supabase
    .from('workout_plans')
    .select('id, user_id')
    .eq('id', planId)
    .maybeSingle();
  return !!data && (data as any).user_id === userId;
}

/** Confirma que o exercício existe na biblioteca; retorna o nome ou null. */
async function exerciseName(supabase: any, exerciseId: string): Promise<string | null> {
  const { data } = await supabase.from('exercises').select('id, name').eq('id', exerciseId).maybeSingle();
  return data ? (data as any).name : null;
}

/** Normaliza o status livre do banco para o enum do motor de segurança. */
function normConditionStatus(raw: string | null | undefined): ConditionStatus {
  const s = (raw ?? '').toLowerCase();
  if (/reabil|rehab/.test(s)) return 'rehab';
  if (/recover|recupera/.test(s)) return 'recovering';
  if (/cleared|liberad|alta/.test(s)) return 'cleared';
  if (/partial|parcial/.test(s)) return 'partial';
  if (/injur|lesa|lesã|acute|agud|fratura|entorse/.test(s)) return 'recovering';
  return 'unknown';
}

/** Condições físicas ATIVAS e CONFIRMADAS do usuário (SF-04: só user_confirmed === true). */
async function confirmedConditions(supabase: any, userId: string): Promise<PhysicalCondition[]> {
  try {
    const { data } = await supabase
      .from('physical_conditions')
      .select('id, body_region, status, restricted_movements, user_confirmed, active')
      .eq('user_id', userId);
    return (data ?? [])
      .filter((c: any) => c.user_confirmed === true && c.active !== false)
      .map((c: any): PhysicalCondition => ({
        id: c.id,
        conditionType: 'other',
        bodyRegion: normalizeRegion(c.body_region),
        side: 'na',
        status: normConditionStatus(c.status),
        restrictedMovements: c.restricted_movements ?? [],
        userConfirmed: true,
      }));
  } catch { return []; }
}

/**
 * Portão de segurança para ações do Coach que colocam um exercício no plano (SF-01).
 * Retorna uma mensagem de bloqueio se o exercício for `restricted` por condição confirmada;
 * null se puder seguir.
 */
async function exerciseSafetyBlock(supabase: any, userId: string, name: string): Promise<string | null> {
  const conditions = await confirmedConditions(supabase, userId);
  if (conditions.length === 0) return null;
  const r = evaluateExerciseSafety({ name }, conditions);
  if (r.status !== 'restricted') return null;
  const motivo = r.reasons[0] ?? 'conflita com uma condição física ativa';
  return `Não apliquei **${name}**: ${motivo} Escolha uma alternativa que não exija essa região, ou ajuste a condição em Condições.`;
}

async function activePlanId(supabase: any, userId: string): Promise<string | null> {
  const { data } = await supabase.from('workout_plans').select('id').eq('user_id', userId).eq('is_active', true).maybeSingle();
  return data ? (data as any).id : null;
}

async function logCoachDecision(supabase: any, userId: string, domain: string, decision: string, reason?: string): Promise<void> {
  try { await supabase.from('coach_decisions').insert({ user_id: userId, domain, decision, reason: reason ?? null }); } catch { /* tabela pode faltar */ }
}

async function applyOne(supabase: any, userId: string, a: WorkoutAction): Promise<WorkoutActionResult> {
  switch (a.type) {
    // ── Substituir exercício ────────────────────────────────────────────────
    case 'substitute_exercise': {
      if (!a.dayId || !a.exerciseId || !a.newExerciseId)
        return { ok: false, message: 'Substituição: faltam dayId, exerciseId ou newExerciseId.' };
      if (!(await ownsDay(supabase, userId, a.dayId)))
        return { ok: false, message: 'Substituição: dia não encontrado ou não pertence a você.' };
      const newName = await exerciseName(supabase, a.newExerciseId);
      if (!newName) return { ok: false, message: 'Substituição: exercício novo não existe na biblioteca.' };

      const block = await exerciseSafetyBlock(supabase, userId, newName);
      if (block) return { ok: false, message: block };

      const { data: row } = await supabase
        .from('workout_exercises')
        .select('id, sets, reps_min, reps_max, rest_seconds')
        .eq('workout_day_id', a.dayId)
        .eq('exercise_id', a.exerciseId)
        .maybeSingle();
      if (!row) return { ok: false, message: 'Substituição: exercício atual não encontrado nesse dia.' };

      const patch: Record<string, unknown> = { exercise_id: a.newExerciseId };
      if (a.sets != null) patch.sets = clampInt(a.sets, 1, 10, (row as any).sets);
      if (a.repsMin != null) patch.reps_min = clampInt(a.repsMin, 1, 50, (row as any).reps_min);
      if (a.repsMax != null) patch.reps_max = clampInt(a.repsMax, 1, 50, (row as any).reps_max);
      if (a.restSeconds != null) patch.rest_seconds = clampInt(a.restSeconds, 10, 600, (row as any).rest_seconds);

      const { error } = await supabase.from('workout_exercises').update(patch).eq('id', (row as any).id);
      if (error) return { ok: false, message: `Substituição falhou: ${error.message}` };
      return { ok: true, message: `Exercício substituído por **${newName}** no plano.` };
    }

    // ── Adicionar exercício ─────────────────────────────────────────────────
    case 'add_exercise': {
      if (!a.dayId || !a.newExerciseId)
        return { ok: false, message: 'Adição: faltam dayId ou newExerciseId.' };
      if (!(await ownsDay(supabase, userId, a.dayId)))
        return { ok: false, message: 'Adição: dia não encontrado ou não pertence a você.' };
      const newName = await exerciseName(supabase, a.newExerciseId);
      if (!newName) return { ok: false, message: 'Adição: exercício não existe na biblioteca.' };

      const block = await exerciseSafetyBlock(supabase, userId, newName);
      if (block) return { ok: false, message: block };

      const { data: last } = await supabase
        .from('workout_exercises')
        .select('order_index')
        .eq('workout_day_id', a.dayId)
        .order('order_index', { ascending: false })
        .limit(1)
        .maybeSingle();
      const nextOrder = last ? ((last as any).order_index ?? 0) + 1 : 0;

      const { error } = await supabase.from('workout_exercises').insert({
        workout_day_id: a.dayId,
        exercise_id: a.newExerciseId,
        sets: clampInt(a.sets, 1, 10, 3),
        reps_min: clampInt(a.repsMin, 1, 50, 8),
        reps_max: clampInt(a.repsMax, 1, 50, 12),
        rest_seconds: clampInt(a.restSeconds, 10, 600, 90),
        order_index: nextOrder,
      });
      if (error) return { ok: false, message: `Adição falhou: ${error.message}` };
      return { ok: true, message: `**${newName}** adicionado ao treino.` };
    }

    // ── Montar o dia inteiro (importar treino do Coach para o plano) ─────────
    case 'set_day_exercises': {
      if (!a.dayId || !Array.isArray(a.exercises) || a.exercises.length === 0)
        return { ok: false, message: 'Montagem: faltam dayId ou a lista de exercícios.' };
      if (!(await ownsDay(supabase, userId, a.dayId)))
        return { ok: false, message: 'Montagem: dia não encontrado ou não pertence a você.' };
      // valida quais IDs existem na biblioteca
      const ids = a.exercises.map(e => e.exerciseId).filter(Boolean);
      const { data: valid } = await supabase.from('exercises').select('id').in('id', ids);
      const validSet = new Set((valid ?? []).map((r: any) => r.id));
      const rows = a.exercises
        .filter(e => validSet.has(e.exerciseId))
        .map((e, i) => ({
          workout_day_id: a.dayId,
          exercise_id: e.exerciseId,
          sets: clampInt(e.sets, 1, 10, 3),
          reps_min: clampInt(e.repsMin, 1, 50, 8),
          reps_max: clampInt(e.repsMax, 1, 50, 12),
          rest_seconds: clampInt(e.restSeconds, 10, 600, 90),
          order_index: i,
        }));
      if (rows.length === 0) return { ok: false, message: 'Montagem: nenhum exercício válido (IDs não conferem com a biblioteca).' };
      // substitui o dia inteiro pelos exercícios montados
      await supabase.from('workout_exercises').delete().eq('workout_day_id', a.dayId).then(() => {}, () => {});
      const { error } = await supabase.from('workout_exercises').insert(rows);
      if (error) return { ok: false, message: `Montagem falhou: ${error.message}` };
      return { ok: true, message: `Treino montado no plano: ${rows.length} exercício(s).` };
    }

    // ── Remover exercício ───────────────────────────────────────────────────
    case 'remove_exercise': {
      if (!a.dayId || !a.exerciseId)
        return { ok: false, message: 'Remoção: faltam dayId ou exerciseId.' };
      if (!(await ownsDay(supabase, userId, a.dayId)))
        return { ok: false, message: 'Remoção: dia não encontrado ou não pertence a você.' };
      const { data: row } = await supabase
        .from('workout_exercises')
        .select('id')
        .eq('workout_day_id', a.dayId)
        .eq('exercise_id', a.exerciseId)
        .maybeSingle();
      if (!row) return { ok: false, message: 'Remoção: exercício não encontrado nesse dia.' };
      const { error } = await supabase.from('workout_exercises').delete().eq('id', (row as any).id);
      if (error) return { ok: false, message: `Remoção falhou: ${error.message}` };
      return { ok: true, message: 'Exercício removido do treino.' };
    }

    // ── Reprogramar calendário ──────────────────────────────────────────────
    case 'reschedule_workouts': {
      let planId = a.planId ?? null;
      if (planId) {
        if (!(await ownsPlan(supabase, userId, planId)))
          return { ok: false, message: 'Reprogramação: plano não pertence a você.' };
      } else {
        const { data: active } = await supabase
          .from('workout_plans')
          .select('id')
          .eq('user_id', userId)
          .eq('is_active', true)
          .maybeSingle();
        planId = active ? (active as any).id : null;
      }
      if (!planId) return { ok: false, message: 'Reprogramação: nenhum plano ativo encontrado.' };

      const { data: plan } = await supabase
        .from('workout_plans')
        .select('schedule_config')
        .eq('id', planId)
        .maybeSingle();
      const current = ((plan as any)?.schedule_config as Record<string, unknown>) ?? {};

      const pattern = Array.isArray(a.pattern)
        ? a.pattern.map((d) => clampInt(d, 1, 7, 1)).filter((v, i, arr) => arr.indexOf(v) === i).sort((x, y) => x - y)
        : (current as any).pattern;
      if (!pattern || pattern.length === 0)
        return { ok: false, message: 'Reprogramação: padrão de dias inválido.' };

      const next = {
        ...current,
        pattern,
        day_assignments: a.dayAssignments ?? (current as any).day_assignments ?? {},
      };
      const { error } = await supabase.from('workout_plans').update({ schedule_config: next }).eq('id', planId);
      if (error) return { ok: false, message: `Reprogramação falhou: ${error.message}` };
      const dias = (pattern as number[]).map((d: number) => ['', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'][d]).join(', ');
      return { ok: true, message: `Calendário reprogramado: treinos em ${dias}.` };
    }

    // ── Mudar objetivo/fase nutricional (recalcula macros automaticamente) ────
    case 'set_goal': {
      // IN-07: força, saúde e corrida são objetivos próprios do natural (não forçados a hipertrofia).
      const allowed = ['fat_loss', 'definition', 'hypertrophy', 'mass_gain', 'recomposition', 'performance', 'maintenance', 'strength', 'health', 'running'];
      const goal = (a.goal ?? '').toLowerCase();
      if (!allowed.includes(goal))
        return { ok: false, message: `Objetivo inválido. Use um de: ${allowed.join(', ')}.` };
      const label: Record<string, string> = {
        fat_loss: 'Emagrecimento (Cutting)', definition: 'Definição', hypertrophy: 'Hipertrofia',
        mass_gain: 'Ganho de massa (Lean Bulk)', recomposition: 'Recomposição', performance: 'Performance', maintenance: 'Manutenção',
        strength: 'Força', health: 'Saúde e qualidade de vida', running: 'Corrida',
      };
      // objetivo anterior (para o histórico de decisões)
      const { data: prev } = await supabase.from('profiles').select('main_goal').eq('id', userId).maybeSingle();
      const fromGoal = (prev as any)?.main_goal ?? null;
      const { error } = await supabase.from('profiles').update({ main_goal: goal }).eq('id', userId);
      if (error) return { ok: false, message: `Não foi possível mudar o objetivo: ${error.message}` };
      // IN-07c: propaga o novo objetivo ao plano ativo (marca para reavaliação).
      const planId = await activePlanId(supabase, userId);
      if (planId) await supabase.from('workout_plans').update({ goal }).eq('id', planId).eq('user_id', userId);
      // Histórico de decisões da IA (Módulo 8 — não-fatal se a tabela faltar)
      try {
        await supabase.from('nutrition_decisions').insert({
          user_id: userId, source: 'coach_ia',
          reason: a.reason ?? null,
          change_applied: `Objetivo: ${fromGoal ?? '—'} → ${goal}`,
          from_goal: fromGoal, to_goal: goal,
        });
      } catch { /* tabela pode não existir ainda */ }
      await logTimeline(supabase, userId, 'goal_change', `Objetivo → ${label[goal]}`, `de ${fromGoal ?? '—'} para ${goal}`, { from: fromGoal, to: goal });
      await logDecision(supabase, userId, { trigger: a.reason ?? 'mudanca_objetivo', engine: 'nutrition', domain: 'nutrition', decision: `Objetivo: ${fromGoal ?? '—'} → ${goal}`, inputs: { from: fromGoal, to: goal }, applied: true });
      return { ok: true, message: `Objetivo atualizado para ${label[goal]}. As metas de treino e nutrição serão recalculadas na próxima abertura e aguardam a sua confirmação.` };
    }

    // ── Ajustar volume (séries) de um dia ────────────────────────────────────
    case 'adjust_volume': {
      if (!a.dayId) return { ok: false, message: 'Ajuste de volume: falta dayId.' };
      if (!(await ownsDay(supabase, userId, a.dayId))) return { ok: false, message: 'Ajuste de volume: dia não pertence a você.' };
      const { data: exs } = await supabase.from('workout_exercises').select('id, sets, exercise_id').eq('workout_day_id', a.dayId);
      if (!exs || !exs.length) return { ok: false, message: 'Ajuste de volume: nenhum exercício no dia.' };
      const rows = a.exerciseId ? exs.filter((e: any) => e.exercise_id === a.exerciseId) : exs;
      if (!rows.length) return { ok: false, message: 'Ajuste de volume: exercício não encontrado nesse dia.' };
      let changed = 0;
      for (const e of rows as any[]) {
        const next = a.sets != null ? clampInt(a.sets, 1, 8, e.sets) : clampInt(e.sets + (a.setsDelta ?? 0), 1, 8, e.sets);
        if (next !== e.sets) { const { error } = await supabase.from('workout_exercises').update({ sets: next }).eq('id', e.id); if (!error) changed++; }
      }
      await logCoachDecision(supabase, userId, 'treino', `Ajuste de volume: ${a.exerciseId ? '1 exercício' : 'dia inteiro'} → ${a.sets != null ? a.sets + ' séries' : (a.setsDelta && a.setsDelta > 0 ? '+' : '') + a.setsDelta + ' séries'}`, a.reason);
      await logDecision(supabase, userId, { trigger: a.reason ?? 'ajuste_volume', engine: 'coach', domain: 'training', decision: `Volume: ${a.sets != null ? a.sets + ' séries' : (a.setsDelta ?? 0) + ' séries'} (${changed} ex.)`, inputs: { dayId: a.dayId, exerciseId: a.exerciseId ?? null, sets: a.sets ?? null, setsDelta: a.setsDelta ?? null }, applied: changed > 0 });
      return { ok: changed > 0, message: changed > 0 ? `Volume ajustado em ${changed} exercício(s).` : 'Nenhuma alteração de volume aplicada.' };
    }

    // ── Deload autônomo: lê o histórico completo (carga/reps/RIR) e aplica ─────
    // Reduz volume (~40% das séries) AGORA e carga (~12% do top recente) por uma
    // semana via Load Intelligence. Funciona SEM dayId: aplica ao plano ativo inteiro.
    // A IA não precisa receber números — o motor lê tudo do histórico do atleta.
    case 'create_deload': {
      // resolve alvo: dia específico OU todos os dias do plano ativo
      let planId: string | null = null;
      let dayIds: string[] = [];
      if (a.dayId) {
        const pid = await ownsDay(supabase, userId, a.dayId);
        if (!pid) return { ok: false, message: 'Deload: dia não pertence a você.' };
        planId = pid; dayIds = [a.dayId];
      } else {
        planId = await activePlanId(supabase, userId);
        if (!planId) return { ok: false, message: 'Deload: nenhum plano ativo encontrado.' };
        const { data: days } = await supabase.from('workout_days').select('id').eq('plan_id', planId);
        dayIds = ((days ?? []) as any[]).map(d => d.id);
        if (!dayIds.length) return { ok: false, message: 'Deload: o plano ativo não tem dias.' };
      }

      const { data: exs } = await supabase
        .from('workout_exercises')
        .select('id, exercise_id, sets, reps_min, reps_max, deload_active')
        .in('workout_day_id', dayIds);
      if (!exs || !exs.length) return { ok: false, message: 'Deload: nenhum exercício encontrado.' };

      // PR-05: se já há deload ativo, não reaplica (preserva pre_deload_sets original).
      if ((exs as any[]).every((e) => e.deload_active === true)) {
        return { ok: false, message: 'Deload já está ativo no plano — não reapliquei (as séries originais estão preservadas).' };
      }

      // TR-16: a estratégia de deload depende do nível do atleta.
      let experience: 'beginner' | 'intermediate' | 'advanced' = 'intermediate';
      try {
        const { data: prof } = await supabase.from('profiles').select('experience_level').eq('id', userId).maybeSingle();
        const lv = String((prof as any)?.experience_level ?? '').toLowerCase();
        if (lv.startsWith('begin') || lv.includes('inicia')) experience = 'beginner';
        else if (lv.startsWith('adv') || lv.includes('avanc')) experience = 'advanced';
      } catch { /* mantém intermediate */ }

      let changed = 0; let anySignal = false; const details: string[] = [];
      for (const e of exs as any[]) {
        if (e.deload_active === true) continue; // já em deload: não sobrescreve a linha de base
        // histórico real desse exercício (carga/reps/RIR por série)
        const { data: sets } = await supabase
          .from('session_sets')
          .select('weight_kg, reps_done, rir, set_type, completed, session:workout_sessions!inner(started_at, user_id)')
          .eq('exercise_id', e.exercise_id)
          .eq('session.user_id', userId)
          .order('id', { ascending: false })
          .limit(80);
        const records: DeloadSetRecord[] = ((sets ?? []) as any[]).map(x => ({
          performedAt: x.session?.started_at ?? '', weightKg: x.weight_kg, reps: x.reps_done,
          rir: x.rir, setType: x.set_type, completed: x.completed !== false,
        }));
        if (deloadSignal(records).recommended) anySignal = true;
        const d = computeExerciseDeload(records, e.sets ?? 3, e.reps_min ?? 8, e.reps_max ?? 12, { experience });
        const { error } = await supabase.from('workout_exercises').update({
          sets: d.deloadSets,
          pre_deload_sets: e.sets ?? null,
          deload_active: true,
          deload_load_kg: d.deloadLoadKg,
        }).eq('id', e.id);
        if (!error) { changed++; if (d.deloadLoadKg != null) details.push(`${d.deloadLoadKg}kg×${d.deloadReps}`); }
      }

      // janela de deload de 7 dias no plano (Load Intelligence reduz a carga automaticamente)
      const until = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      if (planId) await supabase.from('workout_plans').update({ deload_until: until, deload_started_at: new Date().toISOString() }).eq('id', planId);

      const scope = a.dayId ? 'no dia' : 'no plano ativo';
      const reason = a.reason ?? (anySignal ? 'Fadiga/estagnação detectada no histórico.' : 'Deload preventivo solicitado.');
      // TR-16: o texto diz o que foi APLICADO. Antes anunciava "−40% séries,
      // −12% carga" para todo mundo, enquanto o motor aplicava −10% de carga ao
      // iniciante (séries mantidas) e −50% de volume ao intermediário.
      const applied = experience === 'beginner'
        ? 'carga ~10% abaixo do seu top, mantendo séries e repetições'
        : 'volume reduzido à metade, mantendo a carga';
      await logCoachDecision(supabase, userId, 'treino', `Deload aplicado ${scope} (${applied}, por 7 dias)`, reason);
      await logTimeline(supabase, userId, 'deload', 'Deload aplicado', `${scope}: ${changed} exercício(s) — ${applied}`);
      await logDecision(supabase, userId, { trigger: anySignal ? 'fadiga/estagnacao' : 'deload_solicitado', engine: 'deload-engine', domain: 'recovery', decision: `Deload ${scope}: ${applied} (7 dias)`, inputs: { changed, scope, anySignal, experience }, applied: changed > 0 });
      return { ok: changed > 0, message: changed > 0
        ? `Deload aplicado ${scope}: ${changed} exercício(s) — ${applied}, por 7 dias (lido do seu histórico).`
        : 'Deload não alterou os exercícios.' };
    }

    // ── Memória do atleta (preferências/limitações) ───────────────────────────
    case 'remember': {
      const content = (a.memoryContent ?? '').trim();
      if (!content) return { ok: false, message: 'Memória: conteúdo vazio.' };
      const { error } = await supabase.from('athlete_memory').insert({ user_id: userId, kind: a.memoryKind ?? 'note', content });
      if (error) return { ok: false, message: `Memória: ${error.message}` };
      return { ok: true, message: 'Anotado na sua memória do atleta.' };
    }

    // ── Criar um plano de treino inteiro pelo chat ────────────────────────────
    case 'create_workout_plan': {
      const name = (a.planName ?? '').trim();
      if (!name || !Array.isArray(a.days) || a.days.length === 0)
        return { ok: false, message: 'Criação de plano: faltam nome ou dias.' };
      const goal = (a.goal ?? 'hypertrophy');
      const dpw = clampInt(a.daysPerWeek ?? a.days.length, 1, 7, a.days.length);

      // desativa outros planos se este for o ativo
      if (a.setActive) {
        await supabase.from('workout_plans').update({ is_active: false }).eq('user_id', userId).then(() => {}, () => {});
      }
      const { data: plan, error: planErr } = await supabase
        .from('workout_plans')
        .insert({ user_id: userId, name, description: a.description ?? '', goal, days_per_week: dpw, is_active: a.setActive ?? false })
        .select('id')
        .single();
      if (planErr || !plan) return { ok: false, message: `Criação de plano falhou: ${planErr?.message ?? 'sem id'}` };
      const planId = (plan as any).id as string;

      // catálogo válido (todos os IDs usados)
      const allIds = a.days.flatMap(d => (d.exercises ?? []).map(e => e.exerciseId)).filter(Boolean);
      const { data: valid } = await supabase.from('exercises').select('id').in('id', allIds.length ? allIds : ['00000000-0000-0000-0000-000000000000']);
      const validSet = new Set((valid ?? []).map((r: any) => r.id));

      let totalEx = 0;
      for (let i = 0; i < a.days.length; i++) {
        const d = a.days[i];
        const { data: day, error: dayErr } = await supabase
          .from('workout_days')
          .insert({ plan_id: planId, name: d.name ?? `Treino ${i + 1}`, day_of_week: typeof d.dayOfWeek === 'number' ? d.dayOfWeek : null, order_index: i })
          .select('id')
          .single();
        if (dayErr || !day) continue;
        const exRows = (d.exercises ?? [])
          .filter(e => validSet.has(e.exerciseId))
          .map((e, j) => ({ workout_day_id: (day as any).id, exercise_id: e.exerciseId, sets: clampInt(e.sets, 1, 10, 3), reps_min: clampInt(e.repsMin, 1, 50, 8), reps_max: clampInt(e.repsMax, 1, 50, 12), rest_seconds: clampInt(e.restSeconds, 10, 600, 90), order_index: j }));
        if (exRows.length) { const { error } = await supabase.from('workout_exercises').insert(exRows); if (!error) totalEx += exRows.length; }
      }

      // versão inicial + decisão registrada (não-fatais)
      try { await supabase.from('workout_plan_versions').insert({ user_id: userId, plan_id: planId, version: 1, snapshot: { name, goal, days_per_week: dpw, days: a.days }, reason: a.reason ?? 'Plano criado pelo Coach' }); } catch { /* ok */ }
      await logCoachDecision(supabase, userId, 'treino', `Plano criado: "${name}" (${dpw}x/sem, ${a.days.length} dias, ${totalEx} exercícios)`, a.reason);

      await logTimeline(supabase, userId, 'new_plan', `Novo plano: ${name}`, `${dpw}x/sem · ${a.days.length} dias · ${totalEx} exercícios`);
      return { ok: true, message: `Plano "${name}" criado com ${a.days.length} dia(s) e ${totalEx} exercício(s)${a.setActive ? ' — definido como ativo' : ''}.` };
    }

    // ── Trocar (regerar) um dia de treino — mesma semântica de set_day_exercises
    case 'replace_workout_day': {
      return applyOne(supabase, userId, { ...a, type: 'set_day_exercises' });
    }

    // ── Aumentar volume de um grupo muscular no plano ativo ───────────────────
    case 'increase_muscle_volume': {
      const mg = (a.muscleGroup ?? '').toLowerCase();
      if (!mg) return { ok: false, message: 'Volume por músculo: falta muscleGroup.' };
      const planId = a.planId ?? (await activePlanId(supabase, userId));
      if (!planId) return { ok: false, message: 'Volume por músculo: nenhum plano ativo.' };
      const { data: days } = await supabase.from('workout_days').select('id').eq('plan_id', planId);
      const dayIds = (days ?? []).map((d: any) => d.id);
      if (!dayIds.length) return { ok: false, message: 'Volume por músculo: plano sem dias.' };
      const { data: exs } = await supabase
        .from('workout_exercises')
        .select('id, sets, exercise:exercises!inner(muscle_group)')
        .in('workout_day_id', dayIds)
        .eq('exercise.muscle_group', mg);
      if (!exs || !exs.length) return { ok: false, message: `Volume por músculo: nenhum exercício de ${mg} no plano.` };
      const delta = a.setsDelta ?? 1;
      let changed = 0;
      for (const e of exs as any[]) {
        const next = clampInt(e.sets + delta, 1, 10, e.sets);
        if (next !== e.sets) { const { error } = await supabase.from('workout_exercises').update({ sets: next }).eq('id', e.id); if (!error) changed++; }
      }
      await logCoachDecision(supabase, userId, 'treino', `Volume de ${mg} ${delta > 0 ? '+' : ''}${delta} série(s) em ${changed} exercício(s)`, a.reason);
      return { ok: changed > 0, message: changed > 0 ? `Volume de ${mg} ajustado (+${delta} série) em ${changed} exercício(s).` : 'Nenhum exercício alterado.' };
    }

    // ── Subir o nível do treino (mais volume/intensidade) ─────────────────────
    case 'upgrade_training_level': {
      const planId = a.planId ?? (await activePlanId(supabase, userId));
      if (!planId) return { ok: false, message: 'Upgrade: nenhum plano ativo.' };
      const { data: days } = await supabase.from('workout_days').select('id').eq('plan_id', planId);
      const dayIds = (days ?? []).map((d: any) => d.id);
      if (!dayIds.length) return { ok: false, message: 'Upgrade: plano sem dias.' };
      const { data: exs } = await supabase.from('workout_exercises').select('id, sets, rest_seconds').in('workout_day_id', dayIds);
      let changed = 0;
      for (const e of (exs ?? []) as any[]) {
        const nextSets = clampInt(e.sets + 1, 1, 10, e.sets);
        const nextRest = clampInt((e.rest_seconds ?? 90) - 10, 30, 600, e.rest_seconds ?? 90);
        const { error } = await supabase.from('workout_exercises').update({ sets: nextSets, rest_seconds: nextRest }).eq('id', e.id);
        if (!error) changed++;
      }
      await logCoachDecision(supabase, userId, 'treino', `Upgrade de nível: +1 série e -10s descanso em ${changed} exercício(s)`, a.reason);
      return { ok: changed > 0, message: changed > 0 ? `Treino avançado: +1 série e densidade maior em ${changed} exercício(s).` : 'Nenhum exercício alterado.' };
    }

    // ── Preparação de prova (ativa periodização + modo endurance da nutrição) ──
    case 'create_race_preparation': {
      const date = (a.raceDate ?? '').trim();
      if (!date) return { ok: false, message: 'Preparação de prova: falta a data (raceDate).' };
      const { error } = await supabase.from('profiles').update({ target_race_date: date, target_race_name: a.raceName ?? null }).eq('id', userId);
      if (error) return { ok: false, message: `Preparação de prova: ${error.message}` };
      await logCoachDecision(supabase, userId, 'cardio', `Prova definida: ${a.raceName ?? 'prova'} em ${date}`, a.reason);
      await logTimeline(supabase, userId, 'race_scheduled', `Prova marcada: ${a.raceName ?? 'prova'}`, date);
      return { ok: true, message: `Prova marcada para ${date}${a.raceName ? ` (${a.raceName})` : ''} — periodização e modo endurance ativados.` };
    }

    // ── Ajustar meta de corrida (registrada na memória do atleta) ─────────────
    case 'adjust_running_goal': {
      const g = (a.goalText ?? '').trim();
      if (!g) return { ok: false, message: 'Meta de corrida: conteúdo vazio.' };
      const { error } = await supabase.from('athlete_memory').insert({ user_id: userId, kind: 'running_goal', content: g });
      if (error) return { ok: false, message: `Meta de corrida: ${error.message}` };
      await logCoachDecision(supabase, userId, 'cardio', `Meta de corrida: ${g}`, a.reason);
      return { ok: true, message: `Meta de corrida registrada: ${g}.` };
    }

    // ── Exclusão de corrida (soft delete) pelo Coach ──────────────────────────
    // ── Alterar/remover a recomendação de cardio visível no CALENDÁRIO ────────
    case 'set_cardio_recommendation':
    case 'remove_cardio_recommendation': {
      const { data: active } = await supabase
        .from('workout_plans').select('id, schedule_config').eq('user_id', userId).eq('is_active', true).maybeSingle();
      if (!active) return { ok: false, message: 'Cardio: nenhum plano ativo encontrado.' };
      const planId = (active as any).id as string;
      const cfg = (((active as any).schedule_config as Record<string, unknown>) ?? {}) as any;
      const remove = a.type === 'remove_cardio_recommendation' || a.removeCardio === true;
      const nextCardio = computeCardioRecommendationPatch(cfg.cardio, {
        remove,
        trainingType: a.cardioType, trainingDurationMin: a.cardioDurationMin, trainingIntensity: a.cardioIntensity,
        restType: a.cardioRestType, restDurationMin: a.cardioRestDurationMin, restIntensity: a.cardioRestIntensity,
      });
      const next = { ...cfg, cardio: nextCardio };
      const { error } = await supabase.from('workout_plans').update({ schedule_config: next }).eq('id', planId);
      if (error) return { ok: false, message: `Cardio: falha ao atualizar — ${error.message}` };
      if (remove) {
        await logCoachDecision(supabase, userId, 'cardio', 'Recomendação de cardio removida do calendário (apenas força/Z2 conforme definido)', a.reason);
        return { ok: true, message: 'Pronto — removi a recomendação de cardio do calendário.' };
      }
      const td = nextCardio!.training_days;
      await logCoachDecision(supabase, userId, 'cardio', `Cardio do calendário atualizado: ${td.type} ${td.duration_min}min (${td.intensity})`, a.reason);
      return { ok: true, message: `Pronto — cardio do calendário agora é ${td.type} ${td.duration_min}min (${td.intensity}).` };
    }

    case 'soft_delete_cardio_session': {
      if (!a.sessionId) return { ok: false, message: 'Exclusão: falta sessionId.' };
      const { data: sess } = await supabase.from('cardio_sessions').select('*').eq('id', a.sessionId).eq('user_id', userId).is('deleted_at', null).maybeSingle();
      if (!sess) return { ok: false, message: 'Corrida não encontrada (ou já excluída).' };
      const { error } = await supabase.from('cardio_sessions').update({ deleted_at: new Date().toISOString(), deleted_by: userId, deletion_reason: a.reason ?? 'coach' }).eq('id', a.sessionId);
      if (error) return { ok: false, message: `Exclusão falhou: ${error.message}` };
      try {
        const coords = (sess as any).gps_track?.coordinates ?? [];
        const fp = computeFingerprint({ userId, performedAt: (sess as any).performed_at || (sess as any).created_at, durationSeconds: ((sess as any).duration_min ?? 0) * 60, distanceMeters: (sess as any).distance_km != null ? (sess as any).distance_km * 1000 : null, activityType: (sess as any).type ?? 'Corrida', routeStart: coords.length ? { latitude: coords[0].lat, longitude: coords[0].lng } : null });
        await supabase.from('cardio_import_tombstones').insert({ user_id: userId, provider: (sess as any).source_provider ?? null, external_id: (sess as any).external_id ?? null, activity_fingerprint: fp, expires_at: new Date(Date.now() + 365 * 86400000).toISOString() });
        await supabase.from('activity_audit_logs').insert({ user_id: userId, session_id: a.sessionId, action: 'soft_deleted', reason: a.reason ?? 'coach', source: 'coach' });
      } catch { /* non-fatal */ }
      return { ok: true, message: `Corrida excluída do Coach EDN (${(sess as any).distance_km ?? '—'}km). Deixa de influenciar seus scores; dá pra restaurar nas "Atividades excluídas".` };
    }
    case 'restore_cardio_session': {
      if (!a.sessionId) return { ok: false, message: 'Restaurar: falta sessionId.' };
      const { error } = await supabase.from('cardio_sessions').update({ deleted_at: null, deleted_by: null, deletion_reason: null }).eq('id', a.sessionId).eq('user_id', userId);
      if (error) return { ok: false, message: `Restaurar falhou: ${error.message}` };
      try { await supabase.from('activity_audit_logs').insert({ user_id: userId, session_id: a.sessionId, action: 'restored', source: 'coach' }); } catch { /* ok */ }
      return { ok: true, message: 'Corrida restaurada — voltou ao histórico e aos cálculos.' };
    }
    case 'permanently_delete_cardio_session': {
      if (!a.sessionId) return { ok: false, message: 'Exclusão definitiva: falta sessionId.' };
      try { await supabase.from('activity_audit_logs').insert({ user_id: userId, session_id: a.sessionId, action: 'permanently_deleted', source: 'coach' }); } catch { /* ok */ }
      const { error } = await supabase.from('cardio_sessions').delete().eq('id', a.sessionId).eq('user_id', userId);
      if (error) return { ok: false, message: `Exclusão definitiva falhou: ${error.message}` };
      return { ok: true, message: 'Corrida excluída definitivamente (dados vinculados removidos).' };
    }

    // ── Physical Condition & Training Safety Engine ──────────────────────────
    case 'add_physical_condition': {
      const row = {
        user_id: userId,
        condition_type: a.conditionType ?? 'other',
        body_region: a.bodyRegion ?? 'other',
        side: a.side ?? 'na',
        title: a.conditionTitle ?? null,
        status: a.conditionStatus ?? 'unknown',
        restricted_movements: a.restrictedMovements ?? null,
        allowed_movements: a.allowedMovements ?? null,
        source: 'coach',
        user_confirmed: true,
        reviewed_at: new Date().toISOString(),
      };
      const { data, error } = await supabase.from('physical_conditions').insert(row).select('id').single();
      if (error) return { ok: false, message: `Condição: ${error.message}` };
      await logCoachDecision(supabase, userId, 'treino', `Condição física registrada (${row.body_region}/${row.status})`, a.reason);
      await logTimeline(supabase, userId, 'condition', 'Condição física registrada', `${row.body_region} · ${row.status}`);
      void data; return { ok: true, message: `Condição em ${row.body_region} registrada — o gerador de treino passará a respeitá-la.` };
    }
    case 'update_physical_condition': {
      if (!a.conditionId) return { ok: false, message: 'Atualizar condição: falta conditionId.' };
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString(), reviewed_at: new Date().toISOString() };
      if (a.conditionStatus) patch.status = a.conditionStatus;
      if (a.bodyRegion) patch.body_region = a.bodyRegion;
      if (a.side) patch.side = a.side;
      if (a.restrictedMovements) patch.restricted_movements = a.restrictedMovements;
      if (a.allowedMovements) patch.allowed_movements = a.allowedMovements;
      const { error } = await supabase.from('physical_conditions').update(patch).eq('id', a.conditionId).eq('user_id', userId);
      if (error) return { ok: false, message: `Atualizar condição: ${error.message}` };
      await logCoachDecision(supabase, userId, 'treino', 'Condição física atualizada', a.reason);
      return { ok: true, message: 'Condição física atualizada.' };
    }
    case 'remove_physical_condition': {
      if (!a.conditionId) return { ok: false, message: 'Remover condição: falta conditionId.' };
      const { error } = await supabase.from('physical_conditions').update({ active: false, updated_at: new Date().toISOString() }).eq('id', a.conditionId).eq('user_id', userId);
      if (error) return { ok: false, message: `Remover condição: ${error.message}` };
      await logCoachDecision(supabase, userId, 'treino', 'Condição física removida/inativada', a.reason);
      return { ok: true, message: 'Condição física removida — não afeta mais a prescrição.' };
    }
    // TR-27: iniciar um BLOCO de periodização. A fase deixa de ser rótulo: o
    // bloco gravado modula o alvo de volume da próxima geração e o RIR mínimo
    // da próxima prescrição.
    case 'start_training_block': {
      const phase = a.blockPhase ?? 'volume';
      const weeks = Math.max(1, Math.min(12, a.blockWeeks ?? 4));
      const today = new Date().toISOString().slice(0, 10);
      const planId = await activePlanId(supabase, userId);
      const { error } = await supabase.from('training_blocks').insert({
        user_id: userId, plan_id: planId, phase, weeks, started_on: today,
        focus_muscles: a.blockFocusMuscles?.length ? a.blockFocusMuscles : null,
        notes: a.reason ?? null,
      });
      if (error) return { ok: false, message: `Bloco: ${error.message}` };
      const mod = blockModulation({ phase, startedOn: today, weeks, focusMuscles: a.blockFocusMuscles ?? null }, Date.now());
      await logCoachDecision(supabase, userId, 'treino', `Bloco de ${mod.phaseLabel} iniciado (${weeks} semana(s))`, a.reason);
      await logTimeline(supabase, userId, 'mesocycle', `Bloco de ${mod.phaseLabel}`, `${weeks} semana(s)${a.blockFocusMuscles?.length ? ` · foco ${a.blockFocusMuscles.join(', ')}` : ''}`);
      return { ok: true, message: `${mod.phaseLabel} começou hoje: ${mod.note}` };
    }
    // ── Fase 4 (docs/multisport-intelligence/17 §4): calendário esportivo unificado ───────────────
    // Determinístico decide; a IA só propõe. Nenhuma destas ações converte atividade em km ou séries,
    // nem mexe em metas de nutrição ("registrei o boxe; não alterei sua meta de calorias").
    case 'log_activity': {
      if (!a.modalityId || !getModality(a.modalityId)) return { ok: false, message: 'Registro: modalidade inválida ou ausente.' };
      const startAt = a.startAt && !Number.isNaN(new Date(a.startAt).getTime()) ? new Date(a.startAt).toISOString() : new Date().toISOString();
      const dur = clampInt(a.durationMin, 1, 600, 0);
      if (!dur) return { ok: false, message: 'Registro: falta a duração em minutos.' };
      const rpe = a.rpe != null ? clampInt(a.rpe, 1, 10, 0) || null : null;
      const schemaReady = await probeMultisportSchema(supabase);
      const base: Record<string, unknown> = { user_id: userId, performed_at: startAt, type: labelOf(a.modalityId), sport_type: legacySportTypeOf(a.modalityId), duration_min: dur, intensity: rpe ? (rpe >= 8 ? 'alta' : rpe >= 5 ? 'moderada' : 'leve') : 'moderada', perceived_effort: rpe, notes: a.notes ?? 'Registrada pelo Coach (confirmada por você)', source_provider: 'manual', source_transport: 'manual' };
      const extra = schemaReady ? { modality_id: a.modalityId, modality_confirmed: true, status: 'completed', session_type: a.sessionType ?? null, rpe_source: rpe ? 'athlete' : null, confidence: 'low', started_at: startAt, ended_at: new Date(new Date(startAt).getTime() + dur * 60000).toISOString(), specific_metrics: a.specificMetrics ? { family: metricsFamilyOf(a.modalityId), ...a.specificMetrics } : null, data_quality: { completeness: rpe ? 0.4 : 0.2, hrCoveragePct: null, hasDistance: false, hasRpe: !!rpe, hasSpecificMetrics: !!a.specificMetrics, flags: rpe ? [] : ['duration_only', 'intensity_estimated'] }, provenance: { provider: 'manual', transport: 'manual', dataOrigin: 'coach_action', device: null, recordingMethod: 'manual', lastModifiedAtSource: null, importedAt: new Date().toISOString(), sourceTypeRaw: null, sourceTitle: labelOf(a.modalityId), editedByAthlete: [], normalization: { confidence: 'exact', reason: 'ação do Coach confirmada pelo atleta', preferenceKey: `manual|${a.modalityId}|` } } } : {};
      const { data: ins, error } = await supabase.from('cardio_sessions').insert({ ...base, ...extra }).select('id').single();
      if (error || !ins) return { ok: false, message: `Registro: falha ao gravar — ${error?.message ?? 'sem id'}` };
      let rec = '';
      try { const r = await reconcileRealized(supabase, userId, { id: ins.id, table: 'cardio_sessions', modalityId: a.modalityId, startAt, durationMin: dur, sourceTitle: a.customName ?? null }); rec = r.decision === 'auto_link' ? ' Associada à atividade que você tinha agendado para esse horário.' : r.decision === 'suggest' ? ' Parece ser a atividade agendada para esse horário — confirme no calendário.' : ''; } catch { /* */ }
      await logCoachDecision(supabase, userId, 'calendário', `Atividade registrada: ${labelOf(a.modalityId)} ${dur} min${rpe ? ` RPE ${rpe}` : ''}`, a.reason);
      return { ok: true, message: `Registrei ${labelOf(a.modalityId)} de ${dur} min${rpe ? ` (RPE ${rpe})` : ' — sem RPE, a carga fica estimada só pela duração'}.${rec} Não alterei sua meta de calorias nem o plano de treino; a fadiga por região e a carga da semana já consideram essa atividade.` };
    }
    case 'schedule_activity': {
      if (!a.modalityId || !a.startAt) return { ok: false, message: 'Agendar: falta modalidade ou data/hora.' };
      const r = await createPlannedOrSeries(supabase, userId, { modalityId: a.modalityId, customName: a.customName ?? null, startAt: a.startAt, plannedDurationMin: a.plannedDurationMin ?? null, plannedIntensity: a.plannedIntensity ?? null, priority: a.priority, flexibility: a.flexibility, notes: a.notes ?? null, recurrence: a.recurrence ?? null, createdBy: 'coach_action' });
      if (!r.ok) return { ok: false, message: r.migrationPending ? 'Agendar ainda não está ativo neste banco (migração da Fase 3 pendente).' : `Agendar: ${r.error}` };
      await logCoachDecision(supabase, userId, 'calendário', `${r.kind === 'recurrence' ? 'Série' : 'Atividade'} agendada: ${labelOf(a.modalityId)} ${a.startAt}`, a.reason);
      return { ok: true, message: r.kind === 'recurrence' ? `Série de ${labelOf(a.modalityId)} criada (${a.recurrence?.rrule}). Nada foi criado em massa: as ocorrências aparecem no calendário conforme você navega.` : `${labelOf(a.modalityId)} agendada. Planejada nunca conta como realizada — a reconciliação acontece quando ela acontecer.` };
    }
    case 'update_planned_activity': {
      if (!a.plannedId && !a.recurrenceId) return { ok: false, message: 'Alterar: falta plannedId ou recurrenceId.' };
      const scope = a.scope ?? 'this';
      const patch = (a.patch ?? {}) as Record<string, unknown>;
      const allowed: Record<string, string> = { customName: 'custom_name', startAt: 'start_at', plannedDurationMin: 'planned_duration_min', plannedIntensity: 'planned_intensity', notes: 'notes', priority: 'priority', flexibility: 'flexibility', modalityId: 'modality_id' };
      const dbPatch: Record<string, unknown> = {}; for (const [k, col] of Object.entries(allowed)) if (patch[k] !== undefined) dbPatch[col] = patch[k];
      if (!Object.keys(dbPatch).length) return { ok: false, message: 'Alterar: nada para mudar.' };
      try {
        if (a.plannedId) {
          const { data: p } = await supabase.from(T_PLANNED).select('id, completed_activity_id, recurrence_id, occurrence_date').eq('id', a.plannedId).eq('user_id', userId).maybeSingle();
          if (!p) return { ok: false, message: 'Alterar: planejada não encontrada.' };
          if (p.completed_activity_id) return { ok: false, message: 'Essa ocorrência já foi realizada — o histórico não muda.' };
          if (!p.recurrence_id || scope === 'this') { const { error } = await supabase.from(T_PLANNED).update({ ...dbPatch, updated_at: new Date().toISOString() }).eq('id', p.id); if (error) throw error; return { ok: true, message: 'Alterada só esta.' }; }
          a = { ...a, recurrenceId: p.recurrence_id, occurrenceDate: p.occurrence_date };
        }
        if (scope === 'this') { if (!a.occurrenceDate) return { ok: false, message: 'Alterar: falta occurrenceDate.' }; const { error } = await supabase.from(T_OVERRIDES).upsert({ recurrence_id: a.recurrenceId, user_id: userId, original_date: a.occurrenceDate, action: dbPatch.start_at ? 'reschedule' : 'edit', new_start_at: dbPatch.start_at ?? null, patch: dbPatch }, { onConflict: 'recurrence_id,original_date' }); if (error) throw error; return { ok: true, message: 'Alterada só esta ocorrência; a série continua.' }; }
        if (scope === 'following') return { ok: false, message: 'Para "esta e as próximas" use o calendário (a série é dividida em duas e você escolhe o novo horário).' };
        const recPatch = { ...dbPatch, updated_at: new Date().toISOString() }; delete (recPatch as Record<string, unknown>).start_at;
        const { error } = await supabase.from(T_RECURRENCES).update(recPatch).eq('id', a.recurrenceId).eq('user_id', userId); if (error) throw error;
        return { ok: true, message: 'Série alterada; ocorrências já realizadas não mudam.' };
      } catch (e) { return { ok: false, message: `Alterar: ${e instanceof Error ? e.message : String(e)}` }; }
    }
    case 'cancel_planned_activity': {
      const r = await cancelPlannedScoped(supabase, userId, { plannedId: a.plannedId ?? null, recurrenceId: a.recurrenceId ?? null, occurrenceDate: a.occurrenceDate ?? null, scope: a.scope ?? 'this' });
      if (r.ok) await logCoachDecision(supabase, userId, 'calendário', `Planejada cancelada (${a.scope ?? 'this'})`, a.reason);
      return r;
    }
    case 'reclassify_activity': {
      if (!a.activityId || !a.modalityId) return { ok: false, message: 'Reclassificar: falta activityId ou modalidade.' };
      const r = await reclassifyActivity(supabase, userId, a.activityId, a.modalityId, a.sessionType ?? null);
      if (r.ok) await logCoachDecision(supabase, userId, 'cardio', `Atividade reclassificada: ${labelOf(a.modalityId)}`, a.reason);
      return r;
    }
    case 'link_activities': {
      if (!a.plannedId || !(a.activityId ?? a.otherId)) return { ok: false, message: 'Associar: falta plannedId e activityId.' };
      const ok = await linkPlannedToRealized(supabase, userId, a.plannedId, (a.activityId ?? a.otherId) as string, a.activityTable ?? 'cardio_sessions', { status: 'completed' });
      return ok ? { ok: true, message: 'Associadas: uma só atividade, contada uma vez.' } : { ok: false, message: 'Associar: a planejada já tem outra realizada ou não foi encontrada.' };
    }
    case 'unlink_activities': {
      if (!a.plannedId) return { ok: false, message: 'Separar: falta plannedId.' };
      const ok = await unlinkPlanned(supabase, userId, a.plannedId);
      return ok ? { ok: true, message: 'Separadas: a planejada volta a aguardar e a realizada fica no histórico.' } : { ok: false, message: 'Separar: planejada não encontrada.' };
    }

    case 'set_training_restriction': {
      if (!a.conditionId || !a.restrictedMovements?.length) return { ok: false, message: 'Restrição: falta conditionId ou movimentos.' };
      const { data: cur } = await supabase.from('physical_conditions').select('restricted_movements').eq('id', a.conditionId).eq('user_id', userId).maybeSingle();
      const merged = Array.from(new Set([...(((cur as any)?.restricted_movements) ?? []), ...a.restrictedMovements]));
      const { error } = await supabase.from('physical_conditions').update({ restricted_movements: merged, user_confirmed: true, updated_at: new Date().toISOString() }).eq('id', a.conditionId).eq('user_id', userId);
      if (error) return { ok: false, message: `Restrição: ${error.message}` };
      await logCoachDecision(supabase, userId, 'treino', `Restrição de treino definida: ${a.restrictedMovements.join(', ')}`, a.reason);
      return { ok: true, message: `Restrição aplicada — os movimentos ${a.restrictedMovements.join(', ')} serão evitados na prescrição.` };
    }
    case 'remove_training_restriction': {
      if (!a.conditionId) return { ok: false, message: 'Remover restrição: falta conditionId.' };
      const remove = new Set((a.restrictedMovements ?? []).map(m => m.toLowerCase()));
      const { data: cur } = await supabase.from('physical_conditions').select('restricted_movements').eq('id', a.conditionId).eq('user_id', userId).maybeSingle();
      const next = a.restrictedMovements?.length
        ? (((cur as any)?.restricted_movements) ?? []).filter((m: string) => !remove.has(m.toLowerCase()))
        : [];
      const { error } = await supabase.from('physical_conditions').update({ restricted_movements: next, updated_at: new Date().toISOString() }).eq('id', a.conditionId).eq('user_id', userId);
      if (error) return { ok: false, message: `Remover restrição: ${error.message}` };
      await logCoachDecision(supabase, userId, 'treino', 'Restrição de treino removida', a.reason);
      return { ok: true, message: 'Restrição removida.' };
    }

    // ── UX Onda 6 · CO-07 ───────────────────────────────────────────────────────
    case 'log_weight': {
      if (!uxWave(6)) return { ok: false, message: 'Ainda não consigo registrar peso por aqui. Faça em Evolução › Registrar › Peso.' };
      const kg = Number(a.weightKg);
      if (!Number.isFinite(kg)) return { ok: false, message: 'Peso inválido — diga o valor em kg (ex.: 85,0).' };
      const r = await logWeight(supabase, userId, { weightKg: kg, measuredAt: a.measuredAt, source: 'coach', bodyFatPct: a.bodyFatPct ?? null });
      if (!r.ok) return { ok: false, message: r.message ?? 'Não foi possível registrar o peso.' };
      try { await supabase.from('profiles').update({ weight_kg: Math.round(kg * 10) / 10 }).eq('id', userId); } catch { /* espelho opcional */ }
      await logTimeline(supabase, userId, 'weight_change', `Peso ${kg.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg registrado pelo Coach`, a.reason ?? undefined, { weightKg: kg, source: 'coach' });
      return { ok: true, message: `Peso ${kg.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg registrado. Início, Nutrição e Evolução já leem o novo valor.` };
    }
    case 'adjust_nutrition_target': {
      if (!uxWave(6)) return { ok: false, message: 'Ainda não consigo mudar a meta por aqui. Faça em Nutrição › Ajustar meta.' };
      const kcal = a.calorieTarget != null ? Math.round(Number(a.calorieTarget)) : undefined;
      const prot = a.proteinG != null ? Math.round(Number(a.proteinG)) : undefined;
      if (kcal === undefined && prot === undefined) return { ok: false, message: 'Diga a meta de calorias e/ou de proteína que quer usar.' };
      if (kcal !== undefined && !Number.isFinite(kcal)) return { ok: false, message: 'Meta de calorias inválida.' };
      if (prot !== undefined && !Number.isFinite(prot)) return { ok: false, message: 'Meta de proteína inválida.' };
      const before = await getTargetPolicy(supabase, userId);
      // Política de bloqueio da Nutrição (14 N-12): meta pausada não muda nem pelo Coach.
      if (before.mode === 'paused') return { ok: false, message: 'Sua meta está pausada. Retome em Nutrição › Ajustar meta antes de alterar.' };
      // Aviso do motor (faixa segura) — informa, não bloqueia: o atleta já viu a prévia e confirmou.
      let warn = '';
      if (kcal !== undefined) {
        try {
          const { data: prof } = await supabase.from('profiles').select('weight_kg, gender').eq('id', userId).maybeSingle();
          const { data: bio } = await supabase.from('bioimpedance_data').select('basal_metabolic_rate_kcal').eq('user_id', userId).order('measured_at', { ascending: false }).limit(1).maybeSingle();
          const w = targetWarning(kcal, safeRange({ bmr: (bio as any)?.basal_metabolic_rate_kcal ?? null, weightKg: (prof as any)?.weight_kg ?? null, gender: (prof as any)?.gender ?? null }));
          if (w) warn = ` Aviso do motor: ${w}`;
        } catch { /* sem faixa — segue */ }
      }
      const r = await setNutritionTarget(supabase, userId, { ...(kcal !== undefined ? { calorieTarget: kcal } : {}), ...(prot !== undefined ? { proteinG: prot } : {}), mode: 'manual', setBy: 'coach', note: a.reason ?? 'definida por você via Coach' });
      if (!r.ok) return { ok: false, message: r.message ?? 'Não foi possível salvar a meta.' };
      const desc = [kcal !== undefined ? `calorias ${before.calorieTarget != null ? `${before.calorieTarget.toLocaleString('pt-BR')} → ` : ''}${kcal.toLocaleString('pt-BR')} kcal` : '', prot !== undefined ? `proteína ${before.proteinG != null ? `${before.proteinG} → ` : ''}${prot} g` : ''].filter(Boolean).join(' · ');
      try {
        await supabase.from('nutrition_decisions').insert({ user_id: userId, source: 'coach_ia', reason: a.reason ?? null, change_applied: `Meta: ${desc}`, from_goal: null, to_goal: null });
      } catch { /* tabela opcional */ }
      await logTimeline(supabase, userId, 'nutrition_change', `Meta de nutrição ajustada pelo Coach`, desc, { calorieTarget: kcal ?? null, proteinG: prot ?? null, setBy: 'coach' });
      await logCoachDecision(supabase, userId, 'nutrition', `Meta: ${desc}`, a.reason);
      return { ok: true, message: `Meta atualizada (${desc}). Fica como definida por você via Coach; o cálculo automático não sobrescreve.${warn}` };
    }
    default:
      return { ok: false, message: `Ação desconhecida: ${(a as any).type}` };
  }
}

/** Aplica uma lista de ações em sequência e devolve os resultados. */
// PR-05: idempotência das ações que mudam volume/carga. A MESMA ação aplicada duas
// vezes (duplo toque / repetição da proposta) é consumida uma só vez, via registro em
// coach_proposals. Degrada com segurança se a tabela ainda não existir (migração).
const DEDUPABLE: ReadonlySet<string> = new Set(['adjust_volume', 'create_deload', 'increase_muscle_volume', 'upgrade_training_level', 'log_weight', 'adjust_nutrition_target']);

/** Exportada para a Onda 6 (CO-03): a proposta persistida em coach_proposals usa a mesma impressão digital. */
export function actionFingerprint(a: WorkoutAction): string {
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(a as unknown as Record<string, unknown>)) { if (k !== 'reason') rest[k] = v; }
  return JSON.stringify(rest, Object.keys(rest).sort());
}

async function alreadyApplied(supabase: any, userId: string, fp: string): Promise<boolean> {
  try {
    const since = new Date(Date.now() - 10 * 60000).toISOString();
    const { data } = await supabase.from('coach_proposals').select('id').eq('user_id', userId).eq('fingerprint', fp).gte('applied_at', since).limit(1).maybeSingle();
    return !!data;
  } catch { return false; }
}

async function markApplied(supabase: any, userId: string, fp: string, type: string): Promise<void> {
  try { await supabase.from('coach_proposals').insert({ user_id: userId, fingerprint: fp, action_type: type, status: 'applied', applied_at: new Date().toISOString() }); } catch { /* tabela pode faltar */ }
}

export async function applyWorkoutActions(
  supabase: any,
  userId: string,
  actions: WorkoutAction[]
): Promise<WorkoutActionResult[]> {
  const results: WorkoutActionResult[] = [];
  for (const a of actions) {
    const dedupable = DEDUPABLE.has(a.type);
    const fp = dedupable ? actionFingerprint(a) : '';
    if (dedupable && await alreadyApplied(supabase, userId, fp)) {
      results.push({ ok: false, message: 'Essa mesma mudança já foi aplicada há pouco — não repeti.' });
      continue;
    }
    try {
      const r = await applyOne(supabase, userId, a);
      results.push(r);
      if (r.ok && dedupable) await markApplied(supabase, userId, fp, a.type);
    } catch (err: any) {
      results.push({ ok: false, message: err?.message ?? 'Erro ao aplicar ação.' });
    }
  }
  if (results.some((r) => r.ok)) invalidateAthleteContext(userId);
  return results;
}

// ── Parser da diretiva embutida na resposta da IA ──────────────────────────────
export const EDN_ACTION_MARKER = '@@EDN_ACTIONS@@';

/**
 * Extrai a diretiva `@@EDN_ACTIONS@@ {json}` do texto da IA.
 * Retorna o texto limpo (sem a diretiva) e as ações detectadas.
 */
export function parseWorkoutDirective(text: string): { clean: string; actions: WorkoutAction[] } {
  const idx = text.indexOf(EDN_ACTION_MARKER);
  if (idx === -1) return { clean: text, actions: [] };
  const clean = text.slice(0, idx).trimEnd();
  const rest = text.slice(idx + EDN_ACTION_MARKER.length).trim();
  const jsonMatch = rest.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return { clean, actions: [] };
  try {
    const parsed = JSON.parse(jsonMatch[0]);
    const actions = Array.isArray(parsed?.actions) ? (parsed.actions as WorkoutAction[]) : [];
    return { clean, actions };
  } catch {
    return { clean, actions: [] };
  }
}

/** Maior sufixo de `text` que é prefixo do marcador — usado para segurar o stream. */
export function partialMarkerHold(text: string, marker = EDN_ACTION_MARKER): number {
  const max = Math.min(marker.length - 1, text.length);
  for (let n = max; n > 0; n--) {
    if (marker.startsWith(text.slice(text.length - n))) return n;
  }
  return 0;
}
