import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { stravaAuthorizeUrl, stravaConfigured } from '@/lib/strava/strava';

export const runtime = 'nodejs';

/** GET /api/strava/connect — inicia o OAuth (Fase 5). Sem STRAVA_CLIENT_ID/SECRET devolve 503 "não configurado". */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const wantsJson = req.nextUrl.searchParams.get('json') === '1';
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin;
  // QW-10: o link "Conectar" é navegação do browser; sem `json=1` o erro volta para o Cardio como aviso legível,
  // nunca como JSON na tela. O contrato JSON (`?json=1`) segue igual.
  if (!user) return wantsJson ? Response.json({ error: 'Unauthorized' }, { status: 401 }) : Response.redirect(`${origin}/login`, 302);
  if (!stravaConfigured()) {
    return wantsJson
      ? Response.json({ error: 'A conexão com o Strava ainda não está disponível neste app.', code: 'NOT_CONFIGURED' }, { status: 503 })
      : Response.redirect(`${origin}/app/${req.nextUrl.searchParams.get('back') === 'dispositivos' ? 'dispositivos' : 'cardio'}?strava=nao_configurado`, 302);
  }
  // Onda 4 (CW-02): `?back=dispositivos` faz o retorno do OAuth cair em /app/dispositivos em vez do Cardio.
  const back = req.nextUrl.searchParams.get('back') === 'dispositivos' ? 'dispositivos' : 'cardio';
  const state = Buffer.from(JSON.stringify({ u: user.id, t: Date.now(), b: back })).toString('base64url');
  const url = stravaAuthorizeUrl(process.env.STRAVA_CLIENT_ID!, `${origin}/api/strava/callback`, state);
  if (wantsJson) return Response.json({ url });
  return Response.redirect(url, 302);
}
