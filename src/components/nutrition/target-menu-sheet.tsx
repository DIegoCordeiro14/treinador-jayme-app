'use client';

/**
 * Menu da meta (UX Evolution · Onda 5, 14 §4.3 / N-06): Ajustar · Usar meta calculada · Pausar.
 * Ajustar mostra a faixa segura (piso = gasto em repouso, teto = gasto diário + 500) e avisa
 * fora dela, mas não impede — a decisão é do atleta, com o aviso na cara.
 * Tudo grava por `setNutritionTarget` (profiles), nunca direto na tabela.
 */

import { useEffect, useState } from 'react';
import { AlertTriangle, Calculator, Pause, Pencil, Play } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { invalidateJSON } from '@/lib/ui/fetch-cache';
import { safeRange, targetWarning, setNutritionTarget, MODE_LABEL, SET_BY_LABEL, type TargetMode, type TargetSetBy } from '@/lib/nutrition/target-policy';
import { cn } from '@/lib/utils';

export interface TargetMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current: { kcal: number | null; proteinG: number | null; tdee: number | null; bmr: number | null; weightKg: number | null; gender: string | null; calculatedKcal: number | null };
  policy: { mode: TargetMode; setBy: TargetSetBy | null; setAt: string | null; note: string | null; hasPolicyColumns?: boolean } | null;
  onChanged?: () => void;
}

export function TargetMenuSheet({ open, onOpenChange, current, policy, onChanged }: TargetMenuProps) {
  const [view, setView] = useState<'menu' | 'adjust'>('menu');
  const [kcal, setKcal] = useState('');
  const [prot, setProt] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setView('menu'); setBusy(false);
    setKcal(current.kcal != null ? String(current.kcal) : ''); setProt(current.proteinG != null ? String(current.proteinG) : ''); setNote(policy?.note ?? '');
  }, [open, current.kcal, current.proteinG, policy?.note]);

  const range = safeRange({ tdee: current.tdee, bmr: current.bmr, weightKg: current.weightKg, gender: current.gender });
  const kcalN = parseInt(kcal, 10);
  const protN = prot.trim() === '' ? null : parseInt(prot, 10);
  const kcalValid = Number.isFinite(kcalN) && kcalN >= 500 && kcalN <= 8000;
  const protValid = protN == null || (Number.isFinite(protN) && protN >= 20 && protN <= 500);
  const warning = kcalValid ? targetWarning(kcalN, range) : null;
  const mode = policy?.mode ?? 'auto';
  const noColumns = policy != null && policy.hasPolicyColumns === false;

  async function run(input: Parameters<typeof setNutritionTarget>[2], okMsg: string) {
    setBusy(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { toast.error('Entre de novo para alterar a meta.'); return; }
      const r = await setNutritionTarget(supabase, user.id, input);
      if (!r.ok) { toast.error(r.message ?? 'Não foi possível salvar a meta.'); return; }
      invalidateJSON('/api/autopilot');
      toast.success(okMsg);
      onChanged?.();
      onOpenChange(false);
    } finally { setBusy(false); }
  }

  const item = 'flex w-full items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3 text-left min-h-[56px] hover:border-edn-primary/60 disabled:opacity-50';

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={view === 'adjust' ? 'Ajustar meta' : 'Sua meta'}
      description={view === 'adjust'
        ? `Faixa segura: ${range.minKcal} a ${range.maxKcal} kcal · ${range.basis}.`
        : `${current.kcal != null ? `${current.kcal} kcal/dia · ` : ''}meta ${MODE_LABEL[mode]}${policy?.setBy ? ` por ${SET_BY_LABEL[policy.setBy]}` : ''}${policy?.setAt ? ` em ${new Date(policy.setAt).toLocaleDateString('pt-BR')}` : ''}.`}
      size="sm"
      footer={view === 'adjust' ? (
        <>
          <Button type="button" variant="outline" className="min-h-[44px]" disabled={busy} onClick={() => setView('menu')}>Voltar</Button>
          <Button type="button" className="min-h-[44px]" loading={busy} disabled={!kcalValid || !protValid}
            onClick={() => run({ calorieTarget: kcalN, proteinG: protN, mode: 'manual', setBy: 'user', note: note.trim() || null }, `Meta definida: ${kcalN} kcal/dia.`)}>
            Salvar meta
          </Button>
        </>
      ) : undefined}
    >
      {view === 'menu' ? (
        <div className="space-y-2">
          {noColumns && <p className="rounded-lg border border-edn-warning/40 bg-edn-warning/10 p-2 text-xs text-zinc-200">Pausar ou fixar a meta exige a atualização do banco da Onda 5. Ajustar o número continua funcionando.</p>}
          <button type="button" className={item} disabled={busy} onClick={() => setView('adjust')}>
            <Pencil className="h-5 w-5 text-edn-primary" aria-hidden />
            <span className="flex-1"><span className="block text-sm font-semibold text-zinc-100">Ajustar</span><span className="block text-xs text-zinc-400">Definir calorias e proteína por conta própria. O app para de propor até você voltar ao cálculo.</span></span>
          </button>
          <button type="button" className={item} disabled={busy || mode === 'auto' && current.calculatedKcal == null}
            onClick={() => run({ calorieTarget: current.calculatedKcal ?? undefined, proteinG: null, mode: 'auto', setBy: 'autopilot', note: null }, 'Meta calculada em uso de novo.')}>
            <Calculator className="h-5 w-5 text-edn-success" aria-hidden />
            <span className="flex-1"><span className="block text-sm font-semibold text-zinc-100">Usar meta calculada</span><span className="block text-xs text-zinc-400">{current.calculatedKcal != null ? `${current.calculatedKcal} kcal/dia pelo seu peso de tendência e treino.` : 'Volta a deixar o app calcular e propor.'}{mode === 'auto' ? ' (já em uso)' : ''}</span></span>
          </button>
          {mode === 'paused' ? (
            <button type="button" className={item} disabled={busy || noColumns} onClick={() => run({ mode: 'auto', setBy: 'user', note: null }, 'Meta retomada.')}>
              <Play className="h-5 w-5 text-edn-warning" aria-hidden />
              <span className="flex-1"><span className="block text-sm font-semibold text-zinc-100">Retomar meta</span><span className="block text-xs text-zinc-400">Volta a calcular e a propor mudanças.</span></span>
            </button>
          ) : (
            <button type="button" className={item} disabled={busy || noColumns} onClick={() => run({ mode: 'paused', setBy: 'user', note: 'pausada pelo atleta' }, 'Meta pausada: nada muda até você retomar.')}>
              <Pause className="h-5 w-5 text-edn-warning" aria-hidden />
              <span className="flex-1"><span className="block text-sm font-semibold text-zinc-100">Pausar meta</span><span className="block text-xs text-zinc-400">Viagem, doença, semana fora da rotina: a meta congela e nenhuma proposta aparece.</span></span>
            </button>
          )}
        </div>
      ) : (
        <form className="space-y-3" onSubmit={(e) => e.preventDefault()}>
          <label className="block text-sm text-zinc-300">
            Calorias por dia
            <input inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value.replace(/\D/g, ''))} aria-invalid={kcal !== '' && !kcalValid}
              className="mt-1 h-12 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-2xl font-black tabular-nums text-zinc-100 outline-none focus-visible:ring-2 focus-visible:ring-edn-primary" />
          </label>
          <label className="block text-sm text-zinc-300">
            Proteína por dia (g) <span className="text-zinc-500">opcional</span>
            <input inputMode="numeric" value={prot} onChange={(e) => setProt(e.target.value.replace(/\D/g, ''))} aria-invalid={!protValid} placeholder="deixe vazio para o app calcular"
              className="mt-1 h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-base tabular-nums text-zinc-100 outline-none focus-visible:ring-2 focus-visible:ring-edn-primary" />
          </label>
          <label className="block text-sm text-zinc-300">
            Motivo <span className="text-zinc-500">opcional</span>
            <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 120))} placeholder="ex.: orientação da nutricionista"
              className="mt-1 h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-base text-zinc-100 outline-none focus-visible:ring-2 focus-visible:ring-edn-primary" />
          </label>
          {kcal !== '' && !kcalValid && <p className="text-xs text-edn-danger">Digite entre 500 e 8.000 kcal.</p>}
          {!protValid && <p className="text-xs text-edn-danger">Proteína entre 20 e 500 g.</p>}
          {warning && (
            <div role="alert" className={cn('flex gap-2 rounded-xl border p-3 text-sm', kcalN < range.minKcal ? 'border-edn-danger/40 bg-edn-danger/10' : 'border-edn-warning/40 bg-edn-warning/10')}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p className="text-zinc-100">{warning} Você pode salvar mesmo assim.</p>
            </div>
          )}
          {current.calculatedKcal != null && <p className="text-xs text-zinc-500">Cálculo do app agora: {current.calculatedKcal} kcal/dia.</p>}
        </form>
      )}
    </BottomSheet>
  );
}
