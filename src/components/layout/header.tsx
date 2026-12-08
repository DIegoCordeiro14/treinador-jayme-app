"use client";

import Link from "next/link";
import { Zap, Bell, Menu } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getInitials } from "@/lib/utils";
import type { Profile } from "@/types";
import { LogoMark } from "@/components/brand/logo";
import { usePageTitle } from "@/components/ui/page-header";
import { UX_WAVE_1 } from "@/lib/ux-flags";

interface HeaderProps {
  profile: Profile | null;
  title?: string;
  onOpenDrawer: () => void;
}

export function Header({ profile, title, onOpenDrawer }: HeaderProps) {
  // Onda 1 (DS-07): o cabeçalho mostra o nome da tela publicado pelo PageHeader, não só "Coach EDN".
  const liveTitle = usePageTitle("Coach EDN");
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
