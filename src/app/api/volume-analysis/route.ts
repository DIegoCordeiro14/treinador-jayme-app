import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { analyzeAllVolume, type MuscleWeekVolume } from '@/lib/edn/volume-analysis';
import { isEffectiveSetType } from '@/lib/edn/set-types';

export const runtime = 'nodejs';
export const maxDuration = 15;

/** GET /api/volume-analysis — séries/semana por grupo muscular (semana atual vs anterior) + veredito. */
export async function GET(_req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const now = Date.now();
  const since = new Date(now - 14 * 86400000);
  const { data: sets } = await supabase
    .from('session_sets')
    // TR-06: set_type entra no SELECT — sem ele, aquecimento e feeder contavam
    // como volume e o status MEV/MRV saía com ~2x as séries reais.
    .select('completed, set_type, session:workout_sessions!inner(started_at, user_id), exercise:exercises(muscle_group)')
    .eq('session.user_id', user.id)
    .gte('session.started_at', since.toISOString());

  const acc: Record<string, { thisW: number; prevW: number; daysThis: Set<string> }> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const row of (sets ?? []) as any[]) {
    if (row.completed === false) continue;
    if (!isEffectiveSetType(row.set_type)) continue;
    const mg = row.exercise?.muscle_group; const st = row.session?.started_at;
    if (!mg || !st) continue;
    const t = new Date(st).getTime();
    const thisWeek = t >= now - 7 * 86400000;
    if (!acc[mg]) acc[mg] = { thisW: 0, prevW: 0, daysThis: new Set() };
    if (thisWeek) { acc[mg].thisW += 1; acc[mg].daysThis.add(st.slice(0, 10)); } else acc[mg].prevW += 1;
  }
  // TR-11: o nível escala os landmarks — a fonte é uma só (landmarksFor).
  const { data: prof } = await supabase.from('profiles').select('experience_level').eq('id', user.id).maybeSingle();
  const experience = (((prof as any)?.experience_level ?? 'intermediate') as 'beginner' | 'intermediate' | 'advanced');
  const muscles: MuscleWeekVolume[] = Object.entries(acc).map(([muscle, v]) => ({
    muscle, setsThisWeek: v.thisW, setsPrevWeek: v.prevW || null, frequency: v.daysThis.size, perfTrendPct: null, experience,
  }));
  return Response.json({ verdicts: analyzeAllVolume(muscles) });
}
