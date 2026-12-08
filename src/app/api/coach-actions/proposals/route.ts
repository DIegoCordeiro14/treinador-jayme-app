// /api/coach-actions/proposals — UX Onda 6 (17 CO-03): cartões de ação persistidos.
//  GET  ?conversationId=<uuid>  → propostas da conversa (payload + status) para reidratar os cartões.
//  PATCH { id, status: 'declined' } → o atleta recusou; grava status e resolved_at (aplicar é só em /apply).
// Só lê/escreve linhas do próprio usuário (RLS "usuário gerencia os próprios registros" + filtro explícito).
// Com a flag desligada responde 404: a tela segue como hoje (cartões só na sessão).
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { parseJsonBody } from '@/lib/api/validate';
import { uxWave } from '@/lib/ux-flags';

export const runtime = 'nodejs';

const patchBody = z.object({
  id: z.union([z.string().min(1).max(64), z.number().int()]),
  status: z.enum(['declined']),
});

export async function GET(req: NextRequest) {
  if (!uxWave(6)) return Response.json({ error: 'Indisponível' }, { status: 404 });
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Não autenticado' }, { status: 401 });
  const conversationId = req.nextUrl.searchParams.get('conversationId');
  if (!conversationId || !/^[0-9a-f-]{36}$/i.test(conversationId)) return Response.json({ error: 'conversationId inválido' }, { status: 400 });
  const { data, error } = await supabase
    .from('coach_proposals')
    .select('id, status, payload, created_at, resolved_at')
    .eq('user_id', user.id)
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) return Response.json({ proposals: [], note: 'migração pendente' });
  const proposals = (data ?? [])
    .filter((r: { payload?: unknown }) => r.payload && typeof r.payload === 'object')
    .map((r: { id: string | number; status: string; payload: Record<string, unknown>; created_at: string; resolved_at: string | null }) => ({
      id: String(r.id),
      status: r.status,
      createdAt: r.created_at,
      resolvedAt: r.resolved_at,
      messageIndex: typeof r.payload.messageIndex === 'number' ? r.payload.messageIndex : null,
      action: r.payload.action,
      domain: String(r.payload.domain ?? 'treino'),
      title: String(r.payload.title ?? 'Ação do Coach'),
      detail: String(r.payload.detail ?? ''),
      destructive: r.payload.destructive === true,
    }));
  return Response.json({ proposals });
}

export async function PATCH(req: NextRequest) {
  if (!uxWave(6)) return Response.json({ error: 'Indisponível' }, { status: 404 });
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Não autenticado' }, { status: 401 });
  const parsed = await parseJsonBody(req, patchBody);
  if (!parsed.ok) return parsed.response;
  const { id, status } = parsed.data;
  const { data, error } = await supabase
    .from('coach_proposals')
    .update({ status, resolved_at: new Date().toISOString() })
    .eq('id', String(id)).eq('user_id', user.id).eq('status', 'proposed')
    .select('id');
  if (error) return Response.json({ ok: false, error: 'Não foi possível gravar a recusa.' }, { status: 500 });
  if (!data?.length) return Response.json({ ok: false, error: 'Proposta já resolvida.' }, { status: 409 });
  return Response.json({ ok: true });
}
