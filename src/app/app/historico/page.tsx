'use client';

import { useEffect, useState, useCallback, useMemo, type ReactNode } from 'react';
import { format, parseISO, intervalToDuration, subDays } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Dumbbell, Clock, ChevronDown, ChevronUp, Calendar, BarChart2, MoreHorizontal, Repeat, Trash2, Undo2, Filter, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import { muscleLabel } from '@/lib/ui/muscle-labels';
import { uxWave } from '@/lib/ux-flags';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/states';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { useConfirm, toastWithUndo } from '@/components/ui/confirm-dialog';
import { ExerciseDemo, type DemoExercise } from '@/components/exercise-motion/exercise-demo';
import { ExerciseDemoSheet } from '@/components/exercise-motion/exercise-demo-sheet';
import { useExerciseMediaMap } from '@/components/exercise-motion/use-exercise-media';
import {
  applySessionTrashFilter, softDeleteWorkoutSession, restoreWorkoutSession,
  listTrashedWorkoutSessions, trashDaysLeft,
} from '@/lib/workouts/session-trash';

interface SessionSet {
  exercise_id: string;
  reps_done: number;
  weight_kg: number;
  set_type: string;
  avg_hr?: number | null;
  hr_zone?: number | null;
  pct_hr_max?: number | null;
  exercise?: { name: string; muscle_group: string };
}

interface WorkoutSession {
  id: string;
  started_at: string;
  finished_at: string | null;
  duration_seconds: number | null;
  total_volume_kg: number;
  notes: string;
  plan_id?: string | null;
  workout_day_id?: string | null;
  deleted_at?: string | null;
  workout_day?: { name: string } | null;
  session_sets?: SessionSet[];
  coach_feedback?: Record<string, string> | null;
  progression?: Record<string, 'up' | 'same' | 'down' | 'new'>;
}

type Period = '7' | '30' | '90' | 'all';
const PERIOD_LABEL: Record<Period, string> = { '7': '7 dias', '30': '30 dias', '90': '90 dias', all: 'Tudo' };

function fmtDuration(secs: number | null) {
  if (!secs) return '—';
  const d = intervalToDuration({ start: 0, end: secs * 1000 });
  if ((d.hours ?? 0) > 0) return `${d.hours}h ${d.minutes}min`;
  return `${d.minutes ?? 0}min`;
}

const ZONE_COLORS: Record<number, string> = { 1: 'text-sky-300 bg-sky-500/10', 2: 'text-emerald-300 bg-emerald-500/10', 3: 'text-amber-300 bg-amber-500/10', 4: 'text-edn-warning bg-edn-warning/10', 5: 'text-rose-300 bg-rose-500/10' };
const MUSCLE_COLORS: Record<string, string> = {
  chest: 'text-red-400 bg-red-500/10',   back: 'text-edn-primary bg-edn-primary/10',
  shoulders: 'text-purple-400 bg-purple-500/10', biceps: 'text-edn-warning bg-edn-warning/10',
  triceps: 'text-yellow-400 bg-yellow-500/10', legs: 'text-green-400 bg-green-500/10',
  glutes: 'text-pink-400 bg-pink-500/10', abs: 'text-cyan-400 bg-cyan-500/10',
};

// Renderiza **negrito** (e remove os asteriscos) — usado nas análises do Coach
function MdBold({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**')
          ? <strong key={i} className="font-semibold text-zinc-100">{p.slice(2, -2)}</strong>
          : <span key={i}>{p}</span>
      )}
    </>
  );
}

export default function HistoricoPage() {
  const supabase = createClient();
  const router = useRouter();
  const confirm = useConfirm();
  const wave3 = uxWave(3);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  // Fase 24 · uma consulta de mídia aprovada por tela (ids das séries já carregadas). Flag desligada: inerte.
  const historyExerciseIds = useMemo(() => sessions.flatMap((s) => (s.session_sets ?? []).map((x) => x.exercise_id)), [sessions]);
  const motion = useExerciseMediaMap(historyExerciseIds);
  const [demo, setDemo] = useState<DemoExercise | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const PAGE_SIZE = 15;

  // Onda 3 · T-11: filtros (período, dia do plano, exercício)
  const [period, setPeriod] = useState<Period>('all');
  const [dayFilter, setDayFilter] = useState<string>('');
  const [exFilter, setExFilter] = useState<string>('');
  const [dayOptions, setDayOptions] = useState<{ id: string; name: string; plan: string }[]>([]);
  const [exOptions, setExOptions] = useState<{ id: string; name: string }[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = (period !== 'all' ? 1 : 0) + (dayFilter ? 1 : 0) + (exFilter ? 1 : 0);

  // Onda 3 · T-05: lixeira
  const [trash, setTrash] = useState<WorkoutSession[]>([]);
  const [trashOpen, setTrashOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<WorkoutSession | null>(null);

  // Stats
  const totalVolume = sessions.reduce((s, sess) => s + (sess.total_volume_kg ?? 0), 0);
  const avgDuration = sessions.filter(s => s.duration_seconds).reduce((sum, s, _, arr) =>
    sum + (s.duration_seconds ?? 0) / arr.length, 0);

  const load = useCallback(async (pageNum: number) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }

    const from = pageNum * PAGE_SIZE;
    // Com filtro de exercício, a junção interna com session_sets limita às sessões que o contêm.
    const selectCols = wave3 && exFilter
      ? '*, workout_day:workout_days(name), session_sets!inner(exercise_id)'
      : '*, workout_day:workout_days(name)';
    let q = applySessionTrashFilter(supabase.from('workout_sessions').select(selectCols))
      .eq('user_id', user.id);
    if (wave3) {
      if (period !== 'all') q = q.gte('started_at', subDays(new Date(), Number(period)).toISOString());
      if (dayFilter) q = q.eq('workout_day_id', dayFilter);
      if (exFilter) q = q.eq('session_sets.exercise_id', exFilter);
    }
    const { data, error } = await q.order('started_at', { ascending: false }).range(from, from + PAGE_SIZE - 1);
    if (error) { setLoadError(true); setLoading(false); return; }
    setLoadError(false);

    // Com a junção interna o Supabase devolve session_sets parciais; descartamos para
    // que a expansão continue buscando as séries completas.
    const results = ((data ?? []) as unknown as WorkoutSession[]).map(s => (exFilter ? { ...s, session_sets: undefined } : s));
    setSessions(prev => pageNum === 0 ? results : [...prev, ...results]);
    setHasMore(results.length === PAGE_SIZE);
    setLoading(false);
  }, [supabase, wave3, period, dayFilter, exFilter]);

  useEffect(() => { setPage(0); setExpanded(null); load(0); }, [load]);

  // Opções dos filtros e lixeira — só com a Onda 3 ligada.
  useEffect(() => {
    if (!wave3) return;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const [{ data: plans }, { data: sets }, trashed] = await Promise.all([
        supabase.from('workout_plans').select('id, name, workout_days(id, name)').eq('user_id', user.id),
        supabase.from('session_sets').select('exercise_id, exercise:exercises(name), workout_sessions!inner(user_id)').eq('workout_sessions.user_id', user.id).limit(400),
        listTrashedWorkoutSessions<WorkoutSession>(supabase, user.id),
      ]);
      const days: { id: string; name: string; plan: string }[] = [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const p of (plans ?? []) as any[]) for (const d of (p.workout_days ?? [])) days.push({ id: d.id, name: d.name, plan: p.name });
      setDayOptions(days);
      const exMap = new Map<string, string>();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const r of (sets ?? []) as any[]) if (r.exercise?.name && !exMap.has(r.exercise_id)) exMap.set(r.exercise_id, r.exercise.name);
      setExOptions([...exMap.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
      setTrash(trashed);
    })();
  }, [supabase, wave3]);

  async function loadSets(sessionId: string) {
    if (expanded === sessionId) { setExpanded(null); return; }
    setExpanded(sessionId);

    // Only fetch if not already loaded
    const sess = sessions.find(s => s.id === sessionId);
    if (sess?.session_sets) return;

    const { data } = await supabase
      .from('session_sets')
      .select(`*, exercise:exercises(name, muscle_group)`)
      .eq('session_id', sessionId)
      .eq('completed', true)
      .order('set_number');

    const sets = (data ?? []) as SessionSet[];

    // Progressão: compara o maior peso de cada exercício com a sessão ANTERIOR
    const progression: Record<string, 'up' | 'same' | 'down' | 'new'> = {};
    try {
      const exIds = [...new Set(sets.map(s => s.exercise_id))];
      const { data: { user } } = await supabase.auth.getUser();
      if (user && exIds.length && sess) {
        const { data: prev } = await supabase
          .from('session_sets')
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .select('exercise_id, weight_kg, workout_sessions!inner(started_at, user_id)')
          .in('exercise_id', exIds)
          .eq('completed', true)
          .eq('workout_sessions.user_id', user.id)
          .lt('workout_sessions.started_at', sess.started_at);
        // melhor peso da sessão anterior mais recente, por exercício
        const prevByEx = new Map<string, { date: string; maxW: number }>();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (prev ?? []).forEach((r: any) => {
          const d = r.workout_sessions?.started_at as string; const w = Number(r.weight_kg) || 0;
          const cur = prevByEx.get(r.exercise_id);
          if (!cur || d > cur.date) prevByEx.set(r.exercise_id, { date: d, maxW: w });
          else if (d === cur.date && w > cur.maxW) cur.maxW = w;
        });
        const curByEx = new Map<string, number>();
        sets.forEach(s => { const w = Number(s.weight_kg) || 0; curByEx.set(s.exercise_id, Math.max(curByEx.get(s.exercise_id) ?? 0, w)); });
        curByEx.forEach((w, eid) => {
          const p = prevByEx.get(eid);
          if (!p) progression[eid] = 'new';
          else if (w > p.maxW) progression[eid] = 'up';
          else if (w < p.maxW) progression[eid] = 'down';
          else progression[eid] = 'same';
        });
      }
    } catch { /* progressão é opcional */ }

    setSessions(prev => prev.map(s =>
      s.id === sessionId ? { ...s, session_sets: sets, progression } : s
    ));
  }

  function loadMore() {
    const next = page + 1;
    setPage(next);
    load(next);
  }

  // ── Onda 3 · T-05/T-11: ações da sessão ──────────────────────────────────────
  function repeatWorkout(sess: WorkoutSession) {
    setMenuFor(null);
    if (!sess.plan_id || !sess.workout_day_id) { toast('Este treino não está mais ligado a um plano. Abra Treinos para escolher o dia.'); router.push('/app/treinos'); return; }
    router.push(`/app/treinos/${sess.plan_id}/executar?day=${sess.workout_day_id}`);
  }

  async function deleteSession(sess: WorkoutSession) {
    setMenuFor(null);
    const when = format(parseISO(sess.started_at), "dd/MM 'às' HH:mm");
    const ok = await confirm({
      title: 'Excluir esta sessão?',
      description: `O treino de ${when} (${sess.workout_day?.name ?? 'treino livre'}) sai do Histórico, do Calendário e dos totais de volume e sequência. Ele fica na Lixeira por 30 dias e pode ser restaurado.`,
      confirmLabel: 'Excluir sessão',
      destructive: true,
    });
    if (!ok) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const done = await softDeleteWorkoutSession(supabase, user.id, sess.id);
    if (!done) { toast.error('Não foi possível excluir a sessão. Tente de novo.'); return; }
    setSessions(prev => prev.filter(s => s.id !== sess.id));
    setTrash(prev => [{ ...sess, deleted_at: new Date().toISOString() }, ...prev]);
    toastWithUndo('Sessão movida para a lixeira', {
      description: `${when} · ${sess.workout_day?.name ?? 'Treino livre'}`,
      onUndo: async () => {
        const back = await restoreWorkoutSession(supabase, user.id, sess.id);
        if (!back) { toast.error('Não foi possível restaurar.'); return; }
        setTrash(prev => prev.filter(s => s.id !== sess.id));
        load(0);
      },
    });
  }

  async function restoreSession(sess: WorkoutSession) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const ok = await restoreWorkoutSession(supabase, user.id, sess.id);
    if (!ok) { toast.error('Não foi possível restaurar a sessão.'); return; }
    setTrash(prev => prev.filter(s => s.id !== sess.id));
    toast.success('Sessão restaurada');
    load(0);
  }

  const headerActions = useMemo(() => {
    if (!wave3) return null;
    return (
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setFiltersOpen(true)} aria-expanded={filtersOpen} aria-haspopup="dialog"
          className={cn('inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors', activeFilters ? 'border-edn-primary/60 text-edn-primary bg-edn-primary/10' : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800')}>
          <Filter className="h-4 w-4" aria-hidden /> Filtrar{activeFilters ? ` · ${activeFilters}` : ''}
        </button>
        {trash.length > 0 && (
          <button type="button" onClick={() => setTrashOpen(true)} aria-haspopup="dialog"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-zinc-700 px-3 text-sm font-semibold text-zinc-300 hover:bg-zinc-800">
            <Trash2 className="h-4 w-4" aria-hidden /> Lixeira · {trash.length}
          </button>
        )}
      </div>
    );
  }, [wave3, filtersOpen, activeFilters, trash.length]);

  if (loading) return (
    <div className="space-y-4">
      <PageHeader title="Histórico" subtitle="Todas as suas sessões de treino" back backHref="/app/dashboard" />
      <LoadingSkeleton preset="list" rows={5} />
    </div>
  );

  return (
    <div className="space-y-5 animate-in fade-in-0 duration-300">
      {wave3 ? (
        <PageHeader title="Histórico" subtitle="Todas as suas sessões de treino" back backHref="/app/dashboard" actions={headerActions} />
      ) : (
        <div className="flex items-center gap-3">
          <Link href="/app/dashboard" aria-label="Voltar ao início" className="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 transition-colors">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-zinc-100">Histórico</h1>
            <p className="text-sm text-zinc-500 mt-0.5">Todas as suas sessões de treino</p>
          </div>
        </div>
      )}

      {loadError && (
        <ErrorState size="sm" title="Não consegui carregar o histórico" description="Verifique a conexão e tente de novo." onRetry={() => { setLoading(true); return load(0); }} />
      )}

      {/* Filtros ativos (Onda 3) */}
      {wave3 && activeFilters > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {period !== 'all' && <FilterChip label={`Últimos ${PERIOD_LABEL[period]}`} onClear={() => setPeriod('all')} />}
          {dayFilter && <FilterChip label={dayOptions.find(d => d.id === dayFilter)?.name ?? 'Dia do plano'} onClear={() => setDayFilter('')} />}
          {exFilter && <FilterChip label={exOptions.find(e => e.id === exFilter)?.name ?? 'Exercício'} onClear={() => setExFilter('')} />}
          <button type="button" onClick={() => { setPeriod('all'); setDayFilter(''); setExFilter(''); }} className="min-h-[36px] px-2 text-zinc-400 underline-offset-2 hover:underline">Limpar</button>
        </div>
      )}

      {/* Stats strip */}
      {sessions.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          {[
            { icon: <Dumbbell className="h-4 w-4" />, label: 'Sessões', value: sessions.length + (hasMore ? '+' : '') },
            { icon: <BarChart2 className="h-4 w-4" />, label: wave3 ? 'Total levantado' : 'Volume total', value: totalVolume > 1000 ? `${(totalVolume / 1000).toFixed(1)} t` : `${Math.round(totalVolume)} kg` },
            { icon: <Clock className="h-4 w-4" />, label: 'Duração média', value: fmtDuration(Math.round(avgDuration)) },
          ].map(s => (
            <div key={s.label} className="rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-center">
              <div className="flex justify-center text-zinc-500 mb-1">{s.icon}</div>
              <p className="text-lg font-bold text-zinc-100">{s.value}</p>
              <p className="text-xs text-zinc-500">{s.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Session list */}
      {sessions.length === 0 && !loadError ? (
        activeFilters > 0 ? (
          <EmptyState icon={Filter} title="Nenhum treino com esses filtros" description="Tente ampliar o período ou limpar os filtros." actions={[{ label: 'Limpar filtros', onClick: () => { setPeriod('all'); setDayFilter(''); setExFilter(''); } }]} />
        ) : (
          <EmptyState icon={Dumbbell} title="Nenhum treino registrado" description="Seu primeiro treino aparece aqui." actions={[{ label: 'Ir para Treinos', href: '/app/treinos' }]} />
        )
      ) : (
        <div className="space-y-2">
          {sessions.map(sess => {
            const isOpen = expanded === sess.id;
            const dateStr = format(parseISO(sess.started_at), "EEE, dd 'de' MMM", { locale: ptBR });
            const timeStr = format(parseISO(sess.started_at), 'HH:mm');

            // Group sets by exercise
            const exerciseMap = new Map<string, { name: string; muscle: string; sets: SessionSet[] }>();
            (sess.session_sets ?? []).forEach(set => {
              const key = set.exercise_id;
              if (!exerciseMap.has(key)) {
                exerciseMap.set(key, {
                  name: set.exercise?.name ?? 'Exercício',
                  muscle: set.exercise?.muscle_group ?? '',
                  sets: [],
                });
              }
              exerciseMap.get(key)!.sets.push(set);
            });

            return (
              <div key={sess.id} className="rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden">
                {/* Row */}
                <div className="flex items-center">
                  <button
                    className="flex-1 min-w-0 flex items-center gap-3 p-3 text-left hover:bg-zinc-800/50 transition-colors"
                    onClick={() => loadSets(sess.id)}
                    aria-expanded={isOpen}
                  >
                    <div className="hidden min-[400px]:flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-edn-primary/15 border border-edn-primary/20">
                      <Dumbbell className="h-4.5 w-4.5 text-edn-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-zinc-100 text-sm truncate">
                        {sess.workout_day?.name ?? 'Treino livre'}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5 text-xs text-zinc-500 flex-wrap">
                        <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{dateStr} · {timeStr}</span>
                        {sess.duration_seconds && <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{fmtDuration(sess.duration_seconds)}</span>}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-bold text-sm text-edn-primary">{Math.round(sess.total_volume_kg)} kg</p>
                      <p className="text-xs text-zinc-500">{wave3 ? 'levantado' : 'volume'}</p>
                    </div>
                    {isOpen ? <ChevronUp className="h-4 w-4 text-zinc-500 shrink-0" /> : <ChevronDown className="h-4 w-4 text-zinc-500 shrink-0" />}
                  </button>
                  {wave3 && (
                    <button type="button" onClick={() => setMenuFor(sess)} aria-label={`Ações do treino de ${dateStr}`} aria-haspopup="dialog"
                      className="mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100">
                      <MoreHorizontal className="h-5 w-5" aria-hidden />
                    </button>
                  )}
                </div>

                {/* Expanded sets */}
                {isOpen && (
                  <div className="border-t border-zinc-800 px-4 py-3 space-y-3">
                    {exerciseMap.size === 0 ? (
                      <p className="text-xs text-zinc-500 text-center py-2">Sem séries registradas nesta sessão</p>
                    ) : (
                      [...exerciseMap.entries()].map(([id, ex]) => {
                        const prog = sess.progression?.[id];
                        const fb = sess.coach_feedback?.[id];
                        const progMeta = prog === 'up' ? { t: '↑ Progrediu', c: 'text-green-400 bg-green-500/10' }
                          : prog === 'down' ? { t: '↓ Caiu', c: 'text-red-400 bg-red-500/10' }
                          : prog === 'same' ? { t: '→ Manteve', c: 'text-zinc-400 bg-zinc-800' }
                          : prog === 'new' ? { t: 'Novo', c: 'text-edn-primary bg-edn-primary/10' } : null;
                        return (
                        <div key={id}>
                          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                            <ExerciseDemo exercise={{ id, name: ex.name }} media={motion.map.get(id) ?? []} variant="thumb" onOpen={() => setDemo({ id, name: ex.name })} className="!h-9 !w-9 min-[400px]:!h-9 min-[400px]:!w-9" />
                            <span className={cn('text-xs font-semibold px-1.5 py-0.5 rounded', MUSCLE_COLORS[ex.muscle] ?? 'text-zinc-400 bg-zinc-800')}>
                              {muscleLabel(ex.muscle)}
                            </span>
                            <p className="text-xs font-semibold text-zinc-200">{ex.name}</p>
                            {progMeta && <span className={cn('text-xs font-bold px-1.5 py-0.5 rounded', progMeta.c)}>{progMeta.t}</span>}
                          </div>
                          <div className="flex flex-wrap gap-1.5 ml-0.5">
                            {ex.sets.map((set, i) => (
                              <span key={i} className="text-xs bg-zinc-800 text-zinc-300 px-2 py-0.5 rounded-md font-mono inline-flex items-center gap-1">
                                {set.weight_kg} kg × {set.reps_done}
                                {set.avg_hr != null && (
                                  <span className={cn('text-xs font-semibold px-1 rounded', ZONE_COLORS[set.hr_zone ?? 0] ?? 'text-rose-300 bg-rose-500/10')} title={set.pct_hr_max != null ? `${set.pct_hr_max}% da FC máxima${set.hr_zone ? ' · zona ' + set.hr_zone : ''}` : undefined}>
                                    ♥{set.avg_hr}
                                  </span>
                                )}
                              </span>
                            ))}
                          </div>
                          {fb && (
                            <div className="mt-1.5 ml-0.5 rounded-lg border border-edn-primary/20 bg-edn-primary/5 px-2.5 py-1.5">
                              <p className="text-xs font-bold text-edn-primary uppercase tracking-wider mb-0.5">Análise do Coach EDN</p>
                              <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-line"><MdBold text={fb} /></p>
                            </div>
                          )}
                        </div>
                        );
                      })
                    )}
                    {sess.notes && (
                      <p className="text-xs text-zinc-500 italic border-t border-zinc-800 pt-2">{sess.notes}</p>
                    )}
                    {wave3 && (
                      <div className="flex gap-2 border-t border-zinc-800 pt-3">
                        <button type="button" onClick={() => repeatWorkout(sess)} className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-700 text-sm font-semibold text-zinc-200 hover:bg-zinc-800">
                          <Repeat className="h-4 w-4" aria-hidden /> Repetir treino
                        </button>
                        <button type="button" onClick={() => deleteSession(sess)} className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-edn-danger/40 px-4 text-sm font-semibold text-edn-danger hover:bg-edn-danger/10">
                          <Trash2 className="h-4 w-4" aria-hidden /> Excluir sessão
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {hasMore && (
            <button onClick={loadMore} className="w-full min-h-[44px] py-3 text-sm text-zinc-400 hover:text-zinc-200 transition-colors">
              Carregar mais sessões…
            </button>
          )}
        </div>
      )}

      {/* ⋯ ações da sessão (Onda 3) */}
      {wave3 && (
        <BottomSheet open={!!menuFor} onOpenChange={(o) => { if (!o) setMenuFor(null); }} size="sm"
          title={menuFor ? (menuFor.workout_day?.name ?? 'Treino livre') : 'Ações'}
          description={menuFor ? format(parseISO(menuFor.started_at), "EEEE, dd 'de' MMMM 'às' HH:mm", { locale: ptBR }) : undefined}>
          {menuFor && (
            <div className="space-y-1 pb-2">
              <SheetAction icon={<Repeat className="h-5 w-5" aria-hidden />} label="Repetir treino" hint="Abre a execução do mesmo dia do plano" onClick={() => repeatWorkout(menuFor)} />
              <SheetAction icon={<ChevronDown className="h-5 w-5" aria-hidden />} label="Ver detalhes" hint="Séries, cargas e análise do Coach" onClick={() => { const id = menuFor.id; setMenuFor(null); if (expanded !== id) loadSets(id); }} />
              <SheetAction icon={<Trash2 className="h-5 w-5" aria-hidden />} label="Excluir sessão" hint="Vai para a lixeira por 30 dias" danger onClick={() => deleteSession(menuFor)} />
            </div>
          )}
        </BottomSheet>
      )}

      {/* Filtros (Onda 3) */}
      {wave3 && (
        <BottomSheet open={filtersOpen} onOpenChange={setFiltersOpen} title="Filtrar histórico" size="sm"
          footer={<>
            <button type="button" onClick={() => { setPeriod('all'); setDayFilter(''); setExFilter(''); }} className="min-h-[44px] rounded-full border border-zinc-700 px-4 text-sm font-semibold text-zinc-200 hover:bg-zinc-800">Limpar</button>
            <button type="button" onClick={() => setFiltersOpen(false)} className="min-h-[44px] rounded-full bg-edn-primary px-5 text-sm font-bold text-edn-on-primary hover:bg-edn-primary-strong">Aplicar</button>
          </>}>
          <div className="space-y-4 pb-1">
            <fieldset>
              <legend className="text-xs font-semibold text-zinc-400">Período</legend>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {(Object.keys(PERIOD_LABEL) as Period[]).map(p => (
                  <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}
                    className={cn('min-h-[44px] rounded-xl border text-sm font-semibold', period === p ? 'border-edn-primary bg-edn-primary/15 text-edn-primary' : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800')}>
                    {PERIOD_LABEL[p]}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="block">
              <span className="text-xs font-semibold text-zinc-400">Dia do plano</span>
              <select value={dayFilter} onChange={e => setDayFilter(e.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-100">
                <option value="">Todos</option>
                {dayOptions.map(d => <option key={d.id} value={d.id}>{d.name} · {d.plan}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-zinc-400">Exercício</span>
              <select value={exFilter} onChange={e => setExFilter(e.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-100">
                <option value="">Todos</option>
                {exOptions.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </label>
          </div>
        </BottomSheet>
      )}

      {/* Lixeira (Onda 3 · T-05) */}
      {wave3 && (
        <BottomSheet open={trashOpen} onOpenChange={setTrashOpen} title="Lixeira" description="Sessões excluídas ficam aqui por 30 dias e depois somem de vez." size="md">
          {trash.length === 0 ? (
            <EmptyState size="sm" icon={Trash2} title="Lixeira vazia" />
          ) : (
            <ul className="space-y-2 pb-2">
              {trash.map(s => (
                <li key={s.id} className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-zinc-100">{s.workout_day?.name ?? 'Treino livre'}</p>
                    <p className="text-xs text-zinc-400">{format(parseISO(s.started_at), "dd/MM 'às' HH:mm")} · {Math.round(s.total_volume_kg)} kg · some em {trashDaysLeft(s.deleted_at)} dias</p>
                  </div>
                  <button type="button" onClick={() => restoreSession(s)} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-zinc-700 px-3 text-sm font-semibold text-zinc-100 hover:bg-zinc-800">
                    <Undo2 className="h-4 w-4" aria-hidden /> Restaurar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </BottomSheet>
      )}
      <ExerciseDemoSheet open={!!demo} onOpenChange={(o) => { if (!o) setDemo(null); }} exercise={demo} media={demo ? motion.map.get(demo.id) ?? [] : undefined} />
    </div>
  );
}

function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-edn-primary/40 bg-edn-primary/10 pl-2.5 text-edn-primary">
      {label}
      <button type="button" onClick={onClear} aria-label={`Remover filtro ${label}`} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-edn-primary/20">✕</button>
    </span>
  );
}

function SheetAction({ icon, label, hint, onClick, danger }: { icon: ReactNode; label: string; hint?: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick}
      className={cn('flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left min-h-[52px] hover:bg-zinc-800', danger ? 'text-edn-danger' : 'text-zinc-100')}>
      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', danger ? 'bg-edn-danger/15' : 'bg-zinc-800')}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{label}</span>
        {hint && <span className="block text-xs text-zinc-400">{hint}</span>}
      </span>
    </button>
  );
}
