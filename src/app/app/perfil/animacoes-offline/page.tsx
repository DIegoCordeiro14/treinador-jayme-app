'use client';

/**
 * Fase 24 · Exercise Motion — "Animações offline" (docs/exercise-motion/10 §5; mockup tela 10).
 * Gerencia o cache de mídia de exercício no aparelho: uso, preferência de rede, teto, baixar e limpar.
 * Com a flag desligada mostra um estado neutro (nunca 404). Nada aqui toca treinos nem registros.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CloudDownload, CloudOff, Trash2, Wifi, HardDrive } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { createClient } from '@/lib/supabase/client';
import { EXERCISE_MOTION } from '@/lib/exercise-motion-flag';
import { MOTION_CACHE_LIMIT_OPTIONS } from '@/lib/exercise-motion/constants';
import { groupMediaByExercise } from '@/lib/exercise-motion/media-metadata';
import {
  buildManifest, getMotionCacheManager, getNetworkStatus, networkPolicy,
  readCacheLimitBytes, readDownloadPref, writeCacheLimitBytes, writeDownloadPref,
  type DownloadPref, type UsageInfo,
} from '@/lib/exercise-motion/motion-cache';
import type { ExerciseMediaRow, ExerciseMotionMedia } from '@/types';

const MB = 1024 * 1024;
const fmtMb = (b: number) => `${(b / MB).toFixed(b < 10 * MB ? 1 : 0)} MB`;
const card = 'rounded-xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5';

const PREF_LABELS: Record<DownloadPref, { label: string; sub: string }> = {
  wifi: { label: 'Só no Wi-Fi', sub: 'Padrão. Não usa dados móveis.' },
  always: { label: 'Sempre', sub: 'Pode usar dados móveis.' },
  never: { label: 'Nunca', sub: 'As animações só funcionam com internet.' },
};

interface PlanSets { today: ExerciseMotionMedia[][]; week: ExerciseMotionMedia[][] }

export default function AnimacoesOfflinePage() {
  const supabase = useMemo(() => createClient(), []);
  const [usage, setUsage] = useState<UsageInfo | null>(null);
  const [pref, setPref] = useState<DownloadPref>('wifi');
  const [limitMb, setLimitMb] = useState<number>(150);
  const [busy, setBusy] = useState<'download' | 'clear' | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmData, setConfirmData] = useState(false);
  const [plan, setPlan] = useState<PlanSets | null>(null);
  const [planState, setPlanState] = useState<'loading' | 'ready' | 'empty' | 'unavailable'>('loading');

  const manager = useCallback(() => getMotionCacheManager({ limitBytes: limitMb * MB }), [limitMb]);

  const refreshUsage = useCallback(async () => {
    const m = manager();
    if (!m) { setUsage(null); return; }
    setUsage(await m.usage());
  }, [manager]);

  useEffect(() => {
    if (!EXERCISE_MOTION) return;
    setPref(readDownloadPref());
    setLimitMb(readCacheLimitBytes() / MB);
    void refreshUsage();
  }, [refreshUsage]);

  // Manifesto: plano ativo → dias → exercícios → view aprovada. Sem view/sem plano = estado vazio, calmo.
  useEffect(() => {
    if (!EXERCISE_MOTION) return;
    let alive = true;
    (async () => {
      try {
        const { data: plans, error } = await supabase
          .from('workout_plans')
          .select('id, workout_days(id, day_of_week, order_index, workout_exercises(exercise_id))')
          .eq('is_active', true)
          .limit(1);
        if (error) throw error;
        const days = (plans?.[0]?.workout_days ?? []) as Array<{ id: string; day_of_week: number | null; order_index: number; workout_exercises: Array<{ exercise_id: string }> | null }>;
        if (!days.length) { if (alive) setPlanState('empty'); return; }
        const ids = Array.from(new Set(days.flatMap((d) => (d.workout_exercises ?? []).map((e) => e.exercise_id))));
        if (!ids.length) { if (alive) setPlanState('empty'); return; }
        const { data: rows, error: e2 } = await supabase.from('exercise_media_approved').select('*').in('exercise_id', ids);
        if (e2) { if (alive) setPlanState('unavailable'); return; }
        const { byExercise } = groupMediaByExercise((rows ?? []) as ExerciseMediaRow[]);
        const dow = new Date().getDay();
        const todayDays = days.filter((d) => d.day_of_week === dow);
        const pick = (ds: typeof days) => ds.flatMap((d) => (d.workout_exercises ?? []).map((e) => byExercise.get(e.exercise_id) ?? [])).filter((l) => l.length);
        const today = pick(todayDays);
        const week = pick(days.filter((d) => d.day_of_week !== dow));
        if (!alive) return;
        setPlan({ today, week });
        setPlanState(today.length + week.length ? 'ready' : 'empty');
      } catch {
        if (alive) setPlanState('unavailable');
      }
    })();
    return () => { alive = false; };
  }, [supabase]);

  const manifest = useMemo(() => (plan ? buildManifest({ today: plan.today, week: plan.week }) : []), [plan]);
  const manifestBytes = useMemo(() => manifest.reduce((s, e) => s + e.size, 0), [manifest]);

  async function runDownload(force = false) {
    const m = manager();
    if (!m) { toast.error('Este navegador não guarda arquivos offline.'); return; }
    if (!manifest.length) { toast.message('Nada para baixar agora.'); return; }
    if (!force) {
      const decision = networkPolicy(await getNetworkStatus(), pref);
      if (decision === 'skip') { toast.message(pref === 'never' ? 'Download desligado em "Nunca".' : 'Fora do Wi-Fi. Conecte ao Wi-Fi ou mude a preferência.'); return; }
      if (decision === 'ask') { setConfirmData(true); return; }
    }
    setBusy('download');
    setProgress({ done: 0, total: manifest.length });
    const mgr = getMotionCacheManager({ limitBytes: limitMb * MB, onProgress: (done, total) => setProgress({ done, total }) }) ?? m;
    const r = await mgr.sync(manifest);
    setBusy(null);
    setProgress(null);
    await refreshUsage();
    if (r.stoppedBy === 'quota') toast.error('Espaço do aparelho quase cheio. Libere espaço e tente de novo.');
    else if (r.stoppedBy === 'paused') toast.message('Download pausado: o app está sincronizando seus registros. Tente de novo em instantes.');
    else if (r.downloaded) toast.success(`${r.downloaded} arquivo(s) baixado(s)${r.failed ? `, ${r.failed} falharam` : ''}.`);
    else if (r.failed) toast.error('Não foi possível baixar agora. Verifique a conexão.');
    else toast.message('Tudo já estava disponível offline.');
  }

  async function clearAll() {
    const m = manager();
    if (!m) return;
    setBusy('clear');
    await m.clear();
    setBusy(null);
    await refreshUsage();
    toast.success('Demonstrações removidas do aparelho.');
  }

  function changePref(p: DownloadPref) { setPref(p); writeDownloadPref(p); }
  function changeLimit(mb: number) {
    if ((MOTION_CACHE_LIMIT_OPTIONS as readonly number[]).includes(mb)) {
      setLimitMb(mb);
      writeCacheLimitBytes(mb as (typeof MOTION_CACHE_LIMIT_OPTIONS)[number]);
      void refreshUsage();
    }
  }

  if (!EXERCISE_MOTION) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-4 md:px-6">
        <PageHeader title="Animações offline" back backHref="/app/perfil" />
        <div className={`${card} flex items-start gap-3`}>
          <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-zinc-500" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-zinc-200">Recurso ainda não ativado</p>
            <p className="mt-1 text-xs text-zinc-400">As demonstrações animadas dos exercícios ainda não estão liberadas neste app. Seus treinos e registros não dependem disso.</p>
          </div>
        </div>
      </div>
    );
  }

  const usedBytes = usage?.bytes ?? 0;
  const limitBytes = limitMb * MB;
  const pct = Math.min(100, Math.round((usedBytes / limitBytes) * 100));

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-4 md:px-6">
      <PageHeader title="Animações offline" subtitle="Demonstrações dos exercícios guardadas no aparelho para treinar sem internet." back backHref="/app/perfil" />

      <section aria-label="Uso do armazenamento" className={card}>
        <div className="flex items-center gap-2">
          <HardDrive className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
          <p className="text-sm font-semibold text-zinc-200">{fmtMb(usedBytes)} de {limitMb} MB</p>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-800" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Uso do cache de animações">
          <div className="h-full rounded-full bg-edn-primary transition-[width]" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-xs text-zinc-400">{usage ? `${usage.exercises} exercício(s) disponível(is) offline` : 'Este navegador não guarda arquivos offline.'}</p>
      </section>

      <section aria-label="Treino de hoje e semana" className={`${card} mt-3`}>
        <h2 className="text-sm font-semibold text-zinc-200">Treino de hoje e semana</h2>
        {planState === 'loading' && <p className="mt-1 text-xs text-zinc-500">Carregando seu plano…</p>}
        {planState === 'empty' && <p className="mt-1 text-xs text-zinc-400">Nenhuma animação aprovada para os exercícios do seu plano ativo ainda. Quando houver, aparece aqui.</p>}
        {planState === 'unavailable' && <p className="mt-1 text-xs text-zinc-400">As animações ainda não estão disponíveis neste ambiente. Seus treinos seguem normais.</p>}
        {planState === 'ready' && (
          <ul className="mt-2 divide-y divide-zinc-800 text-sm">
            <li className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 text-zinc-300">Hoje</span>
              <span className="shrink-0 text-xs text-zinc-500">{plan?.today.length ?? 0} exercício(s)</span>
            </li>
            <li className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 text-zinc-300">Resto da semana</span>
              <span className="shrink-0 text-xs text-zinc-500">{plan?.week.length ?? 0} exercício(s)</span>
            </li>
            <li className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 text-zinc-300">Tamanho estimado</span>
              <span className="shrink-0 text-xs text-zinc-500">{fmtMb(manifestBytes)}</span>
            </li>
          </ul>
        )}
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Button onClick={() => runDownload(false)} disabled={busy !== null || planState !== 'ready'} className="w-full sm:w-auto">
            <CloudDownload className="h-4 w-4" aria-hidden="true" />
            {busy === 'download' && progress ? `Baixando ${progress.done}/${progress.total}…` : 'Baixar agora'}
          </Button>
          {busy === 'download' && (
            <Button variant="outline" onClick={() => manager()?.abort()} className="w-full sm:w-auto">Parar</Button>
          )}
        </div>
      </section>

      <section aria-label="Rede" className={`${card} mt-3`}>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-200"><Wifi className="h-4 w-4 text-zinc-400" aria-hidden="true" /> Baixar automaticamente</h2>
        <div role="radiogroup" aria-label="Preferência de rede" className="mt-2 divide-y divide-zinc-800">
          {(Object.keys(PREF_LABELS) as DownloadPref[]).map((p) => (
            <button key={p} type="button" role="radio" aria-checked={pref === p} onClick={() => changePref(p)}
              className="flex min-h-[48px] w-full items-center gap-3 py-2 text-left">
              <span className={`h-4 w-4 shrink-0 rounded-full border ${pref === p ? 'border-edn-primary bg-edn-primary' : 'border-zinc-600'}`} aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-sm text-zinc-200">{PREF_LABELS[p].label}</span>
                <span className="block text-xs text-zinc-500">{PREF_LABELS[p].sub}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Limite de espaço" className={`${card} mt-3`}>
        <h2 className="text-sm font-semibold text-zinc-200">Limite no aparelho</h2>
        <div className="mt-2 flex gap-2">
          {MOTION_CACHE_LIMIT_OPTIONS.map((mb) => (
            <button key={mb} type="button" aria-pressed={limitMb === mb} onClick={() => changeLimit(mb)}
              className={`min-h-[44px] flex-1 rounded-lg border text-sm font-semibold ${limitMb === mb ? 'border-edn-primary bg-edn-primary/10 text-edn-primary' : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'}`}>
              {mb} MB
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-zinc-500">Ao passar do limite, as demonstrações menos usadas saem primeiro. O treino de hoje e da semana fica por último.</p>
      </section>

      <section aria-label="Limpar" className={`${card} mt-3`}>
        <Button variant="outline" onClick={() => setConfirmClear(true)} disabled={busy !== null || !usage || usage.entries === 0} className="w-full sm:w-auto">
          <Trash2 className="h-4 w-4" aria-hidden="true" /> Limpar tudo
        </Button>
      </section>

      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Limpar demonstrações offline?"
        description="As demonstrações serão baixadas de novo quando houver Wi-Fi. Seus treinos e registros não são afetados."
        confirmLabel="Limpar"
        destructive
        onConfirm={clearAll}
      />
      <ConfirmDialog
        open={confirmData}
        onOpenChange={setConfirmData}
        title="Baixar agora?"
        description={`Não foi possível confirmar que você está no Wi-Fi. Pode usar dados móveis (cerca de ${fmtMb(manifestBytes)}).`}
        confirmLabel="Baixar"
        onConfirm={() => runDownload(true)}
      />
    </div>
  );
}
