'use client';
/**
 * Central do Atleta — EDN 360 Score (V8).
 * Treino · Nutrição · Recuperação · Cardio + principal limitador + próxima ação
 * + Weak Point Engine. Tudo determinístico (vem de /api/athlete-360).
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { subscribeAthleteRealtime } from '@/lib/athlete-data';
import { Activity, AlertTriangle, ArrowRight, Dumbbell, Brain } from 'lucide-react';
import { getJSON } from '@/lib/ui/fetch-cache';
// UX Onda 6 (17 CO-06): UMA "Sua próxima ação" no Início — o NBA é a fonte; limitador, AOS, briefing e
// ponto fraco ficam em "Por quê" (nível 2). Só exibição: os motores seguem iguais.
import { uxWave } from '@/lib/ux-flags';
import { ChevronDown } from 'lucide-react';

interface Edn360 {
  overall: number;
  scores: { training: number; nutrition: number; recovery: number; cardio: number };
  limiterLabel: string; limiterMessage: string; nextAction: string;
}
interface WeakPoint {
  weakest: { muscle: string; evolutionPct: number } | null;
  strongest: { muscle: string; evolutionPct: number } | null;
  recommendation: string | null;
}

const ring = (v: number) => v >= 80 ? 'text-edn-success' : v >= 60 ? 'text-edn-primary' : 'text-[#C0453A]';

export function AthleteCentral() {
  const [edn, setEdn] = useState<Edn360 | null>(null);
  const [wp, setWp] = useState<WeakPoint | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [aos, setAos] = useState<any>(null);
  const [briefLine, setBriefLine] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [session, setSession] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [alertU, setAlertU] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [sv2, setSv2] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [nba, setNba] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [dataHealth, setDataHealth] = useState<any>(null);
  const wave6 = uxWave(6);
  const [showWhy, setShowWhy] = useState(false);

  useEffect(() => {
    const loadState = () => getJSON('/api/athlete-360').then(d => {
      if (d && !d.error) { setEdn(d.edn360 ?? null); setWp(d.weakPoint ?? null); setAos(d.aos ?? null); setSession(d.session ?? null); setAlertU(d.alertsUnified ?? null); setSv2(d.stateV2 ?? null); setNba(d.nextBestAction ?? null); setDataHealth(d.dataHealth ?? null); }
    }).catch(() => {});
    loadState();
    // §19 — refetch automático quando peso/bioimpedância mudam em qualquer aba.
    const onAthleteEvent = () => loadState();
    if (typeof window !== 'undefined') window.addEventListener('athlete-event', onAthleteEvent);
    // §17/§19 — sync cross-device: mudanças de peso/bioimpedância em outro
    // dispositivo reemitem athlete-event localmente e atualizam este dashboard.
    let unsubRealtime: (() => void) | null = null;
    try {
      const supabase = createClient();
      supabase.auth.getUser().then(({ data }: { data: { user: { id: string } | null } }) => {
        if (data?.user) unsubRealtime = subscribeAthleteRealtime(supabase, data.user.id);
      }).catch(() => {});
    } catch { /* */ }
    // Snapshot diário longitudinal: POST 1x/dia (o GET agora é read-only, §22).
    try {
      const today = new Date().toISOString().slice(0, 10);
      if (typeof window !== 'undefined' && localStorage.getItem('edn:last-snapshot') !== today) {
        fetch('/api/athlete-360', { method: 'POST' }).then(() => { try { localStorage.setItem('edn:last-snapshot', today); } catch { /* */ } }).catch(() => {});
      }
    } catch { /* SSR-safe */ }
    getJSON('/api/daily-briefing').then(d => {
      const line = d?.alert || d?.todayAction || (Array.isArray(d?.highlights) ? d.highlights[0] : null);
      if (line) setBriefLine(String(line).replace(/\*\*(.*?)\*\*/g, '$1'));
    }).catch(() => {});
    return () => { if (typeof window !== 'undefined') window.removeEventListener('athlete-event', onAthleteEvent); if (unsubRealtime) unsubRealtime(); };
  }, []);

  if (!edn) return null;
  const pillars: { label: string; v: number }[] = [
    { label: 'Treino', v: edn.scores.training },
    { label: 'Nutrição', v: edn.scores.nutrition },
    { label: 'Recuperação', v: edn.scores.recovery },
    { label: 'Cardio', v: edn.scores.cardio },
  ];

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Activity className="h-5 w-5 text-edn-primary" />
        <span className="text-base font-extrabold italic text-zinc-100">Central do Atleta</span>
        <span className="ml-auto text-lg font-black italic text-edn-primary">{edn.overall}<span className="text-[10px] text-zinc-500 font-bold">/100 · EDN 360</span></span>
      </div>

      {nba?.primary && (() => { const p = nba.primary; const c = p.priority === 'critical' ? '#FF9EB2' : p.priority === 'important' ? '#F5D04C' : p.priority === 'recommended' ? '#63D9C5' : '#607D8B';
        const pt: Record<string,string> = { critical: 'CRÍTICO', important: 'IMPORTANTE', recommended: 'RECOMENDADO', optional: 'OPCIONAL' };
        const inner = (
          <div className="rounded-xl border p-3 flex items-start gap-2" style={{ borderColor: c + '55', background: c + '11' }}>
            <span className="text-base shrink-0">{p.emoji}</span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold tracking-wide" style={{ color: c }}>{pt[p.priority]} · {wave6 ? 'sua próxima ação' : 'sua melhor ação agora'}</p>
              <p className="text-[12px] font-semibold text-zinc-100">{p.title}</p>
              <p className="text-[11px] text-zinc-400">{p.detail}</p>
            </div>
          </div>
        );
        return p.href ? <Link href={p.href} className="block">{inner}</Link> : inner;
      })()}

      {dataHealth && dataHealth.score < 85 && (
        <div className="flex items-center gap-2 text-[10px] text-zinc-500">
          <span>Qualidade dos dados: <b className="text-zinc-300">{dataHealth.score}%</b></span>
          {dataHealth.topGap && <span className="truncate">· resolver: {dataHealth.topGap}</span>}
        </div>
      )}
      {wave6 && (
        <button type="button" onClick={() => setShowWhy((v) => !v)} aria-expanded={showWhy} className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-edn-primary">
          Por quê <ChevronDown className={`h-4 w-4 transition-transform ${showWhy ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      )}
      {(!wave6 || showWhy) && briefLine && <p className="text-[11px] text-zinc-400 leading-relaxed -mt-1">{briefLine}</p>}
      {alertU && alertU.level !== 'normal' && (
        <p className={`text-[11px] font-semibold ${alertU.level==='block'?'text-red-300':alertU.level==='intervene'?'text-edn-warning':'text-amber-300'}`}>
          <span aria-hidden="true">{alertU.level==='block'?'🔴':alertU.level==='intervene'?'🟠':'🟡'}</span> {alertU.items?.[0]?.message}
        </p>
      )}
      <div className="grid grid-cols-4 gap-2">
        {pillars.map((p) => (
          <div key={p.label} className="rounded-lg bg-black/30 border border-white/[0.06] p-2 text-center">
            <p className={`text-lg font-black italic ${ring(p.v)}`}>{p.v}</p>
            <p className="text-[10px] text-zinc-500">{p.label}</p>
          </div>
        ))}
      </div>
      {(!wave6 || showWhy) && <div className={`rounded-lg border p-2.5 ${sv2?.safetyLevel==='block' ? 'bg-red-500/10 border-red-500/30' : 'bg-edn-danger/10 border-edn-danger/30'}`}>
        <p className="text-[11px] font-bold text-zinc-100 flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5 text-edn-danger-soft" />Principal limitador: {sv2?.limiter?.label ?? edn.limiterLabel}</p>
        <p className="text-[11px] text-zinc-300 mt-0.5">{sv2?.limiter ? '' : edn.limiterMessage}</p>
        <p className="text-[11px] text-edn-primary font-semibold mt-1 flex items-start gap-1"><ArrowRight className="h-3.5 w-3.5 shrink-0 mt-0.5" />{sv2?.limiter?.nextAction ?? edn.nextAction}</p>
        <a
          href={`/app/ia?${wave6 ? 'contexto=inicio&' : ''}ask=${encodeURIComponent(`Meu EDN 360 está em ${edn.overall}/100 e o principal limitador hoje é ${sv2?.limiter?.label ?? edn.limiterLabel}. A próxima ação sugerida é: "${sv2?.limiter?.nextAction ?? edn.nextAction}". Analise meus dados e, se fizer sentido, ${wave6 ? 'proponha o ajuste para eu confirmar' : 'aplique o ajuste'}.`)}`}
          className="inline-flex items-center gap-1 mt-2 min-h-[44px] text-[11px] font-bold text-edn-primary hover:text-edn-primary-soft"
        >
          <Brain className="h-3.5 w-3.5" /> {wave6 ? 'Perguntar ao Coach sobre isso' : 'Aplicar próxima ação com o Coach'}
        </a>
      </div>}
      {session && session.intensity !== 'normal' && (
        <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2.5">
          <p className="text-[11px] font-bold text-edn-primary-soft flex items-center gap-1.5"><Activity className="h-3.5 w-3.5" />Seu momento — treino de hoje</p>
          <p className="text-[11px] text-zinc-300 mt-0.5 leading-relaxed">{session.explanation}</p>
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {session.workingVolumePct < 100 && <span className="text-[10px] font-semibold text-edn-warning bg-edn-warning/10 px-2 py-0.5 rounded-full">Working −{100 - session.workingVolumePct}%</span>}
            <span className="text-[10px] font-semibold text-zinc-300 bg-zinc-800/80 px-2 py-0.5 rounded-full">RIR ≥ {session.targetRirMin}</span>
            {session.allowPr && <span className="text-[10px] font-semibold text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-full">Pode tentar PR</span>}
            {session.loadDeltaPct < 0 && <span className="text-[10px] font-semibold text-edn-warning bg-edn-warning/10 px-2 py-0.5 rounded-full">Carga {session.loadDeltaPct}%</span>}
          </div>
        </div>
      )}
      {(!wave6 || showWhy) && aos?.nextBestAction && (
        <div className="rounded-lg bg-edn-primary/10 border border-edn-primary/30 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <p className="text-[11px] font-bold text-edn-primary-soft flex items-center gap-1.5"><Activity className="h-3.5 w-3.5" />{wave6 ? 'O que o motor de decisão sugere' : 'Próxima melhor ação (AOS)'}</p>
            <span className="text-[11px] font-black text-edn-success-soft">{aos.nextBestAction.confidence}% confiança</span>
          </div>
          <p className="text-[12px] text-zinc-100 font-semibold mt-0.5">{aos.nextBestAction.action}</p>
          <p className="text-[11px] text-zinc-400 mt-0.5">{aos.nextBestAction.reason}</p>
          {Array.isArray(aos.nextBestAction.evidence) && aos.nextBestAction.evidence.length > 0 && (
            <p className="text-[10px] text-zinc-500 mt-0.5">Baseado em: {aos.nextBestAction.evidence.join(' · ')}</p>
          )}
          {typeof aos.conflictsResolved === 'number' && aos.conflictsResolved > 0 && (
            <p className="text-[10px] text-edn-danger-soft mt-1"><span aria-hidden="true">⚠</span> {aos.conflictsResolved} sugestão(ões) conflitante(s) suprimida(s) por prioridade (ex.: não subir carga com recuperação baixa).</p>
          )}
        </div>
      )}
      {(!wave6 || showWhy) && wp?.recommendation && (
        <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2.5">
          <p className="text-[11px] font-bold text-zinc-100 flex items-center gap-1.5"><Dumbbell className="h-3.5 w-3.5 text-edn-success-soft" />Ponto fraco muscular</p>
          <p className="text-[11px] text-zinc-300 mt-0.5">{wp.recommendation}</p>
          <a
            href={`/app/ia?ask=${encodeURIComponent(`Detectei um ponto fraco muscular: ${wp.recommendation} Pode montar/ajustar minha rotina para especializar esse grupo?`)}`}
            className="inline-flex items-center gap-1 mt-2 text-[11px] font-bold text-edn-success-soft hover:text-[#9FCBAF]"
          >
            <Brain className="h-3.5 w-3.5" /> Especializar com o Coach
          </a>
        </div>
      )}
    </div>
  );
}
