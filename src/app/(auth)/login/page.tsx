"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { uxWave } from "@/lib/ux-flags";
import { Mail, Lock, Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { createClient } from "@/lib/supabase/client";
import { LogoMark } from "@/components/brand/logo";

const AUTH_ERRORS: Record<string, string> = {
  provedor: "O Google não concluiu o login. Tente de novo.",
  codigo: "O link de acesso veio incompleto. Entre de novo.",
  sessao: "Não foi possível iniciar a sessão. Tente de novo.",
};

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginInner />
    </Suspense>
  );
}

function LoginInner() {
  const supabase = createClient();
  const router = useRouter();
  const params = useSearchParams();
  // Onda 7: respeita o redirectTo do middleware (só caminhos internos) e mostra o erro do callback.
  const redirectTo = (() => { const r = params.get("redirectTo") || "/app/dashboard"; return r.startsWith("/") && !r.startsWith("//") ? r : "/app/dashboard"; })();
  const callbackError = uxWave(7) ? AUTH_ERRORS[params.get("erro") ?? ""] : undefined;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState(callbackError ?? "");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const emailVal = (form.elements.namedItem("email") as HTMLInputElement)?.value || email;
    const passwordVal = (form.elements.namedItem("password") as HTMLInputElement)?.value || password;

    if (!emailVal || !passwordVal) { setError("Preencha e-mail e senha"); return; }
    if (passwordVal.length < 6) { setError("Senha deve ter no mínimo 6 caracteres"); return; }

    setLoading(true);
    setError("");

    const { error: authError } = await supabase.auth.signInWithPassword({
      email: emailVal,
      password: passwordVal,
    });

    if (authError) {
      setError(authError.message === "Invalid login credentials"
        ? "E-mail ou senha inválidos"
        : authError.message);
      setLoading(false);
      return;
    }

    // Session set in browser — hard navigate to flush middleware
    window.location.href = uxWave(7) ? redirectTo : "/app/dashboard";
  }

  async function handleGoogleLogin() {
    setGoogleLoading(true);
    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      // Onda 7 (O-D1): o código do OAuth precisa passar por /auth/callback para virar sessão.
      options: {
        redirectTo: uxWave(7)
          ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(redirectTo)}`
          : `${window.location.origin}/app/dashboard`,
      },
    });
    if (authError) {
      toast.error("Não foi possível entrar com o Google. Tente de novo.");
      setGoogleLoading(false);
    }
  }


  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    if (!resetEmail.trim()) return;
    setResetLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(resetEmail.trim(), {
      redirectTo: `${window.location.origin}/auth/reset-password`,
    });
    setResetLoading(false);
    if (error) { toast.error(error.message); return; }
    setResetSent(true);
  }

  return (
    <>
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-8 shadow-xl">
      <div className="flex flex-col items-center mb-8">
        <LogoMark size={48} className="mb-3" />
        <h1 className="text-xl font-bold text-zinc-100">Coach EDN</h1>
        <p className="text-sm text-zinc-500 mt-1">Entre na sua conta</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" autoComplete="on">
        <div className="space-y-1.5">
          <label htmlFor="email" className="text-sm font-medium text-zinc-300">E-mail</label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" aria-hidden="true" />
            <input id="email" name="email" type="email" autoComplete="email"
              placeholder="seu@email.com" value={email} onChange={e => setEmail(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-zinc-700 bg-zinc-800/50 pl-9 pr-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-edn-primary transition-colors" />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="password" className="text-sm font-medium text-zinc-300">Senha</label>
            <button type="button" onClick={() => { setShowReset(true); setResetEmail(email); }} className="text-xs text-edn-primary hover:text-edn-primary-soft transition-colors">Esqueci minha senha</button>
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" aria-hidden="true" />
            <input id="password" name="password" type={showPassword ? "text" : "password"}
              autoComplete="current-password" placeholder="••••••••" value={password}
              onChange={e => setPassword(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-zinc-700 bg-zinc-800/50 pl-9 pr-10 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-edn-primary transition-colors" />
            <button type="button" onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} aria-pressed={showPassword}
              className="absolute right-1 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center text-zinc-500 hover:text-zinc-300 transition-colors">
              {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {error && <p role="alert" className="text-xs text-edn-danger bg-edn-danger/10 border border-edn-danger/20 rounded-lg px-3 py-2">{error}</p>}

        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Entrando...</> : "Entrar"}
        </Button>
      </form>

      <div className="relative my-6">
        <Separator />
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-zinc-900 px-2 text-xs text-zinc-500">
          ou continue com
        </span>
      </div>

      <Button variant="outline" className="w-full gap-3" onClick={handleGoogleLogin} disabled={googleLoading}>
        {googleLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : (
          <svg className="h-4 w-4" viewBox="0 0 24 24">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
          </svg>
        )}
        Google
      </Button>

      <p className="text-center text-sm text-zinc-500 mt-6">
        Não tem conta?{" "}
        <Link href="/register" className="text-edn-primary hover:text-edn-primary-soft font-medium transition-colors">
          Criar conta grátis
        </Link>
      </p>
    </div>

        {/* ── Modal de recuperação de senha ─────────────────────── */}
        {showReset && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/80 backdrop-blur-sm p-4">
            <div role="dialog" aria-modal="true" aria-label="Recuperar senha" className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-6 space-y-4">
              {resetSent ? (
                <>
                  <div className="text-center space-y-2">
                    <div className="text-3xl" aria-hidden="true">📧</div>
                    <p className="font-semibold text-zinc-100">E-mail enviado!</p>
                    <p className="text-sm text-zinc-400">Verifique sua caixa de entrada em <span className="text-zinc-200 font-medium">{resetEmail}</span> e siga o link para redefinir sua senha.</p>
                  </div>
                  <button onClick={() => { setShowReset(false); setResetSent(false); }} className="w-full py-2 rounded-lg bg-zinc-800 text-zinc-300 text-sm hover:bg-zinc-700 transition-colors">Fechar</button>
                </>
              ) : (
                <>
                  <div>
                    <p className="font-semibold text-zinc-100">Recuperar senha</p>
                    <p className="text-xs text-zinc-500 mt-1">Enviaremos um link de redefinição para seu e-mail.</p>
                  </div>
                  <form onSubmit={handleReset} className="space-y-3">
                    <label htmlFor="reset-email" className="sr-only">E-mail para recuperar a senha</label>
                    <input
                      id="reset-email" type="email" value={resetEmail} onChange={e => setResetEmail(e.target.value)}
                      placeholder="seu@email.com" required autoFocus
                      className="flex h-10 w-full rounded-lg border border-zinc-700 bg-zinc-800/50 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-edn-primary"
                    />
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setShowReset(false)} className="flex-1 py-2 rounded-lg border border-zinc-700 text-zinc-400 text-sm hover:bg-zinc-800 transition-colors">Cancelar</button>
                      <button type="submit" disabled={resetLoading} className="flex-1 py-2 rounded-lg bg-edn-primary text-edn-on-primary text-sm font-medium hover:bg-edn-primary-strong disabled:opacity-50 transition-colors">
                        {resetLoading ? 'Enviando…' : 'Enviar link'}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </div>
        )}
    </>
  );
}