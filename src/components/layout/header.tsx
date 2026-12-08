"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, Menu, Bot, ChevronLeft } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getInitials } from "@/lib/utils";
import type { Profile } from "@/types";
import { LogoMark } from "@/components/brand/logo";
import { usePageTitle } from "@/components/ui/page-header";
import { UX_WAVE_1, uxWave } from "@/lib/ux-flags";
import { titleFor, parentOf } from "@/components/layout/nav-config";

interface HeaderProps {
  profile: Profile | null;
  title?: string;
  onOpenDrawer: () => void;
}

export function Header({ profile, title, onOpenDrawer }: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  // Onda 1 (DS-07): a tela publica o seu título pelo PageHeader; Onda 2 (09 §1.3): fallback por rota.
  const routeTitle = titleFor(pathname);
  const liveTitle = usePageTitle(routeTitle);
  const wave2 = uxWave(2);

  if (wave2) {
    const shown = title ?? liveTitle;
    const parent = parentOf(pathname);
    const goBack = () => {
      if (typeof window !== "undefined" && window.history.length > 1) router.back();
      else router.push(parent ?? "/app/dashboard");
    };
    return (
      <header className="md:hidden sticky top-0 z-30 bg-zinc-950/90 backdrop-blur-sm border-b border-white/[0.07] pt-safe">
        <div className="flex items-center gap-1 px-2 py-2">
          {parent ? (
            <button
              type="button"
              onClick={goBack}
              aria-label="Voltar"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
            >
              <ChevronLeft className="h-6 w-6" aria-hidden />
            </button>
          ) : (
            <Link href="/app/dashboard" aria-label="Início" className="flex h-11 w-11 shrink-0 items-center justify-center">
              <LogoMark size={28} />
            </Link>
          )}
          <h1 className="min-w-0 flex-1 truncate text-base font-extrabold text-zinc-100" aria-live="polite">
            {shown}
          </h1>
          <Link
            href={`/app/ia?contexto=${encodeURIComponent(shown)}`}
            aria-label="Falar com o Coach"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-300 hover:bg-zinc-800 hover:text-edn-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
          >
            <Bot className="h-5 w-5" aria-hidden />
          </Link>
          <Link href="/app/perfil" aria-label="Perfil" className="flex h-11 w-11 shrink-0 items-center justify-center">
            <Avatar className="h-8 w-8">
              <AvatarImage src={profile?.avatar_url ?? undefined} />
              <AvatarFallback className="text-xs bg-zinc-700">
                {profile?.name ? getInitials(profile.name) : "U"}
              </AvatarFallback>
            </Avatar>
          </Link>
        </div>
      </header>
    );
  }

  // ── Cabeçalho V10 (flag da Onda 2 desligada) ──
  const shown = title ?? (UX_WAVE_1 ? liveTitle : "Coach EDN");
  return (
    <header className="md:hidden sticky top-0 z-30 bg-zinc-950/90 backdrop-blur-sm border-b border-white/[0.07] pt-safe">
      <div className="flex items-center justify-between px-4 py-3">
        {/* Hamburger */}
        <button
          onClick={onOpenDrawer}
          className="flex h-11 w-11 -ml-2 items-center justify-center text-zinc-400 hover:text-zinc-100 transition-colors"
          aria-label="Abrir menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Logo / Title */}
        <Link href="/app/dashboard" className="flex items-center gap-2 absolute left-1/2 -translate-x-1/2">
          <LogoMark size={28} />
          <span className="max-w-[55vw] truncate text-sm font-extrabold italic text-zinc-100">
            {shown}
          </span>
        </Link>

        {/* Right */}
        <div className="flex items-center gap-1">
          <button className="relative flex h-11 w-11 items-center justify-center text-zinc-400 hover:text-zinc-100 transition-colors" aria-label="Notificações">
            <Bell className="h-5 w-5" />
          </button>
          <Link href="/app/perfil">
            <Avatar className="h-8 w-8">
              <AvatarImage src={profile?.avatar_url ?? undefined} />
              <AvatarFallback className="text-xs bg-zinc-700">
                {profile?.name ? getInitials(profile.name) : "U"}
              </AvatarFallback>
            </Avatar>
          </Link>
        </div>
      </div>
    </header>
  );
}
