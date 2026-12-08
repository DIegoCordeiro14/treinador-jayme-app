import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
const T_STRAVA = 'strava_connections';

/**
 * POST /api/strava/disconnect — apaga a conexão do Strava do usuário (CW-02, aprovado em 29 §0).
 * Só remove a linha de `strava_connections` (tokens); as atividades já importadas ficam no histórico.
 * As mensagens são frases para a tela (CW-09): nenhum detalhe técnico sai daqui.
 */
export async function POST() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const { error } = await supabase.from(T_STRAVA).delete().eq('user_id', user.id);
    if (error) {
      console.error('[strava/disconnect]', error.message);
      if (/does not exist|could not find/i.test(error.message)) return Response.json({ error: 'A conexão com o Strava ainda não está disponível nesta versão.', code: 'MIGRATION_PENDING' }, { status: 503 });
      return Response.json({ error: 'Não foi possível desconectar o Strava agora. Tente de novo em instantes.' }, { status: 500 });
    }
    return Response.json({ ok: true, message: 'Strava desconectado. As atividades já importadas continuam no histórico.' });
  } catch (e) {
    console.error('[strava/disconnect]', e instanceof Error ? e.message : String(e));
    return Response.json({ error: 'Não foi possível desconectar o Strava agora. Tente de novo em instantes.' }, { status: 500 });
  }
}
