'use client';

// Calendário (APEX V14 · J06): planejado × realizado de musculação e cardio.
// Cabeçalho com Mês/Semana + Programar; grade do mês (com eventos por dia no desktop) à esquerda;
// detalhe do dia, indicadores do mês e linha do tempo à direita. O plano de cardio/nutrição
// gerado na programação fica recolhido.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Sparkles, CalendarDays, Loader2, X, Flame, Utensils, Dumbbell, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { planWeek, type RecoveryCategory, type WeekDayPlan } from '@/lib/edn/training-periodization-engine';
import {
  format, startOfMonth, endOfMonth, startOfWeek, endOfWeek,
  eachDayOfInterval, isSameMonth, isToday, isSameDay,
  parseISO, addMonths, subMonths, getDay, addDays, addWeeks, subWeeks,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn, formatVolume } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { getJSON } from '@/lib/ui/fetch-cache';
import dynamic from 'next/dynamic';
import { Plus, CalendarPlus, Repeat, HelpCircle } from 'lucide-react';
import { FAMILY_COLOR, STATUS_LABEL, type LogicalActivity } from '@/lib/sports/calendar';
import { applySessionTrashFilter } from '@/lib/workouts/session-trash';
import { uxWave } from '@/lib/ux-flags';
import { QUEUE_EVENT } from '@/lib/offline-queue';
import { toastWithUndo } from '@/components/ui/confirm-dialog';
import { PageHeader } from '@/components/ui/page-header';
import { familyColor, familyOfRow, readPendingCardio, type PendingCardioRow } from '@/components/calendar/activity-ui';
import { DayView, canMove, type DayAction } from '@/components/calendar/day-view';
// Onda 4 (13 §4): folhas novas em BottomSheet, só quando a onda está ligada
const ActivitySheet = dynamic(() => import('@/components/calendar/activity-sheet').then((m) => m.ActivitySheet), { ssr: false });
const ScheduleSheet = dynamic(() => import('@/components/calendar/planning-sheets').then((m) => m.ScheduleSheet), { ssr: false });
const OccurrenceEditSheet = dynamic(() => import('@/components/calendar/planning-sheets').then((m) => m.OccurrenceEditSheet), { ssr: false });
const SeriesEditSheet = dynamic(() => import('@/components/calendar/planning-sheets').then((m) => m.SeriesEditSheet), { ssr: false });
const ScopeSheet = dynamic(() => import('@/components/calendar/planning-sheets').then((m) => m.ScopeSheet), { ssr: false });
const HowWasItSheet = dynamic(() => import('@/components/calendar/planning-sheets').then((m) => m.HowWasItSheet), { ssr: false });
const ReconcileSheet4 = dynamic(() => import('@/components/calendar/planning-sheets').then((m) => m.ReconcileSheet), { ssr: false });
const W4 = uxWave(4);
const LogActivitySheet = dynamic(() => import('@/components/calendar/activity-sheets').then((m) => m.LogActivitySheet), { ssr: false });
const ScheduleActivitySheet = dynamic(() => import('@/components/calendar/activity-sheets').then((m) => m.ScheduleActivitySheet), { ssr: false });
const EditScopeSheet = dynamic(() => import('@/components/calendar/activity-sheets').then((m) => m.EditScopeSheet), { ssr: false });
const ReconcileSheet = dynamic(() => import('@/components/calendar/activity-sheets').then((m) => m.ReconcileSheet), { ssr: false });

interface SessionDay { date: string; session_count: number; total_volume_kg: number; finished: boolean; names: string[]; }
interface CardioDone { type: string; km: number | null; }
interface CardioConfig {
  training_days: { type: string; duration_min: number; intensity: string; when: string; notes: string };
  rest_days: { type: string; duration_min: number; intensity: string; notes: string };
  frequency_per_week: number; general_notes: string;
}
interface NutritionConfig {
  strategy: string; daily_calories: string; protein_g_per_kg: number; carbs_pct: number; fat_pct: number;
  pre_workout: string; post_workout: string; rest_day_strategy: string; key_tips: string[];
}
interface ScheduleConfig {
  start_date: string; pattern: number[]; day_assignments: Record<string, string>;
  reasoning: string; cardio: CardioConfig | null; nutrition: NutritionConfig | null;
}

const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const TODAY_START = new Date(new Date().setHours(0, 0, 0, 0));
const RECOVERY_LABEL: Record<RecoveryCategory, string> = { excellent: 'excelente', good: 'boa', moderate: 'moderada', low: 'baixa', critical: 'crítica' };

function jsToEdn(jsDay: number) { return jsDay === 0 ? 7 : jsDay; }
function isScheduledDay(date: Date, cfg: ScheduleConfig | null) {
  if (!cfg) return false;
  if (date < new Date(cfg.start_date + 'T00:00:00')) return false;
  return (cfg.pattern ?? []).includes(jsToEdn(getDay(date)));
}
function getWorkoutLabel(date: Date, cfg: ScheduleConfig | null) {
  if (!cfg) return '';
  return cfg.day_assignments?.[String(jsToEdn(getDay(date)))] ?? '';
}

// Cardio PLANEJADO para o dia, derivado do schedule_config.cardio:
// - dia de treino => cardio de training_days; dia de descanso => cardio de rest_days.
function isMeaningfulCardio(c?: { type?: string; duration_min?: number } | null) {
  if (!c) return false;
  const t = String(c.type ?? '').toLowerCase();
  if (!t || /nenhum|none|sem\s|descanso|repouso|off/.test(t)) return false;
  return (c.duration_min ?? 0) > 0;
}
function plannedCardioForDay(date: Date, cfg: ScheduleConfig | null): { type: string; duration_min: number } | null {
  if (!cfg?.cardio) return null;
  if (date < new Date(cfg.start_date + 'T00:00:00')) return null;
  const isWorkout = isScheduledDay(date, cfg);
  const c = isWorkout ? cfg.cardio.training_days : cfg.cardio.rest_days;
  return isMeaningfulCardio(c) ? { type: c.type, duration_min: c.duration_min } : null;
}

// Abreviação de grupo muscular (a partir do muscle_group em inglês dos exercícios)
const MUSCLE_EN: Record<string, string> = {
  chest: 'Peit', back: 'Cost', shoulders: 'Omb', biceps: 'Bíc', triceps: 'Trí',
  legs: 'Pern', quadriceps: 'Quad', hamstrings: 'Post', glutes: 'Glút', abs: 'Abd',
  calves: 'Pant', forearms: 'Ante', core: 'Core', full_body: 'Full', cardio: 'Card',
};
function muscleLabelFromGroups(groups: string[]): string {
  const uniq = [...new Set(groups.filter(Boolean))];
  if (!uniq.length) return '';
  return uniq.slice(0, 2).map(g => MUSCLE_EN[g] ?? (g.charAt(0).toUpperCase() + g.slice(1, 3))).join('/');
}
// Resolve a letra/nome do dia (ex.: "Treino A", "B") para o agrupamento muscular real
function resolveMuscle(stored: string, map: Record<string, string>): string | null {
  if (!stored) return null;
  const a = stored.trim().toLowerCase();
  const b = a.replace(/^treino\s+/, '');
  const v = map[a] ?? map[b];
  return v || null;
}

const MUSCLE_ABBREV: Record<string, string> = {
  peito: 'Peit', peitoral: 'Peit', costas: 'Cost', dorsais: 'Dors', dorsal: 'Dors',
  pernas: 'Pern', quadríceps: 'Quad', quadriceps: 'Quad', posteriores: 'Post', isquiotibiais: 'Isq', panturrilha: 'Pant',
  ombros: 'Omb', deltoides: 'Delt', deltoide: 'Delt', bíceps: 'Bic', biceps: 'Bic', tríceps: 'Tri', triceps: 'Tri',
  glúteos: 'Glút', gluteos: 'Glút', gluteo: 'Glút', abdômen: 'Abd', abdomen: 'Abd', abdominal: 'Abd', core: 'Core',
  antebraços: 'Ante', trapézio: 'Trap', trapezio: 'Trap',
};
function shortLabel(label: string): string {
  const s = label.replace(/^Treino\s+/i, '').trim();
  if (s.length <= 4) return s;
  const lower = s.toLowerCase();
  if (MUSCLE_ABBREV[lower]) return MUSCLE_ABBREV[lower];
  const parts = s.split(/\s+e\s+|\/|\+|,/i);
  if (parts.length >= 2) {
    return parts.slice(0, 2).map(p => { const pl = p.trim().toLowerCase(); return MUSCLE_ABBREV[pl] ?? p.trim().slice(0, 3); }).join('/');
  }
  return s.slice(0, 5);
}

const kmFmt = (km: number) => km.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const ddmm = (iso?: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

type EvKind = 'str' | 'car' | 'plan' | 'plancar' | 'rest' | 'adapt';
const EV_CLASS: Record<EvKind, string> = {
  str: 'bg-edn-primary/15 text-edn-primary-soft',
  car: 'bg-edn-cardio/15 text-edn-cardio',
  plan: 'border border-dashed border-edn-primary/50 text-edn-primary-soft',
  plancar: 'border border-dashed border-edn-cardio/50 text-edn-cardio',
  rest: 'bg-zinc-800/60 text-zinc-400',
  adapt: 'border border-edn-danger/40 bg-edn-danger/10 text-edn-danger-soft',
};
function Ev({ kind, children, block }: { kind: EvKind; children: React.ReactNode; block?: boolean }) {
  return <span className={cn('rounded-md font-medium', block ? 'block px-2 py-1.5 text-[13px] leading-snug break-words' : 'block truncate px-1 py-px text-[10px] leading-tight', EV_CLASS[kind])}>{children}</span>;
}

export default function CalendarioPage() {
  const supabase = createClient();
  const router = useRouter();
  const [view, setView] = useState<'dia' | 'mes' | 'semana'>(W4 ? 'dia' : 'mes');
  const [dayDate, setDayDate] = useState(new Date());
  const [pending, setPending] = useState<PendingCardioRow[]>([]);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [weekRef, setWeekRef] = useState(startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [sessionDays, setSessionDays] = useState<Map<string, SessionDay>>(new Map());
  const [cardioDays, setCardioDays] = useState<Map<string, CardioDone[]>>(new Map());
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [selectedSessions, setSelectedSessions] = useState<Record<string, unknown>[]>([]);
  const [selectedCardio, setSelectedCardio] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePlan, setActivePlan] = useState<{ id: string; name: string; days_per_week: number; goal: string; schedule_config: ScheduleConfig | null; } | null>(null);
  const [dayMuscleMap, setDayMuscleMap] = useState<Record<string, string>>({});
  const [showScheduleDialog, setShowScheduleDialog] = useState(false);
  const [scheduleStartDate, setScheduleStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [isScheduling, setIsScheduling] = useState(false);
  const [planTab, setPlanTab] = useState<'cardio' | 'nutrition'>('cardio');
  const [allowWeekends, setAllowWeekends] = useState(true);
  const [recCat, setRecCat] = useState<RecoveryCategory | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [timeline, setTimeline] = useState<{ events: any[]; interference: any[] } | null>(null);
  // Fase 3 (docs/multisport-intelligence/14): janela do calendário esportivo unificado — planejadas, séries expandidas,
  // realizadas multiesporte e reconciliação. Sem a migração da Fase 3 vem só legado + realizadas (tablesAvailable=false).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [win, setWin] = useState<{ activities: LogicalActivity[]; weeks: any[]; tablesAvailable: boolean } | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<
    | { kind: 'log' | 'schedule' }
    | { kind: 'scope'; activity: LogicalActivity; action: 'cancel' | 'reschedule' }
    | { kind: 'reconcile'; activity: LogicalActivity }
    // Onda 4
    | { kind: 'register' } | { kind: 'schedule4' }
    | { kind: 'edit'; activity: LogicalActivity } | { kind: 'series'; activity: LogicalActivity }
    | { kind: 'scope4'; activity: LogicalActivity; action: 'cancel' | 'reschedule'; presetDate?: string | null }
    | { kind: 'howwas'; activity: LogicalActivity } | { kind: 'reconcile4'; activity: LogicalActivity }
    | null>(null);
  const [actBusy, setActBusy] = useState<string | null>(null);

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const calStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const calEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: calStart, end: calEnd });

  useEffect(() => { loadData(); }, [currentMonth]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    getJSON('/api/athlete-360').then(d => { const c = d?.stateV2?.recovery?.category; if (c) setRecCat(c); }).catch(() => {});
    const loadTimeline = () => fetch('/api/athlete-timeline?days=45').then(r => r.json()).then(d => { if (d && !d.error) setTimeline({ events: d.events ?? [], interference: d.interference ?? [] }); }).catch(() => {});
    loadTimeline();
    const onEv = () => { loadTimeline(); loadData(); };
    if (typeof window !== 'undefined') window.addEventListener('athlete-event', onEv);
    return () => { if (typeof window !== 'undefined') window.removeEventListener('athlete-event', onEv); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // C-09: fila offline mesclada na leitura (chip "aguardando envio")
  useEffect(() => {
    if (!W4) return;
    const sync = () => setPending(readPendingCardio());
    sync();
    window.addEventListener(QUEUE_EVENT, sync); window.addEventListener('online', sync);
    return () => { window.removeEventListener(QUEUE_EVENT, sync); window.removeEventListener('online', sync); };
  }, []);
  function goToDay(d: Date) {
    setDayDate(d);
    if (!isSameMonth(d, currentMonth)) setCurrentMonth(d);
  }

  async function loadData() {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    setUserId(user.id);
    // janela unificada (best-effort; a grade legada continua funcionando sem ela)
    fetch(`/api/activities?from=${encodeURIComponent(addDays(calStart, -1).toISOString())}&to=${encodeURIComponent(addDays(calEnd, 1).toISOString())}`)
      .then((r) => r.ok ? r.json() : null).then((d) => { if (d && !d.error) setWin({ activities: d.activities ?? [], weeks: d.weeks ?? [], tablesAvailable: !!d.tablesAvailable }); }).catch(() => {});

    const [{ data: sessions }, { data: plan }, { data: prof }, { data: cardioSessions }] = await Promise.all([
      applySessionTrashFilter(supabase.from('workout_sessions').select('started_at, finished_at, total_volume_kg, workout_day:workout_days(name)'))
        .eq('user_id', user.id)
        .gte('started_at', format(addDays(calStart, -1), 'yyyy-MM-dd'))
        .lte('started_at', format(addDays(calEnd, 1), 'yyyy-MM-dd') + 'T23:59:59'),
      supabase.from('workout_plans').select('id, name, days_per_week, goal, schedule_config')
        .eq('user_id', user.id).eq('is_active', true).maybeSingle(),
      supabase.from('profiles').select('train_weekends').eq('id', user.id).maybeSingle(),
      supabase.from('cardio_sessions').select('performed_at, type, distance_km')
        .eq('user_id', user.id).is('deleted_at', null)
        .gte('performed_at', format(addDays(calStart, -1), 'yyyy-MM-dd'))
        .lte('performed_at', format(addDays(calEnd, 1), 'yyyy-MM-dd') + 'T23:59:59'),
    ]);

    const map = new Map<string, SessionDay>();
    (sessions ?? []).forEach((s: Record<string, unknown>) => {
      const dateStr = format(parseISO(s.started_at as string), 'yyyy-MM-dd');
      const name = (s.workout_day as { name?: string } | null)?.name ?? 'Treino livre';
      const existing = map.get(dateStr);
      if (existing) { existing.session_count++; existing.total_volume_kg += (s.total_volume_kg as number) ?? 0; existing.names.push(name); existing.finished = existing.finished || !!s.finished_at; }
      else { map.set(dateStr, { date: dateStr, session_count: 1, total_volume_kg: (s.total_volume_kg as number) ?? 0, finished: !!s.finished_at, names: [name] }); }
    });
    setSessionDays(map);

    const cmap = new Map<string, CardioDone[]>();
    (cardioSessions ?? []).forEach((c: Record<string, unknown>) => {
      if (!c.performed_at) return;
      const ds = format(parseISO(c.performed_at as string), 'yyyy-MM-dd');
      const km = c.distance_km != null && Number(c.distance_km) > 0 ? Number(c.distance_km) : null;
      cmap.set(ds, [...(cmap.get(ds) ?? []), { type: (c.type as string) || 'Cardio', km }]);
    });
    setCardioDays(cmap);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setActivePlan(plan as any ?? null);

    // Mapa letra/nome do dia -> agrupamento muscular (derivado dos exercícios reais)
    if (plan) {
      const { data: pdays } = await supabase
        .from('workout_days')
        .select('name, order_index, workout_exercises(exercise:exercises(muscle_group))')
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .eq('plan_id', (plan as any).id)
        .order('order_index');
      const m: Record<string, string> = {};
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (pdays ?? []).forEach((d: any) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const groups = (d.workout_exercises ?? []).map((we: any) => we.exercise?.muscle_group).filter(Boolean) as string[];
        const lbl = muscleLabelFromGroups(groups);
        if (!lbl) return;
        const name = String(d.name ?? '').trim().toLowerCase();
        const letter = String.fromCharCode(97 + (d.order_index ?? 0)); // a, b, c...
        m[name] = lbl;
        m[name.replace(/^treino\s+/, '')] = lbl;
        m[letter] = lbl;
        m['treino ' + letter] = lbl;
      });
      setDayMuscleMap(m);
    } else {
      setDayMuscleMap({});
    }
    if (prof) setAllowWeekends((prof as { train_weekends?: boolean }).train_weekends ?? true);
    setLoading(false);
  }

  async function loadDaySessions(date: Date) {
    setSelectedDay(date);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    // Limites do DIA LOCAL convertidos para UTC — evita off-by-one por fuso
    // (um treino às 22h de Brasília fica no dia seguinte em UTC).
    const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0).toISOString();
    const dayEnd = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999).toISOString();
    const { data } = await applySessionTrashFilter(supabase.from('workout_sessions').select('*, workout_day:workout_days(name)'))
      .eq('user_id', user.id).gte('started_at', dayStart).lte('started_at', dayEnd);
    setSelectedSessions(data ?? []);
    // Cardios realizados no dia (para exibir km + kcal abaixo dos treinos)
    const { data: cardio } = await supabase.from('cardio_sessions')
      .select('id, type, distance_km, calories_burned, performed_at')
      .eq('user_id', user.id).is('deleted_at', null)
      .gte('performed_at', dayStart).lte('performed_at', dayEnd)
      .order('performed_at', { ascending: true });
    setSelectedCardio(cardio ?? []);
  }

  async function handleSchedule() {
    if (!activePlan) return;
    setIsScheduling(true);
    try {
      const res = await fetch('/api/schedule-workouts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan_id: activePlan.id, start_date: scheduleStartDate, allow_weekends: allowWeekends }),
      });
      if (!res.ok) throw new Error('Falha');
      const { schedule } = await res.json();
      setActivePlan(prev => prev ? { ...prev, schedule_config: schedule } : null);
      // Atualiza o Dashboard (force-dynamic) ao voltar
      router.refresh();
      toast.success('Treinos programados');
    } catch {
      toast.error('Não foi possível programar. Tente de novo.');
    } finally {
      setIsScheduling(false);
    }
  }

  function moveWeek(dir: 1 | -1) {
    const w = dir === 1 ? addWeeks(weekRef, 1) : subWeeks(weekRef, 1);
    setWeekRef(w);
    // a grade carrega semanas inteiras do mês; a quinta-feira garante que a semana esteja nela
    const thu = addDays(w, 3);
    if (!isSameMonth(thu, currentMonth)) setCurrentMonth(thu);
  }

  const cfg = activePlan?.schedule_config ?? null;
  const today = new Date();

  // ── indicadores do mês (só dias do mês exibido) ──
  const monthDays = Array.from(sessionDays.values()).filter(d => isSameMonth(parseISO(d.date), currentMonth));
  const lastCounted = today < monthEnd ? today : monthEnd;
  const elapsed = today < monthStart ? [] : eachDayOfInterval({ start: monthStart, end: lastCounted });
  const plannedElapsed = cfg ? elapsed.filter(d => isScheduledDay(d, cfg)) : [];
  const plannedDone = plannedElapsed.filter(d => sessionDays.has(format(d, 'yyyy-MM-dd'))).length;
  const stats = {
    total: monthDays.reduce((s, d) => s + d.session_count, 0),
    volume: monthDays.reduce((s, d) => s + d.total_volume_kg, 0),
    // com plano programado: dias planejados cumpridos; sem plano: dias com treino ÷ dias corridos
    pct: plannedElapsed.length > 0
      ? Math.round((plannedDone / plannedElapsed.length) * 100)
      : elapsed.length > 0 ? Math.round((monthDays.length / elapsed.length) * 100) : 0,
    pctLabel: plannedElapsed.length > 0 ? 'Aderência ao plano' : 'Consistência',
  };

  // ── semana do atleta (motor de periodização) — vale para a semana atual ──
  const curWeekStart = startOfWeek(today, { weekStartsOn: 1 });
  let enginePlan: WeekDayPlan[] | null = null;
  if (cfg?.pattern && cfg.pattern.length > 0) {
    const set = new Set<number>();
    for (let d = 0; d < 7; d++) {
      const day = addDays(curWeekStart, d);
      if (cardioDays.has(format(day, 'yyyy-MM-dd')) || plannedCardioForDay(day, cfg)) set.add(jsToEdn(getDay(day)));
    }
    enginePlan = planWeek({
      pattern: cfg.pattern, dayAssignments: cfg.day_assignments ?? {}, cardioDays: [...set],
      todayWeekday: jsToEdn(getDay(today)), recoveryCategory: recCat ?? 'good',
    });
  }
  const adaptedToday = enginePlan?.find(d => d.adapted);

  const workoutName = (d: Date) => { const w = getWorkoutLabel(d, cfg); return w ? (resolveMuscle(w, dayMuscleMap) ? `${w.replace(/^Treino\s+/i, '')} · ${resolveMuscle(w, dayMuscleMap)}` : w) : 'Treino'; };
  const interference = (timeline?.interference ?? []).slice(0, 2);
  const noPlanSchedule = !loading && !cfg;

  // ── Fase 3: atividades lógicas por dia (só as que a grade legada não mostra: planejadas, séries, multiesporte, a confirmar) ──
  const actsByDay = new Map<string, LogicalActivity[]>();
  for (const a of win?.activities ?? []) { if (a.kind === 'legacy') continue; if (a.kind === 'realized' && a.realized?.table === 'workout_sessions') continue; actsByDay.set(a.day, [...(actsByDay.get(a.day) ?? []), a]); }
  const dayActivities = win?.activities ?? [];
  const dayActs = selectedDay ? (actsByDay.get(format(selectedDay, 'yyyy-MM-dd')) ?? []) : [];
  const weekLoad = (ws: Date) => win?.weeks.find((w) => format(parseISO(w.weekStart), 'yyyy-MM-dd') === format(ws, 'yyyy-MM-dd'))?.load ?? null;
  async function actOn(a: LogicalActivity, action: 'complete' | 'cancel' | 'reschedule' | 'reconcile') {
    if (action === 'cancel' || action === 'reschedule') { setSheet(W4 ? { kind: 'scope4', activity: a, action } : { kind: 'scope', activity: a, action }); return; }
    if (action === 'reconcile') { setSheet(W4 ? { kind: 'reconcile4', activity: a } : { kind: 'reconcile', activity: a }); return; }
    if (W4) { setSheet({ kind: 'howwas', activity: a }); return; }
    setActBusy(a.key);
    try {
      const res = await fetch('/api/planned-activities', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'complete', plannedId: a.planned?.id ?? undefined, recurrenceId: a.planned?.recurrenceId ?? undefined, occurrenceDate: a.planned?.occurrenceDate ?? undefined }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) { toast.error(j.error ?? 'Não foi possível marcar como feita.'); return; }
      toast.success('Marcada como feita (sem dados do relógio: confiança baixa). Se o relógio importar depois, vira uma só atividade.');
      loadData(); if (selectedDay) loadDaySessions(selectedDay);
    } finally { setActBusy(null); }
  }
  const famColor = (a: LogicalActivity) => FAMILY_COLOR[a.family] ?? FAMILY_COLOR.other;
  // Fase 5 (14 §3): arrastar para reagendar (Web). Só avulsa/ocorrência planejada e não fixa; a hora é mantida.
  const [dragKey, setDragKey] = useState<string | null>(null);
  const canDrag = (a: LogicalActivity) => (a.kind === 'planned' || a.kind === 'virtual') && a.status === 'planned' && !a.realized && a.planned?.flexibility !== 'fixed';
  async function dropOnDay(day: Date) {
    const a = (win?.activities ?? []).find((x) => x.key === dragKey); setDragKey(null);
    if (!a || !canDrag(a)) return;
    const newDate = format(day, 'yyyy-MM-dd'); if (newDate === a.day) return;
    const hm = format(parseISO(a.startAt), 'HH:mm');
    const res = await fetch('/api/planned-activities', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'reschedule', scope: 'this', plannedId: a.planned?.id ?? undefined, recurrenceId: a.planned?.recurrenceId ?? undefined, occurrenceDate: a.planned?.occurrenceDate ?? undefined, newStartAt: new Date(`${newDate}T${hm}:00`).toISOString() }) });
    if (res.ok) { toast.success(`${a.label} movida para ${format(day, 'dd/MM')} (só esta ocorrência).`); loadData(); } else toast.error('Não foi possível mover.');
  }

  // ── Onda 4: ações da visão Dia ──
  function onDayAction(a: LogicalActivity, action: DayAction) {
    if (action === 'edit') setSheet({ kind: 'edit', activity: a });
    else if (action === 'series') setSheet({ kind: 'series', activity: a });
    else if (action === 'move') setSheet({ kind: 'scope4', activity: a, action: 'reschedule' });
    else if (action === 'cancel') setSheet({ kind: 'scope4', activity: a, action: 'cancel' });
    else if (action === 'reconcile') setSheet({ kind: 'reconcile4', activity: a });
    else if (action === 'complete') setSheet({ kind: 'howwas', activity: a });
  }
  // C-07: marcar como feita com dados reais e Desfazer
  async function completeWithUndo(a: LogicalActivity, data: { durationMin: number | null; rpe: number | null }) {
    setActBusy(a.key);
    try {
      const res = await fetch('/api/planned-activities', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'complete', plannedId: a.planned?.id ?? undefined, recurrenceId: a.planned?.recurrenceId ?? undefined, occurrenceDate: a.planned?.occurrenceDate ?? undefined, durationMin: data.durationMin, rpe: data.rpe }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) { toast.error(typeof j.error === 'string' && /[áéíóúãõç ]/.test(j.error) ? j.error : 'Não foi possível marcar como feita.'); return; }
      loadData();
      toastWithUndo(`${a.label} marcada como feita.`, {
        description: data.rpe != null ? 'Com esforço informado, a carga fica mais confiável.' : 'Sem relógio, a carga tem confiança baixa. Se o relógio importar depois, vira uma só atividade.',
        onUndo: async () => {
          const pid = j.plannedId ?? a.planned?.id ?? null;
          if (pid) await fetch('/api/planned-activities', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'reject', plannedId: pid }) }).catch(() => {});
          if (j.realizedId && userId) await supabase.from('cardio_sessions').update({ deleted_at: new Date().toISOString(), deleted_by: userId }).eq('id', j.realizedId).eq('user_id', userId);
          toast('Desfeito. A atividade voltou a ficar pendente.');
          loadData();
        },
      });
      try { window.dispatchEvent(new CustomEvent('athlete-event', { detail: { type: 'PlannedActivityChanged' } })); } catch { /* */ }
    } finally { setActBusy(null); }
  }
  // C-06: soltar em outro dia da faixa → folha de escopo com a data já preenchida
  function dropOnStrip(a: LogicalActivity, newYmd: string) {
    if (!canMove(a)) return;
    setSheet({ kind: 'scope4', activity: a, action: 'reschedule', presetDate: newYmd });
  }
  const weekLoadFor = (d: Date) => (win?.weeks.find((w) => format(parseISO(w.weekStart), 'yyyy-MM-dd') === format(startOfWeek(d, { weekStartsOn: 1 }), 'yyyy-MM-dd'))?.load ?? null);
  // CD-7 (W4): no painel do dia, a lista unificada já traz o cardio realizado; a lista legada mostra só o que faltar
  const winRealizedIds = new Set((win?.activities ?? []).map((x) => x.realized?.id).filter(Boolean) as string[]);
  const legacyCardio = W4 ? selectedCardio.filter((c) => !winRealizedIds.has(String(c.id))) : selectedCardio;

  return (
    <div className="space-y-4 animate-in fade-in-0 duration-300">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        {W4 ? <PageHeader title="Calendário" subtitle="Planejado e feito, no mesmo lugar." className="min-w-0 flex-1" /> : (
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-zinc-100">Calendário</h1>
            <p className="text-sm text-zinc-400 mt-0.5">Planejado × realizado. Toque num dia para ver o detalhe.</p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Visualização" className="inline-flex rounded-lg border border-zinc-700 bg-zinc-900 p-0.5">
            {([...(W4 ? [['dia', 'Dia'] as const] : []), ['mes', 'Mês'] as const, ['semana', 'Semana'] as const]).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}
                className={cn('rounded-md px-3 text-sm font-semibold transition-colors', W4 ? 'min-h-[44px] min-w-[64px]' : 'min-h-[40px] min-w-[72px]', view === k ? 'bg-edn-primary text-edn-on-primary' : 'text-zinc-300 hover:text-zinc-100')}>{l}</button>
            ))}
          </div>
          {activePlan && (
            <Button variant={cfg ? 'outline' : 'default'} onClick={() => setShowScheduleDialog(true)} className="min-h-[44px] gap-1.5">
              <Sparkles className="h-4 w-4" aria-hidden="true" />{cfg ? 'Reprogramar' : 'Programar treinos'}
            </Button>
          )}
        </div>
      </div>

      {/* Interferência e ajuste do dia */}
      {interference.length > 0 && (
        <div role="note" className="flex gap-3 rounded-xl border border-edn-warning/30 bg-edn-warning/10 p-3">
          <AlertTriangle className="h-5 w-5 shrink-0 text-edn-warning" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-semibold text-zinc-100">Interferência detectada</p>
            {interference.map((w, i) => (
              <p key={i} className="text-xs text-zinc-300">{w.dateA && w.dateB ? <span className="font-semibold tabular-nums">{ddmm(w.dateA)} e {ddmm(w.dateB)}: </span> : null}{w.reason}</p>
            ))}
          </div>
        </div>
      )}
      {adaptedToday && (
        <div role="note" className="flex gap-3 rounded-xl border border-edn-danger/30 bg-edn-danger/10 p-3">
          <AlertTriangle className="h-5 w-5 shrink-0 text-edn-danger" aria-hidden="true" />
          <p className="text-sm text-zinc-200"><b>Hoje:</b> {adaptedToday.adapted}{recCat ? <span className="text-zinc-400"> · recuperação {RECOVERY_LABEL[recCat]}</span> : null}</p>
        </div>
      )}

      {noPlanSchedule && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-center">
          <CalendarDays className="mx-auto h-8 w-8 text-edn-primary" aria-hidden="true" />
          <p className="mt-2 font-semibold text-zinc-100">Nenhum plano programado</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-zinc-400">Programe os dias de treino para ver o planejado e o realizado. Treinos e corridas já feitos continuam aparecendo.</p>
          <div className="mt-3">
            {activePlan
              ? <Button onClick={() => setShowScheduleDialog(true)} className="min-h-[44px] gap-1.5"><Sparkles className="h-4 w-4" aria-hidden="true" />Programar treinos</Button>
              : <Link href="/app/treinos" className="inline-flex min-h-[44px] items-center rounded-lg bg-edn-primary px-4 text-sm font-bold text-edn-on-primary">Escolher um plano</Link>}
          </div>
        </div>
      )}

      {view === 'dia' && W4 ? (
        <DayView date={dayDate} onDateChange={goToDay} activities={dayActivities} pending={pending} weekLoad={weekLoadFor(dayDate)} tablesAvailable={win ? win.tablesAvailable : true} loading={loading && !win} busyKey={actBusy}
          onAction={onDayAction} onDrop={dropOnStrip} onRegister={() => setSheet({ kind: 'register' })} onSchedule={() => setSheet({ kind: 'schedule4' })} />
      ) : null}
      <div className={cn('grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]', view === 'dia' && W4 && 'hidden')}>
        {/* Coluna principal: mês ou semana */}
        <div className="min-w-0">
          {view === 'mes' || view === 'dia' ? (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2 border-b border-zinc-800">
                <button onClick={() => setCurrentMonth(subMonths(currentMonth, 1))} aria-label="Mês anterior" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-zinc-800 transition-colors"><ChevronLeft className="h-5 w-5 text-zinc-300" /></button>
                <h2 className="font-semibold text-zinc-100 first-letter:uppercase">{format(currentMonth, "MMMM 'de' yyyy", { locale: ptBR })}</h2>
                <button onClick={() => setCurrentMonth(addMonths(currentMonth, 1))} aria-label="Próximo mês" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-zinc-800 transition-colors"><ChevronRight className="h-5 w-5 text-zinc-300" /></button>
              </div>
              <div className="grid grid-cols-7 px-2 sm:px-3 pt-3 pb-1">
                {WEEKDAYS.map(d => <div key={d} className="text-center text-[11px] font-medium text-zinc-500 pb-1">{d}</div>)}
              </div>
              <div className="grid grid-cols-7 gap-1 px-2 sm:px-3 pb-3">
                {days.map(day => {
                  const inMonth = isSameMonth(day, currentMonth);
                  const isSelected = selectedDay && isSameDay(day, selectedDay);
                  const dateStr = format(day, 'yyyy-MM-dd');
                  const session = sessionDays.get(dateStr);
                  const cardio = cardioDays.get(dateStr);
                  const hasCardio = !!cardio?.length;
                  const planned = !session && !hasCardio && isScheduledDay(day, cfg) && day >= TODAY_START;
                  const plannedCardio = !session && !hasCardio && day >= TODAY_START ? plannedCardioForDay(day, cfg) : null;
                  const workoutLabel = getWorkoutLabel(day, cfg);
                  const isPast = day < TODAY_START;
                  return (
                    <button key={day.toISOString()} onClick={() => inMonth && loadDaySessions(day)} disabled={!inMonth}
                      aria-pressed={!!isSelected}
                      aria-label={format(day, "d 'de' MMMM", { locale: ptBR }) + (session ? ', treino feito' : '') + (hasCardio ? ', cardio feito' : '') + (planned ? ', treino planejado' : '') + (plannedCardio ? ', cardio planejado' : '') + (isToday(day) ? ', hoje' : '')}
                      className={cn('relative flex min-h-[48px] min-w-0 flex-col items-center rounded-lg p-1 text-sm font-medium transition-colors sm:min-h-[84px] sm:items-stretch sm:gap-0.5',
                        !inMonth && 'opacity-25 cursor-default', inMonth && 'hover:bg-zinc-800',
                        inMonth && 'sm:bg-zinc-950/40',
                        isToday(day) && 'ring-2 ring-edn-primary', isSelected && 'bg-zinc-800 sm:bg-zinc-800',
                        session ? 'text-zinc-100' : hasCardio ? 'text-edn-cardio' : planned ? 'text-edn-primary-soft' : inMonth && (isPast ? 'text-zinc-500' : 'text-zinc-400'))}>
                      <span className="tabular-nums sm:text-left sm:text-xs sm:pl-0.5">{format(day, 'd')}</span>
                      {/* celular: pontos */}
                      <span className="absolute bottom-1 flex items-center gap-0.5 sm:hidden" aria-hidden="true">
                        {session && <span className="h-1.5 w-1.5 rounded-full bg-edn-primary" />}
                        {hasCardio && (W4 ? (cardio ?? []).slice(0, 1).map((c, i) => <span key={'cd' + i} className="h-1.5 w-1.5 rounded-full" style={{ background: familyColor(familyOfRow({ type: c.type }).family) }} />) : <span className="h-1.5 w-1.5 rounded-full bg-edn-cardio" />)}
                        {planned && <span className="h-1.5 w-1.5 rounded-full border border-edn-primary" />}
                        {plannedCardio && <span className="h-1.5 w-1.5 rounded-full border border-edn-cardio" />}
                        {(actsByDay.get(dateStr) ?? []).filter((a) => a.kind !== 'realized').slice(0, 2).map((a) => <span key={a.key} className="h-1.5 w-1.5 rounded-full border border-dashed" style={{ borderColor: famColor(a) }} />)}
                      </span>
                      {/* tablet/desktop: eventos com nome */}
                      {inMonth && (
                        <span className="hidden min-w-0 space-y-0.5 sm:block" aria-hidden="true">
                          {session?.names.slice(0, 2).map((n, i) => <Ev key={'s' + i} kind="str">{shortLabel(n) || n}</Ev>)}
                          {cardio?.slice(0, 1).map((c, i) => W4
                            ? <span key={'c' + i} className="block truncate rounded-md px-1 py-px text-[10px] leading-tight font-medium" style={{ background: `${familyColor(familyOfRow({ type: c.type }).family)}26`, color: familyColor(familyOfRow({ type: c.type }).family) }}>✓ {c.km ? `${kmFmt(c.km)} km` : c.type}</span>
                            : <Ev key={'c' + i} kind="car">{c.km ? `${kmFmt(c.km)} km` : c.type}</Ev>)}
                          {planned && <Ev kind="plan">{resolveMuscle(workoutLabel, dayMuscleMap) ?? (shortLabel(workoutLabel) || 'Treino')}</Ev>}
                          {plannedCardio && <Ev kind="plancar">{plannedCardio.duration_min} min</Ev>}
                          {(actsByDay.get(dateStr) ?? []).filter((a) => a.kind !== 'realized').slice(0, 2).map((a) => (
                            <span key={a.key} className="block truncate rounded-md px-1 py-px text-[10px] leading-tight font-medium border border-dashed" style={{ borderColor: famColor(a), color: famColor(a) }}>{a.status === 'completed' || a.status === 'partially_completed' ? '✓ ' : a.status === 'awaiting_confirmation' ? '? ' : ''}{a.label}</span>
                          ))}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 border-t border-zinc-800 text-xs text-zinc-400">
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-edn-primary" />Musculação feita</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-edn-cardio" />{W4 ? 'Atividade feita (cor da família)' : 'Cardio feito'}</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border border-dashed border-edn-primary" />Musculação planejada</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border border-dashed border-edn-cardio" />Cardio planejado</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded ring-2 ring-edn-primary" />Hoje</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border border-dashed" style={{ borderColor: FAMILY_COLOR.combat }} />Atividade agendada (cor da família)</span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2 border-b border-zinc-800">
                <button onClick={() => moveWeek(-1)} aria-label="Semana anterior" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-zinc-800"><ChevronLeft className="h-5 w-5 text-zinc-300" /></button>
                <h2 className="font-semibold text-zinc-100">{format(weekRef, "d 'de' MMM", { locale: ptBR })} – {format(addDays(weekRef, 6), "d 'de' MMM", { locale: ptBR })}</h2>
                <button onClick={() => moveWeek(1)} aria-label="Próxima semana" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-zinc-800"><ChevronRight className="h-5 w-5 text-zinc-300" /></button>
              </div>
              {(() => { const wl = weekLoad(weekRef); return wl && wl.counted > 0 ? (
                <div className="px-3 pt-3 text-xs text-zinc-400">
                  <p className="font-semibold text-zinc-200">Carga esportiva da semana: {Math.round(wl.internalAu)} au{wl.acwr?.internal != null ? ` · ACWR interno ${Number(wl.acwr.internal).toFixed(2)}` : ''}</p>
                  <div className="mt-1 flex h-2 w-full overflow-hidden rounded-full bg-zinc-800" aria-hidden="true">
                    {Object.entries(wl.byFamily as Record<string, number>).map(([f, v]) => <span key={f} style={{ width: `${Math.max(2, (v / Math.max(1, wl.internalAu)) * 100)}%`, background: FAMILY_COLOR[f] ?? FAMILY_COLOR.other }} />)}
                  </div>
                  <p className="mt-1">{Object.entries(wl.byFamily as Record<string, number>).map(([f, v]) => `${f} ${Math.round(v)}`).join(' · ')} — só realizadas contam; planejadas nunca.</p>
                </div>
              ) : null; })()}
              <ol className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-7">
                {eachDayOfInterval({ start: weekRef, end: addDays(weekRef, 6) }).map((day) => {
                  const ds = format(day, 'yyyy-MM-dd');
                  const session = sessionDays.get(ds);
                  const cardio = cardioDays.get(ds) ?? [];
                  const future = day >= TODAY_START;
                  const eng = isSameDay(weekRef, curWeekStart) ? enginePlan?.find(e => e.weekday === jsToEdn(getDay(day))) : undefined;
                  const planned = !session && future && isScheduledDay(day, cfg);
                  const pCardio = !cardio.length && future ? plannedCardioForDay(day, cfg) : null;
                  const rest = !session && !cardio.length && !planned && !pCardio && !!cfg && future;
                  return (
                    <li key={ds} onDragOver={(e) => { if (dragKey) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); dropOnDay(day); }} className={cn(dragKey && 'rounded-lg ring-1 ring-dashed ring-zinc-600')}>
                      <button type="button" onClick={() => loadDaySessions(day)} aria-label={format(day, "EEEE, d 'de' MMMM", { locale: ptBR }) + (isToday(day) ? ', hoje' : '')}
                        className={cn('flex h-full min-h-[44px] w-full flex-row items-start gap-2 rounded-lg border p-2 text-left sm:flex-col', isToday(day) ? 'border-edn-primary' : 'border-zinc-800', selectedDay && isSameDay(day, selectedDay) && 'bg-zinc-800')}>
                        <b className={cn('w-16 shrink-0 text-sm sm:w-auto first-letter:uppercase', isToday(day) ? 'text-edn-primary' : 'text-zinc-400')}>{format(day, 'EEE d', { locale: ptBR }).replace('.', '')}</b>
                        <span className="min-w-0 flex-1 space-y-1 sm:w-full">
                          {session?.names.map((n, i) => <Ev key={'s' + i} kind="str" block>{n} ✓</Ev>)}
                          {cardio.map((c, i) => W4
                            ? <span key={'c' + i} className="block rounded-md px-2 py-1.5 text-[13px] leading-snug break-words font-medium" style={{ background: `${familyColor(familyOfRow({ type: c.type }).family)}26`, color: familyColor(familyOfRow({ type: c.type }).family) }}>{c.type}{c.km ? ` ${kmFmt(c.km)} km` : ''} ✓ feita</span>
                            : <Ev key={'c' + i} kind="car" block>{c.type}{c.km ? ` ${kmFmt(c.km)} km` : ''} ✓</Ev>)}
                          {planned && (eng?.adapted
                            ? <Ev kind="adapt" block>{eng.label.split(':').slice(1).join(':').trim()} · {eng.adapted}</Ev>
                            : <Ev kind="plan" block>{workoutName(day)}</Ev>)}
                          {pCardio && <Ev kind="plancar" block>{pCardio.type} · {pCardio.duration_min} min</Ev>}
                          {(actsByDay.get(ds) ?? []).filter((a) => a.kind !== 'realized').map((a) => (
                            <span key={a.key} draggable={canDrag(a)} onDragStart={(e) => { e.stopPropagation(); setDragKey(a.key); }} onDragEnd={() => setDragKey(null)} title={canDrag(a) ? 'Arraste para outro dia (só esta ocorrência)' : a.planned?.flexibility === 'fixed' ? 'Fixa: não se move' : undefined}
                              className={cn('block rounded-md px-2 py-1.5 text-[13px] leading-snug break-words font-medium border border-dashed', canDrag(a) && 'cursor-grab', dragKey === a.key && 'opacity-50')} style={{ borderColor: famColor(a), color: famColor(a) }}>
                              {a.planned?.recurrenceId ? <Repeat className="inline h-3 w-3 mr-1" aria-hidden="true" /> : null}{a.label}{a.durationMin ? ` · ${a.durationMin} min` : ''} · {STATUS_LABEL[a.status] ?? a.status}
                            </span>
                          ))}
                          {rest && !(actsByDay.get(ds) ?? []).length && <Ev kind="rest" block>Descanso</Ev>}
                          {!session && !cardio.length && !planned && !pCardio && !rest && !(actsByDay.get(ds) ?? []).length && <span className="block py-1.5 text-xs text-zinc-500">—</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </div>

        {/* Coluna lateral */}
        <div className="min-w-0 space-y-4">
          {selectedDay && (
            <section aria-label="Detalhe do dia" className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-zinc-100 first-letter:uppercase">{format(selectedDay, "EEEE, d 'de' MMMM", { locale: ptBR })}</h2>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" className={cn('gap-1 border-zinc-700 text-zinc-200', W4 ? 'min-h-[44px]' : 'min-h-[40px]')} onClick={() => setSheet({ kind: W4 ? 'register' : 'log' })}><Plus className="h-4 w-4" aria-hidden="true" />Registrar</Button>
                  <Button size="sm" className={cn('gap-1 bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong', W4 ? 'min-h-[44px]' : 'min-h-[40px]')} onClick={() => setSheet({ kind: W4 ? 'schedule4' : 'schedule' })}><CalendarPlus className="h-4 w-4" aria-hidden="true" />Agendar</Button>
                </div>
              </div>
              {win && !win.tablesAvailable && <p className="text-[11px] text-zinc-500">Agendar e repetir atividades ainda não estão disponíveis nesta versão. Registrar já funciona.</p>}
              {dayActs.length > 0 && (
                <ul className="space-y-2" aria-label="Atividades do dia (planejadas e multiesporte)">
                  {dayActs.map((a) => (
                    <li key={a.key} className="rounded-lg bg-zinc-950/40 p-2.5 space-y-1.5" style={{ borderLeft: `3px solid ${famColor(a)}` }}>
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-zinc-100">{a.planned?.recurrenceId ? <Repeat className="inline h-3.5 w-3.5 mr-1 text-zinc-400" aria-hidden="true" /> : null}{a.label}</p>
                          <p className="text-xs text-zinc-400">
                            {a.kind === 'realized' ? 'Realizada' : `${format(parseISO(a.startAt), 'HH:mm')} · ${STATUS_LABEL[a.status] ?? a.status}`}
                            {a.planned?.durationMin ? ` · previsto ${a.planned.durationMin} min` : ''}{a.realized?.durationMin != null ? ` · feito ${a.realized.durationMin} min` : a.kind === 'realized' && a.durationMin ? ` · ${a.durationMin} min` : ''}
                            {a.realized?.load ? ` · ${Math.round(a.realized.load.internal.value)} au (${a.realized.load.internal.confidence})` : ''}
                            {a.planned?.priority ? ` · ${a.planned.priority}` : ''}
                          </p>
                        </div>
                        {(a.status === 'completed' || a.status === 'partially_completed') && <CheckCircle2 className="h-4 w-4 shrink-0 text-edn-success" aria-label="feita" />}
                        {a.status === 'awaiting_confirmation' && <HelpCircle className="h-4 w-4 shrink-0 text-amber-300" aria-label="a confirmar" />}
                      </div>
                      {(a.kind === 'planned' || a.kind === 'virtual') && a.status !== 'cancelled' && (
                        <div className="flex flex-wrap gap-1.5">
                          {a.suggestion && <button type="button" onClick={() => actOn(a, 'reconcile')} className="min-h-[36px] rounded-md border border-amber-400/40 px-2.5 text-[12px] font-semibold text-amber-300">É a mesma? ({Math.round(a.suggestion.score * 100)} %)</button>}
                          {!a.realized && !a.suggestion && (a.status === 'planned' || a.status === 'not_completed') && <button type="button" disabled={actBusy === a.key} onClick={() => actOn(a, 'complete')} className="min-h-[36px] rounded-md border border-zinc-700 px-2.5 text-[12px] font-semibold text-zinc-200">{actBusy === a.key ? '…' : 'Marcar como feita'}</button>}
                          {!a.realized && a.status === 'planned' && <button type="button" onClick={() => actOn(a, 'reschedule')} className="min-h-[36px] rounded-md border border-zinc-700 px-2.5 text-[12px] text-zinc-300">Reagendar</button>}
                          {!a.realized && a.status === 'planned' && <button type="button" onClick={() => actOn(a, 'cancel')} className="min-h-[36px] rounded-md border border-zinc-700 px-2.5 text-[12px] text-zinc-400">Cancelar</button>}
                          {a.planned?.flexibility === 'fixed' && <span className="self-center text-[11px] text-zinc-500">fixa — o planejador não move</span>}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <ul className="space-y-2">
                {selectedSessions.map((s: Record<string, unknown>) => (
                  <li key={s.id as string} className="flex items-center gap-3 rounded-lg bg-zinc-950/40 p-2.5">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-edn-primary/15"><Dumbbell className="h-4 w-4 text-edn-primary" aria-hidden="true" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-zinc-100">{(s.workout_day as { name: string } | null)?.name ?? 'Treino livre'}</p>
                      <p className="text-xs text-zinc-400">{s.finished_at ? 'Realizado' : 'Não finalizado'}{s.total_volume_kg != null ? ` · ${formatVolume(s.total_volume_kg as number)} de volume` : ''}</p>
                    </div>
                    {!!s.finished_at && <CheckCircle2 className="h-4 w-4 shrink-0 text-edn-success" aria-label="feito" />}
                  </li>
                ))}
                {legacyCardio.map((c: Record<string, unknown>) => {
                  const km = c.distance_km != null ? Number(c.distance_km) : null;
                  const kcal = c.calories_burned != null ? Math.round(Number(c.calories_burned)) : null;
                  return (
                    <li key={c.id as string} className="flex items-center gap-3 rounded-lg bg-zinc-950/40 p-2.5">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-edn-cardio/15"><Flame className="h-4 w-4 text-edn-cardio" aria-hidden="true" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-zinc-100">{(c.type as string) ?? 'Cardio'}{km != null && km > 0 ? ` ${km.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km` : ''}</p>
                        <p className="text-xs text-zinc-400">Realizado{kcal != null ? ` · ${kcal} kcal` : ''}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {selectedSessions.length === 0 && (
                isScheduledDay(selectedDay, cfg) && selectedDay >= TODAY_START ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm text-edn-primary-soft"><CalendarDays className="h-4 w-4" aria-hidden="true" /><span>Treino planejado: <strong>{resolveMuscle(getWorkoutLabel(selectedDay, cfg), dayMuscleMap) ?? getWorkoutLabel(selectedDay, cfg)}</strong></span></div>
                    {cfg?.cardio && (
                      <div className="rounded-lg border border-edn-cardio/25 bg-edn-cardio/5 p-3 text-xs space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold text-edn-cardio"><Flame className="h-3.5 w-3.5" aria-hidden="true" />Cardio recomendado</div>
                        <p className="text-zinc-300">{cfg.cardio.training_days.type} · {cfg.cardio.training_days.duration_min} min · {cfg.cardio.training_days.intensity}</p>
                        <p className="text-zinc-400">{cfg.cardio.training_days.when} — {cfg.cardio.training_days.notes}</p>
                      </div>
                    )}
                    {cfg?.nutrition && (
                      <div className="rounded-lg border border-teal-500/25 bg-teal-500/5 p-3 text-xs space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold text-teal-400"><Utensils className="h-3.5 w-3.5" aria-hidden="true" />Nutrição — dia de treino</div>
                        <p className="text-zinc-300"><span className="text-zinc-400">Pré:</span> {cfg.nutrition.pre_workout}</p>
                        <p className="text-zinc-300"><span className="text-zinc-400">Pós:</span> {cfg.nutrition.post_workout}</p>
                      </div>
                    )}
                  </div>
                ) : !isScheduledDay(selectedDay, cfg) && cfg && selectedDay >= TODAY_START ? (
                  <div className="space-y-2">
                    <p className="text-sm text-zinc-400">Dia de descanso.</p>
                    {cfg.cardio && (
                      <div className="rounded-lg border border-edn-cardio/25 bg-edn-cardio/5 p-3 text-xs space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold text-edn-cardio"><Flame className="h-3.5 w-3.5" aria-hidden="true" />Cardio (descanso)</div>
                        <p className="text-zinc-300">{cfg.cardio.rest_days.type} · {cfg.cardio.rest_days.duration_min} min · {cfg.cardio.rest_days.intensity}</p>
                        <p className="text-zinc-400">{cfg.cardio.rest_days.notes}</p>
                      </div>
                    )}
                    {cfg.nutrition && (
                      <div className="rounded-lg border border-teal-500/25 bg-teal-500/5 p-3 text-xs">
                        <div className="mb-1 flex items-center gap-1.5 font-semibold text-teal-400"><Utensils className="h-3.5 w-3.5" aria-hidden="true" />Nutrição — dia de descanso</div>
                        <p className="text-zinc-300">{cfg.nutrition.rest_day_strategy}</p>
                      </div>
                    )}
                  </div>
                ) : selectedCardio.length === 0 ? (
                  <p className="text-sm text-zinc-400">Nenhum treino neste dia.</p>
                ) : null
              )}
            </section>
          )}

          <section aria-label="Resumo do mês" className="grid grid-cols-3 divide-x divide-zinc-800 rounded-xl border border-zinc-800 bg-zinc-900 py-3">
            <div className="px-3"><p className="text-2xl font-bold tabular-nums text-zinc-100">{stats.total}</p><p className="text-xs text-zinc-400 mt-0.5">Treinos no mês</p></div>
            <div className="px-3"><p className="text-2xl font-bold tabular-nums text-zinc-100">{stats.volume > 0 ? formatVolume(stats.volume) : '—'}</p><p className="text-xs text-zinc-400 mt-0.5">Volume</p></div>
            <div className="px-3"><p className="text-2xl font-bold tabular-nums text-zinc-100">{stats.pct}%</p><p className="text-xs text-zinc-400 mt-0.5">{stats.pctLabel}</p></div>
          </section>

          {timeline && timeline.events.length > 0 && (
            <section aria-label="Linha do tempo do atleta" className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <h2 className="font-semibold text-zinc-100">Linha do tempo do atleta</h2>
                <span className="ml-auto rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400">45 dias</span>
              </div>
              <ul className="max-h-80 space-y-1 overflow-y-auto pr-1">
                {[...timeline.events].reverse().slice(0, 40).map((e, i) => (
                  <li key={i} className="flex min-h-[32px] items-center gap-2 text-[13px]">
                    <span className="shrink-0 text-base leading-none" aria-hidden="true">{e.icon}</span>
                    <span className="min-w-0 flex-1 truncate text-zinc-200">{e.label}</span>
                    <span className="shrink-0 text-[11px] tabular-nums text-zinc-500">{ddmm(e.date)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {cfg && (cfg.cardio || cfg.nutrition) && (
            <details className="group rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden">
              <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-zinc-200">
                <Sparkles className="h-4 w-4 text-edn-primary" aria-hidden="true" />Cardio e nutrição da programação
                <ChevronRight className="ml-auto h-4 w-4 text-zinc-500 transition-transform group-open:rotate-90" aria-hidden="true" />
              </summary>
              {cfg.reasoning && <p className="px-4 pb-2 text-xs text-zinc-400">{cfg.reasoning}</p>}
              <div className="flex border-y border-zinc-800" role="tablist">
                {[{ key: 'cardio', label: 'Cardio', icon: <Flame className="h-3.5 w-3.5" aria-hidden="true" /> }, { key: 'nutrition', label: 'Nutrição', icon: <Utensils className="h-3.5 w-3.5" aria-hidden="true" /> }].map(tab => (
                  <button key={tab.key} type="button" role="tab" aria-selected={planTab === tab.key} onClick={() => setPlanTab(tab.key as 'cardio' | 'nutrition')}
                    className={cn('flex min-h-[44px] flex-1 items-center justify-center gap-1.5 text-xs font-medium transition-colors', planTab === tab.key ? 'text-edn-primary border-b-2 border-edn-primary' : 'text-zinc-400 hover:text-zinc-200')}>
                    {tab.icon}{tab.label}
                  </button>
                ))}
              </div>
              <div className="p-4">
                {planTab === 'cardio' && cfg.cardio && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-zinc-800 bg-zinc-800/50 p-3 space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-edn-cardio">Dias de treino</p>
                        <p className="text-xs font-medium text-zinc-200">{cfg.cardio.training_days.type}</p>
                        <p className="text-xs text-zinc-400">{cfg.cardio.training_days.duration_min} min · {cfg.cardio.training_days.intensity}</p>
                        <p className="text-xs text-zinc-400">{cfg.cardio.training_days.when}</p>
                        {cfg.cardio.training_days.notes && <p className="text-[11px] italic text-zinc-500">{cfg.cardio.training_days.notes}</p>}
                      </div>
                      <div className="rounded-lg border border-zinc-800 bg-zinc-800/50 p-3 space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-edn-primary">Dias de descanso</p>
                        <p className="text-xs font-medium text-zinc-200">{cfg.cardio.rest_days.type}</p>
                        <p className="text-xs text-zinc-400">{cfg.cardio.rest_days.duration_min} min · {cfg.cardio.rest_days.intensity}</p>
                        {cfg.cardio.rest_days.notes && <p className="text-[11px] italic text-zinc-500">{cfg.cardio.rest_days.notes}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-zinc-400"><Dumbbell className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span>{cfg.cardio.general_notes}</span></div>
                  </div>
                )}
                {planTab === 'nutrition' && cfg.nutrition && (
                  <div className="space-y-4">
                    <div className="rounded-lg border border-zinc-800 bg-zinc-800/50 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-teal-400">{cfg.nutrition.strategy}</p>
                        <p className="text-[11px] text-zinc-400">{cfg.nutrition.daily_calories}</p>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        {[{ label: 'Proteína', value: `${String(cfg.nutrition.protein_g_per_kg).replace('.', ',')} g/kg` }, { label: 'Carboidratos', value: `${cfg.nutrition.carbs_pct}%` }, { label: 'Gordura', value: `${cfg.nutrition.fat_pct}%` }].map(m => (
                          <div key={m.label} className="rounded border border-zinc-700 py-2"><p className="text-sm font-bold text-zinc-100">{m.value}</p><p className="text-[10px] text-zinc-400">{m.label}</p></div>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      {[{ label: 'Pré-treino', value: cfg.nutrition.pre_workout }, { label: 'Pós-treino', value: cfg.nutrition.post_workout }, { label: 'Dia de descanso', value: cfg.nutrition.rest_day_strategy }].map(item => (
                        <div key={item.label} className="text-xs"><span className="font-semibold text-teal-400">{item.label}: </span><span className="text-zinc-300">{item.value}</span></div>
                      ))}
                    </div>
                    {cfg.nutrition.key_tips?.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">Dicas</p>
                        {cfg.nutrition.key_tips.map((tip, i) => (
                          <div key={i} className="flex gap-2 text-xs text-zinc-300"><span className="shrink-0 text-teal-400">•</span><span>{tip}</span></div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </details>
          )}
        </div>
      </div>

      {sheet?.kind === 'log' && userId && <LogActivitySheet supabase={supabase} userId={userId} defaultDate={selectedDay ?? new Date()} onClose={() => setSheet(null)} onSaved={() => { loadData(); if (selectedDay) loadDaySessions(selectedDay); }} />}
      {sheet?.kind === 'schedule' && <ScheduleActivitySheet supabase={supabase} userId={userId} defaultDate={selectedDay ?? new Date()} onClose={() => setSheet(null)} onSaved={() => loadData()} />}
      {sheet?.kind === 'scope' && <EditScopeSheet activity={sheet.activity} action={sheet.action} onClose={() => setSheet(null)} onDone={() => loadData()} />}
      {sheet?.kind === 'reconcile' && <ReconcileSheet activity={sheet.activity} onClose={() => setSheet(null)} onDone={() => { loadData(); if (selectedDay) loadDaySessions(selectedDay); }} />}

      {/* Onda 4 */}
      {W4 && <ActivitySheet open={sheet?.kind === 'register'} onOpenChange={(o) => { if (!o) setSheet(null); }} initialDate={view === 'dia' ? dayDate : selectedDay ?? new Date()} onSaved={() => { loadData(); if (selectedDay) loadDaySessions(selectedDay); }} />}
      {W4 && <ScheduleSheet open={sheet?.kind === 'schedule4'} onOpenChange={(o) => { if (!o) setSheet(null); }} initialDate={view === 'dia' ? dayDate : selectedDay ?? new Date()} onSaved={() => loadData()} />}
      {W4 && <OccurrenceEditSheet open={sheet?.kind === 'edit'} activity={sheet?.kind === 'edit' ? sheet.activity : null} onOpenChange={(o) => { if (!o) setSheet(null); }} onDone={() => loadData()} />}
      {W4 && <SeriesEditSheet open={sheet?.kind === 'series'} activity={sheet?.kind === 'series' ? sheet.activity : null} onOpenChange={(o) => { if (!o) setSheet(null); }} onDone={() => loadData()} />}
      {W4 && <ScopeSheet open={sheet?.kind === 'scope4'} activity={sheet?.kind === 'scope4' ? sheet.activity : null} action={sheet?.kind === 'scope4' ? sheet.action : 'cancel'} presetDate={sheet?.kind === 'scope4' ? sheet.presetDate ?? null : null} onOpenChange={(o) => { if (!o) setSheet(null); }} onDone={() => loadData()} />}
      {W4 && <HowWasItSheet open={sheet?.kind === 'howwas'} activity={sheet?.kind === 'howwas' ? sheet.activity : null} onOpenChange={(o) => { if (!o) setSheet(null); }} onConfirm={(d) => { if (sheet?.kind === 'howwas') return completeWithUndo(sheet.activity, d); }} />}
      {W4 && <ReconcileSheet4 open={sheet?.kind === 'reconcile4'} activity={sheet?.kind === 'reconcile4' ? sheet.activity : null} onOpenChange={(o) => { if (!o) setSheet(null); }} onDone={() => { loadData(); if (selectedDay) loadDaySessions(selectedDay); }} />}

      {showScheduleDialog && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Programar treinos">
          <div className="w-full max-w-sm space-y-5 rounded-t-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl sm:rounded-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold text-zinc-100">Programar treinos</h3>
                <p className="mt-0.5 text-xs text-zinc-400">{activePlan?.name} · {activePlan?.days_per_week}x/semana</p>
              </div>
              <button onClick={() => setShowScheduleDialog(false)} aria-label="Fechar" className="grid h-11 w-11 place-items-center rounded-lg text-zinc-400 hover:text-zinc-200"><X className="h-5 w-5" /></button>
            </div>

            <div className="space-y-2">
              <label htmlFor="sched-start" className="text-xs font-medium text-zinc-400">Dia de início</label>
              <input id="sched-start" type="date" value={scheduleStartDate} onChange={e => setScheduleStartDate(e.target.value)}
                className="h-11 w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-edn-primary" />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-800/50 px-3 py-3">
              <div>
                <p className="text-sm text-zinc-200">Treinar nos fins de semana</p>
                <p className="text-[11px] text-zinc-400">Se desligado, não marca sábado/domingo</p>
              </div>
              <button type="button" onClick={() => setAllowWeekends(v => !v)} role="switch" aria-checked={allowWeekends} aria-label="Permitir treinos no fim de semana"
                className="grid h-11 w-14 shrink-0 place-items-center">
                <span className={cn('relative inline-flex h-6 w-11 items-center rounded-full transition-colors', allowWeekends ? 'bg-edn-primary' : 'bg-zinc-700')}>
                  <span className={cn('inline-block h-4 w-4 transform rounded-full bg-zinc-50 shadow transition-transform', allowWeekends ? 'translate-x-6' : 'translate-x-1')} />
                </span>
              </button>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-800/50 p-3 space-y-1">
              <div className="flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-edn-primary" aria-hidden="true" /><p className="text-xs font-medium text-zinc-300">A programação inclui</p></div>
              <ul className="list-disc space-y-0.5 pl-5 text-[11px] text-zinc-400">
                <li>Distribuição dos treinos respeitando o tempo de recuperação</li>
                <li>Cardio recomendado para cada tipo de dia</li>
                <li>Estratégia nutricional com macros e horários</li>
              </ul>
            </div>

            {cfg && (
              <p className="rounded-lg border border-zinc-800 bg-zinc-800/30 px-3 py-2 text-[11px] text-zinc-400">Atual: {(cfg.pattern ?? []).map(d => WEEKDAYS[d - 1]).join(', ')}</p>
            )}

            <div className="flex gap-3">
              <Button variant="outline" className="min-h-[44px] flex-1" onClick={() => setShowScheduleDialog(false)}>Cancelar</Button>
              <Button className="min-h-[44px] flex-1 gap-1.5" disabled={isScheduling} onClick={async () => { await handleSchedule(); setShowScheduleDialog(false); }}>
                {isScheduling ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Calculando…</> : <><Sparkles className="h-4 w-4" aria-hidden="true" />Programar</>}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
