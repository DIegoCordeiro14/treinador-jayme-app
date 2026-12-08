import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { exchangeCode, stravaConfigured } from '@/lib/strava/strava';

export const runtime = 'nodejs';
// tabela da Fase 5 (PROPOSAL_multisport_phase5_strava.sql) por constante — check-selects confere o schema real
const T_STRAVA = 'strava_connections';

/** GET /api/strava/callback?code&state — troca o código por tokens e guarda em strava_connections (RLS do usuário). */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin;
  // Onda 4 (CW-02): volta para a tela que iniciou a conexão (Cardio ou Dispositivos), lida do `state`.
  let backTo = 'cardio';
  try { const st0 = JSON.parse(Buffer.from(req.nextUrl.searchParams.get('state') ?? '', 'base64url').toString('utf-8')); if (st0?.b === 'dispositivos') backTo = 'dispositivos'; } catch { /* state ausente: Cardio */ }
  const back = (q: string) => Response.redirect(`${origin}/app/${backTo}?strava=${q}`, 302);
  if (!user) return Response.redirect(`${origin}/login`, 302);
  if (!stravaConfigured()) return back('nao_configurado');
  const code = req.nextUrl.searchParams.get('code'); const state = req.nextUrl.searchParams.get('state');
  if (!code || !state) return back('negado');
  try {
    const st = JSON.parse(Buffer.from(state, 'base64url').toString('utf-8'));
    if (st.u !== user.id || Date.now() - Number(st.t) > 15 * 60 * 1000) return back('estado_invalido');
    const tok = await exchangeCode(process.env.STRAVA_CLIENT_ID!, process.env.STRAVA_CLIENT_SECRET!, code);
    const { error } = await supabase.from(T_STRAVA).upsert({ user_id: user.id, athlete_id: tok.athlete?.id ?? null, access_token: tok.access_token, refresh_token: tok.refresh_token, expires_at: new Date(tok.expires_at * 1000).toISOString(), scope: 'read,activity:read_all', updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) return back(/does not exist|could not find/i.test(error.message) ? 'migracao_pendente' : 'erro');
    return back('conectado');
  } catch { return back('erro'); }
}
