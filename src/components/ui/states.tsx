"use client";

/**
 * Estados canônicos de tela (UX Evolution, Onda 1 / DS-01..03):
 * - EmptyState: o que é, por que está vazio, 1–3 ações.
 * - ErrorState: o que falhou em linguagem simples + "Tentar de novo". Nunca mensagem de servidor.
 * - LoadingSkeleton: presets com a forma do conteúdo (sem spinner).
 * - OfflineNotice: aviso fixo de "sem conexão" com hora dos dados.
 */

import * as React from "react";
import Link from "next/link";
import { WifiOff, RefreshCw, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/* ───────────── EmptyState ───────────── */

export interface EmptyStateAction {
  label: string;
  href?: string;
  onClick?: () => void;
  variant?: "default" | "outline" | "ghost";
}

export interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: React.ReactNode;
  actions?: EmptyStateAction[];
  /** Compacto para dentro de cards. */
  size?: "sm" | "md";
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, actions = [], size = "md", className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 text-center",
        size === "md" ? "px-6 py-10" : "px-4 py-6",
        className
      )}
      role="status"
    >
      {Icon && (
        <span className={cn("mb-3 flex items-center justify-center rounded-full bg-zinc-800 text-zinc-300", size === "md" ? "h-12 w-12" : "h-10 w-10")} aria-hidden>
          <Icon className={size === "md" ? "h-6 w-6" : "h-5 w-5"} />
        </span>
      )}
      <h3 className={cn("font-bold text-zinc-100 not-italic", size === "md" ? "text-base" : "text-sm")}>{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-zinc-400">{description}</p>}
      {actions.length > 0 && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {actions.slice(0, 3).map((a, i) =>
            a.href ? (
              <Button key={a.label} asChild variant={a.variant ?? (i === 0 ? "default" : "outline")} className="min-h-[44px]">
                <Link href={a.href}>{a.label}</Link>
              </Button>
            ) : (
              <Button key={a.label} type="button" onClick={a.onClick} variant={a.variant ?? (i === 0 ? "default" : "outline")} className="min-h-[44px]">
                {a.label}
              </Button>
            )
          )}
        </div>
      )}
    </div>
  );
}

/* ───────────── ErrorState ───────────── */

export interface ErrorStateProps {
  title?: string;
  /** Texto para o usuário. NUNCA repasse `error.message` de servidor aqui. */
  description?: React.ReactNode;
  onRetry?: () => void | Promise<void>;
  retryLabel?: string;
  /** Detalhe técnico opcional, só para suporte (fica em <details>). */
  detail?: string;
  size?: "sm" | "md";
  className?: string;
}

export function ErrorState({
  title = "Não foi possível carregar",
  description = "Verifique sua conexão e tente de novo.",
  onRetry,
  retryLabel = "Tentar de novo",
  detail,
  size = "md",
  className,
}: ErrorStateProps) {
  const [busy, setBusy] = React.useState(false);
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-edn-danger/30 bg-edn-danger/5 text-center",
        size === "md" ? "px-6 py-8" : "px-4 py-5",
        className
      )}
      role="alert"
    >
      <h3 className={cn("font-bold text-zinc-100 not-italic", size === "md" ? "text-base" : "text-sm")}>{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-zinc-400">{description}</p>}
      {onRetry && (
        <Button
          type="button"
          variant="outline"
          className="mt-4 min-h-[44px]"
          loading={busy}
          onClick={async () => { try { setBusy(true); await onRetry(); } finally { setBusy(false); } }}
        >
          <RefreshCw className="h-4 w-4" aria-hidden /> {retryLabel}
        </Button>
      )}
      {detail && (
        <details className="mt-3 text-xs text-zinc-500">
          <summary className="cursor-pointer">Detalhes para suporte</summary>
          <code className="mt-1 block max-w-xs break-all text-left">{detail}</code>
        </details>
      )}
    </div>
  );
}

/* ───────────── LoadingSkeleton ───────────── */

export type SkeletonPreset = "page" | "list" | "cards" | "form" | "detail";

export function LoadingSkeleton({ preset = "page", rows = 4, className }: { preset?: SkeletonPreset; rows?: number; className?: string }) {
  return (
    <div className={cn("edn-overlay", className)} role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">Carregando…</span>
      {preset === "page" && (
        <div className="space-y-4">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
          </div>
          <Skeleton className="h-40 w-full rounded-2xl" />
        </div>
      )}
      {preset === "list" && (
        <ul className="space-y-2">
          {Array.from({ length: rows }).map((_, i) => (
            <li key={i} className="flex items-center gap-3 rounded-xl border border-zinc-800 p-3">
              <Skeleton className="h-10 w-10 rounded-full" />
              <div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-1/3" /></div>
            </li>
          ))}
        </ul>
      )}
      {preset === "cards" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}
        </div>
      )}
      {preset === "form" && (
        <div className="space-y-4">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="space-y-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-11 w-full rounded-lg" /></div>
          ))}
          <Skeleton className="h-11 w-32 rounded-full" />
        </div>
      )}
      {preset === "detail" && (
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
          {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-20 w-full rounded-2xl" />)}
        </div>
      )}
    </div>
  );
}

/* ───────────── OfflineNotice ───────────── */

export function OfflineNotice({ since, className }: { since?: Date | string | null; className?: string }) {
  const [online, setOnline] = React.useState(true);
  React.useEffect(() => {
    if (typeof navigator === "undefined") return;
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => { window.removeEventListener("online", sync); window.removeEventListener("offline", sync); };
  }, []);
  if (online) return null;
  const when = since ? new Date(since) : null;
  return (
    <div className={cn("flex items-center gap-2 rounded-xl border border-edn-warning/40 bg-edn-warning/10 px-3 py-2 text-sm text-zinc-100", className)} role="status">
      <WifiOff className="h-4 w-4 shrink-0 text-edn-warning" aria-hidden />
      <span>
        Sem conexão. {when ? `Mostrando dados de ${when.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.` : "Seus registros ficam guardados e sobem quando a internet voltar."}
      </span>
    </div>
  );
}
