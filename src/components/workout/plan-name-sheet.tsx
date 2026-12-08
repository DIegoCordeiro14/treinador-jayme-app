"use client";

/** Folha curta para renomear plano/dia ou nomear um dia novo (UX Evolution · Onda 3 · T-06). */
import * as React from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";

export function PlanNameSheet({ open, onOpenChange, title, label, initial, confirmLabel = "Salvar", onConfirm }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  label: string;
  initial: string;
  confirmLabel?: string;
  onConfirm: (name: string) => Promise<string | null>;
}) {
  const [value, setValue] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => { if (open) { setValue(initial); setError(null); } }, [open, initial]);

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy) return;
    setBusy(true);
    const err = await onConfirm(value);
    setBusy(false);
    if (err) { setError(err); return; }
    onOpenChange(false);
  }

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={title} size="sm" hideClose
      footer={<>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy} className="min-h-[44px]">Cancelar</Button>
        <Button type="button" onClick={() => submit()} loading={busy} disabled={!value.trim()} className="min-h-[44px]">{confirmLabel}</Button>
      </>}
    >
      <form onSubmit={submit} className="space-y-2">
        <label className="block text-sm text-zinc-300">
          {label}
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={60}
            className="mt-1 h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-base text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
          />
        </label>
        {error && <p role="alert" className="text-xs text-edn-danger-soft">{error}</p>}
      </form>
    </BottomSheet>
  );
}
