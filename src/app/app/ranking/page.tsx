'use client';

import { useEffect, useState } from 'react';
import { Trophy, Star } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { createClient } from '@/lib/supabase/client';
import { cn, getInitials } from '@/lib/utils';
import { RadarChart, PolarGrid, PolarAngleAxis, Radar, ResponsiveContainer, Tooltip } from 'recharts';

interface LeaderboardEntry {
  user_id: string;
  score_total: number;
  score_consistency: number;
  score_progression: number;
  score_adherence: number;
  score_participation: number;
  workouts_count: number;
  rank_position: number | null;
  profile?: { name: string; avatar_url: string | null };
}

const RANK_MEDALS: Record<number, { icon: string; color: string }> = {
  1: { icon: '🥇', color: 'text-yellow-400' },
  2: { icon: '🥈', color: 'text-zinc-300' },
  3: { icon: '🥉', color: 'text-amber-700' },
};

export default function RankingPage() {
  const supabase = createClient();
  const [weekly, setWeekly] = useState<LeaderboardEntry[]>([]);
  const [monthly, setMonthly] = useState<LeaderboardEntry[]>([]);
  const [myEntry, setMyEntry] = useState<LeaderboardEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [myId, setMyId] = useState<string | null>(null);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    setMyId(user.id);

    // Recalcula o ranking (semana + mês) a partir dos treinos reais antes de ler
    try { await supabase.rpc('refresh_leaderboards_now'); } catch { /* não-fatal */ }

    const pad2 = (n: number) => String(n).padStart(2, '0');
    const fmtLocal = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const now = new Date();
    const dow = now.getDay(); // 0=Dom .. 6=Sáb
    const diffToMonday = dow === 0 ? -6 : 1 - dow;
    const weekStartStr = fmtLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday));
    const monthStartStr = fmtLocal(new Date(now.getFullYear(), now.getMonth(), 1));

    const [{ data: weekData }, { data: monthData }] = await Promise.all([
      supabase
        .from('leaderboard')
        .select('*, profiles:profile_cards(name, avatar_url)')
        .eq('period_type', 'weekly')
        .gte('period_start', weekStartStr)
        .order('score_total', { ascending: false })
        .limit(20),
      supabase
        .from('leaderboard')
        .select('*, profiles:profile_cards(name, avatar_url)')
        .eq('period_type', 'monthly')
        .gte('period_start', monthStartStr)
        .order('score_total', { ascending: false })
        .limit(20),
    ]);

    const mapEntry = (d: Record<string, unknown>, i: number): LeaderboardEntry => ({
      ...(d as unknown as LeaderboardEntry),
      profile: (d.profiles as { name: string; avatar_url: string | null }) ?? undefined,
      rank_position: i + 1,
    });

    const weekEntries = (weekData ?? []).map(mapEntry);
    const monthEntries = (monthData ?? []).map(mapEntry);

    setWeekly(weekEntries);
    setMonthly(monthEntries);

    const mine = weekEntries.find((e) => e.user_id === user.id);
    setMyEntry(mine ?? null);
    setLoading(false);
  }

  const radarData = myEntry
    ? [
        { subject: 'Consist.', value: myEntry.score_consistency },
        { subject: 'Progr.', value: myEntry.score_progression },
        { subject: 'Ader.', value: myEntry.score_adherence },
        { subject: 'Particip.', value: myEntry.score_participation },
      ]
    : [];

  const fmtScore = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  return (
    <Tabs defaultValue="weekly" className="space-y-4 animate-in fade-in-0 duration-300">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-zinc-100">Ranking</h1>
          <p className="mt-0.5 text-sm text-zinc-400">
            Score EDN: 40% consistência · 30% progressão · 20% aderência · 10% participação. Sem dados corporais.
          </p>
        </div>
        <TabsList aria-label="Período do ranking">
          <TabsTrigger value="weekly" className="min-h-[44px] px-5">Semana</TabsTrigger>
          <TabsTrigger value="monthly" className="min-h-[44px] px-5">Mês</TabsTrigger>
        </TabsList>
      </div>

      {(['weekly', 'monthly'] as const).map((period) => (
        <TabsContent key={period} value={period} className="mt-0">
          <LeaderboardList entries={period === 'weekly' ? weekly : monthly} loading={loading} myId={myId} />
        </TabsContent>
      ))}

      {myEntry && (
        <details className="group rounded-xl border border-zinc-800 bg-zinc-900">
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-zinc-200">
            <Star className="h-4 w-4 text-edn-primary" aria-hidden="true" />
            Seu score da semana: <span className="text-edn-primary">{fmtScore(myEntry.score_total)}</span>
            <span className="ml-auto text-xs font-normal text-zinc-500">{myEntry.rank_position ? `${myEntry.rank_position}º lugar` : ''}</span>
          </summary>
          <div className="grid gap-4 border-t border-zinc-800 p-4 sm:grid-cols-2">
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {([['Consistência', myEntry.score_consistency], ['Progressão', myEntry.score_progression], ['Aderência', myEntry.score_adherence], ['Participação', myEntry.score_participation]] as const).map(([l, v]) => (
                <div key={l} className="rounded-lg border border-zinc-800 px-3 py-2">
                  <dt className="text-xs text-zinc-400">{l}</dt>
                  <dd className="font-bold text-zinc-100">{fmtScore(v)}</dd>
                </div>
              ))}
            </dl>
            <div aria-hidden="true">
              <ResponsiveContainer width="100%" height={150}>
                <RadarChart data={radarData} margin={{ top: 12, right: 42, bottom: 12, left: 42 }} outerRadius="70%">
                  <PolarGrid stroke="#4A5D6E" />
                  <PolarAngleAxis dataKey="subject" tick={{ fill: '#A9BAC8', fontSize: 10 }} />
                  <Radar dataKey="value" stroke="#C8FA75" fill="#C8FA75" fillOpacity={0.2} />
                  <Tooltip contentStyle={{ background: '#101923', border: '1px solid #4A5D6E', fontSize: 11 }} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </details>
      )}
    </Tabs>
  );
}

function LeaderboardList({ entries, loading, myId }: { entries: LeaderboardEntry[]; loading: boolean; myId: string | null }) {
  if (loading) {
    return (
      <div className="space-y-2" aria-busy="true">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-14 rounded-xl bg-zinc-800 animate-pulse" />
        ))}
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-12 text-center text-zinc-400">
        <Trophy className="mx-auto mb-2 h-8 w-8 opacity-40" aria-hidden="true" />
        <p className="text-sm font-semibold text-zinc-200">Ainda não há ranking neste período</p>
        <p className="mt-1 text-xs">Conclua treinos para aparecer no ranking.</p>
      </div>
    );
  }

  return (
    <ol className="divide-y divide-zinc-800 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900" aria-label="Classificação">
      {entries.map((entry, i) => {
        const rank = entry.rank_position ?? i + 1;
        const medal = RANK_MEDALS[rank];
        const me = entry.user_id === myId;
        const name = me ? 'Você' : (entry.profile?.name ?? 'Atleta');
        return (
          <li
            key={entry.user_id}
            aria-current={me ? 'true' : undefined}
            className={cn('flex min-h-[56px] items-center gap-3 px-4 py-2.5', me && 'bg-edn-primary/[0.08] shadow-[inset_3px_0_0_rgb(var(--edn-primary))]')}
          >
            <span className={cn('w-9 shrink-0 text-center text-sm font-bold', medal ? medal.color : 'text-zinc-400')}>
              <span className="sr-only">Posição </span>{rank}º
            </span>
            <Avatar className="h-8 w-8 shrink-0">
              <AvatarImage src={entry.profile?.avatar_url ?? undefined} alt="" />
              <AvatarFallback className="bg-zinc-700 text-xs text-zinc-300">{getInitials(entry.profile?.name ?? 'Atleta')}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className={cn('truncate text-sm font-medium', me ? 'text-edn-primary' : 'text-zinc-100')}>{name}</p>
              <p className="text-xs text-zinc-400">{entry.workouts_count} {entry.workouts_count === 1 ? 'treino' : 'treinos'}</p>
            </div>
            <p className="shrink-0 text-right font-bold tabular-nums text-edn-primary">
              {entry.score_total.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
              <span className="sr-only"> pontos</span>
            </p>
          </li>
        );
      })}
    </ol>
  );
}
