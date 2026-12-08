"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Plus, Search } from "lucide-react";
import { cn, getInitials } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import type { Profile } from "@/types";
import { goalLabel } from "@/lib/edn/goal";
import { navGroupsFor, isNavActive, useNavPlatform, GO_SHORTCUTS } from "@/components/layout/nav-config";
import { LogoMark } from "@/components/brand/logo";
import { uxWave } from "@/lib/ux-flags";
import { QuickActionsSheet } from "@/components/layout/quick-actions";
import { GlobalSearch } from "@/components/layout/global-search";

interface SidebarProps {
  profile: Profile | null;
}

function isTypingTarget(el: EventTarget | null): boolean {
  const t = el as HTMLElement | null;
  if (!t) return false;
  const tag = t.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t.isContentEditable;
}

/** Atalhos de teclado do desktop (09 §2.2): Ctrl/⌘+K busca, Ctrl/⌘+Shift+N ações, "g" + i/t/c/n navega. */
function useNavShortcuts(enabled: boolean, onSearch: () => void, onActions: () => void) {
  const router = useRouter();
  const pendingG = useRef<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.shiftKey && e.key.toLowerCase() === "k") { e.preventDefault(); onSearch(); return; }
      if (mod && e.shiftKey && e.key.toLowerCase() === "n") { e.preventDefault(); onActions(); return; }
      if (mod || e.altKey || isTypingTarget(e.target)) return;
      const k = e.key.toLowerCase();
      if (pendingG.current !== null) {
        window.clearTimeout(pendingG.current); pendingG.current = null;
        const href = GO_SHORTCUTS[k];
        if (href) { e.preventDefault(); router.push(href); }
        return;
      }
      if (k === "g") { pendingG.current = window.setTimeout(() => { pendingG.current = null; }, 1200); }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); if (pendingG.current) window.clearTimeout(pendingG.current); };
  }, [enabled, onSearch, onActions, router]);
}

export function Sidebar({ profile }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();
  const navGroups = navGroupsFor(useNavPlatform()); // QW-14 + Onda 2 (grupos pela flag)
  const wave2 = uxWave(2);
  const [quickOpen, setQuickOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const openQuick = () => setQuickOpen(true);
  const openSearch = () => setSearchOpen(true);
  useNavShortcuts(wave2, openSearch, openQuick);

  async function handleLogout() {
    await supabase.auth.signOut();
    toast.success("Sessão encerrada");
    router.push("/login");
    router.refresh();
  }

  return (
    <aside className="hidden md:flex flex-col md:w-[76px] lg:w-60 min-h-screen bg-zinc-950 border-r border-white/[0.07] fixed left-0 top-0 z-40">
      {/* Logo */}
      <div className="flex items-center gap-3 px-5 lg:px-6 py-5 border-b border-zinc-800 md:justify-center lg:justify-start">
        <LogoMark size={36} />
        <div className="hidden lg:block">
          <p className="text-sm font-extrabold italic text-zinc-100 leading-none">Coach EDN</p>
          <p className="text-xs text-zinc-500 font-semibold uppercase tracking-[0.12em] mt-0.5">Escola dos Naturais</p>
        </div>
      </div>

      {/* Onda 2 (09 §2.1): "+ Registrar" e busca no topo da sidebar; só ícone no trilho de 76 px */}
      {wave2 && (
        <div className="px-3 pt-3 space-y-2">
          <button
            type="button"
            onClick={openQuick}
            aria-haspopup="dialog"
            aria-expanded={quickOpen}
            title="Registrar (Ctrl+Shift+N)"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-edn-primary px-3 text-sm font-bold text-edn-on-primary hover:bg-edn-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
          >
            <Plus size={18} aria-hidden />
            <span className="md:sr-only lg:not-sr-only">Registrar</span>
          </button>
          <button
            type="button"
            onClick={openSearch}
            aria-haspopup="dialog"
            aria-expanded={searchOpen}
            title="Buscar (Ctrl+K)"
            className="flex min-h-[44px] w-full items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 text-sm text-zinc-400 hover:border-zinc-600 hover:text-zinc-200 md:justify-center lg:justify-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
          >
            <Search size={16} aria-hidden />
            <span className="md:sr-only lg:not-sr-only flex-1 text-left">Buscar</span>
            <kbd className="hidden lg:inline rounded border border-zinc-700 px-1.5 py-0.5 text-xs text-zinc-500">Ctrl K</kbd>
          </button>
        </div>
      )}

      {/* Navigation */}
      <nav aria-label="Navegação principal" className="flex-1 px-3 py-4 md:space-y-2 lg:space-y-5 overflow-y-auto">
        {navGroups.map((group) => (
          <div key={group.label}>
            <p className="hidden lg:block text-xs font-bold text-zinc-500 uppercase tracking-[0.1em] px-3 mb-1.5">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = isNavActive(pathname, item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    title={item.label}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 min-h-[44px] md:justify-center lg:justify-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary",
                      isActive
                        ? "bg-edn-primary/10 text-edn-primary border-l-2 border-edn-primary font-bold"
                        : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                    )}
                  >
                    <Icon size={18} className="shrink-0" aria-hidden="true" />
                    <span className="md:sr-only lg:not-sr-only">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* User section */}
      <div className="p-3 border-t border-zinc-800">
        <div className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-zinc-800 transition-colors md:flex-col lg:flex-row">
          <Avatar className="h-8 w-8 shrink-0">
            <AvatarImage src={profile?.avatar_url ?? undefined} />
            <AvatarFallback className="bg-zinc-700 text-zinc-100 text-xs font-semibold">
              {getInitials(profile?.name ?? "U")}
            </AvatarFallback>
          </Avatar>
          <div className="hidden lg:block flex-1 min-w-0">
            <p className="text-xs font-semibold text-zinc-100 truncate">{profile?.name ?? "Usuário"}</p>
            <p className="text-xs text-zinc-500 capitalize">{goalLabel((profile as any)?.main_goal ?? profile?.goal)}</p>
          </div>
          <button onClick={handleLogout} className="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-500 hover:text-edn-danger transition-colors" title="Sair" aria-label="Sair da conta">
            <LogOut size={16} aria-hidden />
          </button>
        </div>
      </div>

      {wave2 && <QuickActionsSheet open={quickOpen} onOpenChange={setQuickOpen} />}
      {wave2 && <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} onOpenQuickActions={openQuick} />}
    </aside>
  );
}
