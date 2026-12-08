'use client';

/**
 * WeightSheet — folha "Registrar peso" (UX Evolution, Onda 2 → Onda 5 / 11 §6.1–6.3).
 * Três interações: abrir → digitar → Salvar. A gravação passa por `logWeight` (fonte única):
 * com a flag 5 ligada grava data E hora + origem (sem substituir a pesagem do dia) e espelha em
 * `athlete_measurements`; desligada, faz o upsert por dia de sempre.
 *
 * E-07: "Confirmar e salvar" num salto fora da curva grava o aceite (verified_by_user) — é isso
 * que destrava a meta no Autopilot. Onda 5: depois de salvar, oferece "Recalcular metas com o
 * peso novo?" → prévia (meta atual → nova) → Aplicar (POST /api/autopilot) ou Manter.
 */

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { Scale, ChevronDown, AlertTriangle, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { flushQueue } from '@/lib/offline-queue';
import { isTrendBreak } from '@/lib/athlete-data/trend-break';
import { logWeight, undoLogWeight, type LogWeightResult } from '@/lib/weight/log-weight';
import { uxWave } from '@/lib/ux-flags';
import { getJSON, invalidateJSON } from '@/lib/ui/fetch-cache';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { toastWithUndo } from '@/components/ui/confirm-dialog';
import { cn } from '@/lib/utils';

export interface WeightSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Chamado depois de gravar (e também depois de um "Desfazer"), para a tela recarregar. */
  onSaved?: () => void;
  /** Onda 5: chamado quando uma meta nova foi aplicada a partir da folha. */
  onTargetApplied?: () => void;
}

interface PrevWeight { kg: number; iso: string; source: 'registro manual' | 'bioimpedância' | 'medidas' | 'Coach' | 'importação' }
interface Preview { from: number | null; to: number; waterFrom: number | null; waterTo: number; reason: string }

const fmtKg = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const SRC_PT: Record<string, PrevWeight['source']> = { manual: 'registro manual', coach: 'Coach', import: 'importação' };

export function WeightSheet({ open, onOpenChange, onSaved, onTargetApplied }: WeightSheetProps) {
  const wave5 = uxWave(5);
  const [value, setValue] = useState('');
  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [time, setTime] = useState(() => format(new Date(), 'HH:mm'));
  const [showDate, setShowDate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [prev, setPrev] = useState<PrevWeight | null>(null);
  const [hasNutritionTarget, setHasNutritionTarget] = useState(false);
  const [targetMode, setTargetMode] = useState<'auto' | 'manual' | 'paused'>('auto');
  const [trendWarn, setTrendWarn] = useState<{ diffKg: number; days: number } | null>(null);
  // Onda 5: passo "recalcular metas" depois de salvar
  const [step, setStep] = useState<'form' | 'recalc'>('form');
  const [savedKg, setSavedKg] = useState<number | null>(null);
  const [preview, setPreview] = useState<Preview | null | 'none' | 'loading'>(null);
  const [applying, setApplying] = useState(false);
  const [reasonNone, setReasonNone] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Ao abrir: limpa, foca o campo e busca o peso anterior (para o aviso de tendência) e a meta.
  useEffect(() => {
    if (!open) return;
    setValue('');
    setDate(format(new Date(), 'yyyy-MM-dd'));
    setTime(format(new Date(), 'HH:mm'));
    setShowDate(false);
    setTrendWarn(null);
    setStep('form'); setPreview(null); setSavedKg(null);
    const t = window.setTimeout(() => inputRef.current?.focus(), 80);
    let alive = true;
    (async () => {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const logQ = wave5
          ? supabase.from('body_weight_logs').select('weight_kg, log_date, measured_at, source').eq('user_id', user.id).order('measured_at', { ascending: false }).limit(1).maybeSingle()
          : supabase.from('body_weight_logs').select('weight_kg, log_date').eq('user_id', user.id).order('log_date', { ascending: false }).limit(1).maybeSingle();
        const [logR, { data: bio }, { data: meas }, { data: prof }] = await Promise.all([
          logQ,
          supabase.from('bioimpedance_data').select('weight_kg, measured_at').eq('user_id', user.id).order('measured_at', { ascending: false }).limit(1).maybeSingle(),
          supabase.from('body_measurements').select('weight_kg, date').eq('user_id', user.id).order('date', { ascending: false }).limit(1).maybeSingle(),
          supabase.from('profiles').select('calorie_target').eq('id', user.id).maybeSingle(),
        ]);
        // sem a migração da Onda 5 a consulta com measured_at falha: repete do jeito antigo
        const log = (logR.error
          ? (await supabase.from('body_weight_logs').select('weight_kg, log_date').eq('user_id', user.id).order('log_date', { ascending: false }).limit(1).maybeSingle()).data
          : logR.data) as { weight_kg: number; log_date: string; measured_at?: string | null; source?: string | null } | null;
        if (!alive) return;
        const c: PrevWeight[] = [];
        if (log?.weight_kg != null) c.push({ kg: Number(log.weight_kg), iso: String(log.measured_at ?? log.log_date), source: SRC_PT[String(log.source ?? 'manual')] ?? 'registro manual' });
        if (bio?.weight_kg != null) c.push({ kg: Number(bio.weight_kg), iso: String(bio.measured_at), source: 'bioimpedância' });
        if (meas?.weight_kg != null) c.push({ kg: Number(meas.weight_kg), iso: String(meas.date), source: 'medidas' });
        c.sort((a, b) => new Date(b.iso).getTime() - new Date(a.iso).getTime());
        setPrev(c[0] ?? null);
        setHasNutritionTarget(((prof as { calorie_target?: number | null } | null)?.calorie_target ?? null) != null);
        if (wave5) {
          try {
            const { data: pol } = await supabase.from('profiles').select('nutrition_target_mode').eq('id', user.id).maybeSingle();
            const m = (pol as { nutrition_target_mode?: string } | null)?.nutrition_target_mode;
            if (alive && (m === 'manual' || m === 'paused' || m === 'auto')) setTargetMode(m);
          } catch { /* sem a coluna: auto */ }
        }
      } catch { /* sem anterior: segue sem aviso */ }
    })();
    return () => { alive = false; window.clearTimeout(t); };
  }, [open, wave5]);

  const parsed = parseFloat(value.replace(',', '.'));
  const valid = Number.isFinite(parsed) && parsed >= 20 && parsed <= 400;
  const measuredAt = () => {
    const d = new Date(`${date}T${wave5 && /^\d{2}:\d{2}$/.test(time) ? time : '12:00'}:00`);
    return Number.isNaN(d.getTime()) ? new Date() : d;
  };

  function checkTrend(): boolean {
    if (!prev) return false;
    const days = Math.abs(measuredAt().getTime() - new Date(prev.iso).getTime()) / 86400000;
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

      const when = measuredAt();
      const r: LogWeightResult = await logWeight(supabase, user.id, { weightKg: parsed, measuredAt: when.toISOString(), source: 'manual', acceptTrendBreak: skipTrend && !!trendWarn });
      if (!r.ok) { toast.error(r.message ?? 'Não foi possível registrar o peso. Tente de novo.'); return; }
      if (r.delivery === 'sent') flushQueue(supabase).catch(() => {});

      const kg = Math.round(parsed * 10) / 10;
      const isToday = date === format(new Date(), 'yyyy-MM-dd');
      const whenLabel = isToday ? `hoje ${format(when, 'HH:mm')}` : format(when, wave5 ? 'dd/MM HH:mm' : 'dd/MM');
      const msg = `Peso registrado: ${fmtKg(kg)} kg · ${whenLabel}`;

      if (r.delivery === 'queued') {
        toast.success(msg, { description: 'Sem conexão: sobe quando a internet voltar.' });
      } else {
        toastWithUndo(msg, {
          description: hasNutritionTarget ? 'Suas metas de nutrição continuam as mesmas até você recalcular.' : undefined,
          onUndo: async () => {
            const ok = await undoLogWeight(createClient(), user.id, { ...r, logDate: date });
            if (!ok) throw new Error('undo');
            invalidateJSON('/api/autopilot');
            toast('Registro desfeito.');
            onSaved?.();
          },
        });
      }
      invalidateJSON('/api/autopilot');
      onSaved?.();
      // Onda 5: meta em modo automático + pesagem de hoje → oferece recalcular aqui mesmo
      if (wave5 && hasNutritionTarget && targetMode === 'auto' && r.delivery === 'sent' && isToday) {
        setSavedKg(kg); setStep('recalc'); setPreview(null);
        return;
      }
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  async function loadPreview() {
    setPreview('loading');
    try {
      invalidateJSON('/api/autopilot');
      const d = await getJSON('/api/autopilot', 0);
      const p = d?.pendingTargets;
      if (p?.calorieTarget) setPreview({ from: p.calorieTarget.from ?? null, to: p.calorieTarget.to, waterFrom: p.waterMl?.from ?? null, waterTo: p.waterMl?.to ?? 0, reason: p.reason ?? d?.proposalReason ?? '' });
      else setPreview('none');
      if (!p && d?.proposalReason) setReasonNone(String(d.proposalReason));
    } catch { setPreview('none'); }
  }

  async function applyTarget() {
    setApplying(true);
    try {
      const res = await fetch('/api/autopilot', { method: 'POST' });
      if (!res.ok) throw new Error();
      invalidateJSON('/api/autopilot');
      toast.success('Meta nova aplicada.');
      onTargetApplied?.(); onSaved?.();
      onOpenChange(false);
    } catch { toast.error('Não foi possível aplicar a meta. Tente de novo.'); }
    finally { setApplying(false); }
  }

  const footer = step === 'recalc'
    ? (preview && preview !== 'loading' && preview !== 'none'
      ? <>
          <Button type="button" variant="outline" className="min-h-[44px]" onClick={() => onOpenChange(false)}>Manter meta atual</Button>
          <Button type="button" className="min-h-[44px]" loading={applying} onClick={applyTarget}>Aplicar nova meta</Button>
        </>
      : <>
          <Button type="button" variant="outline" className="min-h-[44px]" onClick={() => onOpenChange(false)}>Agora não</Button>
          <Button type="button" className="min-h-[44px]" loading={preview === 'loading'} disabled={preview === 'none'} onClick={loadPreview}>Ver nova meta</Button>
        </>)
    : trendWarn ? (
      <>
        <Button type="button" variant="outline" className="min-h-[44px]" onClick={() => { setTrendWarn(null); inputRef.current?.focus(); }}>Corrigir</Button>
        <Button type="button" className="min-h-[44px]" loading={saving} onClick={() => save(true)}>Confirmar e salvar</Button>
      </>
    ) : (
      <Button type="button" className="min-h-[48px] w-full sm:w-auto" disabled={!valid} loading={saving} onClick={() => save()}>Salvar</Button>
    );

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={step === 'recalc' ? 'Recalcular metas com o peso novo?' : 'Registrar peso'}
      description={step === 'recalc'
        ? `Peso de hoje: ${savedKg != null ? fmtKg(savedKg) : ''} kg. A meta só muda se você aplicar.`
        : prev ? `Último: ${fmtKg(prev.kg)} kg · ${format(new Date(prev.iso), wave5 ? 'dd/MM HH:mm' : 'dd/MM')} · ${prev.source}` : 'Primeira pesagem registrada no app.'}
      size="sm"
      footer={footer}
    >
      {step === 'recalc' ? (
        <div className="space-y-3 text-sm text-zinc-200">
          {preview === null && <p className="text-zinc-400">O app recalcula o gasto diário estimado com o peso novo e mostra a meta proposta antes de mudar qualquer coisa.</p>}
          {preview === 'loading' && <p className="flex items-center gap-2 text-zinc-400"><RefreshCw className="h-4 w-4 animate-spin" aria-hidden /> Calculando…</p>}
          {preview === 'none' && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
              <p className="font-semibold">Sua meta continua a mesma.</p>
              <p className="mt-1 text-xs text-zinc-400">{reasonNone ?? 'A diferença ficou dentro da variação normal de pesagem, então não vale mudar o plano.'}</p>
            </div>
          )}
          {preview && preview !== 'loading' && preview !== 'none' && (
            <div className="rounded-xl border border-edn-primary/40 bg-edn-primary/10 p-3 space-y-2">
              <p className="text-2xl font-black tabular-nums">
                <span className="text-zinc-400 line-through decoration-zinc-600">{preview.from ?? '—'}</span>
                <span className="mx-2 text-zinc-500">para</span>
                {preview.to} <span className="text-base font-semibold text-zinc-400">kcal</span>
              </p>
              <p className="text-xs text-zinc-300">Água: {preview.waterFrom != null ? (preview.waterFrom / 1000).toFixed(1) : '—'} para {(preview.waterTo / 1000).toFixed(1)} L</p>
              {preview.reason && <p className="text-xs text-zinc-400">{preview.reason}</p>}
            </div>
          )}
        </div>
      ) : (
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
          {value !== '' && !valid ? 'Digite um peso entre 20 e 400 kg.' : `Data: ${format(new Date(date + 'T12:00:00'), 'dd/MM/yyyy')} · hora: ${wave5 ? time : 'agora'}`}
        </p>

        <button
          type="button"
          onClick={() => setShowDate((v) => !v)}
          aria-expanded={showDate}
          className="inline-flex min-h-[44px] items-center gap-1 text-sm text-zinc-300 hover:text-zinc-100"
        >
          <ChevronDown className={cn('h-4 w-4 transition-transform', showDate && 'rotate-180')} aria-hidden /> {wave5 ? 'Ajustar data e hora' : 'Ajustar data'}
        </button>
        {showDate && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="block text-sm text-zinc-300">
              Data da pesagem
              <input
                type="date"
                value={date}
                max={format(new Date(), 'yyyy-MM-dd')}
                onChange={(e) => { if (e.target.value) { setDate(e.target.value); setTrendWarn(null); } }}
                className="mt-1 h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-base text-zinc-100 outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
              />
            </label>
            {wave5 ? (
              <label className="block text-sm text-zinc-300">
                Hora
                <input
                  type="time"
                  value={time}
                  onChange={(e) => { if (e.target.value) { setTime(e.target.value); setTrendWarn(null); } }}
                  className="mt-1 h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-base text-zinc-100 outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
                />
              </label>
            ) : null}
            <span className="block text-xs text-zinc-500 sm:col-span-2">
              {wave5 ? 'Cada pesagem fica guardada com data e hora; a mais recente é a que vale.' : 'Se já houver pesagem nesse dia, ela é substituída (como hoje).'}
            </span>
          </div>
        )}

        {trendWarn && (
          <div role="alert" className="flex gap-3 rounded-xl border border-edn-warning/40 bg-edn-warning/10 p-3 text-sm text-zinc-100">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-edn-warning" aria-hidden />
            <div>
              <p className="font-semibold">Diferença de {fmtKg(trendWarn.diffKg)} kg em {trendWarn.days} {trendWarn.days === 1 ? 'dia' : 'dias'}. Está correto?</p>
              <p className="mt-0.5 text-xs text-zinc-300">Confira aparelho, horário e jejum. Confirmar grava o valor{wave5 ? ' e registra que você conferiu' : ''}; Corrigir volta ao campo.</p>
            </div>
          </div>
        )}

        {hasNutritionTarget && !trendWarn && (
          <p className="text-xs text-zinc-500">
            {wave5 && targetMode === 'auto'
              ? 'Depois de salvar, você pode ver se a meta muda e decidir se aplica.'
              : wave5 && targetMode !== 'auto'
                ? `Sua meta está ${targetMode === 'manual' ? 'definida por você' : 'pausada'}: o peso não muda a meta até você escolher "Usar meta calculada".`
                : <>Recalcular metas com o peso novo?{' '}<Link href="/app/nutricao" className="font-semibold text-edn-primary underline-offset-2 hover:underline" onClick={() => onOpenChange(false)}>Abrir Nutrição</Link></>}
          </p>
        )}
      </form>
      )}
    </BottomSheet>
  );
}
