// POST /api/coach-actions/apply — aplica UMA ação proposta pelo Coach depois que o atleta tocou em "Aplicar".
// Portão de confirmação (APEX V14 · M-01). A validação de posse (plano/dia/condição do próprio usuário)
// continua dentro de applyWorkoutActions; aqui só aceitamos tipos conhecidos e uma ação por vez.
//
// UX Onda 6 (17 CO-03): com `proposalId`, a ação aplicada é a GRAVADA em coach_proposals (não a enviada),
// só se o status ainda for 'proposed' — uma proposta é aplicada uma vez só, mesmo de outro aparelho.
import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { applyWorkoutActions } from '@/lib/edn/workout-actions';
import { sanitizeActions, describeAction } from '@/lib/edn/coach-action-preview';
import { uxWave } from '@/lib/ux-flags';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Não autenticado' }, { status: 401 });

  let body: unknown;
  try { body = await req.json(); } catch { return Response.json({ error: 'JSON inválido' }, { status: 400 }); }
  const b = (body ?? {}) as { action?: unknown; proposalId?: unknown };
  const proposalId = uxWave(6) && (typeof b.proposalId === 'string' || typeof b.proposalId === 'number') ? String(b.proposalId) : null;

  let candidate: unknown = b.action;
  if (proposalId) {
    const { data: row, error } = await supabase.from('coach_proposals').select('id, status, payload').eq('id', proposalId).eq('user_id', user.id).maybeSingle();
    if (error) {
      // colunas da Onda 6 ausentes → segue com a ação enviada (comportamento anterior)
    } else {
      if (!row) return Response.json({ ok: false, error: 'Proposta não encontrada.' }, { status: 404 });
      const status = String((row as { status?: string }).status ?? 'proposed');
      if (status === 'applied') return Response.json({ ok: false, error: 'Essa proposta já foi aplicada.', status }, { status: 409 });
      if (status === 'declined' || status === 'expired') return Response.json({ ok: false, error: status === 'declined' ? 'Essa proposta foi recusada.' : 'Essa proposta expirou.', status }, { status: 409 });
      const stored = (row as { payload?: { action?: unknown } | null }).payload?.action;
      if (stored) candidate = stored;
    }
  }

  const actions = sanitizeActions(candidate ? [candidate] : [], 1);
  if (!actions.length) return Response.json({ error: 'Ação inválida' }, { status: 400 });

  const [result] = await applyWorkoutActions(supabase, user.id, actions);

  if (proposalId && result.ok) {
    const now = new Date().toISOString();
    try { await supabase.from('coach_proposals').update({ status: 'applied', applied_at: now, resolved_at: now }).eq('id', proposalId).eq('user_id', user.id); } catch { /* best-effort */ }
  }
  return Response.json({ ok: result.ok, message: result.message, title: describeAction(actions[0]).title }, { status: result.ok ? 200 : 422 });
}
