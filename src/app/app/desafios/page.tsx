'use client';

import { useEffect, useState, useCallback } from 'react';
import { Zap, Trophy, Clock, CheckCircle2, Sparkles, Loader2, Star, TrendingUp, Dumbbell, Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import { format, parseISO, differenceInDays, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfDay, addDays } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { applySessionTrashFilter } from '@/lib/workouts/session-trash';
import { uxWave } from '@/lib/ux-flags';

interface Challenge {
  id: string;
  title: string;
  description: string;
  type: string;
  tracking_type: string;
  tracking_period: string;
  target_value: number;
  target_unit: string;
  xp_reward: number;
  difficulty_level: number;
  start_date: string;
  end_date: string;
  is_active: boolean;
  user_id: string | null;
  current_value?: number;
  completed?: boolean;
  eff_end?: string;
  not_started?: boolean;
  joined?: boolean;
}

const TYPE_ICONS: Record<string, { icon: React.ReactNode; color: string; bg: string }> = {
  consistency:  { icon: <Zap className="h-4 w-4" />,       color: 'text-yellow-400', bg: 'bg-yellow-400/10' },
  progression:  { icon: <TrendingUp className="h-4 w-4" />, color: 'text-edn-primary',   bg: 'bg-edn-primary/10' },
  volume:       { icon: <Dumbbell className="h-4 w-4" />,   color: 'text-purple-400', bg: 'bg-purple-400/10' },
  frequency:    { icon: <Calendar className="h-4 w-4" />,   color: 'text-green-400',  bg: 'bg-green-400/10' },
};

const DIFF_LABELS = ['', 'Iniciante', 'Intermediário', 'Avançado', 'Expert', 'Elite'];
const DIFF_COLORS = ['', 'text-green-400', 'text-edn-primary', 'text-yellow-400', 'text-edn-warning', 'text-red-400'];

function periodRange(period: string, startDate: string) {
  if (period === 'monthly') {
    const d = parseISO(startDate);
    return { start: startOfMonth(d), end: endOfMonth(d) };
  }
  const d = parseISO(startDate);
  return { start: startOfWeek(d, { weekStartsOn: 1 }), end: endOfWeek(d, { weekStartsOn: 1 }) };
}

export default function DesafiosPage() {
  const supabase = createClient();
  const [personal, setPersonal] = useState<Challenge[]>([]);
  const [community, setCommunity] = useState<Challenge[]>([]);
  const [userLevel, setUserLevel] = useState(1);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [awardingIds, setAwardingIds] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }

    const [{ data: xp }, { data: challenges }, { data: sessions }] = await Promise.all([
      supabase.from('user_xp').select('level').eq('user_id', user.id).maybeSingle(),
      supabase.from('challenges').select('*').eq('is_active', true).order('end_date', { ascending: true }),
      applySessionTrashFilter(supabase.from('workout_sessions')
        .select('started_at, total_volume_kg'))
        .eq('user_id', user.id)
        .gte('started_at', format(startOfMonth(new Date()), 'yyyy-MM-dd')),
    ]);

    setUserLevel(xp?.level ?? 1);

    const { data: myPart } = await supabase
      .from('challenge_participants')
      .select('challenge_id, current_value, completed')
      .eq('user_id', user.id);
    const myMap = new Map((myPart ?? []).map((p: { challenge_id: string; current_value: number; completed: boolean }) => [p.challenge_id, p]));

    const allSessions = sessions ?? [];

    const withProgress = (challenges ?? []).map((c: Record<string, unknown>) => {
      const part = myMap.get(c.id as string);
      let currentValue = part?.current_value ?? 0;
      let effEnd: string | undefined;
      let notStarted = false;

      // Desafios pessoais: a contagem só começa no PRIMEIRO treino do usuário
      // após a criação do desafio (start_date). Antes disso, fica "aguardando".
      if (c.user_id === user.id && c.tracking_type && !part?.completed) {
        const anchor = startOfDay(parseISO(c.start_date as string));
        const after = allSessions
          .filter(s => parseISO(s.started_at) >= anchor)
          .sort((a, b) => parseISO(a.started_at).getTime() - parseISO(b.started_at).getTime());
        const first = after[0];
        if (!first) {
          notStarted = true;
          currentValue = 0;
        } else {
          const periodDays = (c.tracking_period as string) === 'monthly' ? 30 : 7;
          const effStart = startOfDay(parseISO(first.started_at));
          const end = addDays(effStart, periodDays - 1);
          effEnd = format(end, 'yyyy-MM-dd');
          const today = new Date();
          const rangeEnd = today < end ? today : end;
          const periodSessions = allSessions.filter(s => {
            const d = parseISO(s.started_at);
            return d >= effStart && d <= rangeEnd;
          });
          if (c.tracking_type === 'sessions_count') {
            currentValue = periodSessions.length;
          } else if (c.tracking_type === 'volume_kg') {
            currentValue = Math.round(periodSessions.reduce((s, ws) => s + (ws.total_volume_kg ?? 0), 0));
          } else if (c.tracking_type === 'days_active') {
            currentValue = new Set(periodSessions.map(s => s.started_at.slice(0, 10))).size;
          }
        }
      }

      return {
        ...(c as unknown as Challenge),
        current_value: currentValue,
        eff_end: effEnd,
        not_started: notStarted,
        joined: !!part || c.user_id === user.id,
        completed: part?.completed ?? (!notStarted && currentValue >= (c.target_value as number)),
      };
    });

    setPersonal(withProgress.filter(c => c.user_id === user.id));
    setCommunity(withProgress.filter(c => c.user_id === null));
    setLoading(false);

    // Award XP for newly completed personal challenges
    const newlyCompleted = withProgress.filter(
      c => c.user_id === user.id && c.completed && !(myMap.get(c.id)?.completed)
    );
    for (const c of newlyCompleted) {
      await awardXp(user.id, c);
    }
  }, []);

  async function awardXp(userId: string, challenge: Challenge) {
    if (awardingIds.has(challenge.id)) return;
    setAwardingIds(prev => new Set(prev).add(challenge.id));
    try {
      await supabase.from('challenge_participants')
        .update({ completed: true, current_value: challenge.current_value })
        .eq('challenge_id', challenge.id)
        .eq('user_id', userId);
      if (uxWave(7)) {
        // Onda 7 (O-D11): o XP é concedido no servidor, uma vez só por desafio (award_xp_event, security definer).
        const { data, error } = await supabase.rpc('award_xp_event', { p_event: 'challenge_completed', p_ref: challenge.id });
        if (error) { console.error('[desafios] award_xp_event', error); toast.success('Desafio concluído: ' + challenge.title); return; }
        const row = Array.isArray(data) ? data[0] : data;
        if (row?.awarded) toast.success('+' + row.xp + ' XP · desafio concluído: ' + challenge.title);
        else toast.success('Desafio concluído: ' + challenge.title);
        return;
      }
      await Promise.all([
        supabase.from('xp_logs').insert({
          user_id: userId, xp_earned: challenge.xp_reward,
          reason: 'Desafio concluído: ' + challenge.title,
        }),
        supabase.from('user_xp').select('xp_total').eq('user_id', userId).maybeSingle().then(({ data }) => {
          if (data) supabase.from('user_xp').update({ xp_total: (data.xp_total ?? 0) + challenge.xp_reward }).eq('user_id', userId).then(() => {});
        }),
      ]);
      toast.success('+' + challenge.xp_reward + ' XP · desafio concluído: ' + challenge.title);
    } finally {
      setAwardingIds(prev => { const s = new Set(prev); s.delete(challenge.id); return s; });
    }
  }

  useEffect(() => { load(); }, [load]);

  async function handleGenerate() {
    setGenerating(true);
    try {
      const res = await fetch('/api/generate-challenges', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success(data.challenges + ' desafios gerados! Dificuldade: ' + DIFF_LABELS[data.difficulty_level]);
      await load();
    } catch (err: any) {
      toast.error('Não foi possível gerar desafios agora. Tente de novo em instantes.'); console.error(err);
    } finally {
      setGenerating(false);
    }
  }

  async function joinCommunity(challengeId: string) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from('challenge_participants').insert({ challenge_id: challengeId, user_id: user.id });
    if (error) { toast.error('Erro ao entrar no desafio'); return; }
    toast.success('Você entrou no desafio!');
    load();
  }

  const allPersonalDone = personal.length > 0 && personal.every(c => c.completed);

  if (loading) return (
    <div className="space-y-4" aria-busy="true">
      {[...Array(3)].map((_, i) => <div key={i} className="h-32 rounded-xl bg-zinc-800 animate-pulse" />)}
    </div>
  );

  return (
    <div className="space-y-5 animate-in fade-in-0 duration-300">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-zinc-100">Desafios</h1>
          <p className="mt-0.5 text-sm text-zinc-400">Metas de hábito: consistência, não excesso. Seu nível: {userLevel}.</p>
        </div>
        <Button variant="outline" onClick={handleGenerate} disabled={generating} className="min-h-[44px] shrink-0 gap-2">
          {generating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
          {personal.length === 0 ? 'Sugerir desafios' : allPersonalDone ? 'Novos desafios' : 'Sugerir outros'}
        </Button>
      </div>

      {/* Meus desafios */}
      <section aria-labelledby="meus-desafios" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="meus-desafios" className="text-sm font-semibold text-zinc-200">Meus desafios</h2>
          {personal.length > 0 && (
            <span className={cn('text-xs font-semibold', DIFF_COLORS[personal[0]?.difficulty_level ?? 1])}>
              {DIFF_LABELS[personal[0]?.difficulty_level ?? 1]}
            </span>
          )}
        </div>

        {allPersonalDone && (
          <div className="flex items-center gap-3 rounded-xl border border-green-600/30 bg-green-600/5 p-4" role="status">
            <Trophy className="h-5 w-5 shrink-0 text-green-400" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-green-300">Todos os desafios concluídos</p>
              <p className="mt-0.5 text-xs text-zinc-400">Peça novos desafios: a dificuldade acompanha o seu nível.</p>
            </div>
          </div>
        )}

        {personal.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {personal.map(c => <ChallengeCard key={c.id} challenge={c} />)}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-zinc-700 bg-zinc-900/50 p-8 text-center">
            <Star className="mx-auto mb-3 h-9 w-9 text-zinc-500" aria-hidden="true" />
            <p className="font-semibold text-zinc-200">Nenhum desafio pessoal</p>
            <p className="mt-1 text-sm text-zinc-400">Toque em “Sugerir desafios” para receber metas de acordo com o seu nível.</p>
          </div>
        )}
      </section>

      {/* Comunidade */}
      {community.length > 0 && (
        <section aria-labelledby="desafios-comunidade" className="space-y-3">
          <h2 id="desafios-comunidade" className="text-sm font-semibold text-zinc-200">Desafios da comunidade</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {community.map(c => (
              <ChallengeCard key={c.id} challenge={c} onJoin={!c.joined ? () => joinCommunity(c.id) : undefined} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function ChallengeCard({ challenge: c, onJoin }: { challenge: Challenge; onJoin?: () => void }) {
  const endRef = c.not_started ? null : parseISO(c.eff_end ?? c.end_date);
  const daysLeft = endRef ? differenceInDays(endRef, new Date()) : 0;
  const progress = c.target_value > 0 ? Math.min(100, ((c.current_value ?? 0) / c.target_value) * 100) : 0;
  const isParticipating = c.joined !== false;
  const meta = TYPE_ICONS[c.type] ?? TYPE_ICONS.consistency;
  const n = (v: number) => v.toLocaleString('pt-BR');

  return (
    <article className={cn(
      'flex flex-col rounded-xl border p-4',
      c.completed ? 'border-green-600/30 bg-green-600/5' : 'border-zinc-800 bg-zinc-900'
    )}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', meta.bg, meta.color)} aria-hidden="true">{meta.icon}</span>
          <h3 className="text-sm font-semibold leading-tight text-zinc-100">{c.title}</h3>
        </div>
        <span className="shrink-0 rounded-full border border-edn-primary/40 bg-edn-primary/10 px-2 py-0.5 text-[11px] font-bold text-edn-primary">+{n(c.xp_reward)} XP</span>
      </div>

      <p className="mt-2 text-xs leading-relaxed text-zinc-400">{c.description}</p>

      {isParticipating && (
        <div className="mt-3">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="text-zinc-400">{n(c.current_value ?? 0)} de {n(c.target_value)} {c.target_unit}</span>
            {c.completed
              ? <span className="inline-flex items-center gap-1 font-semibold text-green-400"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />Concluído</span>
              : <span className="font-medium text-zinc-300">{Math.round(progress)}%</span>}
          </div>
          <Progress value={c.completed ? 100 : progress} className="h-1.5" aria-label={`Progresso de ${c.title}`} />
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
          <Clock className="h-3 w-3" aria-hidden="true" />
          {c.not_started
            ? <span className="text-edn-primary">Começa no seu primeiro treino</span>
            : <span>{daysLeft > 0 ? `${daysLeft} ${daysLeft === 1 ? 'dia restante' : 'dias restantes'} · até ${format(endRef as Date, 'dd/MM', { locale: ptBR })}` : 'Encerrado'}</span>}
          {c.difficulty_level > 0 && <span className={cn('font-medium', DIFF_COLORS[c.difficulty_level])}>· {DIFF_LABELS[c.difficulty_level]}</span>}
        </span>
        {onJoin && daysLeft > 0 && (
          <Button size="sm" onClick={onJoin} className="min-h-[44px] gap-1">
            <Zap className="h-3.5 w-3.5" aria-hidden="true" /> Participar
          </Button>
        )}
      </div>
    </article>
  );
}
