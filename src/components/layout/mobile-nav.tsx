"use client";

import { useCallback, useState } from "react";
import { usePathname } from "next/navigation";
import { Header } from "@/components/layout/header";
import { BottomNav } from "@/components/layout/bottom-nav";
import { MobileDrawer } from "@/components/layout/mobile-drawer";
import { QuickActionsSheet } from "@/components/layout/quick-actions";
import { GlobalSearch } from "@/components/layout/global-search";
import { uxWave } from "@/lib/ux-flags";
import type { Profile } from "@/types";

interface MobileNavProps {
  profile: Profile | null;
}

export function MobileNav({ profile }: MobileNavProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // callbacks estáveis: o menu registra o botão voltar num efeito que depende de onClose
  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const openQuick = useCallback(() => setQuickOpen(true), []);
  const openSearch = useCallback(() => { setDrawerOpen(false); setSearchOpen(true); }, []);
  const wave2 = uxWave(2);

  // Modo de execução imersivo (V10, Bloco 15): durante o treino a tela usa o próprio cabeçalho
  // (voltar, treino, cronômetro). Cabeçalho, barra e "+" somem (09 §1.2 e §5.6).
  if (pathname.includes("/executar")) return null;

  return (
    <>
      <Header profile={profile} onOpenDrawer={openDrawer} />
      <MobileDrawer profile={profile} isOpen={drawerOpen} onClose={closeDrawer} onOpenSearch={wave2 ? openSearch : undefined} />
      <BottomNav
        onOpenDrawer={openDrawer}
        drawerOpen={drawerOpen}
        onOpenQuickActions={wave2 ? openQuick : undefined}
        quickActionsOpen={quickOpen}
      />
      {wave2 && <QuickActionsSheet open={quickOpen} onOpenChange={setQuickOpen} />}
      {wave2 && <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} onOpenQuickActions={openQuick} />}
    </>
  );
}
