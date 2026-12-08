"use client";

/**
 * ConfirmDialog — confirmação padrão para ações destrutivas ou irreversíveis
 * (UX Evolution, Onda 1 / DS-05). Substitui os `window.confirm` nativos.
 *
 * Regras do 19-DESIGN-SYSTEM:
 * - título com verbo + objeto ("Excluir plano?"), consequência escrita na descrição;
 * - botão de confirmar com o mesmo verbo ("Excluir"), nunca "OK";
 * - quando a ação for reversível, preferir `toastWithUndo` em vez de perguntar antes.
 *
 * Uso controlado:
 *   const [open, setOpen] = useState(false);
 *   <ConfirmDialog open={open} onOpenChange={setOpen} title="Excluir plano?"
 *     description="O plano e seus dias serão excluídos. Os treinos realizados ficam no histórico."
 *     confirmLabel="Excluir" destructive onConfirm={async () => { ... }} />
 *
 * Uso imperativo (sem estado na tela): `const ok = await confirm({...})` via ConfirmProvider.
 */

import * as React from "react";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Consequência em linguagem simples. Obrigatória para ações destrutivas. */
  description: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** Pode ser assíncrono; o botão mostra "carregando" até resolver. */
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
  /** Exige digitar uma palavra (ex.: EXCLUIR) para ações permanentes. */
  typeToConfirm?: string;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  destructive,
  onConfirm,
  onCancel,
  typeToConfirm,
}: ConfirmDialogProps) {
  const [busy, setBusy] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  const cancelRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!open) {
      setTyped("");
      setBusy(false);
    }
  }, [open]);

  const canConfirm = !typeToConfirm || typed.trim().toUpperCase() === typeToConfirm.toUpperCase();

  async function handleConfirm() {
    if (!canConfirm || busy) return;
    try {
      setBusy(true);
      await onConfirm();
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Não foi possível concluir. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) { if (!o) onCancel?.(); onOpenChange(o); } }}>
      <DialogContent
        className="max-w-md"
        // Foco inicial no "Cancelar": evita confirmar sem querer com Enter.
        onOpenAutoFocus={(e) => { e.preventDefault(); cancelRef.current?.focus(); }}
      >
        <DialogHeader>
          <div className="flex items-start gap-3 text-left">
            {destructive && (
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-edn-danger/15 text-edn-danger" aria-hidden>
                <AlertTriangle className="h-5 w-5" />
              </span>
            )}
            <div className="min-w-0">
              <DialogTitle className="text-base leading-snug">{title}</DialogTitle>
              <DialogDescription className="mt-1.5 leading-relaxed">{description}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {typeToConfirm && (
          <label className="block text-sm text-zinc-300">
            Digite <span className="font-mono font-bold text-zinc-100">{typeToConfirm}</span> para confirmar
            <input
              autoFocus={false}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className="mt-2 h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-base text-zinc-100 outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
              autoComplete="off"
              aria-label={`Digite ${typeToConfirm} para confirmar`}
            />
          </label>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button ref={cancelRef} type="button" variant="outline" onClick={() => { onCancel?.(); onOpenChange(false); }} disabled={busy} className="min-h-[44px]">
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            onClick={handleConfirm}
            loading={busy}
            disabled={!canConfirm}
            className={cn("min-h-[44px]")}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────────────────── Uso imperativo: `await confirm({...})` ───────────────────────── */

type ConfirmOptions = Omit<ConfirmDialogProps, "open" | "onOpenChange" | "onConfirm" | "onCancel">;
type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = React.createContext<ConfirmFn | null>(null);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);

  const confirm = React.useCallback<ConfirmFn>((opts) => {
    return new Promise<boolean>((resolve) => setState({ ...opts, resolve }));
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {state && (
        <ConfirmDialog
          open
          onOpenChange={(o) => { if (!o) { state.resolve(false); setState(null); } }}
          title={state.title}
          description={state.description}
          confirmLabel={state.confirmLabel}
          cancelLabel={state.cancelLabel}
          destructive={state.destructive}
          typeToConfirm={state.typeToConfirm}
          onConfirm={() => { state.resolve(true); setState(null); }}
          onCancel={() => { state.resolve(false); setState(null); }}
        />
      )}
    </ConfirmContext.Provider>
  );
}

/** `const confirm = useConfirm(); if (await confirm({ title: "Excluir?", description: "…", destructive: true })) { … }` */
export function useConfirm(): ConfirmFn {
  const ctx = React.useContext(ConfirmContext);
  if (!ctx) {
    // Fallback seguro fora do provider (não deve acontecer dentro de /app).
    return async (opts) => (typeof window !== "undefined" ? window.confirm(`${opts.title}\n\n${typeof opts.description === "string" ? opts.description : ""}`) : false);
  }
  return ctx;
}

/* ───────────────────────── Toast com Desfazer ───────────────────────── */

/**
 * Para ações reversíveis: executa `onUndo` se o usuário tocar em "Desfazer" dentro de `durationMs`.
 * Chame DEPOIS de aplicar a ação (ou aplique no `onExpire`, quando preferir adiar a escrita).
 */
export function toastWithUndo(
  message: string,
  opts: { onUndo: () => void | Promise<void>; onExpire?: () => void | Promise<void>; durationMs?: number; description?: string }
) {
  let undone = false;
  const duration = opts.durationMs ?? 8000;
  const id = toast(message, {
    description: opts.description,
    duration,
    action: {
      label: "Desfazer",
      onClick: async () => {
        undone = true;
        try { await opts.onUndo(); } catch { toast.error("Não foi possível desfazer."); }
      },
    },
    onAutoClose: () => { if (!undone) void opts.onExpire?.(); },
    onDismiss: () => { if (!undone) void opts.onExpire?.(); },
  });
  return id;
}
