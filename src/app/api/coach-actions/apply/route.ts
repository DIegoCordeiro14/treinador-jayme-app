// POST /api/coach-actions/apply — aplica UMA ação proposta pelo Coach depois que o atleta tocou em "Aplicar".
// Portão de confirmação (APEX V14 · M-01). A validação de posse (plano/dia/condição do próprio usuário)
// continua dentro de applyWorkoutActions; aqui só aceitamos tipos conhecidos e uma ação por vez.
import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { applyWorkoutActions } from '@/lib/edn/workout-actions';
import { sanitizeActions, describeAction } from '@/lib/edn/coach-action-preview';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Não autenticado' }, { status: 401 });

  let body: unknown;
  try { body = await req.json(); } catch { return Response.json({ error: 'JSON inválido' }, { status: 400 }); }
  const actions = sanitizeActions((body as { action?: unknown })?.action ? [(body as { action: unknown }).action] : [], 1);
  if (!actions.length) return Response.json({ error: 'Ação inválida' }, { status: 400 });

  const [result] = await applyWorkoutActions(supabase, user.id, actions);
  return Response.json({ ok: result.ok, message: result.message, title: describeAction(actions[0]).title }, { status: result.ok ? 200 : 422 });
}
