"use client";

/**
 * AppToaster — toast padrão (UX Evolution, Onda 1 / DS-06).
 * Celular: embaixo, acima da barra inferior (o canto superior direito cobria o cabeçalho).
 * Desktop: canto inferior direito. Cores pelos tokens EDN; botão de ação com alvo de 44 px.
 */

import * as React from "react";
import { Toaster } from "sonner";

export function AppToaster() {
  const [mobile, setMobile] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  return (
    <Toaster
      position={mobile ? "bottom-center" : "bottom-right"}
      // No celular, fica acima da barra inferior (56 px) + FAB + safe area.
      offset={mobile ? "calc(88px + env(safe-area-inset-bottom, 0px))" : 24}
      closeButton={!mobile}
      richColors={false}
      duration={4000}
      visibleToasts={3}
      toastOptions={{
        classNames: {
          toast:
            "!bg-zinc-900 !border !border-zinc-700 !text-zinc-100 !rounded-xl !shadow-xl !text-sm",
          description: "!text-zinc-400",
          actionButton:
            "!bg-edn-primary !text-edn-on-primary !font-bold !rounded-full !min-h-[40px] !px-4",
          cancelButton: "!bg-zinc-800 !text-zinc-100 !rounded-full !min-h-[40px]",
          success: "!border-edn-success/50",
          error: "!border-edn-danger/60",
          warning: "!border-edn-warning/60",
          info: "!border-zinc-600",
        },
      }}
    />
  );
}
