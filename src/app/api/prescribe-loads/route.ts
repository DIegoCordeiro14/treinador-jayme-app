import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { prescribeLoads, roundToAvailableLoad, type SetPerf, type RecoveryCategory } from '@/lib/edn/load-intelligence';
import { buildSetProfiles, profileFor, type SetHistoryRecord } from '@/lib/edn/set-progression-engine';
import { analyzeFeedbackLoop, type SessionOutcome } from '@/lib/edn/feedback-loop-engine';
import { isDeloadActive, parseLocalDate } from '@/lib/edn/deload-expiry';
import { autoSetTypes } from '@/lib/edn/set-types';
import { classifyPattern } from '@/lib/edn/exercise-rotation-engine';

// TR-20/TR-22: padrões multiarticulares — fallback quando is_compound é nulo.
const COMPOUND_PATTERNS = ['squat', 'hinge', 'lunge', 'horizontal_push', 'vertical_push', 'horizontal_pull', 'vertical_pull', 'carry'];

export const runtime = 'nodejs';
export const maxDuration = 15;

/**
 * GET /api/prescribe-loads?dayId=... — cargas sugeridas por exercício do dia,
 * calculadas do histórico real (top set por sessão). Determinístico.
 */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const dayId = req.nextUrl.searchParams.get('dayId');
  if (!dayId) return Response.json({ error: 'dayId obrigatório' }, { status: 400 });

  // valida posse do dia
  const { data: day } = await supabase
    .from('workout_days')
    .select('id, plan_id, plan:workout_plans!inner(user_id, deload_until), workout_exercises(id, exercise_id, sets, reps_min, reps_max, deload_active, deload_load_kg, pre_deload_sets, exercise:exercises(name, muscle_group, is_compound))')
    .eq('id', dayId)
    .maybeSingle();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (!day || (day as any).plan?.user_id !== user.id) return Response.json({ error: 'Dia não encontrado' }, { status: 404 });

  // recuperação simples via wearable
  const { data: wm } = await supabase.from('wearable_metrics').select('hrv_ms, hrv_baseline_ms').eq('user_id', user.id).order('recorded_at', { ascending: false }).limit(1).maybeSingle();
  let recoveryCategory: RecoveryCategory = 'good';
  if (wm && (wm as any).hrv_ms && (wm as any).hrv_baseline_ms) {
    const drop = (((wm as any).hrv_ms - (wm as any).hrv_baseline_ms) / (wm as any).hrv_baseline_ms) * 100;
    if (drop <= -20) recoveryCategory = 'critical'; else if (drop <= -10) recoveryCategory = 'low';
  }

  // Janela de deload do plano: enquanto ativa, reduz a carga. SOMENTE LEITURA (V9 P1-02):
  // o encerramento do deload vencido é feito por POST /api/plan-maintenance.
  // Data local do aparelho (?today=YYYY-MM-DD); sem ela, cai no UTC do servidor.
  const today = parseLocalDate(req.nextUrl.searchParams.get('today')) ?? new Date().toISOString().slice(0, 10);
  const deloadActive = isDeloadActive((day as any).plan?.deload_until ?? null, today);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const exercises: any[] = (day as any).workout_exercises ?? [];
  const out: Record<string, unknown> = {};

  // TR-05: nível do atleta — piso de RIR e existência de Top Set.
  const { data: profRow } = await supabase.from('profiles').select('experience_level').eq('id', user.id).maybeSingle();
  const experience = ((profRow as any)?.experience_level ?? 'intermediate') as 'beginner' | 'intermediate' | 'advanced';

  // TR-19: as LINHAS da sessão (estrutura salva no plano). A prescrição de carga
  // tem de cobrir exatamente estas linhas — nem a mais, nem a menos.
  const planSets: Record<string, { setType: string; targetRir: number | null }[]> = {};
  try {
    const { data: cfg } = await supabase
      .from('workout_exercise_sets')
      .select('workout_exercise_id, position, set_type, target_rir')
      .in('workout_exercise_id', exercises.map((e) => e.id))
      .eq('is_active', true)
      .order('position', { ascending: true });
    for (const c of (cfg ?? []) as any[]) {
      (planSets[c.workout_exercise_id] ?? (planSets[c.workout_exercise_id] = [])).push({ setType: c.set_type, targetRir: c.target_rir ?? null });
    }
  } catch { /* tabela pode faltar: cai no padrão de autoSetTypes */ }

  for (const ex of exercises) {
    const exId = ex.exercise_id;
    // últimas ~40 séries completas desse exercício
    const { data: sets } = await supabase
      .from('session_sets')
      .select('weight_kg, reps_done, rir, set_type, set_number, completed, session:workout_sessions!inner(started_at, user_id)')
      .eq('exercise_id', exId)
      .eq('session.user_id', user.id)
      .order('id', { ascending: false })
      .limit(60);

    // top set por sessão = maior peso (ou set_type='top')
    const bySession: Record<string, SetPerf> = {};
    for (const s of (sets ?? []) as any[]) {
      if (s.completed === false || !s.weight_kg) continue;
      const key = s.session?.started_at ?? '';
      const cur = bySession[key];
      const cand: SetPerf = { weightKg: s.weight_kg, reps: s.reps_done ?? 0, rir: s.rir ?? null, dateMs: new Date(key || Date.now()).getTime() };
      if (!cur || cand.weightKg > cur.weightKg || s.set_type === 'top') bySession[key] = cand;
    }
    const history = Object.values(bySession).sort((a, b) => (a.dateMs ?? 0) - (b.dateMs ?? 0)).slice(-10);

    // TR-20: composto vem de exercises.is_compound. Deduzir pelo GRUPO MUSCULAR
    // (legs/back/chest) classificava Cadeira Extensora como composto e Rosca
    // Direta de pé como isolado — o que muda nº de aquecimentos e % dos working.
    const isCompound = ex.exercise?.is_compound != null
      ? ex.exercise.is_compound === true
      : COMPOUND_PATTERNS.includes(classifyPattern({ id: ex.exercise_id, name: ex.exercise?.name ?? '', muscle_group: ex.exercise?.muscle_group ?? '', equipment: '' }).pattern);
    const setPlan = (planSets[ex.id] ?? []).length
      ? planSets[ex.id].map((x) => x.setType)
      : autoSetTypes(ex.sets ?? 3, { isCompound, experience });
    const presc = prescribeLoads({
      history,
      repsMin: ex.reps_min ?? 8, repsMax: ex.reps_max ?? 12,
      isCompound,
      workingSetsCount: Math.max(1, (ex.sets ?? 3) - 1),
      setPlan,
      experience,
      recoveryCategory,
      deloadActive,
      // TR-16: a carga de deload exibida no plano é a que vale na série.
      deloadLoadKg: ex.deload_active === true ? (ex.deload_load_kg ?? null) : null,
    });
    // Histórico por POSIÇÃO de série (working) — cada working usa a resposta real da sua posição
    const typeMap: Record<string, any> = { aquecimento: 'aquecimento', warmup: 'aquecimento', feeder: 'feeder', top: 'top', top_set: 'top', working: 'working', backoff: 'backoff', corrective: 'corrective' };
    const records: SetHistoryRecord[] = ((sets ?? []) as any[]).filter(x => x.weight_kg != null).map(x => ({
      performedAt: x.session?.started_at ?? '', setType: (typeMap[x.set_type] ?? 'working'),
      setPosition: 0, weightKg: x.weight_kg, reps: x.reps_done ?? null, rir: x.rir ?? null, completed: x.completed !== false,
    }));
    const profiles = buildSetProfiles(records);
    if (presc) {
      let wpos = 0;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const st of (presc.sets as any[])) {
        if (st.kind === 'working') {
          wpos++;
          const prof = profileFor(profiles, 'working', wpos);
          if (prof && prof.latestWeightKg != null) {
            // usa a carga real dessa posição, com micro-progressão se a tendência é de alta
            const bump = prof.recentTrend === 'up' ? 1 : 0;
            st.weightKg = roundToAvailableLoad(prof.latestWeightKg + bump * (prof.latestWeightKg >= 40 ? 2.5 : 1));
            st.confidence = prof.confidence;
            st.reason = `Working ${wpos}: baseado no seu histórico dessa posição (${prof.totalOccurrences} sessões, tendência ${prof.recentTrend}).`;
          } else {
            st.reason = (st.reason ?? '') + ' (sem histórico da posição — derivado do Top Set).';
          }
        }
      }
    }
    // Feedback loop (§29/§40): aprende o modelo de progressão a partir da trajetória
    const outcomes: SessionOutcome[] = history.map(h => ({ performedAt: new Date(h.dateMs ?? Date.now()).toISOString(), topWeightKg: h.weightKg, reps: h.reps ?? 0, rir: h.rir ?? null, repsMin: ex.reps_min ?? 8, repsMax: ex.reps_max ?? 12 }));
    const feedback = outcomes.length >= 3 ? analyzeFeedbackLoop(outcomes) : null;
    out[ex.id] = presc ? { exerciseName: ex.exercise?.name ?? '', ...presc, feedback } : { exerciseName: ex.exercise?.name ?? '', noHistory: true, feedback };
  }

  return Response.json({ recoveryCategory, deloadActive, prescriptions: out });
}
