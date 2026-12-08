'use client';

/**
 * WeightSheet — folha "Registrar peso" (UX Evolution, Onda 2 / 11 §6.1–6.2).
 * Três interações: abrir → digitar → Salvar. Grava EXATAMENTE onde o app já grava a pesagem
 * manual hoje (Nutrição › "Registrar Peso"): upsert em `body_weight_logs` por (user_id, log_date),
 * via `insertOrQueue` (fila offline). Nenhuma coluna, contrato ou motor novo.
 *
 * Quebra de tendência: usa `isTrendBreak` (já existente) para avisar DENTRO da folha; a aceitação
 * não é persistida ainda (Onda 5). Recalcular metas: só um link para a Nutrição (Onda 5).
 */

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { Scale, ChevronDown, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { insertOrQueue, flushQueue } from '@/lib/offline-queue';
import { emitWeightUpdated } from '@/lib/athlete-data';
import { isTrendBreak } from '@/lib/athlete-data/trend-break';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { toastWithUndo } from '@/components/ui/confirm-dialog';
import { cn } from '@/lib/utils';

export interface WeightSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Chamado depois de gravar (e também depois de um "Desfazer"), para a tela recarregar. */
  onSaved?: () => void;
}

interface PrevWeight { kg: number; iso: string; source: 'registro manual' | 'bioimpedância' | 'medidas' }

const fmtKg = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function WeightSheet({ open, onOpenChange, onSaved }: WeightSheetProps) {
  const [value, setValue] = useState('');
  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [showDate, setShowDate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [prev, setPrev] = useState<PrevWeight | null>(null);
  const [hasNutritionTarget, setHasNutritionTarget] = useState(false);
  const [trendWarn, setTrendWarn] = useState<{ diffKg: number; days: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Ao abrir: limpa, foca o campo e busca o peso anterior (para o aviso de tendência) e a meta.
  useEffect(() => {
    if (!open) return;
    setValue('');
    setDate(format(new Date(), 'yyyy-MM-dd'));
    setShowDate(false);
    setTrendWarn(null);
    const t = window.setTimeout(() => inputRef.current?.focus(), 80);
    let alive = true;
    (async () => {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const [{ data: log }, { data: bio }, { data: meas }, { data: prof }] = await Promise.all([
          supabase.from('body_weight_logs').select('weight_kg, log_date').eq('user_id', user.id).order('log_date', { ascending: false }).limit(1).maybeSingle(),
          supabase.from('bioimpedance_data').select('weight_kg, measured_at').eq('user_id', user.id).order('measured_at', { ascending: false }).limit(1).maybeSingle(),
          supabase.from('body_measurements').select('weight_kg, date').eq('user_id', user.id).order('date', { ascending: false }).limit(1).maybeSingle(),
          supabase.from('profiles').select('calorie_target').eq('id', user.id).maybeSingle(),
        ]);
        if (!alive) return;
        const c: PrevWeight[] = [];
        if (log?.weight_kg != null) c.push({ kg: Number(log.weight_kg), iso: String(log.log_date), source: 'registro manual' });
        if (bio?.weight_kg != null) c.push({ kg: Number(bio.weight_kg), iso: String(bio.measured_at), source: 'bioimpedância' });
        if (meas?.weight_kg != null) c.push({ kg: Number(meas.weight_kg), iso: String(meas.date), source: 'medidas' });
        c.sort((a, b) => new Date(b.iso).getTime() - new Date(a.iso).getTime());
        setPrev(c[0] ?? null);
        setHasNutritionTarget(((prof as { calorie_target?: number | null } | null)?.calorie_target ?? null) != null);
      } catch { /* sem anterior: segue sem aviso */ }
    })();
    return () => { alive = false; window.clearTimeout(t); };
  }, [open]);

  const parsed = parseFloat(value.replace(',', '.'));
  const valid = Number.isFinite(parsed) && parsed >= 20 && parsed <= 400;

  function checkTrend(): boolean {
    if (!prev) return false;
    const days = Math.abs(new Date(date + 'T12:00:00').getTime() - new Date(prev.iso).getTime()) / 86400000;
    if (isTrendBreak('weight', prev.kg, parsed, days)) {
      setTrendWarn({ diffKg: Math.round(Math.abs(parsed - prev.kg) * 10) / 10, days: Math.max(1, Math.round(days)) });
      return true;
    }
    return false;
  }

  async function save(skipTrend = false) {
    if (!valid || saving) return;
    if (!skipTrend && !trendWarn && checkTrend()) return; // mostra o aviso e espera Confirmar/Corrigir
    setSaving(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { toast.error('Entre de novo para registrar o peso.'); return; }

      // Guarda o que existia nesse dia para o "Desfazer" devolver o estado anterior.
      const { data: existing } = await supabase.from('body_weight_logs').select('weight_kg, body_fat_pct').eq('user_id', user.id).eq('log_date', date).maybeSingle();

      const kg = Math.round(parsed * 10) / 10;
      const row = { user_id: user.id, log_date: date, weight_kg: kg, body_fat_pct: existing?.body_fat_pct ?? null };
      const result = await insertOrQueue(supabase, [{ table: 'body_weight_logs', rows: [row], onConflict: 'user_id,log_date' }], 'Peso');
      if (result === 'error') { toast.error('Não foi possível registrar o peso. Tente de novo.'); return; }
      emitWeightUpdated('self', 'evolution');
      if (result === 'sent') flushQueue(supabase).catch(() => {});

      const isToday = date === format(new Date(), 'yyyy-MM-dd');
      const when = isToday ? `hoje ${format(new Date(), 'HH:mm')}` : format(new Date(date + 'T12:00:00'), 'dd/MM');
      const msg = `Peso registrado: ${fmtKg(kg)} kg · ${when}`;

      if (result === 'queued') {
        toast.success(msg, { description: 'Sem conexão: sobe quando a internet voltar.' });
      } else {
        toastWithUndo(msg, {
          description: hasNutritionTarget ? 'Suas metas de nutrição continuam as mesmas até você recalcular.' : undefined,
          onUndo: async () => {
            const sb = createClient();
            const { error } = existing
              ? await sb.from('body_weight_logs').upsert([{ user_id: user.id, log_date: date, weight_kg: existing.weight_kg, body_fat_pct: existing.body_fat_pct ?? null }], { onConflict: 'user_id,log_date' })
              : await sb.from('body_weight_logs').delete().eq('user_id', user.id).eq('log_date', date);
            if (error) throw error;
            emitWeightUpdated('self', 'evolution');
            toast('Registro desfeito.');
            onSaved?.();
          },
        });
      }
      onOpenChange(false);
      onSaved?.();
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Registrar peso"
      description={prev ? `Último: ${fmtKg(prev.kg)} kg · ${format(new Date(prev.iso), 'dd/MM')} · ${prev.source}` : 'Primeira pesagem registrada no app.'}
      size="sm"
      footer={
        trendWarn ? (
          <>
            <Button type="button" variant="outline" className="min-h-[44px]" onClick={() => { setTrendWarn(null); inputRef.current?.focus(); }}>Corrigir</Button>
            <Button type="button" className="min-h-[44px]" loading={saving} onClick={() => save(true)}>Confirmar e salvar</Button>
          </>
        ) : (
          <Button type="button" className="min-h-[48px] w-full sm:w-auto" disabled={!valid} loading={saving} onClick={() => save()}>Salvar</Button>
        )
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-3">
        <label className="block">
          <span className="sr-only">Peso em quilos</span>
          <div className="flex items-center gap-3 rounded-2xl border border-zinc-700 bg-zinc-950 px-4 focus-within:ring-2 focus-within:ring-edn-primary">
            <Scale className="h-5 w-5 shrink-0 text-edn-primary" aria-hidden />
            <input
              ref={inputRef}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="85,0"
              value={value}
              onChange={(e) => { setValue(e.target.value.replace(/[^\d.,]/g, '')); setTrendWarn(null); }}
              aria-invalid={value !== '' && !valid}
              aria-describedby="weight-sheet-help"
              className="h-16 w-full bg-transparent text-4xl font-black tabular-nums text-zinc-100 outline-none placeholder:text-zinc-600"
            />
            <span className="text-lg font-bold text-zinc-400">kg</span>
          </div>
        </label>
        <p id="weight-sheet-help" className={cn('text-xs', value !== '' && !valid ? 'text-edn-danger' : 'text-zinc-500')}>
          {value !== '' && !valid ? 'Digite um peso entre 20 e 400 kg.' : `Data: ${format(new Date(date + 'T12:00:00'), 'dd/MM/yyyy')} · hora: agora`}
        </p>

        <button
          type="button"
          onClick={() => setShowDate((v) => !v)}
          aria-expanded={showDate}
          className="inline-flex min-h-[44px] items-center gap-1 text-sm text-zinc-300 hover:text-zinc-100"
        >
          <ChevronDown className={cn('h-4 w-4 transition-transform', showDate && 'rotate-180')} aria-hidden /> Ajustar data
        </button>
        {showDate && (
          <label className="block text-sm text-zinc-300">
            Data da pesagem
            <input
              type="date"
              value={date}
              max={format(new Date(), 'yyyy-MM-dd')}
              onChange={(e) => { if (e.target.value) { setDate(e.target.value); setTrendWarn(null); } }}
              className="mt-1 h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-base text-zinc-100 outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
            />
            <span className="mt-1 block text-xs text-zinc-500">Se já houver pesagem nesse dia, ela é substituída (como hoje).</span>
          </label>
        )}

        {trendWarn && (
          <div role="alert" className="flex gap-3 rounded-xl border border-edn-warning/40 bg-edn-warning/10 p-3 text-sm text-zinc-100">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-edn-warning" aria-hidden />
            <div>
              <p className="font-semibold">Diferença de {fmtKg(trendWarn.diffKg)} kg em {trendWarn.days} {trendWarn.days === 1 ? 'dia' : 'dias'}. Está correto?</p>
              <p className="mt-0.5 text-xs text-zinc-300">Confira aparelho, horário e jejum. Confirmar grava o valor; Corrigir volta ao campo.</p>
            </div>
          </div>
        )}

        {hasNutritionTarget && !trendWarn && (
          <p className="text-xs text-zinc-500">
            Recalcular metas com o peso novo?{' '}
            <Link href="/app/nutricao" className="font-semibold text-edn-primary underline-offset-2 hover:underline" onClick={() => onOpenChange(false)}>Abrir Nutrição</Link>
          </p>
        )}
      </form>
    </BottomSheet>
  );
}
