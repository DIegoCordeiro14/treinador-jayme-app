"use client";

/**
 * PageHeader — título por tela (UX Evolution, Onda 1 / DS-07).
 * No celular, também publica o título para o cabeçalho fixo via `document.title`
 * e um evento, para que o header deixe de mostrar sempre "Coach EDN".
 */

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

export const PAGE_TITLE_EVENT = "edn:page-title";

export interface PageHeaderProps {
  title: string;
  subtitle?: React.ReactNode;
  /** Mostra "‹" que volta para a tela anterior (ou para `backHref` se não houver histórico). */
  back?: boolean;
  backHref?: string;
  actions?: React.ReactNode;
  className?: string;
  /** Oculta o H1 visual (quando a tela já tem um herói com o nome), mantendo título do documento. */
  visuallyHidden?: boolean;
}

export function PageHeader({ title, subtitle, back, backHref = "/app/dashboard", actions, className, visuallyHidden }: PageHeaderProps) {
  const router = useRouter();

  React.useEffect(() => {
    if (typeof document === "undefined") return;
    const prev = document.title;
    document.title = `${title} · Coach EDN`;
    window.dispatchEvent(new CustomEvent(PAGE_TITLE_EVENT, { detail: { title } }));
    return () => {
      document.title = prev;
      window.dispatchEvent(new CustomEvent(PAGE_TITLE_EVENT, { detail: { title: null } }));
    };
  }, [title]);

  function goBack() {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push(backHref);
  }

  if (visuallyHidden) return <h1 className="sr-only">{title}</h1>;

  return (
    <header className={cn("mb-4 flex flex-wrap items-start gap-2 md:mb-6", className)}>
      {back && (
        <button
          type="button"
          onClick={goBack}
          className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
          aria-label="Voltar"
        >
          <ChevronLeft className="h-6 w-6" aria-hidden />
        </button>
      )}
      <div className="min-w-0 flex-1 basis-[12rem]">
        <h1 className="truncate text-2xl font-black text-zinc-100 md:text-3xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-zinc-400">{subtitle}</p>}
      </div>
      {actions && <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Lê o título publicado pelo PageHeader (para o header fixo do celular). */
export function usePageTitle(fallback = "Coach EDN") {
  // O título publicado só vale para a rota em que foi publicado: ao navegar para uma tela sem
  // PageHeader, o cabeçalho volta ao fallback da rota em vez de manter o título da tela anterior.
  const path = usePathname() ?? "";
  const [live, setLive] = React.useState<{ title: string; path: string } | null>(null);
  React.useEffect(() => {
    const onTitle = (e: Event) => {
      const t = (e as CustomEvent<{ title: string | null }>).detail?.title;
      setLive(t ? { title: t, path: window.location.pathname } : null);
    };
    window.addEventListener(PAGE_TITLE_EVENT, onTitle);
    return () => window.removeEventListener(PAGE_TITLE_EVENT, onTitle);
  }, []);
  return live && live.path === path ? live.title : fallback;
}

/** Link de voltar simples para usar em telas que não usam o PageHeader completo. */
export function BackLink({ href, label = "Voltar" }: { href: string; label?: string }) {
  return (
    <Link href={href} className="inline-flex min-h-[44px] items-center gap-1 text-sm text-zinc-300 hover:text-zinc-100">
      <ChevronLeft className="h-4 w-4" aria-hidden /> {label}
    </Link>
  );
}
