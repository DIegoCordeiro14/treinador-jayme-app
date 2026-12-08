'use client';

/**
 * Banner "Nova meta calculada" (UX Evolution · Onda 5, 14 §4.2 / N-05).
 * Mostra meta atual → nova, o motivo em uma frase e dois botões: Aplicar (POST /api/autopilot,
 * o servidor recalcula e grava) ou Manter (esconde este valor até a proposta mudar).
 */

import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { invalidateJSON } from '@/lib/ui/fetch-cache';

export interface PendingTargets { calorieTarget: { from: number | null; to: number }; waterMl: { from: number | null; to: number }; reason?: string }

const KEY = 'edn-pending-target-kept';

export function PendingTargetBanner({ pending, onApplied }: { pending: PendingTargets | null | undefined; onApplied?: () => void }) {
  const [kept, setKept] = useState<number | null>(null);
  const [applying, setApplying] = useState(false);
  useEffect(() => { try { const v = localStorage.getItem(KEY); setKept(v ? Number(v) : null); } catch { setKept(null); } }, []);
  if (!pending?.calorieTarget) return null;
  if (kept != null && kept === pending.calorieTarget.to) return null;

  async function apply() {
    setApplying(true);
    try {
      const res = await fetch('/api/autopilot', { method: 'POST' });
      if (!res.ok) throw new Error();
      invalidateJSON('/api/autopilot');
      try { localStorage.removeItem(KEY); } catch { /* */ }
      toast.success('Meta nova aplicada.');
      onApplied?.();
    } catch { toast.error('Não foi possível aplicar a meta. Tente de novo.'); }
    finally { setApplying(false); }
  }
  function keep() {
    try { localStorage.setItem(KEY, String(pending!.calorieTarget.to)); } catch { /* */ }
    setKept(pending!.calorieTarget.to);
    toast('Meta atual mantida. A proposta volta se o cálculo mudar.');
  }

  const { from, to } = pending.calorieTarget;
  const delta = from != null ? to - from : null;
  return (
    <section aria-label="Nova meta calculada" className="rounded-2xl border border-edn-primary/40 bg-edn-primary/10 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Sparkles className="h-5 w-5 text-edn-primary" aria-hidden />
        <h2 className="text-sm font-bold text-zinc-100">Nova meta calculada</h2>
        {delta != null && <span className="ml-auto rounded-full bg-black/30 px-2 py-0.5 text-xs font-bold tabular-nums text-zinc-200">{delta > 0 ? '+' : ''}{delta} kcal</span>}
      </div>
      <p className="text-2xl font-black tabular-nums text-zinc-100">
        {from != null && <span className="text-zinc-400 line-through decoration-zinc-600">{from}</span>}
        {from != null && <span className="mx-2 text-base text-zinc-500">para</span>}
        {to} <span className="text-base font-semibold text-zinc-400">kcal/dia</span>
      </p>
      <p className="text-xs text-zinc-300">
        Água: {pending.waterMl.from != null ? (pending.waterMl.from / 1000).toFixed(1) : '—'} para {(pending.waterMl.to / 1000).toFixed(1)} L
      </p>
      {pending.reason && <p className="text-xs text-zinc-400 leading-relaxed">{pending.reason}</p>}
      <p className="text-xs text-zinc-500">Sua meta atual continua valendo até você aplicar.</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" className="min-h-[44px] flex-1" loading={applying} onClick={apply}>Aplicar nova meta</Button>
        <Button type="button" variant="outline" className="min-h-[44px] flex-1" disabled={applying} onClick={keep}>Manter a atual</Button>
      </div>
    </section>
  );
}
