import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { closePastPlanned, loadWindow, reconcileRealized } from '@/lib/sports/calendar-io';
import { modalityOfRow } from '@/lib/sports/activity-load';
import { loadMultisportColumns } from '@/lib/sports/persist';
import { applySessionTrashFilter } from '@/lib/workouts/session-trash';

export const runtime = 'nodejs';
export const maxDuration = 15;

/**
 * GET /api/activities?from=ISO&to=ISO — janela do calendário esportivo unificado (docs/multisport-intelligence/14 §2):
 * realizadas (cardio_sessions + workout_sessions) + planejadas + séries expandidas + legado do schedule_config,
 * reconciliadas em UMA atividade lógica, com carga por semana. Janela ≤ 93 dias. Fecha o dia (not_completed) ao abrir.
 * Sem a migração da Fase 3: devolve legado + realizadas e `tablesAvailable=false`.
 */
export async function GET(req: NextRequest) {
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const sp = req.nextUrl.searchParams;
    const now = Date.now();
    const from = sp.get('from') ?? new Date(now - 14 * 86400000).toISOString();
    const to = sp.get('to') ?? new Date(now + 14 * 86400000).toISOString();
    if (new Date(to).getTime() - new Date(from).getTime() > 93 * 86400000) return Response.json({ error: 'Janela máxima: 93 dias' }, { status: 400 });
    const { data: plan } = await supabase.from('workout_plans').select('schedule_config').eq('user_id', user.id).eq('is_active', true).maybeSingle();
    const tz = sp.get('tz') && /^[A-Za-z_]+\/[A-Za-z_]+$/.test(sp.get('tz')!) ? sp.get('tz')! : 'America/Sao_Paulo';
    const closed = await closePastPlanned(supabase, user.id);
    const win = await loadWindow(supabase, user.id, from, to, { scheduleCfg: (plan as any)?.schedule_config ?? null, tz });
    return Response.json({ ...win, closed });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Erro' }, { status: 500 });
  }
}

/** POST /api/activities { activityId, table? } — reconcilia uma realizada recém-gravada (16 §1). */
export async function POST(req: NextRequest) {
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const id = String(body.activityId ?? '');
    const table = body.table === 'workout_sessions' ? 'workout_sessions' : 'cardio_sessions';
    if (!id) return Response.json({ error: 'activityId obrigatório' }, { status: 400 });
    let realized: { id: string; table: typeof table; modalityId: string; startAt: string; durationMin: number | null; sourceTitle?: string | null } | null = null;
    if (table === 'cardio_sessions') {
      const { data: c } = await supabase.from('cardio_sessions').select('id, performed_at, created_at, type, duration_min').eq('id', id).eq('user_id', user.id).maybeSingle();
      if (c) {
        const ms = await loadMultisportColumns(supabase, user.id, null);
        const m = ms.rows.find((r) => r.id === id) ?? null;
        realized = { id, table, modalityId: modalityOfRow(c, m), startAt: c.performed_at ?? c.created_at, durationMin: c.duration_min ?? null, sourceTitle: m?.source_title ?? null };
      }
    } else {
      const { data: w } = await applySessionTrashFilter(supabase.from('workout_sessions').select('id, started_at, duration_seconds')).eq('id', id).eq('user_id', user.id).maybeSingle();
      if (w) realized = { id, table, modalityId: 'strength.gym', startAt: w.started_at, durationMin: w.duration_seconds ? Math.round(w.duration_seconds / 60) : null };
    }
    if (!realized) return Response.json({ error: 'Atividade não encontrada' }, { status: 404 });
    const r = await reconcileRealized(supabase, user.id, realized);
    return Response.json(r);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Erro' }, { status: 500 });
  }
}
