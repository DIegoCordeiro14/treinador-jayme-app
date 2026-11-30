import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isDeloadExpired, parseLocalDate, restoreAfterDeload } from '@/lib/edn/deload-expiry';

export const runtime = 'nodejs';
export const maxDuration = 15;

/**
 * POST /api/plan-maintenance { planId? , dayId?, localDate: 'YYYY-MM-DD' }
 * Encerra a janela de deload vencida (confirmada antes pelo atleta) e devolve as
 * séries originais. Antes isso acontecia dentro do GET /api/prescribe-loads, em UTC
 * e em paralelo com a leitura do treino (V9 P1-02/P2-07). Idempotente.
 */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  let body: { planId?: unknown; dayId?: unknown; localDate?: unknown } = {};
  try { body = await req.json(); } catch { /* corpo inválido */ }
  const localDate = parseLocalDate(body.localDate);
  const planIdIn = typeof body.planId === 'string' ? body.planId : null;
  const dayId = typeof body.dayId === 'string' ? body.dayId : null;
  if (!localDate || (!planIdIn && !dayId)) return Response.json({ error: 'localDate e planId/dayId obrigatórios' }, { status: 400 });

  let planId = planIdIn;
  if (!planId && dayId) {
    const { data: day } = await supabase.from('workout_days').select('plan_id').eq('id', dayId).maybeSingle();
    planId = (day as { plan_id?: string } | null)?.plan_id ?? null;
  }
  if (!planId) return Response.json({ error: 'Plano não encontrado' }, { status: 404 });

  const { data: plan } = await supabase.from('workout_plans').select('id, user_id, deload_until').eq('id', planId).maybeSingle();
  if (!plan || plan.user_id !== user.id) return Response.json({ error: 'Plano não encontrado' }, { status: 404 });
  if (!isDeloadExpired(plan.deload_until, localDate)) return Response.json({ deloadExpired: false, restored: 0 });

  const { data: days } = await supabase.from('workout_days')
    .select('workout_exercises(id, sets, deload_active, pre_deload_sets)').eq('plan_id', planId);
  let restored = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const d of (days ?? []) as any[]) {
    for (const ex of (d.workout_exercises ?? [])) {
      const upd = restoreAfterDeload(ex);
      if (!upd) continue;
      const { error } = await supabase.from('workout_exercises').update(upd).eq('id', ex.id);
      if (!error) restored++;
    }
  }
  await supabase.from('workout_plans').update({ deload_until: null }).eq('id', planId);
  return Response.json({ deloadExpired: true, restored });
}
