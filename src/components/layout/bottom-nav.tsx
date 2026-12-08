"use client";

// Barra inferior do celular.
// V10 (flag da Onda 2 desligada): Início, Treinos, Coach, Evolução e Mais.
// Onda 2 (09 §1.1): Início · Treinos · Calendário · Nutrição · Mais, com o "+" flutuante acima da barra.
// Rotas e deep links preservados; "Mais" abre o menu completo.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Dumbbell, Bot, TrendingUp, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { isNavActive, BOTTOM_BAR_ITEMS } from "@/components/layout/nav-config";
import { uxWave } from "@/lib/ux-flags";
import { QuickActionsFab } from "@/components/layout/quick-actions";

const PRIMARY_ITEMS_V10 = [
  { href: "/app/dashboard", label: "Início", icon: LayoutDashboard },
  { href: "/app/treinos", label: "Treinos", icon: Dumbbell },
  { href: "/app/ia", label: "Coach", icon: Bot },
  { href: "/app/evolucao", label: "Evolução", icon: TrendingUp },
];

interface BottomNavProps {
  onOpenDrawer?: () => void;
  /** Onda 2: abre a central de ações ("+"). */
  onOpenQuickActions?: () => void;
  quickActionsOpen?: boolean;
  drawerOpen?: boolean;
}

const itemClass = (active: boolean) =>
  cn(
    // alvo de toque ≥ 56 px; rótulo sempre visível (09 §1.1)
    "flex flex-1 flex-col items-center justify-center gap-1 min-h-[56px] rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary",
    active ? "text-edn-primary" : "text-zinc-400 hover:text-zinc-200",
  );

/** Telas com botão principal próprio: o FAB global não aparece nelas. */
const FAB_HIDDEN_PREFIXES = ["/app/nutricao", "/app/cardio", "/app/treinos", "/app/calendario"];

export function BottomNav({ onOpenDrawer, onOpenQuickActions, quickActionsOpen = false, drawerOpen = false }: BottomNavProps) {
  const pathname = usePathname();
  const wave2 = uxWave(2);
  const items = wave2 ? BOTTOM_BAR_ITEMS : PRIMARY_ITEMS_V10;
  const inPrimary = items.some((i) => isNavActive(pathname, i.href));
  // O "+" cobre o que passa sob ele na rolagem; nas telas que já têm o seu próprio botão
  // principal (Registrar/Agendar/Iniciar/Peso) ele some e a ação fica com a tela.
  const hideFab = FAB_HIDDEN_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));

  return (
    <>
      {wave2 && onOpenQuickActions && !hideFab && <QuickActionsFab onClick={onOpenQuickActions} open={quickActionsOpen} />}
      <nav aria-label="Navegação principal" className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-zinc-950/95 backdrop-blur-sm border-t border-white/[0.07] pb-safe">
        <div className="flex items-stretch px-2 py-1">
          {items.map((item) => {
            const active = isNavActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={itemClass(active)}>
                <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors", active && "bg-edn-primary/15")}>
                  <Icon size={20} aria-hidden="true" />
                </span>
                <span className="text-xs font-semibold leading-none">{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={onOpenDrawer}
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
            aria-label="Mais opções"
            className={itemClass(!inPrimary)}
          >
            <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors", !inPrimary && "bg-edn-primary/15")}>
              <Menu size={20} aria-hidden="true" />
            </span>
            <span className="text-xs font-semibold leading-none">Mais</span>
          </button>
        </div>
      </nav>
    </>
  );
}
