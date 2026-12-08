"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, X, Search } from "lucide-react";
import { cn, getInitials } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import type { Profile } from "@/types";
import { goalLabel } from "@/lib/edn/goal";
import { navGroupsFor, isNavActive, useNavPlatform } from "@/components/layout/nav-config";
import { LogoMark } from "@/components/brand/logo";

interface MobileDrawerProps {
  profile: Profile | null;
  isOpen: boolean;
  onClose: () => void;
  /** Onda 2: entrada da busca global no celular (09 §2.3). */
  onOpenSearch?: () => void;
}

export function MobileDrawer({ profile, isOpen, onClose, onOpenSearch }: MobileDrawerProps) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();
  const navGroups = navGroupsFor(useNavPlatform()); // QW-14 + Onda 2 (grupos pela flag)
  const firstItemRef = useRef<HTMLAnchorElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  // Botão voltar do Android / gesto e tecla Esc fecham o menu em vez de sair da tela (spec Bloco 56).
  useEffect(() => {
    if (!isOpen) return;
    window.history.pushState({ sheet: "menu" }, "");
    const onPop = () => onClose();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    // Sem history.back() na limpeza: ao tocar num item, ela roda depois da navegação e a desfaria.
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, onClose]);

  // A-01/A-03: foco entra no primeiro item ao abrir e volta ao botão que abriu ao fechar.
  useEffect(() => {
    if (isOpen) {
      openerRef.current = (document.activeElement as HTMLElement | null) ?? null;
      const t = setTimeout(() => firstItemRef.current?.focus(), 60);
      return () => clearTimeout(t);
    }
    const opener = openerRef.current;
    if (opener && document.contains(opener)) opener.focus();
    openerRef.current = null;
    return;
  }, [isOpen]);

  // Fechar pelo X ou tocando fora: consome a entrada de histórico do menu (o popstate chama onClose).
  const closeFromUi = () => {
    if (window.history.state?.sheet === "menu") window.history.back();
    else onClose();
  };

  async function handleLogout() {
    await supabase.auth.signOut();
    onClose();
    toast.success("Sessão encerrada");
    router.push("/login");
    router.refresh();
  }

  let firstAssigned = false;

  return (
    <>
      <div
        className={cn(
          "fixed inset-0 z-50 bg-black/60 backdrop-blur-sm transition-opacity duration-300 md:hidden",
          isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
        onClick={closeFromUi}
        aria-hidden
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Mais opções"
        aria-hidden={!isOpen}
        // A-01: gaveta fechada não pode receber foco (antes só aria-hidden, com links focáveis).
        {...({ inert: isOpen ? undefined : "" } as Record<string, unknown>)}
        className={cn(
          "fixed left-0 top-0 bottom-0 z-50 w-72 bg-zinc-950 border-r border-white/[0.07] flex flex-col transition-transform duration-300 ease-in-out md:hidden",
          isOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-zinc-800 pt-safe">
          <div className="flex items-center gap-3">
            <LogoMark size={36} />
            <div>
              <p className="text-sm font-extrabold italic text-zinc-100 leading-none">Coach EDN</p>
              <p className="text-xs text-zinc-500 font-semibold uppercase tracking-[0.12em] mt-0.5">Escola dos Naturais</p>
            </div>
          </div>
          <button
            onClick={closeFromUi}
            aria-label="Fechar menu"
            className="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X size={18} aria-hidden />
          </button>
        </div>

        {onOpenSearch && (
          <div className="px-3 pt-3">
            <button
              type="button"
              onClick={onOpenSearch}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 text-sm text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
            >
              <Search size={16} aria-hidden /> Buscar telas e ações
            </button>
          </div>
        )}

        <nav aria-label="Mais opções" className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="text-xs font-bold text-zinc-500 uppercase tracking-[0.1em] px-3 mb-1.5">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = isNavActive(pathname, item.href);
                  const Icon = item.icon;
                  const ref = !firstAssigned ? firstItemRef : undefined;
                  firstAssigned = true;
                  return (
                    <Link
                      key={item.href}
                      ref={ref}
                      href={item.href}
                      onClick={onClose}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 px-3 min-h-[44px] rounded-lg text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary",
                        isActive
                          ? "bg-edn-primary/10 text-edn-primary border-l-2 border-edn-primary font-bold"
                          : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                      )}
                    >
                      <Icon size={16} className="shrink-0" aria-hidden />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-zinc-800 pb-safe">
          <div className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-zinc-800 transition-colors">
            <Avatar className="h-8 w-8 shrink-0">
              <AvatarImage src={profile?.avatar_url ?? undefined} />
              <AvatarFallback className="bg-zinc-700 text-zinc-100 text-xs font-semibold">
                {getInitials(profile?.name ?? "U")}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-zinc-100 truncate">{profile?.name ?? "Usuário"}</p>
              <p className="text-xs text-zinc-500 capitalize">
                {goalLabel((profile as any)?.main_goal ?? profile?.goal)}
              </p>
            </div>
            <button
              onClick={handleLogout}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-500 hover:text-edn-danger transition-colors"
              title="Sair"
              aria-label="Sair da conta"
            >
              <LogOut size={16} aria-hidden />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
