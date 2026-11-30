// src/lib/edn/rest-history-repo.ts — leitura/escrita do histórico de descanso (Bloco 15/49).
import type { RestObservation } from './rest-response-profile';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DB = any;

const OBS_COLUMNS = 'exercise_id, set_type, actual_seconds, previous_reps, next_reps, previous_load, next_load, previous_rir, next_rir';

export async function loadRestObservations(supabase: DB, userId: string, exerciseId: string, limit = 60): Promise<RestObservation[]> {
  const { data } = await supabase.from('rest_prescription_history')
    .select(OBS_COLUMNS)
    .eq('user_id', userId).eq('exercise_id', exerciseId).order('created_at', { ascending: false }).limit(limit);
  return toObservations(data);
}

/** Uma consulta para todos os exercícios do treino (tela de execução). */
export async function loadRestObservationsFor(supabase: DB, userId: string, exerciseIds: string[], limit = 400): Promise<RestObservation[]> {
  if (!exerciseIds.length) return [];
  const { data } = await supabase.from('rest_prescription_history')
    .select(OBS_COLUMNS)
    .eq('user_id', userId).in('exercise_id', exerciseIds).not('actual_seconds', 'is', null)
    .order('created_at', { ascending: false }).limit(limit);
  return toObservations(data);
}

function toObservations(data: any[] | null): RestObservation[] {
  return (data ?? []).map((r: any) => ({
    exerciseId: r.exercise_id, setType: r.set_type ?? 'working',
    restActualSeconds: Number(r.actual_seconds ?? 0),
    previousReps: r.previous_reps ?? null, nextReps: r.next_reps ?? null,
    previousLoad: r.previous_load ?? null, nextLoad: r.next_load ?? null,
    previousRir: r.previous_rir ?? null, nextRir: r.next_rir ?? null,
  }));
}

export interface RestHistoryRow {
  sessionId?: string | null; exerciseId?: string | null; setType?: string | null;
  prescribedSeconds?: number | null; actualSeconds?: number | null; ruleVersion?: string | null;
  previousSetId?: string | null; nextSetId?: string | null;
  previousRir?: number | null; nextRir?: number | null;
  previousLoad?: number | null; nextLoad?: number | null;
  previousReps?: number | null; nextReps?: number | null; performanceChange?: string | null;
}

export async function recordRestOutcome(supabase: DB, userId: string, row: RestHistoryRow) {
  return supabase.from('rest_prescription_history').insert(toRestHistoryDbRow(userId, row));
}

/** Linha no formato da tabela (usada também pela fila offline da execução). */
export function toRestHistoryDbRow(userId: string, row: RestHistoryRow, id?: string) {
  return {
    ...(id ? { id } : {}),
    user_id: userId, session_id: row.sessionId ?? null, exercise_id: row.exerciseId ?? null, set_type: row.setType ?? null,
    prescribed_seconds: row.prescribedSeconds ?? null, actual_seconds: row.actualSeconds ?? null, rule_version: row.ruleVersion ?? null,
    previous_set_id: row.previousSetId ?? null, next_set_id: row.nextSetId ?? null,
    previous_rir: row.previousRir ?? null, next_rir: row.nextRir ?? null,
    previous_load: row.previousLoad ?? null, next_load: row.nextLoad ?? null,
    previous_reps: row.previousReps ?? null, next_reps: row.nextReps ?? null, performance_change: row.performanceChange ?? null,
  };
}
