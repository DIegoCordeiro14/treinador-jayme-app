"use client";

/**
 * BottomSheet — folha inferior padrão do app (UX Evolution, Onda 1 / DS-04).
 * No celular sobe de baixo com alça e respeita a safe area; no desktop vira um diálogo
 * centralizado. Usa Radix Dialog (foco preso, Esc, `aria-modal`, `inert` no fundo) e
 * fecha com o botão voltar do Android (history.pushState + popstate), como a gaveta "Mais".
 * Substitui as seis implementações manuais de `role="dialog"` listadas no 19-DESIGN-SYSTEM.
 */

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface BottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Texto curto abaixo do título (lido por leitores de tela como descrição). */
  description?: string;
  children: React.ReactNode;
  /** Rodapé fixo (botões). Fica acima da safe area. */
  footer?: React.ReactNode;
  /** Largura máxima no desktop. */
  size?: "sm" | "md" | "lg";
  /** Esconde o X (quando o rodapé já tem "Cancelar"). */
  hideClose?: boolean;
  className?: string;
}

const SIZE: Record<NonNullable<BottomSheetProps["size"]>, string> = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
};

export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = "md",
  hideClose,
  className,
}: BottomSheetProps) {
  // Botão voltar do Android / navegador fecha a folha em vez de sair da tela.
  const pushedRef = React.useRef(false);
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    if (open) {
      window.history.pushState({ ednSheet: true }, "");
      pushedRef.current = true;
      const onPop = () => {
        pushedRef.current = false;
        onOpenChange(false);
      };
      window.addEventListener("popstate", onPop);
      return () => {
        window.removeEventListener("popstate", onPop);
        if (pushedRef.current) {
          pushedRef.current = false;
          window.history.back();
        }
      };
    }
    return;
  }, [open, onOpenChange]);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="edn-overlay fixed inset-0 z-50 bg-black/70 backdrop-blur-sm" />
        <DialogPrimitive.Content
          className={cn(
            // Celular: folha inferior
            "edn-sheet fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-2xl border border-zinc-800 bg-zinc-900 shadow-xl outline-none",
            // Desktop: diálogo centralizado
            "sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl",
            SIZE[size],
            className
          )}
        >
          {/* Alça (só celular) */}
          <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-zinc-700 sm:hidden" aria-hidden />

          <div className="flex items-start gap-3 px-5 pb-3 pt-3">
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="text-base font-bold leading-tight text-zinc-100">
                {title}
              </DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-1 text-sm text-zinc-400">
                  {description}
                </DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
              )}
            </div>
            {!hideClose && (
              <DialogPrimitive.Close
                className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" aria-hidden />
              </DialogPrimitive.Close>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">{children}</div>

          {footer && (
            <div className="shrink-0 border-t border-zinc-800 px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:pb-3">
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{footer}</div>
            </div>
          )}
          {!footer && <div className="shrink-0 pb-safe" />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
