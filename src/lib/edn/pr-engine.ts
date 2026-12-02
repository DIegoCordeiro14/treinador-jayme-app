/**
 * PR Engine — EDN V3
 * Detecta recordes pessoais em tempo real durante a sessão de treino.
 */
import { createClient } from '@/lib/supabase/client';

export type PRType = 'load' | 'reps' | 'volume' | 'estimated_1rm';

export interface PRResult {
  type: PRType;
  exercise_id: string;
  exercise_name: string;
  previous_value: number;
  new_value: number;
  improvement_pct: number;
  xp_reward: number;
}

/** Fórmula Epley para 1RM estimado */
export function epley1RM(weight: number, reps: number): number {
  if (reps === 1) return weight;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

/** Busca PRs atuais do usuário para um exercício */
export async function getCurrentPRs(exerciseId: string, userId?: string): Promise<{
  max_load: number; max_reps: number; max_volume: number; max_1rm: number;
}> {
  const supabase = createClient();
  // TR-29: sem user_id a consulta lia (e a escrita gravava) PR sem dono — com RLS
  // ativa, nada entrava, e o sinal "PR nos últimos 28 dias" era sempre falso.
  const uid = userId ?? (await supabase.auth.getUser()).data.user?.id;
  if (!uid) return { max_load: 0, max_reps: 0, max_volume: 0, max_1rm: 0 };
  const { data } = await supabase
    .from('personal_records')
    .select('type, value')
    .eq('user_id', uid)
    .eq('exercise_id', exerciseId);

  const prMap: Record<string, number> = {};
  (data ?? []).forEach(r => { prMap[r.type] = r.value; });
  return {
    max_load:   prMap['load']          ?? 0,
    max_reps:   prMap['reps']          ?? 0,
    max_volume: prMap['volume']        ?? 0,
    max_1rm:    prMap['estimated_1rm'] ?? 0,
  };
}

/** Verifica se a série bate PR e atualiza no banco */
export async function checkAndSavePR(params: {
  exerciseId: string;
  exerciseName: string;
  weightKg: number;
  reps: number;
  sessionVolume: number;
  /** TR-29 — dono do recorde. Sem isto a linha não passa pela RLS. */
  userId?: string;
}): Promise<PRResult[]> {
  const { exerciseId, exerciseName, weightKg, reps, sessionVolume } = params;
  const supabase = createClient();
  const uid = params.userId ?? (await supabase.auth.getUser()).data.user?.id;
  if (!uid) return [];
  const current = await getCurrentPRs(exerciseId, uid);
  const new1rm  = epley1RM(weightKg, reps);
  const prs: PRResult[] = [];

  const checks: { type: PRType; prev: number; next: number; xp: number }[] = [
    { type: 'load',          prev: current.max_load,   next: weightKg,     xp: 50 },
    { type: 'reps',          prev: current.max_reps,   next: reps,         xp: 30 },
    { type: 'volume',        prev: current.max_volume, next: sessionVolume, xp: 40 },
    { type: 'estimated_1rm', prev: current.max_1rm,    next: new1rm,       xp: 60 },
  ];

  for (const check of checks) {
    if (check.next > check.prev && check.prev >= 0) {
      prs.push({
        type: check.type,
        exercise_id: exerciseId,
        exercise_name: exerciseName,
        previous_value: check.prev,
        new_value: check.next,
        improvement_pct: check.prev > 0
          ? Math.round(((check.next - check.prev) / check.prev) * 100)
          : 100,
        xp_reward: check.xp,
      });

      // Salvar no banco
      await supabase.from('personal_records').upsert({
        user_id: uid,
        exercise_id: exerciseId,
        type: check.type,
        value: check.next,
        achieved_at: new Date().toISOString(),
      }, { onConflict: 'user_id,exercise_id,type' });
    }
  }
  return prs;
}

export function prTypeLabel(type: PRType): string {
  const labels: Record<PRType, string> = {
    load: 'Maior Carga',
    reps: 'Maior Reps',
    volume: 'Maior Volume',
    estimated_1rm: '1RM Estimado',
  };
  return labels[type];
}
