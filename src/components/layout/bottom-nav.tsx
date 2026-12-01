"use client";

// Barra inferior do celular (V10, Bloco 07): 5 destinos — Início, Treinos, Coach, Evolução e Mais.
// "Mais" abre o menu completo (mesma navegação da barra lateral). Rotas e deep links preservados.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Dumbbell, Bot, TrendingUp, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { isNavActive } from "@/components/layout/nav-config";

const PRIMARY_ITEMS = [
  { href: "/app/dashboard", label: "Início", icon: LayoutDashboard },
  { href: "/app/treinos", label: "Treinos", icon: Dumbbell },
  { href: "/app/ia", label: "Coach", icon: Bot },
  { href: "/app/evolucao", label: "Evolução", icon: TrendingUp },
];

interface BottomNavProps {
  onOpenDrawer?: () => void;
}

const itemClass = (active: boolean) =>
  cn(
    // alvo de toque ≥ 48 px (spec Bloco 71); rótulo 11 px legível (antes 9 px em caixa alta)
    "flex flex-1 flex-col items-center justify-center gap-1 min-h-[56px] rounded-xl transition-colors",
    active ? "text-edn-primary" : "text-zinc-400 hover:text-zinc-200",
  );

export function BottomNav({ onOpenDrawer }: BottomNavProps) {
  const pathname = usePathname();
  const inPrimary = PRIMARY_ITEMS.some((i) => isNavActive(pathname, i.href));

  return (
    <nav aria-label="Navegação principal" className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-zinc-950/95 backdrop-blur-sm border-t border-white/[0.07] pb-safe">
      <div className="flex items-stretch px-2 py-1">
        {PRIMARY_ITEMS.map((item) => {
          const active = isNavActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={itemClass(active)}>
              <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors", active && "bg-edn-primary/15")}>
                <Icon size={20} aria-hidden="true" />
              </span>
              <span className="text-[11px] font-semibold leading-none">{item.label}</span>
            </Link>
          );
        })}
        <button type="button" onClick={onOpenDrawer} aria-haspopup="dialog" className={itemClass(!inPrimary)}>
          <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors", !inPrimary && "bg-edn-primary/15")}>
            <Menu size={20} aria-hidden="true" />
          </span>
          <span className="text-[11px] font-semibold leading-none">Mais</span>
        </button>
      </div>
    </nav>
  );
}
