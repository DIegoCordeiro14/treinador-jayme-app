'use client';

// UX Onda 6 (16 E-01/E-02/E-04/E-09): primeira tela da Evolução em quatro perguntas —
// "Está evoluindo?", "Nas últimas 4 semanas", "Atenção", "Seus dados" — mais a seção Recuperação.
// Um só motor alimenta cada bloco (evolution-intelligence → evoluindo/atenção; athlete-state → 4 semanas;
// as séries da própria tela → dados/frescor). Nenhum cálculo novo: só o que mostrar e quando.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, AlertTriangle, HelpCircle, ChevronRight, Scale, Dumbbell, Target, Sparkles, FileText, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAthleteState } from '@/hooks/useAthleteState';
import { RecoverySection, type RecoveryInput } from './recovery-section';

export interface WeightPoint { t: number; kg: number; fonte: string }

interface EvoPayload {
  state: { headline: string; status: 'positive' | 'attention' | 'insufficient'; whatChanged: string[]; topAdvance: string; topLimiter: string; metrics: Array<{ key: string; label: string; direction: 'up' | 'down' | 'flat'; changePerWeek: number | null; signal: string }>; plateau: { isPlateau: boolean; reason: string }; dataConfidence: { body: number; nutrition: number; nutritionNote: string } } | null;
  recoveryScore?: number | null;
  recoveryLabel?: 'boa' | 'moderada' | 'baixa' | null;
  recoverySource?: 'autorrelato' | 'registro' | 'perfil' | null;
  selfReport?: RecoveryInput['selfReport'];
  error?: string;
}

const STALE_BIO_DAYS = 45; // 16 E-04 (sugestão; regra a aprovar)
const br1 = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dmy = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const daysAgo = (t: number) => Math.max(0, Math.round((Date.now() - t) / 86400000));
const ago = (t: number) => { const d = daysAgo(t); return d === 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`; };

/** 16 §7: linguagem natural no lugar do jargão (só visual). */
export function plainLanguage(s: string): string {
  return s
    .replace(/\bLean Bulk\b/gi, 'ganho de massa com pouca gordura')
    .replace(/\b%\s?BF\b|\bBF\b/g, 'gordura corporal')
    .replace(/\bplat[ôo]\b/gi, 'resultado parado')
    .replace(/\bdeload\b/gi, 'semana de recuperação')
    .replace(/kg\/sem\b/g, 'kg por semana')
    .replace(/Evolução positiva/gi, 'está evoluindo')
    .replace(/Requer atenção/gi, 'precisa de atenção');
}

function Block({ title, children, tone = 'default' }: { title: string; children: React.ReactNode; tone?: 'default' | 'good' | 'warn' }) {
  return (
    <section aria-label={title} className={cn('rounded-2xl border p-4 space-y-2', tone === 'good' ? 'border-edn-success/30 bg-edn-success/5' : tone === 'warn' ? 'border-edn-warning/30 bg-edn-warning/5' : 'border-zinc-800 bg-zinc-900')}>
      <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500">{title}</p>
      {children}
    </section>
  );
}

export function EvolutionLevel1({ weightPoints, sessions28Done, newestBioAt, onRegisterWeight, onRegisterBio, onOpenTab }: {
  weightPoints: WeightPoint[];
  sessions28Done: number;
  newestBioAt: string | null;
  onRegisterWeight: () => void;
  onRegisterBio: () => void;
  onOpenTab: (tab: string) => void;
}) {
  const [evo, setEvo] = useState<EvoPayload | null>(null);
  const [evoErr, setEvoErr] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const { state: athlete } = useAthleteState();

  useEffect(() => {
    let alive = true;
    fetch('/api/evolution-intelligence').then((r) => r.json()).then((d) => { if (alive) { setEvo(d); setEvoErr(false); } }).catch(() => { if (alive) setEvoErr(true); });
    return () => { alive = false; };
  }, [reloadKey]);

  const pts = [...weightPoints].sort((a, b) => a.t - b.t);
  const latest = pts[pts.length - 1] ?? null;
  const ref28 = latest ? [...pts].reverse().find((p) => latest.t - p.t >= 21 * 86400000 && latest.t - p.t <= 42 * 86400000) ?? null : null;
  const delta28 = latest && ref28 ? latest.kg - ref28.kg : null;
  const raw = athlete?.raw as { planned_sessions_last_28?: number; protein_days_below_target?: number; days_since_last_workout?: number; plateau_detected?: boolean } | undefined;
  const planned = raw?.planned_sessions_last_28 ?? null;
  const st = evo?.state ?? null;
  const strength = st?.metrics?.find((m) => m.key === 'strength');
  const bioT = newestBioAt ? new Date(newestBioAt).getTime() : null;
  const bioStale = bioT != null && daysAgo(bioT) > STALE_BIO_DAYS;
  const empty = !latest && sessions28Done === 0;

  const recovery: RecoveryInput | null = evo ? {
    score: evo.recoveryScore ?? null, label: evo.recoveryLabel ?? null, source: evo.recoverySource ?? null,
    selfReport: evo.selfReport ?? null, daysSinceLastWorkout: raw?.days_since_last_workout ?? null,
  } : null;

  if (empty) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-700 p-6 text-center space-y-3">
        <Scale className="mx-auto h-8 w-8 text-zinc-600" aria-hidden="true" />
        <p className="text-sm text-zinc-300">Registre peso ou faça um treino para começar a ver evolução.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={onRegisterWeight} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-edn-primary px-4 text-sm font-bold text-edn-on-primary"><Scale className="h-4 w-4" aria-hidden="true" />Registrar peso</button>
          <Link href="/app/treinos" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-zinc-700 px-4 text-sm font-semibold text-zinc-200"><Dumbbell className="h-4 w-4" aria-hidden="true" />Ir para Treinos</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* 1 · Está evoluindo? */}
      {!evo && !evoErr ? (
        <div className="h-24 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-900" aria-hidden="true" />
      ) : evoErr || !st ? (
        <Block title="Está evoluindo?">
          <p className="text-sm text-zinc-300">Não consegui calcular agora.</p>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="min-h-[44px] text-xs font-semibold text-edn-primary underline">Tentar de novo</button>
        </Block>
      ) : (
        <Block title={st.status === 'positive' ? 'Está evoluindo ✓' : st.status === 'attention' ? 'Precisa de atenção' : 'Ainda sem dados suficientes'} tone={st.status === 'positive' ? 'good' : st.status === 'attention' ? 'warn' : 'default'}>
          <div className="flex items-start gap-2">
            {st.status === 'positive' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-edn-success" aria-hidden="true" /> : st.status === 'attention' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-edn-warning" aria-hidden="true" /> : <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />}
            <p className="text-sm text-zinc-100 leading-relaxed">{plainLanguage(st.headline)}</p>
          </div>
          {st.topAdvance && <p className="text-xs text-zinc-400">Melhor avanço: {plainLanguage(st.topAdvance)}</p>}
        </Block>
      )}

      {/* 2 · Nas últimas 4 semanas */}
      <Block title="Nas últimas 4 semanas">
        <dl className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-black/30 p-2">
            <dt className="text-[11px] text-zinc-500">Peso</dt>
            <dd className="text-sm font-bold text-zinc-100">{latest ? `${br1(latest.kg)} kg` : '—'}</dd>
            {delta28 != null && <dd className={cn('text-xs font-semibold', delta28 < 0 ? 'text-edn-success' : delta28 > 0 ? 'text-edn-primary' : 'text-zinc-400')}>{delta28 < 0 ? '▼ ' : delta28 > 0 ? '▲ +' : '= '}{br1(Math.abs(delta28))} kg</dd>}
          </div>
          <div className="rounded-lg bg-black/30 p-2">
            <dt className="text-[11px] text-zinc-500">Força</dt>
            <dd className="flex items-center justify-center gap-1 text-sm font-bold text-zinc-100">
              {strength?.direction === 'up' ? <><TrendingUp className="h-4 w-4 text-edn-success" aria-hidden="true" />subindo</> : strength?.direction === 'down' ? <><TrendingDown className="h-4 w-4 text-edn-danger" aria-hidden="true" />caindo</> : <><Minus className="h-4 w-4 text-zinc-500" aria-hidden="true" />{strength ? 'estável' : '—'}</>}
            </dd>
          </div>
          <div className="rounded-lg bg-black/30 p-2">
            <dt className="text-[11px] text-zinc-500">Treinos</dt>
            <dd className="text-sm font-bold text-zinc-100">{sessions28Done}{planned != null ? ` de ${planned}` : ''}</dd>
            <dd className="text-xs text-zinc-500">{planned != null ? 'planejados' : 'feitos'}</dd>
          </div>
        </dl>
        {st?.whatChanged?.length ? <ul className="list-disc pl-4 text-xs text-zinc-400">{st.whatChanged.slice(0, 3).map((w, i) => <li key={i}>{plainLanguage(w)}</li>)}</ul> : null}
      </Block>

      {/* 3 · Atenção */}
      {(st?.topLimiter || (raw?.protein_days_below_target ?? 0) >= 3 || st?.plateau?.isPlateau) && (
        <Block title="Atenção" tone="warn">
          {st?.topLimiter && <p className="text-sm text-zinc-100">{plainLanguage(st.topLimiter)}</p>}
          {(raw?.protein_days_below_target ?? 0) >= 3 && (
            <p className="text-xs text-zinc-300">Proteína abaixo da meta em {raw!.protein_days_below_target} dos últimos 7 dias. <Link href="/app/nutricao" className="font-semibold text-edn-primary underline">Ver na Nutrição</Link></p>
          )}
          {st?.plateau?.isPlateau && <p className="text-xs text-zinc-300">Resultado parado: {plainLanguage(st.plateau.reason)}</p>}
          <Link href={`/app/ia?contexto=evolucao&ask=${encodeURIComponent(`Minha Evolução aponta: ${plainLanguage(st?.topLimiter ?? 'precisa de atenção')}. O que você recomenda?`)}`} className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-edn-primary">
            Perguntar ao Coach <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Block>
      )}

      {/* 4 · Seus dados */}
      <Block title="Seus dados">
        <ul className="space-y-1.5 text-xs">
          <li className="flex items-center justify-between gap-2">
            <span className="text-zinc-300">Peso: {latest ? `${ago(latest.t)} (${latest.fonte})` : 'sem registro'}</span>
            <button type="button" onClick={onRegisterWeight} className="min-h-[44px] font-semibold text-edn-primary">Registrar</button>
          </li>
          <li className="flex items-center justify-between gap-2">
            <span className={cn(bioStale ? 'text-edn-warning' : 'text-zinc-300')}>
              Composição: {bioT != null ? `bioimpedância ${ago(bioT)} (${dmy(bioT)})` : 'sem bioimpedância'}{bioStale ? ' ⚠ desatualizada' : ''}
            </span>
            <button type="button" onClick={onRegisterBio} className="min-h-[44px] font-semibold text-edn-primary">Registrar</button>
          </li>
          {st?.dataConfidence && <li className="text-zinc-500">Confiança dos dados do corpo: {st.dataConfidence.body}% · nutrição: {st.dataConfidence.nutrition}%</li>}
        </ul>
      </Block>

      <RecoverySection recovery={recovery} onSaved={() => setReloadKey((k) => k + 1)} />

      {/* Nível 2 · detalhes (um só motor de projeção na primeira tela: E-02) */}
      <nav aria-label="Mais detalhes da evolução" className="rounded-2xl border border-zinc-800 bg-zinc-900 divide-y divide-zinc-800">
        {[
          { tab: 'peso', label: 'Peso e medidas', icon: Scale },
          { tab: 'performance', label: 'Força por exercício', icon: Dumbbell },
          { tab: 'inteligencia', label: 'Projeção (90 dias)', icon: Target },
          { tab: 'projecoes', label: 'Explorar cenários ("E se…")', icon: Sparkles },
          { tab: 'relatorio', label: 'Correlações e relatório semanal', icon: FileText },
        ].map((it) => (
          <button key={it.tab} type="button" onClick={() => onOpenTab(it.tab)} className="flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-sm text-zinc-200 hover:bg-zinc-800/60">
            <it.icon className="h-4 w-4 text-edn-primary" aria-hidden="true" />
            <span className="flex-1">{it.label}</span>
            <ChevronRight className="h-4 w-4 text-zinc-500" aria-hidden="true" />
          </button>
        ))}
      </nav>
    </div>
  );
}
