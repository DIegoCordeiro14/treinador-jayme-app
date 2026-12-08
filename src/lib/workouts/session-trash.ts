/**
 * Lixeira de sessões de treino (UX Evolution · Onda 3 · T-05).
 *
 * Excluir uma sessão = soft delete (`workout_sessions.deleted_at`), restaurável em 30 dias,
 * como já acontece no Cardio. A coluna só existe depois de aplicar
 * `docs/ux-evolution/migrations/PROPOSAL_ux_onda3_treinos.sql`; por isso TODO o comportamento
 * fica atrás de `uxWave(3)`: com a flag desligada, nenhuma consulta muda e nada é gravado.
 *
 * Uso nas leituras (cliente ou servidor):
 *   applySessionTrashFilter(supabase.from('workout_sessions').select('…')).eq('user_id', id)
 */
import { uxWave } from '@/lib/ux-flags';

export function sessionTrashEnabled(): boolean {
  return uxWave(3);
}

/** Acrescenta `deleted_at is null` à consulta quando a lixeira está ativa; senão devolve a consulta intacta. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applySessionTrashFilter<Q extends { is: (column: any, value: any) => any }>(q: Q): Q {
  if (!sessionTrashEnabled()) return q;
  return q.is('deleted_at', null) as Q;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

/** Manda a sessão para a lixeira. RLS garante que só o dono consegue. */
export async function softDeleteWorkoutSession(supabase: SB, userId: string, sessionId: string): Promise<boolean> {
  if (!sessionTrashEnabled()) return false;
  const { error } = await supabase
    .from('workout_sessions')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', sessionId)
    .eq('user_id', userId);
  return !error;
}

export async function restoreWorkoutSession(supabase: SB, userId: string, sessionId: string): Promise<boolean> {
  if (!sessionTrashEnabled()) return false;
  const { error } = await supabase
    .from('workout_sessions')
    .update({ deleted_at: null })
    .eq('id', sessionId)
    .eq('user_id', userId);
  return !error;
}

/** Sessões na lixeira (mais recentes primeiro). */
export async function listTrashedWorkoutSessions<T = unknown>(supabase: SB, userId: string, select = '*, workout_day:workout_days(name)'): Promise<T[]> {
  if (!sessionTrashEnabled()) return [];
  const { data } = await supabase
    .from('workout_sessions')
    .select(select)
    .eq('user_id', userId)
    .not('deleted_at', 'is', null)
    .order('deleted_at', { ascending: false })
    .limit(50);
  return (data ?? []) as T[];
}

/** Dias restantes antes da purga definitiva (30 dias após a exclusão). */
export function trashDaysLeft(deletedAt: string | null | undefined): number {
  if (!deletedAt) return 30;
  const ms = new Date(deletedAt).getTime() + 30 * 86400000 - Date.now();
  return Math.max(0, Math.ceil(ms / 86400000));
}
