'use client';
/**
 * DailyBriefingPanel — V5.0 Pillar 3
 * Centro do Dashboard. Substitui o bloco estático por briefing IA dinâmico.
 */
import { useEffect, useState } from 'react';
import { Brain, RefreshCw, AlertTriangle, ChevronRight, Zap } from 'lucide-react';
import { useAthleteState } from '@/hooks/useAthleteState';
import Link from 'next/link';
import { cn } from '@/lib/utils';

interface Briefing {
  greeting: string;
  highlights: string[];
  todayAction: string;
  alert: string | null;
  score: number;
  league: string;
  fromCache: boolean;
}

const LEAGUE_EMOJI: Record<string, string> = {
  bronze: '🥉', prata: '🥈', ouro: '🥇', platina: '💎', diamante: '🔷', elite: '👑',
};
const LEAGUE_COLOR: Record<string, string> = {
  bronze: 'text-amber-600', prata: 'text-zinc-400', ouro: 'text-yellow-400',
  platina: 'text-cyan-400', diamante: 'text-edn-primary', elite: 'text-violet-400',
};

export function DailyBriefingPanel() {
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const { state } = useAthleteState();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function load(force = false) {
    if (force) setRefreshing(true); else setLoading(true);
    try {
      const res = await fetch(force ? '/api/daily-briefing' : '/api/daily-briefing', {
        method: force ? 'POST' : 'GET',
      });
      if (res.ok) setBriefing(await res.json());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => { load(); }, []);

  if (loading) {
    return (
      <div className="rounded-xl border border-edn-primary/20 bg-edn-primary/5 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 rounded-lg bg-edn-primary/20 animate-pulse" />
          <div className="h-4 w-32 rounded bg-zinc-800 animate-pulse" />
        </div>
        {[...Array(3)].map((_, i) => <div key={i} className="h-3 rounded bg-zinc-800 animate-pulse" style={{ width: `${90 - i * 10}%` }} />)}
      </div>
    );
  }

  if (!briefing) return null;

  return (
    <div className="rounded-xl border border-edn-primary/20 bg-gradient-to-br from-edn-primary/5 to-zinc-900 p-5 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-edn-primary/15 border border-edn-primary/30 shrink-0">
            <Brain className="h-5 w-5 text-edn-primary" />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-edn-primary">Briefing Diário · Coach EDN</p>
            <p className="font-semibold text-zinc-100 text-base leading-tight mt-0.5">{briefing.greeting}</p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className={cn('text-xs font-bold', LEAGUE_COLOR[briefing.league])}>
                {LEAGUE_EMOJI[briefing.league]} Score {briefing.score}
              </span>
              <span className="text-zinc-600 text-xs">·</span>
              <span className="text-xs text-zinc-500 capitalize">{briefing.league}</span>
            </div>
          </div>
        </div>
        <button
          onClick={() => load(true)}
          disabled={refreshing}
          className="p-1.5 rounded-lg text-zinc-600 hover:text-zinc-300 hover:bg-zinc-800 transition-colors"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
        </button>
      </div>

      {/* Alert */}
      {briefing.alert && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/20 bg-amber-500/8 px-3 py-2.5">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-300 leading-relaxed" dangerouslySetInnerHTML={{ __html: briefing.alert!.replace(/\*\*(.*?)\*\*/g, '<strong class="font-semibold">$1</strong>') }} />
        </div>
      )}

      {/* Highlights */}
      <div className="space-y-1.5">
        {briefing.highlights.map((h, i) => (
          <p key={i} className="text-sm text-zinc-300 leading-relaxed" dangerouslySetInnerHTML={{ __html: h.replace(/\*\*(.*?)\*\*/g, '<strong class="font-semibold text-zinc-100">$1</strong>') }} />
        ))}
      </div>

      {/* Insights do estado do atleta (antigo card Análise do dia) */}
      {state && (() => {
        const r = state.raw;
        const extras: string[] = [];
        if (r.days_since_last_workout >= 100) extras.push('💪 Nenhum treino registrado ainda — seu plano está pronto. Comece hoje!');
        else if (r.days_since_last_workout >= 3) extras.push(`⚠️ ${r.days_since_last_workout} dias sem treinar — hora de retomar.`);
        const subScores: Record<string, number> = {
          'Consistência': Math.min(100, Math.round((r.sessions_last_28 / Math.max(1, r.planned_sessions_last_28)) * 100)),
          'Nutrição': state.nutrition_adherence,
          'Cárdio': state.cardio_load,
          'Recuperação': state.recovery_score,
          'Progressão': state.progression_score,
        };
        const [weakLabel, weakScore] = Object.entries(subScores).sort((a, b) => a[1] - b[1])[0];
        if (weakScore < 60) extras.push(`📊 Fator que mais limita seu Score ${state.edn_score}/100: ${weakLabel} (${weakScore}/100).`);
        const filtered = extras.filter(e => !briefing.highlights.some(h => h.includes(e.slice(3, 20))));
        if (filtered.length === 0 && !r.plateau_detected) return null;
        return (
          <div className="space-y-1.5 border-t border-white/[0.06] pt-3">
            {filtered.map((e, i) => (
              <p key={i} className="text-sm text-zinc-300 leading-relaxed">{e}</p>
            ))}
            {r.plateau_detected && (
              <p className="text-xs text-amber-300">🔄 Platô ativo — <Link href="/app/evolucao" className="underline">ver análise completa</Link></p>
            )}
          </div>
        );
      })()}

      {/* Today's action */}
      <div className="rounded-lg bg-zinc-800/60 border border-zinc-700/50 px-3 py-2.5 flex items-start gap-2">
        <Zap className="h-3.5 w-3.5 text-edn-primary shrink-0 mt-0.5" />
        <p className="text-sm text-zinc-200 leading-relaxed" dangerouslySetInnerHTML={{ __html: briefing.todayAction.replace(/\*\*(.*?)\*\*/g, '<strong class="font-semibold text-zinc-100">$1</strong>') }} />
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between pt-1">
        <Link href="/app/ia" className="text-xs text-edn-primary hover:text-edn-primary-soft flex items-center gap-1 transition-colors">
          Conversar com Coach EDN <ChevronRight className="h-3 w-3" />
        </Link>
        <Link href="/app/evolucao" className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors">
          Ver evolução →
        </Link>
      </div>
    </div>
  );
}
