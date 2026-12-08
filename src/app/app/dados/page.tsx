'use client';

// Central de dados (APEX V14 · J39): cada número, de onde veio, quando foi medido e o quanto confiar.
import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { CheckCircle2, TriangleAlert, Database, Plus, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { METRIC_CATALOG, type MetricKey } from '@/lib/athlete-data/metric-catalog';
import { getJSON, invalidateJSON } from '@/lib/ui/fetch-cache';
import { uxWave } from '@/lib/ux-flags';
import { createClient } from '@/lib/supabase/client';
import { collectBodyMeasurements } from '@/lib/athlete-data/athlete-measurements-repo';
import type { Measurement } from '@/lib/athlete-data/types';
import { Button } from '@/components/ui/button';
const WeightSheet = dynamic(() => import('@/components/edn/weight-sheet').then((m) => m.WeightSheet), { ssr: false });

// Onda 5 · N-11 / glossário (14 §7): nomes sem sigla na Central de dados
const LABEL_W5: Record<string, string> = { bmr: 'Gasto em repouso' };
// método de medição por fonte (o "como" além do "de onde")
const METHOD_PT: Record<string, string> = {
  manual: 'digitado por você', evolution: 'digitado por você', profile: 'informado na anamnese', bioimpedance: 'balança de bioimpedância', wearable: 'sensor do relógio',
  health_connect: 'sincronizado do Health Connect', nutrition: 'somado dos registros de refeição', coach_action: 'ajustado pelo Coach', import: 'importado de arquivo', estimated: 'estimado por fórmula',
};

type Cell = { value: number | null; unit: string; source: string | null; measuredAt: string | null; confidence: string; ageDays: number | null; isStale: boolean };

const CONF_DOT: Record<string, string> = { high: 'bg-edn-success', medium: 'bg-edn-warning', low: 'bg-edn-danger', unknown: 'bg-zinc-600' };
const CONF_LABELS: Record<string, string> = { high: 'confiança alta', medium: 'confiança média', low: 'confiança baixa', unknown: 'confiança desconhecida' };
const SEV_CLR: Record<string, string> = { critical: 'text-edn-danger-soft border-edn-danger/40 bg-edn-danger/10', warn: 'text-edn-warning border-edn-warning/30 bg-edn-warning/5', info: 'text-zinc-400 border-zinc-800 bg-zinc-900/60' };

const SOURCE_LABELS: Record<string, string> = {
  manual: 'Registro manual', profile: 'Perfil', evolution: 'Evolução', bioimpedance: 'Bioimpedância', wearable: 'Relógio',
  health_connect: 'Health Connect', nutrition: 'Registro de refeições', coach_action: 'Calculado pelo Coach', import: 'Importação', estimated: 'Estimativa',
};
const DOMAIN_LABELS: Record<string, string> = { body: 'Corpo', recovery: 'Recuperação', cardio: 'Cardio', nutrition: 'Nutrição', training: 'Treino' };

function ago(iso: string | null): string {
  if (!iso) return 'sem data';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (d <= 0) return 'hoje';
  if (d === 1) return 'ontem';
  return `${d} dias`;
}
const metricLabel = (k: string) => (uxWave(5) && LABEL_W5[k]) || (METRIC_CATALOG[k as MetricKey]?.label ?? k);
const sourceLabel = (src: string | null | undefined) => (src ? SOURCE_LABELS[src] ?? src : 'sem fonte');
const fmtNum = (v: number | null) => (v == null ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }));
const fmtPace = (v: number) => { const m = Math.floor(v); const sec = Math.round((v - m) * 60); return sec === 60 ? `${m + 1}:00` : `${m}:${String(sec).padStart(2, '0')}`; };

function Ring({ pct }: { pct: number }) {
  const r = 32, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct));
  const color = p >= 80 ? 'rgb(var(--edn-success))' : p >= 50 ? 'rgb(var(--edn-warning))' : 'rgb(var(--edn-danger))';
  return (
    <svg width="80" height="80" viewBox="0 0 80 80" aria-hidden="true" className="shrink-0">
      <circle cx="40" cy="40" r={r} fill="none" strokeWidth="8" className="stroke-zinc-800" />
      <circle cx="40" cy="40" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(p / 100) * c} ${c}`} transform="rotate(-90 40 40)" />
      <text x="40" y="46" textAnchor="middle" className="fill-zinc-100" style={{ font: '800 18px system-ui' }}>{Math.round(p)}</text>
    </svg>
  );
}

interface RowActions { onConfirm: (k: string, value: number, source: string | null) => Promise<void>; onCorrect: (k: string, value: number) => Promise<void>; onAddWeight: () => void; history: Measurement[]; busy: boolean }

function MetricRow({ k, c, actions }: { k: string; c: Cell; actions?: RowActions }) {
  const [open, setOpen] = useState(false);
  const [fix, setFix] = useState('');
  const [fixing, setFixing] = useState(false);
  const wave5 = !!actions;
  const hist = actions?.history.filter((m) => m.metric === k && m.value != null).sort((a, b) => new Date(b.measuredAt ?? 0).getTime() - new Date(a.measuredAt ?? 0).getTime()).slice(0, 5) ?? [];
  const body = (
    <div className="flex items-center gap-3 py-2.5">
      <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${CONF_DOT[c.confidence] ?? 'bg-zinc-600'}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-zinc-300">{metricLabel(k)}</p>
        <p className="text-xs text-zinc-500">{sourceLabel(c.source)} · {ago(c.measuredAt)}{c.isStale ? ' · desatualizado' : ''} · {CONF_LABELS[c.confidence] ?? 'confiança desconhecida'}</p>
      </div>
      <p className="shrink-0 text-right text-[17px] font-semibold text-zinc-100 tabular-nums">
        {k === 'pace' && c.value != null ? fmtPace(c.value) : fmtNum(c.value)}
        {c.value != null && <small className="ml-0.5 text-xs font-normal text-zinc-500">{c.unit}</small>}
      </p>
      {wave5 && <ChevronDown className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />}
    </div>
  );
  if (!wave5) return body;
  // Onda 5 · N-11: cada número abre em método, histórico e duas ações: "está correto" / "corrigir"
  const def = METRIC_CATALOG[k as MetricKey];
  const fixN = parseFloat(fix.replace(',', '.'));
  const fixOk = Number.isFinite(fixN) && (!def?.plausible || (fixN >= def.plausible.min && fixN <= def.plausible.max));
  return (
    <div>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full text-left min-h-[44px]">{body}</button>
      {open && (
        <div className="mb-3 rounded-lg border border-zinc-800 bg-zinc-950/50 p-3 space-y-3 text-xs">
          <p className="text-zinc-400"><b className="text-zinc-300">Método:</b> {c.source ? METHOD_PT[c.source] ?? sourceLabel(c.source) : 'sem fonte'}{c.measuredAt ? ` · medido em ${new Date(c.measuredAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}</p>
          {hist.length > 1 && (
            <div>
              <p className="font-semibold text-zinc-300">Últimas leituras</p>
              <ul className="mt-1 space-y-0.5">
                {hist.map((m, i) => <li key={i} className="flex justify-between gap-2 text-zinc-400 tabular-nums"><span>{m.measuredAt ? new Date(m.measuredAt).toLocaleDateString('pt-BR') : 'sem data'} · {sourceLabel(m.source)}</span><span className="text-zinc-200">{fmtNum(m.value)} {c.unit}</span></li>)}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {c.value != null && (
              <Button type="button" size="sm" variant="outline" className="min-h-[44px]" disabled={actions.busy} onClick={() => actions.onConfirm(k, c.value as number, c.source)}>Está correto</Button>
            )}
            {k === 'weight' ? (
              <Button type="button" size="sm" className="min-h-[44px]" disabled={actions.busy} onClick={actions.onAddWeight}>Corrigir · nova pesagem</Button>
            ) : (
              <Button type="button" size="sm" variant="outline" className="min-h-[44px]" disabled={actions.busy} onClick={() => setFixing((v) => !v)} aria-expanded={fixing}>Corrigir</Button>
            )}
          </div>
          {fixing && k !== 'weight' && (
            <form className="flex flex-wrap items-center gap-2" onSubmit={async (e) => { e.preventDefault(); if (!fixOk) return; await actions.onCorrect(k, fixN); setFixing(false); setFix(''); }}>
              <label className="flex items-center gap-2 text-zinc-300">Valor correto
                <input inputMode="decimal" value={fix} onChange={(e) => setFix(e.target.value)} aria-invalid={fix !== '' && !fixOk} className="h-11 w-28 rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-base text-zinc-100 tabular-nums" />
                <span className="text-zinc-500">{c.unit}</span>
              </label>
              <Button type="submit" size="sm" className="min-h-[44px]" disabled={!fixOk || actions.busy}>Salvar</Button>
              {fix !== '' && !fixOk && def?.plausible && <span className="text-edn-danger">entre {def.plausible.min} e {def.plausible.max} {c.unit}</span>}
            </form>
          )}
          <p className="text-zinc-500">Nada é apagado: a correção entra como nova medição confirmada e passa a valer.</p>
        </div>
      )}
    </div>
  );
}

export default function DadosPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [snap, setSnap] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [quality, setQuality] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  // Onda 5
  const wave5 = uxWave(5);
  const supabase = useMemo(() => createClient(), []);
  const [history, setHistory] = useState<Measurement[]>([]);
  const [weightOpen, setWeightOpen] = useState(false);

  const confirmValue = async (metric: string, value: number, source: string | null, note?: string) => {
    setBusy(metric);
    try {
      const res = await fetch('/api/measurements/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ metric, value, source: source ?? 'manual' }) });
      if (!res.ok) { const d = await res.json().catch(() => ({})); toast.error(d?.error ?? 'Não foi possível salvar.'); return; }
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('athlete-event', { detail: { eventType: 'BODY_MEASUREMENT_UPDATED', metric } }));
      invalidateJSON('/api/current-snapshot'); invalidateJSON('/api/autopilot');
      if (note) toast.success(note);
    } catch { toast.error('Não foi possível salvar.'); } finally { setBusy(null); }
  };
  const load = () => {
    return getJSON('/api/current-snapshot', wave5 ? 0 : undefined).then((d) => { setSnap(d.snapshot ?? null); setQuality(d.quality ?? null); }).catch(() => {}).finally(() => setLoading(false));
  };
  useEffect(() => {
    if (!wave5) return;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
      try { setHistory(await collectBodyMeasurements(supabase, user.id)); } catch { setHistory([]); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wave5, snap]);
  useEffect(() => {
    load();
    const onEv = () => load();
    if (typeof window !== 'undefined') window.addEventListener('athlete-event', onEv);
    return () => { if (typeof window !== 'undefined') window.removeEventListener('athlete-event', onEv); };
  }, []);

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-zinc-100">Central de dados</h1>
        <p className="text-sm text-zinc-400 mt-0.5">Cada número, de onde veio, quando foi medido e o quanto confiar. Nada é sobrescrito: o histórico fica guardado.</p>
      </div>
      {wave5 && (
        <Button type="button" size="sm" className="shrink-0 min-h-[44px] gap-1.5" onClick={() => setWeightOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Adicionar pesagem
        </Button>
      )}
    </div>
  );
  const rowActions: RowActions | undefined = wave5 ? {
    history, busy: busy != null,
    onConfirm: (k, v, src) => confirmValue(k, v, src, 'Confirmado. Esse valor passa a valer.'),
    onCorrect: (k, v) => confirmValue(k, v, 'manual', 'Correção salva como nova medição.'),
    onAddWeight: () => setWeightOpen(true),
  } : undefined;
  const weightSheet = wave5 ? <WeightSheet open={weightOpen} onOpenChange={setWeightOpen} onSaved={() => { invalidateJSON('/api/current-snapshot'); load(); }} /> : null;

  if (loading) return <div className="space-y-4">{header}<p className="text-sm text-zinc-500" role="status">Carregando dados do atleta…</p></div>;

  const domains = ['body', 'recovery', 'cardio', 'nutrition', 'training'] as const;
  const blocks = domains
    .map((dom) => ({ dom, block: (snap?.[dom] ?? {}) as Record<string, Cell> }))
    .filter(({ block }) => Object.keys(block).length > 0);

  if (!snap || blocks.length === 0) {
    return (
      <div className="space-y-4">
        {header}
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-8 text-center">
          <Database className="mx-auto h-8 w-8 text-zinc-500" aria-hidden="true" />
          <p className="mt-3 font-semibold text-zinc-100">Ainda não há dados</p>
          <p className="mt-1 text-sm text-zinc-400">Registre peso, um treino ou conecte o relógio para ver de onde vem cada número.</p>
          {wave5 && <Button type="button" className="mt-4 min-h-[44px]" onClick={() => setWeightOpen(true)}>Registrar peso</Button>}
        </div>
        {weightSheet}
      </div>
    );
  }

  const otherIssues = (quality?.issues ?? []).filter((i: { kind: string }) => i.kind === 'implausible' || i.kind === 'abrupt_change');
  const card = 'rounded-xl border border-zinc-800 bg-zinc-900 p-4';

  return (
    <div className="space-y-4 animate-in fade-in-0 duration-300 pb-10">
      {header}

      {/* Conflitos acionáveis: o atleta escolhe qual valor é o correto */}
      {snap.conflicts?.length > 0 && snap.conflicts.map((c: { metric: string; diffAbs: number; a: { value: number; source: string; measuredAt?: string }; b: { value: number; source: string; measuredAt?: string } }, idx: number) => (
        <section key={idx} aria-label={`Conflito em ${metricLabel(c.metric)}`} className="rounded-xl border border-edn-warning/40 bg-edn-warning/5 p-4 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-100"><TriangleAlert className="h-4 w-4 text-edn-warning" aria-hidden="true" />{metricLabel(c.metric)}: duas fontes divergem</h2>
          <p className="text-xs text-zinc-400">Diferença de {fmtNum(c.diffAbs)}. Qual está correto?</p>
          <div className="grid grid-cols-2 gap-2">
            {[c.a, c.b].map((opt, j) => (
              <button key={j} type="button" disabled={busy === c.metric} onClick={() => confirmValue(c.metric, opt.value, opt.source, wave5 ? 'Confirmado. Esse valor passa a valer.' : undefined)}
                className="min-h-[56px] rounded-lg border border-zinc-700 bg-zinc-950/40 px-3 py-2 text-left hover:border-edn-primary disabled:opacity-50 transition-colors">
                <b className="block text-zinc-100 tabular-nums">Usar {fmtNum(opt.value)}</b>
                <span className="text-xs text-zinc-400">{sourceLabel(opt.source)}{opt.measuredAt ? ` · ${ago(opt.measuredAt)}` : ''}</span>
              </button>
            ))}
          </div>
        </section>
      ))}

      {otherIssues.length > 0 && (
        <div className="space-y-2">
          {otherIssues.map((i: { label: string; detail: string; severity: string }, idx: number) => (
            <div key={idx} className={`rounded-xl border px-3 py-2 text-[13px] ${SEV_CLR[i.severity] ?? SEV_CLR.info}`}>
              <b>{i.label}:</b> {i.detail}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {/* Qualidade */}
        <section aria-label="Qualidade dos dados" className={card}>
          <h2 className="text-sm font-semibold text-zinc-100">Qualidade</h2>
          <div className="mt-3 flex items-center gap-4">
            {typeof quality?.score === 'number' ? <Ring pct={quality.score} /> : <span className="text-2xl font-black text-zinc-500">—</span>}
            <div className="text-sm text-zinc-400 space-y-0.5">
              {typeof quality?.score === 'number' && <p><b className="text-zinc-200 tabular-nums">{quality.score}</b>/100 de qualidade</p>}
              {snap.globalConfidence != null && <p>Confiança global <b className="text-zinc-200 tabular-nums">{snap.globalConfidence}%</b></p>}
              <p className="tabular-nums">{snap.missingData?.length ?? 0} métrica{(snap.missingData?.length ?? 0) === 1 ? '' : 's'} sem dado</p>
              <p className="tabular-nums">{snap.staleData?.length ?? 0} desatualizada{(snap.staleData?.length ?? 0) === 1 ? '' : 's'}</p>
            </div>
          </div>
        </section>

        {blocks.map(({ dom, block }) => (
          <section key={dom} aria-label={DOMAIN_LABELS[dom]} className={`${card} ${dom === 'body' ? 'xl:col-span-2' : ''}`}>
            <h2 className="text-sm font-semibold text-zinc-100">{DOMAIN_LABELS[dom]}</h2>
            <div className="mt-1 divide-y divide-zinc-800/70">
              {Object.keys(block).map((k) => <MetricRow key={k} k={k} c={block[k]} actions={dom === 'body' ? rowActions : undefined} />)}
            </div>
          </section>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-edn-success" aria-hidden="true" />confiança alta</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-edn-warning" aria-hidden="true" />média</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-edn-danger" aria-hidden="true" />baixa</span>
        <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-3 w-3" aria-hidden="true" />Nenhum dado é sobrescrito automaticamente.</span>
      </div>
      {weightSheet}
    </div>
  );
}
