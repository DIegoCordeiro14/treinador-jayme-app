'use client';

import { useEffect, useMemo, useState } from 'react';
import { Trophy, Zap, Lock } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { xpProgress } from '@/lib/edn/progression';
import { cn } from '@/lib/utils';

interface UserXP {
  xp_total: number;
  level: number;
}

interface Achievement {
  id: string;
  type: string;
  title: string;
  description: string;
  icon: string;
  earned_at: string;
}

const ALL_ACHIEVEMENTS = [
  { id: 'first_workout', title: 'Primeiro Treino', description: 'Complete o primeiro treino', icon: '💪', xp: 50 },
  { id: 'streak_7', title: 'Semana Perfeita', description: '7 dias consecutivos', icon: '🔥', xp: 100 },
  { id: 'streak_30', title: 'Mês de Ferro', description: '30 dias consecutivos', icon: '🏆', xp: 500 },
  { id: 'first_mesocycle', title: 'Mesociclo Completo', description: 'Complete 8 semanas de treino', icon: '📅', xp: 200 },
  { id: 'sessions_10', title: '10 Treinos', description: 'Acumule 10 sessões', icon: '🎯', xp: 100 },
  { id: 'sessions_50', title: '50 Treinos', description: 'Acumule 50 sessões', icon: '⚡', xp: 300 },
  { id: 'sessions_100', title: 'Centurião', description: '100 sessões completadas', icon: '💯', xp: 1000 },
  { id: 'progression_4weeks', title: '4 Semanas de Progressão', description: 'Progrida por 4 semanas seguidas', icon: '📈', xp: 150 },
  { id: 'top_set_pr', title: 'Novo PR', description: 'Bata seu recorde pessoal', icon: '🥇', xp: 75 },
  { id: 'deload_done', title: 'Deload Estratégico', description: 'Complete um deload recomendado', icon: '🔄', xp: 50 },
  { id: 'volume_100k', title: 'Volume 100k', description: 'Acumule 100.000 kg de volume', icon: '🏋️', xp: 200 },
  { id: 'first_challenge', title: 'Primeiro Desafio', description: 'Participe de um desafio', icon: '🎮', xp: 50 },
  { id: 'team_join', title: 'Em Equipe', description: 'Entrou em uma equipe', icon: '🤝', xp: 30 },
  { id: 'challenge_win', title: 'Campeão', description: 'Venceu um desafio', icon: '🏆', xp: 500 },
  { id: 'ai_conversation_10', title: 'Consultor Regular', description: '10 consultas com o Treinador IA', icon: '🤖', xp: 75 },
];

export default function ConquistasPage() {
  const supabase = useMemo(() => createClient(), []);
  const [userXP, setUserXP] = useState<UserXP | null>(null);
  const [earned, setEarned] = useState<Achievement[]>([]);
  const [xpLogs, setXpLogs] = useState<{ xp_earned: number; reason: string; earned_at: string }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }

      const [{ data: xp }, { data: achievements }, { data: logs }] = await Promise.all([
        supabase.from('user_xp').select('*').eq('user_id', user.id).maybeSingle(),
        supabase.from('achievements').select('*').eq('user_id', user.id),
        supabase.from('xp_logs').select('*').eq('user_id', user.id).order('earned_at', { ascending: false }).limit(20),
      ]);

      setUserXP(xp);
      setEarned(achievements ?? []);
      setXpLogs(logs ?? []);
      setLoading(false);
    }
    load();
  }, [supabase]);

  const earnedIds = new Set(earned.map((a) => a.type));
  const progress = xpProgress(userXP?.xp_total ?? 0);

  const fmt = (n: number) => n.toLocaleString('pt-BR');
  const R = 34, C = 2 * Math.PI * R;
  const sorted = [...ALL_ACHIEVEMENTS].sort((a, b) => Number(earnedIds.has(b.id)) - Number(earnedIds.has(a.id)));

  return (
    <div className="space-y-4 animate-in fade-in-0 duration-300">
      <div>
        <h1 className="text-2xl font-bold text-zinc-100">Conquistas</h1>
        <p className="mt-0.5 text-sm text-zinc-400">Nível, XP e medalhas da sua jornada.</p>
      </div>

      {/* Nível + XP */}
      <section aria-label="Nível e XP" className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
        {loading ? (
          <div className="h-20 animate-pulse rounded-lg bg-zinc-800" aria-busy="true" />
        ) : (
          <div className="flex flex-wrap items-center gap-5">
            <div className="relative h-20 w-20 shrink-0" role="img" aria-label={`Nível ${progress.level}, ${Math.round(progress.pct)}% até o próximo`}>
              <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90" aria-hidden="true">
                <circle cx="40" cy="40" r={R} fill="none" strokeWidth="7" className="stroke-zinc-800" />
                <circle cx="40" cy="40" r={R} fill="none" strokeWidth="7" strokeLinecap="round" className="stroke-edn-primary"
                  strokeDasharray={C} strokeDashoffset={C * (1 - Math.min(100, Math.max(0, progress.pct)) / 100)} />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
                <span className="text-2xl font-bold leading-none text-zinc-100">{progress.level}</span>
                <span className="text-[10px] text-zinc-400">nível</span>
              </div>
            </div>
            <div className="min-w-[200px] flex-1">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="font-semibold text-zinc-100">{fmt(userXP?.xp_total ?? 0)} XP</span>
                <span className="text-zinc-400">faltam {fmt(Math.max(0, progress.needed - progress.current))} para o nível {progress.level + 1}</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-zinc-800" role="progressbar" aria-label="Progresso de XP no nível" aria-valuemin={0} aria-valuemax={progress.needed} aria-valuenow={progress.current}>
                <div className="h-full rounded-full bg-edn-primary transition-all duration-500" style={{ width: `${progress.pct}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-zinc-400">{earnedIds.size} de {ALL_ACHIEVEMENTS.length} conquistas</p>
            </div>
          </div>
        )}
      </section>

      {/* Medalhas */}
      <section aria-label="Medalhas">
        <h2 className="sr-only">Medalhas</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {sorted.map((def) => {
            const isEarned = earnedIds.has(def.id);
            const earnedRecord = earned.find((a) => a.type === def.id);
            return (
              <li
                key={def.id}
                className={cn(
                  'flex flex-col items-center rounded-xl border p-4 text-center',
                  isEarned ? 'border-edn-primary/30 bg-edn-primary/5' : 'border-zinc-800 bg-zinc-900' /* A-08: sem opacity — o texto da medalha bloqueada mantém ≥ 4,5:1 */
                )}
              >
                <span className={cn('flex h-11 w-11 items-center justify-center rounded-xl', isEarned ? 'bg-amber-400/15 text-amber-400' : 'bg-zinc-800 text-zinc-400')} aria-hidden="true">
                  {isEarned ? <Trophy className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
                </span>
                <p className="mt-2 text-sm font-semibold leading-tight text-zinc-100">{def.title}</p>
                <p className="mt-0.5 text-xs leading-tight text-zinc-400">{def.description}</p>
                <p className={cn('mt-2 text-[11px] font-semibold', isEarned ? 'text-edn-primary' : 'text-zinc-400')}>
                  {isEarned
                    ? `conquistada${earnedRecord ? ' · ' + new Date(earnedRecord.earned_at).toLocaleDateString('pt-BR') : ''} · +${def.xp} XP`
                    : `bloqueada · ${def.xp} XP`}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Histórico de XP */}
      {xpLogs.length > 0 && (
        <details className="rounded-xl border border-zinc-800 bg-zinc-900">
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-zinc-200">
            <Zap className="h-4 w-4 text-amber-400" aria-hidden="true" /> Histórico de XP
            <span className="ml-auto text-xs font-normal text-zinc-400">{xpLogs.length} registros</span>
          </summary>
          <ul className="divide-y divide-zinc-800 border-t border-zinc-800">
            {xpLogs.map((log, i) => (
              <li key={i} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0 text-sm text-zinc-300">{log.reason}</span>
                <span className="shrink-0 text-sm font-semibold text-edn-primary">+{fmt(log.xp_earned)} XP</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
