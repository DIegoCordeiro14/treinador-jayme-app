"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, X } from "lucide-react";
import { cn, getInitials } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import type { Profile } from "@/types";
import { goalLabel } from "@/lib/edn/goal";
import { NAV_GROUPS, isNavActive } from "@/components/layout/nav-config";

interface MobileDrawerProps {
  profile: Profile | null;
  isOpen: boolean;
  onClose: () => void;
}

export function MobileDrawer({ profile, isOpen, onClose }: MobileDrawerProps) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();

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

  return (
    <>
      <div
        className={cn(
          "fixed inset-0 z-50 bg-black/60 backdrop-blur-sm transition-opacity duration-300 md:hidden",
          isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
        onClick={closeFromUi}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        aria-hidden={!isOpen}
        className={cn(
          "fixed left-0 top-0 bottom-0 z-50 w-72 bg-zinc-950 border-r border-white/[0.07] flex flex-col transition-transform duration-300 ease-in-out md:hidden",
          isOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-edn-primary font-black italic text-lg text-edn-on-primary">
              E
            </div>
            <div>
              <p className="text-sm font-extrabold italic text-zinc-100 leading-none">Coach EDN</p>
              <p className="text-[10px] text-zinc-500 font-semibold uppercase tracking-[0.12em] mt-0.5">Escola dos Naturais</p>
            </div>
          </div>
          <button
            onClick={closeFromUi}
            aria-label="Fechar menu"
            className="p-2.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-[0.1em] px-3 mb-1.5">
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
                      onClick={onClose}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 px-3 min-h-[44px] rounded-lg text-sm font-medium transition-all duration-150",
                        isActive
                          ? "bg-edn-primary/10 text-edn-primary border-l-2 border-edn-primary font-bold"
                          : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                      )}
                    >
                      <Icon size={16} className="shrink-0" />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-zinc-800">
          <div className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-zinc-800 transition-colors">
            <Avatar className="h-8 w-8 shrink-0">
              <AvatarImage src={profile?.avatar_url ?? undefined} />
              <AvatarFallback className="bg-zinc-700 text-zinc-100 text-xs font-semibold">
                {getInitials(profile?.name ?? "U")}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-zinc-100 truncate">{profile?.name ?? "Usuário"}</p>
              <p className="text-[10px] text-zinc-500 capitalize">
                {goalLabel((profile as any)?.main_goal ?? profile?.goal)}
              </p>
            </div>
            <button
              onClick={handleLogout}
              className="text-zinc-500 hover:text-edn-danger transition-colors p-2.5"
              title="Sair"
              aria-label="Sair da conta"
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
