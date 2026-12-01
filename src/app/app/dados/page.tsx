'use client';

// Central de dados (APEX V14 · J39): cada número, de onde veio, quando foi medido e o quanto confiar.
import { useEffect, useState } from 'react';
import { CheckCircle2, TriangleAlert, Database } from 'lucide-react';
import { METRIC_CATALOG, type MetricKey } from '@/lib/athlete-data/metric-catalog';
import { getJSON } from '@/lib/ui/fetch-cache';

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
const metricLabel = (k: string) => METRIC_CATALOG[k as MetricKey]?.label ?? k;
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

function MetricRow({ k, c }: { k: string; c: Cell }) {
  return (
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

  const confirmValue = async (metric: string, value: number, source: string) => {
    setBusy(metric);
    try {
      const res = await fetch('/api/measurements/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ metric, value, source }) });
      if (res.ok && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('athlete-event', { detail: { eventType: 'BODY_MEASUREMENT_UPDATED', metric } }));
    } catch { /* */ } finally { setBusy(null); }
  };
  const load = () => getJSON('/api/current-snapshot').then((d) => { setSnap(d.snapshot ?? null); setQuality(d.quality ?? null); }).catch(() => {}).finally(() => setLoading(false));
  useEffect(() => {
    load();
    const onEv = () => load();
    if (typeof window !== 'undefined') window.addEventListener('athlete-event', onEv);
    return () => { if (typeof window !== 'undefined') window.removeEventListener('athlete-event', onEv); };
  }, []);

  const header = (
    <div>
      <h1 className="text-2xl font-bold text-zinc-100">Central de dados</h1>
      <p className="text-sm text-zinc-400 mt-0.5">Cada número, de onde veio, quando foi medido e o quanto confiar. Nada é sobrescrito: o histórico fica guardado.</p>
    </div>
  );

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
        </div>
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
              <button key={j} type="button" disabled={busy === c.metric} onClick={() => confirmValue(c.metric, opt.value, opt.source)}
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
              {Object.keys(block).map((k) => <MetricRow key={k} k={k} c={block[k]} />)}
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
    </div>
  );
}
