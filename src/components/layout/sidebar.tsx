"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { cn, getInitials } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { Profile } from "@/types";
import { goalLabel } from "@/lib/edn/goal";
import { navGroupsFor, isNavActive, useNavPlatform } from "@/components/layout/nav-config";
import { LogoMark } from "@/components/brand/logo";

interface SidebarProps {
  profile: Profile | null;
}

export function Sidebar({ profile }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();
  const navGroups = navGroupsFor(useNavPlatform()); // QW-14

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
          <p className="text-[10px] text-zinc-500 font-semibold uppercase tracking-[0.12em] mt-0.5">Escola dos Naturais</p>
        </div>
      </div>

      {/* Navigation */}
      <nav aria-label="Navegação principal" className="flex-1 px-3 py-4 md:space-y-2 lg:space-y-5 overflow-y-auto">
        {navGroups.map((group) => (
          <div key={group.label}>
            <p className="hidden lg:block text-[11px] font-bold text-zinc-500 uppercase tracking-[0.1em] px-3 mb-1.5">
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
                      "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 min-h-[44px] md:justify-center lg:justify-start",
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
            <p className="text-[11px] text-zinc-500 capitalize">{goalLabel((profile as any)?.main_goal ?? profile?.goal)}</p>
          </div>
          <button onClick={handleLogout} className="text-zinc-500 hover:text-edn-danger transition-colors p-2" title="Sair" aria-label="Sair da conta">
            <LogOut size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
}
