import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { stravaAuthorizeUrl, stravaConfigured } from '@/lib/strava/strava';

export const runtime = 'nodejs';

/** GET /api/strava/connect — inicia o OAuth (Fase 5). Sem STRAVA_CLIENT_ID/SECRET devolve 503 "não configurado". */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!stravaConfigured()) return Response.json({ error: 'Strava não configurado: defina STRAVA_CLIENT_ID e STRAVA_CLIENT_SECRET no ambiente.', code: 'NOT_CONFIGURED' }, { status: 503 });
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin;
  const state = Buffer.from(JSON.stringify({ u: user.id, t: Date.now() })).toString('base64url');
  const url = stravaAuthorizeUrl(process.env.STRAVA_CLIENT_ID!, `${origin}/api/strava/callback`, state);
  if (req.nextUrl.searchParams.get('json') === '1') return Response.json({ url });
  return Response.redirect(url, 302);
}
