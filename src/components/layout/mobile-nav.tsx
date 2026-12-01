"use client";

import { useCallback, useState } from "react";
import { Header } from "@/components/layout/header";
import { BottomNav } from "@/components/layout/bottom-nav";
import { MobileDrawer } from "@/components/layout/mobile-drawer";
import type { Profile } from "@/types";

interface MobileNavProps {
  profile: Profile | null;
}

export function MobileNav({ profile }: MobileNavProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  // callbacks estáveis: o menu registra o botão voltar num efeito que depende de onClose
  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  return (
    <>
      <Header profile={profile} onOpenDrawer={openDrawer} />
      <MobileDrawer profile={profile} isOpen={drawerOpen} onClose={closeDrawer} />
      <BottomNav onOpenDrawer={openDrawer} />
    </>
  );
}
