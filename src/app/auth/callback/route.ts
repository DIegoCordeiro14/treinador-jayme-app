// GET /auth/callback — troca o `code` do OAuth (Google) ou do link mágico por uma sessão.
// UX Evolution Onda 7 (18 O-D1): antes não existia; o middleware descartava o `?code=` e o login
// com Google nunca completava. Só redireciona para caminhos internos (evita open redirect).
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

function safeNext(raw: string | null): string {
  if (!raw) return '/app/dashboard';
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('://')) return '/app/dashboard';
  return raw;
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const next = safeNext(url.searchParams.get('next'));
  const providerError = url.searchParams.get('error_description') || url.searchParams.get('error');

  if (providerError) {
    console.warn('[auth/callback] provedor devolveu erro:', providerError);
    return NextResponse.redirect(new URL('/login?erro=provedor', url.origin));
  }
  if (!code) return NextResponse.redirect(new URL('/login?erro=codigo', url.origin));

  const supabase = createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error('[auth/callback] exchangeCodeForSession:', error.message);
    return NextResponse.redirect(new URL('/login?erro=sessao', url.origin));
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
