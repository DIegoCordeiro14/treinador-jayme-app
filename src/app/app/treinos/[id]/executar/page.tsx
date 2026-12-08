'use client';

import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import { useConfirm } from '@/components/ui/confirm-dialog';
import Link from 'next/link';
import { newId, insertOrQueue, flushQueue, listPending, subscribe as subscribeQueue } from '@/lib/offline-queue';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { suggestProgression } from '@/lib/edn/progression-engine';
import { evaluateAdditionalSet, type AddSetType } from '@/lib/edn/additional-set-engine';
import { landmarksFor } from '@/lib/edn/muscle-volume-intelligence';
import {
  ChevronLeft, ChevronRight, CheckCircle2, Circle, Bot, TrendingUp,
  Loader2, Trophy, Clock, ArrowLeft, Play,
  Pause, Square, PlayCircle, Info, Activity, Heart, Flame, Repeat, Layers, Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { MUSCLE_LABELS_PT } from '@/lib/ui/muscle-labels';
import { ExerciseDemo } from '@/components/exercise-motion/exercise-demo';
import { useExerciseMediaMap } from '@/components/exercise-motion/use-exercise-media';
import { ReadinessCheckin } from '@/components/workout/readiness-checkin';
import type { WorkoutExerciseWithExercise } from '@/types';
import { RestTimer } from '@/components/workout/rest-timer';
import { fetchWorkoutMetrics, fetchLiveHr, fetchHrSamples, type WorkoutMetrics } from '@/lib/wearables/workout-metrics';
import { mapSetPhysiology } from '@/lib/wearables/strength-physiology';
import { queueWearableEnrichment } from '@/lib/wearables/enrichment-queue';
import {
  prescribeSessionRest, pendingRestFrom, closeRestOutcome, isEffectiveSetType, REST_RULE_VERSION,
  type PendingRest, type RestOutcomeRow,
} from '@/lib/edn/session-rest-integration';
import { loadRestObservationsFor, toRestHistoryDbRow } from '@/lib/edn/rest-history-repo';
import { summarizeWorkout } from '@/lib/ui/workout-summary';
import { checkAndSavePR } from '@/lib/edn/pr-engine';
import type { RestObservation } from '@/lib/edn/rest-response-profile';
import { autoSetTypes, defaultSets, plannedRirFor, type UiSetType, type SetPlanContext, type Experience } from '@/lib/edn/set-types';
import { uxWave } from '@/lib/ux-flags';
import { ExecSwapSheet, type SwapCandidate } from '@/components/workout/exec-swap-sheet';
import { SET_TYPE_NATURAL, SET_TYPE_SHORT, TECHNIQUE_NATURAL, naturalStrategy, naturalize, rirPhrase, adaptiveSentence, readinessPhrase } from '@/components/workout/exec-vocabulary';
import { applySessionTrashFilter } from '@/lib/workouts/session-trash';

// TR-17: o vocabulário de tipo de série é um só, em set-types.ts (antes a tela
// tinha o seu, os motores tinham outros dois e a auditoria lia este por regex).
type SetType = UiSetType;
// plannedRir = RIR prescrito ao montar a série; rir = RIR informado ao concluir (Bloco 13/49).
// restPrescribedSec/restActualSec = descanso APÓS esta série (Blocos 16/49).
interface SetEntry { weight: string; reps: string; rir: string; plannedRir?: string; technique?: string; completed: boolean; setType: SetType; source?: string; addedDuringSession?: boolean; additionReason?: string; completedAt?: number; startedAt?: number; restPrescribedSec?: number; restActualSec?: number; restReasons?: string[]; }

const SET_TYPE_CONFIG: Record<SetType, { label: string; color: string; bg: string }> = {
  aquecimento: { label: 'Aquecimento', color: 'text-sky-400',    bg: 'bg-sky-400/15 border-sky-400/30' },
  feeder:      { label: 'Feeder',      color: 'text-yellow-400', bg: 'bg-yellow-400/15 border-yellow-400/30' },
  top:         { label: 'Top Set',     color: 'text-orange-400', bg: 'bg-orange-400/15 border-orange-400/30' },
  working:     { label: 'Working',     color: 'text-zinc-300',   bg: 'bg-zinc-700/50 border-zinc-600/30' },
  backoff:     { label: 'Back-off',    color: 'text-emerald-400',bg: 'bg-emerald-400/15 border-emerald-400/30' },
  corrective:  { label: 'Corretiva',   color: 'text-purple-400', bg: 'bg-purple-400/15 border-purple-400/30' },
};
const SET_TYPE_CYCLE: SetType[] = ['aquecimento', 'feeder', 'top', 'working', 'backoff', 'corrective'];
/** Onda 3 · T-08: rótulo do tipo de série no vocabulário natural (glossário 12 §7) quando a onda está ligada. */
function setLabel(t: SetType, natural: boolean, short = false): string {
  if (!natural) return SET_TYPE_CONFIG[t].label;
  return short ? SET_TYPE_SHORT[t] : SET_TYPE_NATURAL[t];
}

interface ExState {
  sets: SetEntry[];
  tip: string | null; tipLoading: boolean;
  feedback: string | null; feedbackLoading: boolean;
}

// V6.5 — Pilar 5: análise pré-treino do Coach EDN
type PreCheckAdjustment = 'progress' | 'maintain' | 'reduce_10' | 'reduce_25' | 'rest';
interface AdaptiveSession {
  intensity: 'push' | 'normal' | 'reduce' | 'deload' | 'rest';
  workingVolumePct: number;
  targetRirMin: number;
  allowPr: boolean;
  loadDeltaPct: number;
  drivers: string[];
  explanation: string;
}
interface PreCheck {
  adjustment: PreCheckAdjustment;
  message: string;
  recovery: { score: number; category: string };
  session?: AdaptiveSession;
}

const PRECHECK_STYLE: Record<PreCheckAdjustment, { title: string; border: string; bg: string; text: string }> = {
  progress:  { title: 'Dia de progressão',         border: 'border-emerald-600/30', bg: 'bg-emerald-600/5', text: 'text-emerald-300' },
  maintain:  { title: 'Treino conforme o plano',   border: 'border-blue-600/30',    bg: 'bg-blue-600/5',    text: 'text-blue-300' },
  reduce_10: { title: 'Hoje sem intensificação',   border: 'border-yellow-600/30',  bg: 'bg-yellow-600/5',  text: 'text-yellow-300' },
  reduce_25: { title: 'Volume reduzido em ~25%',   border: 'border-edn-warning/30',  bg: 'bg-edn-warning/5',  text: 'text-edn-warning' },
  rest:      { title: 'Descanso recomendado',      border: 'border-red-600/30',     bg: 'bg-red-600/5',     text: 'text-red-300' },
};

// Data LOCAL do aparelho (YYYY-MM-DD) — janelas de deload são por dia local, não UTC.
function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtTime(s: number) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function Md({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <span>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**')
          ? <strong key={i} className="font-semibold text-zinc-100">{p.slice(2, -2)}</strong>
          : <span key={i}>{p}</span>
      )}
    </span>
  );
}


// QW-18: rótulos com acento vêm da fonte única em src/lib/ui/muscle-labels.ts
const MUSCLE_PT = MUSCLE_LABELS_PT;
/** QW-09: chave da sugestão guardada pelo banner de progressão (por exercício). */
const progressionHintKey = (exerciseId: string) => `edn_progression_hint_${exerciseId}`;
function readProgressionHint(exerciseId: string): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(progressionHintKey(exerciseId));
    if (!raw) return null;
    const v = JSON.parse(raw) as { kg?: number };
    return typeof v.kg === 'number' && Number.isFinite(v.kg) && v.kg > 0 ? v.kg : null;
  } catch { return null; }
}
const RIR_OPTS = ['0', '1', '2', '3', '4'];
// RS-03: "não sei" é uma resposta legítima e DIFERENTE de não ter tocado no
// campo. Sem ela, quem não sabe estimar o RIR ou chuta um número (e o motor
// aprende errado) ou deixa em branco (e o motor não sabe se foi esquecimento).
const RIR_UNKNOWN = 'ns';
/** RIR RELATADO como número (vazio e "não sei" não são número). */
const reportedRir = (v: string | null | undefined): number | null => {
  if (v == null || v === '' || v === RIR_UNKNOWN) return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
};
/** true = confirmou; false = marcou "não sei"; null = não tocou no campo. */
const rirConfirmedOf = (v: string | null | undefined): boolean | null => {
  if (v === RIR_UNKNOWN) return false;
  if (v == null || v === '') return null;
  return Number.isFinite(parseInt(v, 10)) ? true : null;
};

export default function ExecutarPage() {
  const supabase = useMemo(() => createClient(), []);
  const confirm = useConfirm();
  const wave3 = uxWave(3);
  // Onda 3 · T-10: troca de exercício durante a execução ("só hoje" fica só na sessão).
  const [swapOpen, setSwapOpen] = useState(false);
  const [substitutes, setSubstitutes] = useState<Record<number, SwapCandidate>>({});
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const id = params.id as string;
  const dayId = searchParams.get('day') ?? '';

  const [exercises, setExercises] = useState<WorkoutExerciseWithExercise[]>([]);
  const [restTimer, setRestTimer] = useState<{ duration: number; reasons: string[]; exIdx: number; setIdx: number; next: string | null } | null>(null);
  // Fase 24 · uma consulta de mídia aprovada por tela; flag desligada = sem rede.
  const motionIds = useMemo(() => exercises.map(e => e.exercise_id), [exercises]);
  const motionMedia = useExerciseMediaMap(motionIds);
  // Descanso adaptativo (V9 — Blocos 14/15/16): histórico do atleta + par descanso→próxima série
  const [restObservations, setRestObservations] = useState<RestObservation[]>([]);
  const pendingRestRef = useRef<PendingRest | null>(null);
  const restOutcomesRef = useRef<RestOutcomeRow[]>([]);
  const [dayName, setDayName] = useState('');
  const [loading, setLoading] = useState(true);
  const [exStates, setExStates] = useState<ExState[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [prescriptions, setPrescriptions] = useState<Record<string, any>>({});
  const [showAddSet, setShowAddSet] = useState(false);
  // QW-15: o desconforto fica só em estado local enquanto o usuário escolhe;
  // é gravado UMA vez, junto com a sessão (com o session_id real), em saveSession.
  const [discomfort, setDiscomfort] = useState<{ severity: string; region: string }>({ severity: 'none', region: '' });
  function logDiscomfort(severity: string, region: string) {
    setDiscomfort({ severity, region });
  }
  const [planDirty, setPlanDirty] = useState<Set<number>>(new Set());
  const markStructureChanged = (exIdx: number) => setPlanDirty(prev => { const n = new Set(prev); n.add(exIdx); return n; });
  const [savingPlan, setSavingPlan] = useState(false);
  async function saveSetConfig(exIdx: number) {
    const ex = exercises[exIdx]; const st0 = exStates[exIdx];
    if (!ex || !st0) return;
    setSavingPlan(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSavingPlan(false); return; }
    const map: Record<string, string> = { aquecimento: 'aquecimento', feeder: 'feeder', top: 'top', working: 'working', backoff: 'backoff', corrective: 'corrective' };
    const rows = st0.sets.map((se, i) => ({ user_id: user.id, workout_exercise_id: ex.id, position: i + 1, set_type: map[se.setType] ?? 'working', reps_min: ex.reps_min ?? null, reps_max: ex.reps_max ?? null, target_rir: se.rir !== '' ? parseInt(se.rir) : null, is_active: true, updated_at: new Date().toISOString() }));
    try {
      // substitui a configuração do exercício
      await supabase.from('workout_exercise_sets').delete().eq('workout_exercise_id', ex.id).eq('user_id', user.id);
      const { error } = await supabase.from('workout_exercise_sets').insert(rows);
      if (error) { toast.error('Erro ao salvar no plano'); setSavingPlan(false); return; }
      // atualiza a contagem de séries do exercício + versiona
      await supabase.from('workout_exercises').update({ sets: st0.sets.length }).eq('id', ex.id);
      try {
        await supabase.from('workout_plan_versions').insert({ user_id: user.id, plan_id: id || null, version: Date.now(), snapshot: { workout_exercise_id: ex.id, sets: rows.map(r => ({ position: r.position, set_type: r.set_type })) }, reason: 'Estrutura de séries alterada na execução' });
      } catch { /* ok */ }
      setPlanDirty(prev => { const n = new Set(prev); n.delete(exIdx); return n; });
      toast.success('Estrutura salva no plano — valerá nas próximas sessões.');
    } catch { toast.error('Erro ao salvar no plano'); }
    setSavingPlan(false);
  }
  // Séries de treinos já encerrados que ainda não subiram (fila offline). As séries desta sessão só
  // viram linhas de `session_sets` em "Salvar treino", então o aviso é da fila real, não por série.
  const [queuedSets, setQueuedSets] = useState(0);
  useEffect(() => {
    const count = () => setQueuedSets(listPending('session_sets').reduce((n, t) => n + t.inserts.filter((i) => i.table === 'session_sets').reduce((m, i) => m + i.rows.length, 0), 0));
    count();
    return subscribeQueue(count);
  }, []);
  // TR-26: o ajuste do dia era SÓ TEXTO. O atleta lia "Working −20%, RIR ≥ 3" e
  // a tela mantinha todas as séries e o mesmo RIR prescrito. Agora o ajuste se
  // aplica às linhas da sessão — com um toque, nunca automaticamente.
  const [adjustApplied, setAdjustApplied] = useState(false);
  function applyAdaptiveSession() {
    const sess = preCheck?.session;
    if (!sess || adjustApplied) return;
    let removed = 0;
    setExStates(prev => prev.map(st => {
      const effective = st.sets.filter(x => isEffectiveSetType(x.setType));
      const keep = Math.max(1, Math.round(effective.length * (sess.workingVolumePct / 100)));
      const toDrop = Math.max(0, effective.length - keep);
      // corta as ÚLTIMAS séries efetivas não concluídas (preserva o top set)
      const dropIds = new Set<number>();
      for (let i = st.sets.length - 1; i >= 0 && dropIds.size < toDrop; i--) {
        const x = st.sets[i];
        if (!x.completed && isEffectiveSetType(x.setType) && x.setType !== 'top') dropIds.add(i);
      }
      removed += dropIds.size;
      const sets = st.sets
        .filter((_, i) => !dropIds.has(i))
        .map(x => {
          if (x.completed || !isEffectiveSetType(x.setType)) return x;
          const planned = Math.max(Number(x.plannedRir || '2'), sess.targetRirMin);
          return { ...x, plannedRir: String(planned) };
        });
      return { ...st, sets };
    }));
    setAdjustApplied(true);
    toast.success(`Ajuste do dia aplicado: ${removed} série(s) a menos e RIR alvo ≥ ${sess.targetRirMin}.`);
  }

  function addDynamicSet(type: AddSetType) {
    setShowAddSet(false);
    const ex = exercises[currentIdx]; const st0 = exStates[currentIdx];
    if (!ex || !st0) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const presc = (prescriptions as any)[ex.id];
    const topKg = presc?.topSet?.weightKg ?? ((parseFloat(st0.sets.find(x => x.setType === 'top')?.weight || '') || 0) || 50);
    const completed = st0.sets.filter(x => x.completed).map(x => ({ kind: x.setType, weightKg: parseFloat(x.weight) || 0, reps: parseInt(x.reps) || 0, rir: x.rir !== '' ? parseInt(x.rir) : null }));
    // TR-25: o motor recebia como "volume semanal do músculo" as séries daquele
    // EXERCÍCIO na sessão (3 ou 4), MRV fixo 22 e recuperação fixa 70 — com isso
    // o aviso de teto produtivo nunca disparava. Agora: volume efetivo real da
    // semana no músculo, MRV do músculo pelo nível e a recuperação do dia.
    const muscle = ex.exercise?.muscle_group ?? '';
    const naSessao = exercises.reduce((acc, e, idx) => {
      if ((e.exercise?.muscle_group ?? '') !== muscle) return acc;
      return acc + (exStates[idx]?.sets.filter(x => x.completed && isEffectiveSetType(x.setType)).length ?? 0);
    }, 0);
    const semanal = (weeklyMuscleSets[muscle] ?? 0) + naSessao;
    const lm = landmarksFor(muscle, level ?? 'intermediate');
    const dec = evaluateAdditionalSet({
      requestedSetType: type, topSetKg: topKg, completedSets: completed,
      muscleWeeklySets: semanal, estimatedMrv: lm.mrv, recoveryScore: preCheck?.recovery?.score ?? 70,
      repsMin: ex.reps_min ?? 8, repsMax: ex.reps_max ?? 12,
    });
    const proceed = () => {
      setExStates(prev => { const n = [...prev]; const cur = n[currentIdx];
        const rir = dec.suggested?.rir != null ? String(dec.suggested.rir) : '2';
        // Bloco 19: série adicional começa VAZIA — carga/reps só entram sob demanda (botão ↳ / "Preencher").
        const entry = { weight: '', reps: '', rir, plannedRir: rir, completed: false, setType: type as any, source: 'user_added', addedDuringSession: true, additionReason: dec.reason };
        n[currentIdx] = { ...cur, sets: [...cur.sets, entry] }; return n; });
      saveProgressRef.current?.();
      markStructureChanged(currentIdx);
      toast.success(wave3 ? `${SET_TYPE_NATURAL[type as SetType] ?? type} adicionada` : `Série de ${type} adicionada`, { description: wave3 ? naturalize(dec.reason) : dec.reason });
    };
    if (dec.requiresConfirmation || !dec.allowed) {
      void confirm({
        title: 'Adicionar série mesmo assim?',
        description: dec.reason,
        confirmLabel: 'Adicionar série',
        destructive: dec.warningLevel === 'high',
      }).then((ok) => { if (ok) proceed(); });
    } else proceed();
  }
  function removeSet(exIdx: number, sIdx: number) {
    setExStates(prev => { const n = [...prev]; n[exIdx] = { ...n[exIdx], sets: n[exIdx].sets.filter((_, i) => i !== sIdx) }; return n; });
    saveProgressRef.current?.();
    markStructureChanged(exIdx);
  }
  const [prevLoads, setPrevLoads] = useState<Record<string, number>>({});
  const [prevTimes, setPrevTimes] = useState<Record<string, number>>({}); // isométrico: tempo (s) anterior
  const [currentIdx, setCurrentIdx] = useState(0);
  const [phase, setPhase] = useState<'warmup' | 'active' | 'summary'>('warmup');
  const [isPaused, setIsPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [saving, setSaving] = useState(false);
  const [liveHr, setLiveHr] = useState<number | null>(null);
  const [metrics, setMetrics] = useState<WorkoutMetrics | null>(null);
  const [preCheck, setPreCheck] = useState<PreCheck | null>(null);
  // TR-05: nível do atleta — define piso de RIR e se o exercício leva Top Set.
  const [level, setLevel] = useState<Experience | null>(null);
  // TR-25: séries EFETIVAS já feitas na semana por músculo (fora desta sessão).
  const [weeklyMuscleSets, setWeeklyMuscleSets] = useState<Record<string, number>>({});

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef<Date>(new Date());
  const elapsedRef = useRef(0);
  // Cronômetro por timestamp (imune a background) + persistência do progresso
  const accumRef = useRef(0);
  const runStartRef = useRef(0);
  const countingRef = useRef(false);
  const restoredRef = useRef(false);
  const phaseRef = useRef<'warmup' | 'active' | 'summary'>('warmup');
  const isPausedRef = useRef(false);
  const syncElapsedRef = useRef<() => void>(() => {});
  const setCountingRef = useRef<(on: boolean) => void>(() => {});
  const saveProgressRef = useRef<() => void>(() => {});
  const storageKey = `edn_workout_progress_${id}_${dayId}`;

  // V6.5 — Pilar 5: consulta o Coach EDN antes do treino
  useEffect(() => {
    if (!dayId) return;
    fetch(`/api/pre-workout-check?dayId=${dayId}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d?.adjustment) setPreCheck(d as PreCheck); })
      .catch(() => {});
  }, [dayId]);

  useEffect(() => {
    if (!dayId) return;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      // Encerra deload vencido ANTES de ler as séries (data local; falha/offline não bloqueia)
      try { await fetch('/api/plan-maintenance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dayId, localDate: localDateStr() }) }); } catch { /* offline */ }
      const [{ data: dayData }, { data: sessions }, { data: prof }] = await Promise.all([
        supabase.from('workout_days').select('name, workout_exercises(*, exercise:exercises(*))').eq('id', dayId).single(),
        applySessionTrashFilter(supabase.from('workout_sessions').select('id')).eq('user_id', user.id).order('started_at', { ascending: false }).limit(10),
        // TR-05: o nível do atleta define o piso de RIR e se há Top Set.
        supabase.from('profiles').select('experience_level').eq('id', user.id).maybeSingle(),
      ]);
      const athleteLevel = ((prof as any)?.experience_level ?? null) as Experience | null;
      setLevel(athleteLevel);
      // TR-25: volume efetivo da semana por músculo (base real do teto produtivo).
      try {
        const { data: wk } = await supabase
          .from('session_sets')
          .select('set_type, completed, session:workout_sessions!inner(started_at, user_id), exercise:exercises(muscle_group)')
          .eq('session.user_id', user.id)
          .gte('session.started_at', new Date(Date.now() - 7 * 86400000).toISOString());
        const acc: Record<string, number> = {};
        for (const r of (wk ?? []) as any[]) {
          if (r.completed === false || !isEffectiveSetType(r.set_type)) continue;
          const mg = r.exercise?.muscle_group; if (!mg) continue;
          acc[mg] = (acc[mg] ?? 0) + 1;
        }
        setWeeklyMuscleSets(acc);
      } catch { /* sem histórico: cai no que foi feito na sessão */ }
      if (!dayData) { setLoading(false); return; }
      const exs = ((dayData as any).workout_exercises ?? []) as WorkoutExerciseWithExercise[];
      exs.sort((a, b) => a.order_index - b.order_index);
      setDayName((dayData as any).name ?? 'Treino');
      setExercises(exs);
      // Histórico de descanso do atleta (aprendizado individual) — falha/offline não bloqueia o treino
      loadRestObservationsFor(supabase, user.id, [...new Set(exs.map(e => e.exercise_id))])
        .then(setRestObservations).catch(() => {});
      // Estrutura de séries salva no plano (Alteração 3) — sobrescreve o padrão por índice
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const cfgByEx: Record<string, any[]> = {};
      try {
        const { data: cfg } = await supabase.from('workout_exercise_sets').select('workout_exercise_id, position, set_type, reps_min, reps_max, target_rir, technique').in('workout_exercise_id', exs.map(e => e.id)).eq('is_active', true).order('position', { ascending: true });
        for (const c of (cfg ?? []) as any[]) (cfgByEx[c.workout_exercise_id] ?? (cfgByEx[c.workout_exercise_id] = [])).push(c);
      } catch { /* tabela pode faltar */ }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      // TR-04/TR-05: o RIR RELATADO começa vazio (pré-enchê-lo com o planejado
      // tornava impossível saber se o atleta confirmou ou não tocou no campo) e o
      // RIR prescrito respeita nível + tipo de exercício.
      const mkSets = (ex: any): SetEntry[] => {
        const ctx: SetPlanContext = {
          isCompound: ex?.exercise?.is_compound ?? null,
          experience: athleteLevel,
          prescribed: (cfgByEx[ex.id] ?? []).map((c: any) => ({ setType: c.set_type, targetRir: c.target_rir })),
        };
        const cfg = cfgByEx[ex.id] ?? [];
        return defaultSets(ex.sets, ctx).map((d, i) => ({
          weight: '', reps: '', rir: d.rir, plannedRir: d.plannedRir, completed: false,
          setType: d.setType, source: cfg.length ? 'plan' : undefined,
          // RS-08: técnica PRESCRITA pelo plano, quando houver.
          technique: cfg[i]?.technique ?? undefined,
        }));
      };
      if (sessions?.length) {
        const ids = sessions.map(s => s.id);
        const { data: ps } = await supabase.from('session_sets').select('exercise_id, weight_kg, reps_done, session_id').in('session_id', ids).eq('completed', true);
        if (ps) {
          const loads: Record<string, number> = {};
          // Agrupar por exercise_id e session para detectar estagnação
          const byEx: Record<string, number[]> = {};
          const times: Record<string, number> = {};
          ps.forEach(s => {
            const eid = s.exercise_id;
            const w = Number(s.weight_kg);
            if (!byEx[eid]) byEx[eid] = [];
            byEx[eid].push(w);
            if (!loads[eid] || w > loads[eid]) loads[eid] = w;
            const r = Number((s as any).reps_done) || 0;
            if (!times[eid] || r > times[eid]) times[eid] = r;
          });
          setPrevLoads(loads);
          setPrevTimes(times);
          // TR-14: aqui havia uma TERCEIRA progressão — "maior carga + 2,5 kg", ou
          // "estagnado" quando as cargas variavam menos de 2,5 kg, sem olhar reps
          // nem RIR. Contradizia a prescrição do /api/prescribe-loads na mesma
          // tela. A sugestão passou a ser só a do motor único (prescriptions).
          setExStates(exs.map(ex => ({ sets: mkSets(ex), tip: null, tipLoading: false, feedback: null, feedbackLoading: false })));
        } else {
          setExStates(exs.map(ex => ({ sets: mkSets(ex), tip: null, tipLoading: false, feedback: null, feedbackLoading: false })));
        }
      } else {
        setExStates(exs.map(ex => ({ sets: mkSets(ex), tip: null, tipLoading: false, feedback: null, feedbackLoading: false })));
      }
      setLoading(false);
    })();
  }, [dayId, supabase]);

  useEffect(() => {
    if (!dayId) return;
    fetch(`/api/prescribe-loads?dayId=${dayId}&today=${localDateStr()}`).then(r => r.json()).then(d => { if (d?.prescriptions) setPrescriptions(d.prescriptions); }).catch(() => {});
  }, [dayId]);

// (sem auto-preenchimento: as cargas só entram ao tocar em 'Preencher cargas sugeridas')

  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { isPausedRef.current = isPaused; }, [isPaused]);

  // Cronômetro por relógio real — continua certo mesmo em background.
  useEffect(() => {
    if (phase === 'active' && !isPaused) {
      setCountingRef.current(true);
      timerRef.current = setInterval(() => syncElapsedRef.current(), 500);
      return () => { if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; } };
    }
    setCountingRef.current(false);
  }, [phase, isPaused]);

  // Retoma um treino salvo (mesmo aparelho) — entra PAUSADO, sem perder nada.
  useEffect(() => {
    if (loading || restoredRef.current || exStates.length === 0) return;
    restoredRef.current = true;
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved?.exStates || saved.exStates.length !== exStates.length) return;
      setExStates(saved.exStates);
      setCurrentIdx(Math.min(saved.currentIdx ?? 0, exStates.length - 1));
      accumRef.current = saved.elapsed ?? 0;
      elapsedRef.current = saved.elapsed ?? 0;
      setElapsed(saved.elapsed ?? 0);
      countingRef.current = false;
      if (saved.startedAt) startedAt.current = new Date(saved.startedAt);
      if (Array.isArray(saved.restOutcomes)) restOutcomesRef.current = saved.restOutcomes;
      setPhase('active');
      setIsPaused(true);
      toast('Treino retomado — estava pausado. Toque em Retomar para continuar.');
    } catch { /* ignore */ }
  }, [loading, exStates.length, storageKey]);

  // Auto-salva o progresso a cada mudança relevante.
  useEffect(() => {
    if (phase === 'active') saveProgressRef.current();
  }, [exStates, currentIdx, isPaused, phase]);

  // Ao sair (trocar de aba, minimizar, fechar) → auto-pausa e salva tudo.
  useEffect(() => {
    const persist = () => {
      if (phaseRef.current !== 'active') return;
      // Bloquear a tela NÃO pausa o treino — só salva. O cronômetro é por
      // timestamp, então o tempo segue correto ao voltar. Só pausa se o
      // usuário tocar em Pausar.
      saveProgressRef.current();
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') persist();
      else syncElapsedRef.current();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', persist);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', persist);
      saveProgressRef.current(); // salva ao desmontar (navegou para outra tela)
    };
  }, []);

  // TR-33: o RIR alvo que vai para a IA é o PRESCRITO do exercício, não o 2 fixo
  // que estava no código — a IA analisava "foi à falha" num atleta cujo plano
  // pedia RIR 3, e lia RIR vazio como 0.
  const plannedRirOf = useCallback((idx: number): number => {
    const sets = exStates[idx]?.sets ?? [];
    const eff = sets.find((x) => isEffectiveSetType(x.setType));
    const v = eff?.plannedRir ?? '';
    const n = v !== '' ? parseInt(v) : NaN;
    return Number.isFinite(n) ? n : plannedRirFor('working', { experience: level });
  }, [exStates, level]);

  const loadTip = useCallback(async (idx: number, exs: WorkoutExerciseWithExercise[], loads: Record<string, number>) => {
    if (idx >= exs.length) return;
    const ex = exs[idx];
    setExStates(p => { const n = [...p]; n[idx] = { ...n[idx], tipLoading: true }; return n; });
    try {
      const res = await fetch('/api/workout-coach', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'tip', exercise: { name: ex.exercise.name, muscle_group: MUSCLE_PT[ex.exercise.muscle_group] ?? ex.exercise.muscle_group, sets: ex.sets, reps_min: ex.reps_min, reps_max: ex.reps_max, notes: ex.notes }, target_rir: plannedRirOf(idx), previous_load: loads[ex.exercise_id] ?? null, isometric: !!(ex.exercise as any)?.is_isometric,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          prescribed: (() => { const p = (prescriptions as any)[ex.id]; return p && !p.noHistory && p.topSet ? { topKg: p.topSet.weightKg, topReps: p.topSet.reps, strategy: p.strategy } : null; })() }),
      });
      const { message } = await res.json();
      setExStates(p => { const n = [...p]; n[idx] = { ...n[idx], tip: message ?? null, tipLoading: false }; return n; });
    } catch {
      setExStates(p => { const n = [...p]; n[idx] = { ...n[idx], tipLoading: false }; return n; });
    }
  }, []);

  const loadFeedback = useCallback(async (idx: number, exs: WorkoutExerciseWithExercise[], states: ExState[]) => {
    const ex = exs[idx];
    const done = states[idx].sets.filter(s => s.completed);
    if (!done.length) return;
    setExStates(p => { const n = [...p]; n[idx] = { ...n[idx], feedbackLoading: true }; return n; });
    // Próxima carga DETERMINÍSTICA (mesmo motor do Load Intelligence), a partir do top set real
    const isoEx = !!(ex.exercise as any)?.is_isometric;
    let nextSuggestion: { weightKg: number; reps: number } | null = null;
    if (!isoEx) {
      const cand = done.map(s => ({ weightKg: parseFloat(s.weight) || 0, reps: parseInt(s.reps) || 0, rir: reportedRir(s.rir) }))
        .filter(x => x.weightKg > 0).sort((a, b) => b.weightKg - a.weightKg)[0];
      if (cand) {
        const pr = suggestProgression({ weightKg: cand.weightKg, reps: cand.reps, rir: cand.rir, repsMin: ex.reps_min, repsMax: ex.reps_max });
        nextSuggestion = { weightKg: pr.nextWeightKg ?? cand.weightKg, reps: Math.max(ex.reps_min, Math.min(ex.reps_max, pr.nextReps ?? ex.reps_min)) };
      }
    }
    try {
      const res = await fetch('/api/workout-coach', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'feedback', exercise: { name: ex.exercise.name, reps_min: ex.reps_min, reps_max: ex.reps_max }, sets_data: done.map(s => ({ weight_kg: parseFloat(s.weight) || 0, reps_done: parseInt(s.reps) || 0, rir: reportedRir(s.rir) })), target_rir: plannedRirOf(idx), isometric: isoEx, avg_hr: liveHr, next_suggestion: nextSuggestion }),
      });
      const { message } = await res.json();
      setExStates(p => { const n = [...p]; n[idx] = { ...n[idx], feedback: message ?? null, feedbackLoading: false }; return n; });
    } catch {
      setExStates(p => { const n = [...p]; n[idx] = { ...n[idx], feedbackLoading: false }; return n; });
    }
  }, []);

  // ── Cronômetro / persistência (refs sempre apontam para a versão atual) ──────
  const syncElapsed = () => {
    const base = accumRef.current;
    const live = countingRef.current ? (Date.now() - runStartRef.current) / 1000 : 0;
    elapsedRef.current = Math.floor(base + live);
    setElapsed(elapsedRef.current);
  };
  const setCounting = (on: boolean) => {
    if (on === countingRef.current) return;
    const now = Date.now();
    if (on) runStartRef.current = now;
    else accumRef.current += (now - runStartRef.current) / 1000;
    countingRef.current = on;
    syncElapsed();
  };
  const saveProgress = () => {
    if (phaseRef.current !== 'active') return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        v: 1,
        currentIdx,
        elapsed: elapsedRef.current,
        isPaused: isPausedRef.current,
        startedAt: startedAt.current.toISOString(),
        exStates,
        restOutcomes: restOutcomesRef.current,
        // usados pela barra de sessão ativa (V10, Bloco 09) fora desta tela
        dayName, savedAt: Date.now(),
      }));
      window.dispatchEvent(new Event('edn-workout-progress'));
    } catch { /* ignore */ }
  };
  const clearProgress = () => { try { localStorage.removeItem(storageKey); window.dispatchEvent(new Event('edn-workout-progress')); } catch { /* ignore */ } };
  syncElapsedRef.current = syncElapsed;
  setCountingRef.current = setCounting;
  saveProgressRef.current = saveProgress;

  // FC "quase ao vivo" do relógio durante o treino (Health Connect, best-effort)
  useEffect(() => {
    if (phase !== 'active') { return; }
    let alive = true;
    const tick = async () => { const hr = await fetchLiveHr(); if (alive && hr) setLiveHr(hr); };
    tick();
    const id = setInterval(tick, 45000);
    return () => { alive = false; clearInterval(id); };
  }, [phase]);

  function startWorkout() {
    startedAt.current = new Date();
    accumRef.current = 0;
    runStartRef.current = Date.now();
    countingRef.current = false;
    elapsedRef.current = 0;
    setElapsed(0);
    setPhase('active');
    if (exercises.length > 0) loadTip(0, exercises, prevLoads);
  }

  function pauseWorkout() {
    setIsPaused(true);
    saveProgressRef.current();
  }

  function resumeWorkout() {
    setIsPaused(false);
  }

  function endWorkout() {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    setCounting(false);
    setPhase('summary');
  }

  // RS-08/C8: a técnica da série passa a ser marcável. O motor de descanso já
  // sabia prescrever micro-pausa de rest-pause (10–20 s) e 0 s de drop set — mas
  // não havia como dizer a ele que a série era isso, e toda série saía 'normal'.
  const TECHNIQUE_CYCLE: (string | undefined)[] = [undefined, 'rest_pause', 'drop_set'];
  const TECHNIQUE_LABEL: Record<string, string> = { rest_pause: 'Rest-pause', drop_set: 'Drop set' };
  function cycleTechnique(exIdx: number, sIdx: number) {
    setExStates(prev => {
      const n = [...prev];
      const sets = [...n[exIdx].sets];
      const cur = sets[sIdx].technique;
      const next = TECHNIQUE_CYCLE[(TECHNIQUE_CYCLE.indexOf(cur) + 1) % TECHNIQUE_CYCLE.length];
      sets[sIdx] = { ...sets[sIdx], technique: next };
      n[exIdx] = { ...n[exIdx], sets };
      return n;
    });
    markStructureChanged(exIdx);
  }

  function cycleSetType(exIdx: number, sIdx: number) {
    setExStates(p => {
      const n = [...p];
      const sets = [...n[exIdx].sets];
      const curr = sets[sIdx].setType;
      const nextIdx = (SET_TYPE_CYCLE.indexOf(curr) + 1) % SET_TYPE_CYCLE.length;
      sets[sIdx] = { ...sets[sIdx], setType: SET_TYPE_CYCLE[nextIdx] };
      n[exIdx] = { ...n[exIdx], sets };
      return n;
    });
    markStructureChanged(exIdx);
  }

  function updateSet(exIdx: number, sIdx: number, field: keyof SetEntry, val: string | boolean) {
    setExStates(p => { const n = [...p]; const sets = [...n[exIdx].sets]; sets[sIdx] = { ...sets[sIdx], [field]: val }; n[exIdx] = { ...n[exIdx], sets }; return n; });
  }

  // Concluir/desmarcar série. Os efeitos (descanso, registro) ficam FORA do updater
  // do setState para não duplicarem quando o React reexecuta o updater.
  function toggleComplete(exIdx: number, sIdx: number) {
    const ex = exercises[exIdx]; const cur = exStates[exIdx];
    if (!ex || !cur) return;
    const prev = cur.sets[sIdx].completed;
    const sets = [...cur.sets];
    sets[sIdx] = { ...sets[sIdx], completed: !prev, completedAt: !prev ? Date.now() : undefined };

    let timer: { duration: number; reasons: string[]; next: string | null } | null = null;
    if (prev) {
      pendingRestRef.current = null; // desmarcou: descanso pendente deixa de ser comparável
    } else {
      // Fecha o par descanso→esta série (alimenta o aprendizado — Bloco 15)
      const outcome = closeRestOutcome(pendingRestRef.current, ex.exercise_id, sets[sIdx]);
      if (outcome) restOutcomesRef.current = [...restOutcomesRef.current, outcome];
      pendingRestRef.current = null;
      // Sem timer após aquecimento (comportamento mantido)
      if (sets[sIdx].setType !== 'aquecimento') {
        let duration = ex.rest_seconds ?? 90; let reasons: string[] = [];
        try {
          const effectiveDone = exStates.reduce((a, s, i) => a + (i === exIdx ? sets : s.sets)
            .filter(x => x.completed && isEffectiveSetType(x.setType)).length, 0);
          // RS-10: quando esta é a última série do exercício, o descanso é a
          // transição para o PRÓXIMO exercício — e a demanda que conta é a dele.
          // Terminar a rosca e ir para o agachamento pesado não é descanso de rosca.
          const nextEx = exercises[exIdx + 1] ?? null;
          const nextExFirstSet = exStates[exIdx + 1]?.sets?.find((x) => !x.completed) ?? exStates[exIdx + 1]?.sets?.[0] ?? null;
          const r = prescribeSessionRest({
            exerciseId: ex.exercise_id, exercise: ex.exercise, sets, completedIdx: sIdx,
            effectiveSetsDoneInSession: effectiveDone, observations: restObservations,
            nextExercise: nextEx?.exercise ?? null,
            nextExerciseFirstSetType: nextExFirstSet?.setType ?? null,
          });
          duration = r.prescription.recommendedSeconds; reasons = r.prescription.reasonCodes;
        } catch { /* motor indisponível → descanso do plano */ }
        sets[sIdx] = { ...sets[sIdx], restPrescribedSec: duration, restReasons: reasons };
        pendingRestRef.current = pendingRestFrom(ex.exercise_id, sets[sIdx], duration);
        // o que vem a seguir (V10 Bloco 19): próxima série deste exercício ou o próximo exercício
        const nIdx = sets.findIndex((x, k) => k > sIdx && !x.completed);
        const nxt = nIdx >= 0 ? sets[nIdx] : null;
        const nextLabel = nxt
          ? `Série ${nIdx + 1} · ${setLabel(nxt.setType, wave3)} · ${ex.reps_min}–${ex.reps_max} reps${nxt.plannedRir ? (wave3 ? ` · ${rirPhrase(nxt.plannedRir)}` : ` · RIR ${nxt.plannedRir}`) : ''}`
          : (exercises[exIdx + 1] ? `Próximo exercício: ${exercises[exIdx + 1].exercise.name}` : 'Último exercício — finalize o treino');
        timer = { duration, reasons, next: nextLabel };
      }
    }

    const nextStates = [...exStates];
    nextStates[exIdx] = { ...cur, sets };
    setExStates(p => { const n = [...p]; n[exIdx] = { ...n[exIdx], sets }; return n; });
    if (!prev && sets.every(s => s.completed) && !cur.feedback && !cur.feedbackLoading) {
      setTimeout(() => loadFeedback(exIdx, exercises, nextStates), 200);
    }
    if (timer) setRestTimer({ ...timer, exIdx, setIdx: sIdx });
  }

  // Descanso efetivamente realizado (timer encerrado ou pulado)
  function onRestRecorded(actualSeconds: number) {
    const t = restTimer; if (!t) return;
    if (pendingRestRef.current) pendingRestRef.current = { ...pendingRestRef.current, actualSeconds };
    setExStates(p => {
      const n = [...p]; const st0 = n[t.exIdx]; if (!st0?.sets[t.setIdx]) return p;
      const sets = [...st0.sets]; sets[t.setIdx] = { ...sets[t.setIdx], restActualSec: actualSeconds };
      n[t.exIdx] = { ...st0, sets }; return n;
    });
  }

  function goTo(idx: number) {
    setCurrentIdx(idx);
    if (exStates[idx] && !exStates[idx].tip && !exStates[idx].tipLoading) loadTip(idx, exercises, prevLoads);
  }

  function nextExercise() {
    if (currentIdx < exercises.length - 1) { goTo(currentIdx + 1); }
    else { endWorkout(); }
  }

  // Sugestão de carga/reps por série (EDN Load Intelligence), casada por tipo de série
  function suggestionsFor(exIdx: number): ({ weightKg: number; reps: number } | null)[] {
    const e = exercises[exIdx]; const s0 = exStates[exIdx];
    const isoE =!!(e?.exercise as any)?.is_isometric;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const p = e ? (prescriptions as any)[e.id] : null;
    if (!p || p.noHistory || !s0 || isoE) return (s0?.sets ?? []).map(() => null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pool: Record<string, any[]> = { aquecimento: [], feeder: [], top: [], working: [] };
    for (const x of (p.sets ?? [])) (pool[x.kind] ?? (pool[x.kind] = [])).push(x);
    const idx: Record<string, number> = { aquecimento: 0, feeder: 0, top: 0, working: 0 };
    return s0.sets.map((se) => { const arr = pool[se.setType] ?? []; const v = arr[idx[se.setType]++] ?? arr[arr.length - 1] ?? null; return v ? { weightKg: v.weightKg, reps: v.reps } : null; });
  }

  async function saveSession() {
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const finishedAt = new Date();
    let totalVolume = 0;
    const allSets: object[] = [];
    const techniques: (string | null)[] = [];
    const setWindows: { endedAt: number | null; startMs: number; endMs: number }[] = [];
    let setWindowPrevMs = startedAt.current.getTime();
    exercises.forEach((ex, ei) => {
      const sugs = suggestionsFor(ei);
      exStates[ei]?.sets.forEach((s, si) => {
        if (!s.completed) return;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const isoEx = !!(ex.exercise as any)?.is_isometric;
        const w = isoEx ? 0 : (parseFloat(s.weight) || 0), r = parseInt(s.reps) || 0;
        totalVolume += w * r;
        const endMs = s.completedAt ?? finishedAt.getTime();
        const startMs = setWindowPrevMs; setWindowPrevMs = endMs;
        setWindows.push({ endedAt: s.completedAt ?? null, startMs, endMs });
        allSets.push({ exercise_id: ex.exercise_id, workout_exercise_id: ex.id, set_number: si + 1, weight_kg: w, reps_done: r, rir: reportedRir(s.rir), completed: true, set_type: s.setType, source: s.source ?? 'plan', added_during_session: !!s.addedDuringSession, addition_reason: s.additionReason ?? null,
          // Bloco 49 — prescrição × realização (colunas aditivas/nullable)
          prescribed_load: isoEx ? null : (sugs[si]?.weightKg ?? null),
          prescribed_reps_min: ex.reps_min ?? null, prescribed_reps_max: ex.reps_max ?? null,
          prescribed_rir: s.plannedRir != null && s.plannedRir !== '' ? parseInt(s.plannedRir) : null,
          prescribed_rest_seconds: s.restPrescribedSec ?? null, actual_rest_seconds: s.restActualSec ?? null,
          rir_source: rirConfirmedOf(s.rir) === true ? 'user_confirmed' : rirConfirmedOf(s.rir) === false ? 'unknown_reported' : null,
          // RS-03: distingue "confirmou" de "marcou não sei" de "não tocou".
          rir_confirmed: rirConfirmedOf(s.rir),
          technique: s.technique ?? null,
          // Onda 3 · T-10: exercício realmente feito quando houve troca "só hoje" (coluna da migração da Onda 3).
          ...(wave3 && substitutes[ei] ? { substitute_exercise_id: substitutes[ei].id } : {}),
          methodology_version: s.restPrescribedSec != null ? REST_RULE_VERSION : null,
          prescription_reason_codes: s.restReasons?.length ? s.restReasons : null });
        techniques.push(s.technique ?? null);
      });
    });
    // Análises do Coach EDN por exercício (exercise_id -> texto)
    const coachFeedback: Record<string, string> = {};
    exercises.forEach((ex, ei) => { const fb = exStates[ei]?.feedback; if (fb) coachFeedback[ex.exercise_id] = fb; });
    // FC média do período do treino — só grava se vier do relógio (Health Connect)
    let m = { avgHr: null as number | null, maxHr: null as number | null, calories: null as number | null };
    try { m = await fetchWorkoutMetrics(startedAt.current.getTime(), finishedAt.getTime()); } catch { /* sem relógio/offline */ }
    setMetrics(m);
    const avgHr = m.avgHr;
    // ID gerado no cliente -> permite salvar offline sem roundtrip e é idempotente no reenvio
    const sessionId = newId();
    const sessionRow = { id: sessionId, user_id: user.id, workout_day_id: dayId || null, plan_id: id || null, started_at: startedAt.current.toISOString(), finished_at: finishedAt.toISOString(), duration_seconds: Math.round((finishedAt.getTime() - startedAt.current.getTime()) / 1000), total_volume_kg: Math.round(totalVolume), notes: '', avg_hr: avgHr, max_hr: m.maxHr, calories_burned: m.calories, coach_feedback: coachFeedback };
    // Fisiologia por série (Alteração 1): amostras de FC do relógio mapeadas por janela de tempo
    let perSetPhys: { avgHr: number | null; maxHr: number | null; pctHrMax: number | null; zone: number | null; calories: number | null }[] = [];
    try {
      const hrSamples = await fetchHrSamples(startedAt.current.getTime(), finishedAt.getTime());
      if (hrSamples.length) {
        const mapped = mapSetPhysiology({ sets: setWindows.map((w, i) => ({ setNumber: i, startMs: w.startMs, endMs: w.endMs })), hrSamples, maxHr: m.maxHr });
        perSetPhys = mapped.map(p => ({ avgHr: p.avgHr, maxHr: p.maxHr, pctHrMax: p.pctHrMax, zone: p.zone, calories: p.calories }));
      }
    } catch { /* sem relógio/offline */ }
    const setRows = allSets.map((s, i) => {
      const win = setWindows[i]; const ph = perSetPhys[i];
      return {
        id: newId(), ...(s as object), session_id: sessionId,
        started_at: win ? new Date(win.startMs).toISOString() : null,
        ended_at: win?.endedAt ? new Date(win.endedAt).toISOString() : null,
        avg_hr: ph?.avgHr ?? null, max_hr: ph?.maxHr ?? null, pct_hr_max: ph?.pctHrMax ?? null, hr_zone: ph?.zone ?? null, calories: ph?.calories ?? null,
      };
    });
    const inserts = [
      { table: 'workout_sessions', rows: [sessionRow] },
      ...(setRows.length > 0 ? [{ table: 'session_sets', rows: setRows }] : []),
    ];
    const result = await insertOrQueue(supabase, inserts, 'Treino');
    if (result === 'error') { toast.error('Erro ao salvar sessão'); setSaving(false); return; }
    // QW-15: desconforto gravado uma única vez, ligado à sessão (antes gravava a cada toque).
    if (discomfort.severity !== 'none') {
      const r = await insertOrQueue(supabase, [{ table: 'workout_discomfort_logs', rows: [{ user_id: user.id, session_id: sessionId, exercise_id: null, body_region: discomfort.region || null, severity: discomfort.severity }] }], 'Desconforto');
      if (r === 'error') toast.error('O treino foi salvo, mas não deu para registrar o desconforto.');
      else toast.success('Desconforto registrado');
    }
    // Histórico de descanso (Bloco 15) — separado da sessão: se falhar, não derruba o treino salvo.
    if (restOutcomesRef.current.length) {
      const restRows = restOutcomesRef.current.map(o => toRestHistoryDbRow(user.id, { ...o, sessionId }, newId()));
      try { await insertOrQueue(supabase, [{ table: 'rest_prescription_history', rows: restRows }], 'Descanso'); } catch { /* */ }
      restOutcomesRef.current = [];
    }
    // RS-08: técnica da série em UPDATE separado — a coluna é aditiva e não pode
    // derrubar o insert da sessão num banco anterior à migração.
    // RS-08: a técnica da série vai no próprio insert (a coluna existe desde a
    // migração 20261202). Mantido o UPDATE só para o caminho offline, em que as
    // linhas foram enfileiradas antes.
    if (result === 'queued' && techniques.some(Boolean)) {
      try {
        for (let k = 0; k < setRows.length; k++) {
          const t = techniques[k];
          if (!t) continue;
          await supabase.from('session_sets').update({ technique: t }).eq('id', (setRows[k] as { id: string }).id);
        }
      } catch { /* fila offline: a técnica entra quando a sessão subir */ }
    }

    // TR-29: o recorde é derivado da sessão e gravado COM user_id. O motor de PR
    // existia e não tinha chamador (e gravava sem dono, então a RLS barrava):
    // o sinal "PR nos últimos 28 dias", que libera tentativa de PR e progressão,
    // era sempre falso.
    if (result !== 'queued') {
      try {
        for (let ei = 0; ei < exercises.length; ei++) {
          const exRow = exercises[ei];
          const done = (exStates[ei]?.sets ?? []).filter(x => x.completed && isEffectiveSetType(x.setType));
          if (!done.length) continue;
          const best = done
            .map(x => ({ kg: parseFloat(x.weight) || 0, reps: parseInt(x.reps) || 0 }))
            .filter(x => x.kg > 0 && x.reps > 0)
            .sort((a, b) => (b.kg * b.reps) - (a.kg * a.reps))[0];
          if (!best) continue;
          const volume = done.reduce((acc, x) => acc + (parseFloat(x.weight) || 0) * (parseInt(x.reps) || 0), 0);
          await checkAndSavePR({ exerciseId: exRow.exercise_id, exerciseName: exRow.exercise.name, weightKg: best.kg, reps: best.reps, sessionVolume: Math.round(volume), userId: user.id });
        }
      } catch { /* recorde é aditivo: nunca derruba o treino salvo */ }
    }
    clearProgress();
    // Native Data Bridge: se nenhuma série recebeu FC do relógio agora, enfileira enriquecimento
    // pós-treino (o relógio pode sincronizar depois — backoff 30s/2min/5min/15min).
    if (result !== 'queued' && !perSetPhys.some(p => p.avgHr != null)) {
      try { await queueWearableEnrichment(supabase, user.id, sessionId, startedAt.current.toISOString(), finishedAt.toISOString()); } catch { /* */ }
    }
    if (result === 'queued') toast.success('Treino salvo offline — será enviado ao reconectar.');
    else { toast.success('Treino salvo!'); flushQueue(supabase).catch(() => {}); }
    router.push(`/app/treinos/${id}`);
  }

  // Onda 3 · T-10 — "só hoje": a sessão registra o exercício feito; o plano fica como está.
  function swapToday(cand: SwapCandidate) {
    setSubstitutes(prev => ({ ...prev, [currentIdx]: cand }));
    saveProgressRef.current?.();
    toast.success(`Hoje: ${cand.name} no lugar de ${exercises[currentIdx]?.exercise.name ?? 'exercício'}.`, { description: 'O plano não muda. As séries ficam registradas no exercício feito.' });
  }
  // "também no plano": mesma ação `substitute_exercise` que o Coach usa (portão e validações de segurança incluídos).
  async function swapInPlan(cand: SwapCandidate) {
    const cur = exercises[currentIdx];
    if (!cur) return;
    // Passa pelo mesmo endpoint do Coach (workout-actions roda no servidor; importá-lo aqui quebraria o bundle do cliente).
    let r: { ok?: boolean; message?: string } = {};
    try {
      const res = await fetch('/api/coach-actions/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: { type: 'substitute_exercise', dayId: dayId, exerciseId: cur.exercise_id, newExerciseId: cand.id } }) });
      r = await res.json().catch(() => ({}));
      if (!res.ok) r.ok = false;
    } catch { toast.error('Sem conexão. Tente de novo.'); return; }
    if (!r?.ok) { const m = typeof r?.message === 'string' ? r.message.replace(/\*\*/g, '') : ''; toast.error(m && !/falhou:|error|column|relation/i.test(m) ? m : 'Não foi possível trocar no plano. Tente de novo.'); return; }
    // Reflete a troca nesta sessão: as séries passam a ser do exercício novo (plano e sessão coerentes).
    setExercises(prev => prev.map((e, i) => i === currentIdx ? { ...e, exercise_id: cand.id, exercise: { ...e.exercise, id: cand.id, name: cand.name, muscle_group: cand.muscle_group as typeof e.exercise.muscle_group } } : e));
    setSubstitutes(prev => { const n = { ...prev }; delete n[currentIdx]; return n; });
    setExStates(p => { const n = [...p]; if (n[currentIdx]) n[currentIdx] = { ...n[currentIdx], tip: null, feedback: null }; return n; });
    toast.success(`${cand.name} entrou no plano no lugar de ${cur.exercise.name}.`);
  }

  const ex = exercises[currentIdx];
  const st = exStates[currentIdx];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const iso = !!(ex?.exercise as any)?.is_isometric; // isométrico: prescrito por tempo (s)
  // Sugestão de carga/reps por série (EDN Load Intelligence), casada por tipo de série
  const sugForSet = suggestionsFor(currentIdx);
  // QW-09: carga guardada pelo usuário no banner; só vale quando o motor não sugere nada.
  const hintKg = ex && !iso && !sugForSet.some(Boolean) ? readProgressionHint(ex.exercise_id) : null;
  const doneCount = st?.sets.filter(s => s.completed).length ?? 0;
  // Fase 24 · técnica avançada da série em andamento vira nota contextual no player (texto neutro, sem trocar a animação).
  const activeSet = st?.sets.find(x => !x.completed) ?? null;
  const motionNote = activeSet?.technique && TECHNIQUE_NATURAL[activeSet.technique]
    ? `${TECHNIQUE_NATURAL[activeSet.technique].label}: ${TECHNIQUE_NATURAL[activeSet.technique].hint}.`
    : undefined;
  const nextExForMotion = exercises[currentIdx + 1]?.exercise ?? null;

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-7 w-7 text-edn-primary animate-spin" /></div>;

  // WARMUP
  if (phase === 'warmup') return (
    <div className="max-w-2xl mx-auto space-y-5 animate-in fade-in-0 duration-200">
      <div className="flex items-center gap-3">
        <button onClick={() => router.back()} aria-label="Voltar" className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-zinc-800 text-zinc-400">
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-zinc-100">{dayName}</h1>
          <p className="text-sm text-zinc-500">{exercises.length} exercícios · {exercises.reduce((a, e) => a + e.sets, 0)} séries</p>
        </div>
      </div>

      {/* V6.5 — Pilar 5: análise pré-treino do Coach EDN */}
      {preCheck && (() => {
        const sty = PRECHECK_STYLE[preCheck.adjustment];
        return (
          <div className={cn('rounded-xl border p-4 space-y-2', sty.border, sty.bg)}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className={cn('h-4 w-4 shrink-0', sty.text)} />
                <p className={cn('text-sm font-bold', sty.text)}>Coach EDN — {sty.title}</p>
              </div>
              {wave3 ? (
                <details className="shrink-0 text-right">
                  <summary className="cursor-pointer list-none text-xs font-semibold text-zinc-300 bg-zinc-800/80 px-2 py-1 rounded-full min-h-[28px]" title="Toque para ver o índice">{readinessPhrase(preCheck.recovery.score)}</summary>
                  <p className="mt-1 text-xs text-zinc-500">Índice de prontidão: {preCheck.recovery.score}/100 ({preCheck.recovery.category})</p>
                </details>
              ) : (
                <span className="text-[11px] font-semibold text-zinc-400 bg-zinc-800/80 px-2 py-0.5 rounded-full shrink-0">
                  Prontidão {preCheck.recovery.score}/100
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">{wave3 ? naturalize(preCheck.session?.explanation ?? preCheck.message) : (preCheck.session?.explanation ?? preCheck.message)}</p>
            {wave3 && preCheck.session && preCheck.session.intensity !== 'normal' && preCheck.session.intensity !== 'push' && (
              <p className="text-sm font-semibold text-zinc-100 leading-snug">{adaptiveSentence(preCheck.session)}</p>
            )}
            {!wave3 && preCheck.session && preCheck.session.intensity !== 'normal' && preCheck.session.intensity !== 'push' && (
              <div className="flex flex-wrap gap-1.5">
                {preCheck.session.workingVolumePct < 100 && (
                  <span className="text-[10px] font-semibold text-edn-warning bg-edn-warning/10 px-2 py-0.5 rounded-full">Working −{100 - preCheck.session.workingVolumePct}%</span>
                )}
                <span className="text-[10px] font-semibold text-zinc-300 bg-zinc-800/80 px-2 py-0.5 rounded-full">RIR ≥ {preCheck.session.targetRirMin}</span>
                {preCheck.session.loadDeltaPct < 0 && (
                  <span className="text-[10px] font-semibold text-edn-warning bg-edn-warning/10 px-2 py-0.5 rounded-full">Carga {preCheck.session.loadDeltaPct}%</span>
                )}
              </div>
            )}
            {preCheck.session && preCheck.session.intensity !== 'normal' && preCheck.session.intensity !== 'push' && phase === 'warmup' && (
              <button
                type="button"
                onClick={applyAdaptiveSession}
                disabled={adjustApplied}
                className="w-full mt-1 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-60 text-xs font-semibold text-zinc-100 transition-colors"
              >
                {adjustApplied ? 'Ajuste aplicado às séries' : (wave3 ? 'Aplicar' : 'Aplicar este ajuste às séries de hoje')}
              </button>
            )}
            {preCheck.session?.allowPr && (
              <span className="inline-block text-xs font-semibold text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-full">{wave3 ? 'Dia bom para tentar um recorde' : 'Dia bom para tentar PR'}</span>
            )}
            {!wave3 && preCheck.session && preCheck.session.drivers.length > 1 && (
              <p className="text-[10px] text-zinc-500">Fatores: {preCheck.session.drivers.join(' · ')}</p>
            )}
            <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
              <div
                className={cn('h-full rounded-full transition-all',
                  preCheck.recovery.score >= 85 ? 'bg-emerald-500' :
                  preCheck.recovery.score >= 70 ? 'bg-blue-500' :
                  preCheck.recovery.score >= 55 ? 'bg-yellow-500' :
                  preCheck.recovery.score >= 40 ? 'bg-edn-warning' : 'bg-red-500')}
                style={{ width: `${preCheck.recovery.score}%` }}
              />
            </div>
          </div>
        );
      })()}

      <ReadinessCheckin />

      {/* RIR reminder */}
      <div className="rounded-xl border border-yellow-600/25 bg-yellow-600/5 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 text-yellow-400 shrink-0" />
          <p className="text-sm font-bold text-yellow-300">Lembrete: o que é RIR?</p>
        </div>
        <p className="text-xs text-zinc-400 leading-relaxed">
          <span className="font-semibold text-zinc-300">RIR = repetições em reserva</span> — quantas repetições você ainda conseguiria fazer, mas <em>não fez</em>.
          Controlar o RIR é o que separa o treino inteligente (EDN) do treino ao acaso.
        </p>
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-lg bg-zinc-800/80 p-2.5">
            <p className="font-black text-red-400 text-base">RIR 0</p>
            <p className="text-zinc-500 mt-0.5">Falha total</p>
            <p className="text-zinc-600 text-[10px]">não sobrou nada</p>
          </div>
          <div className="rounded-lg bg-zinc-800/80 p-2.5 ring-1 ring-yellow-500/40">
            <p className="font-black text-yellow-400 text-base">RIR 2</p>
            <p className="text-zinc-400 mt-0.5 font-medium">Ideal EDN</p>
            <p className="text-zinc-600 text-[10px]">2 reps sobrando</p>
          </div>
          <div className="rounded-lg bg-zinc-800/80 p-2.5">
            <p className="font-black text-green-400 text-base">RIR 4+</p>
            <p className="text-zinc-500 mt-0.5">Leve demais</p>
            <p className="text-zinc-600 text-[10px]">aumente a carga</p>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        {exercises.map((e, i) => (
          <div key={e.id} className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-[11px] font-bold text-zinc-500">{i + 1}</span>
              <div>
                <p className="text-sm font-semibold text-zinc-100">{e.exercise.name}</p>
                <p className="text-xs text-zinc-500">{MUSCLE_PT[e.exercise.muscle_group] ?? e.exercise.muscle_group}</p>
              </div>
            </div>
            <span className="text-xs text-zinc-400 shrink-0 ml-4">{(e.exercise as any)?.is_isometric ? `${e.sets}× ${e.reps_min}-${e.reps_max}s` : `${e.sets}x${e.reps_min}-${e.reps_max}`}</span>
          </div>
        ))}
      </div>

      <button onClick={startWorkout} className="w-full py-4 rounded-2xl bg-edn-primary hover:bg-edn-primary text-edn-on-primary font-black text-lg flex items-center justify-center gap-2 transition-colors shadow-lg shadow-edn-primary/20">
        <Play className="h-5 w-5 fill-current" /> Iniciar Treino
      </button>
    </div>
  );

  // SUMMARY (V10 Bloco 22): resumo antes de salvar — só agrega o que foi registrado
  if (phase === 'summary') {
    const sum = summarizeWorkout(exercises.map((e, i) => ({
      name: e.exercise.name, exerciseId: e.exercise_id,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      isometric: !!(e.exercise as any)?.is_isometric,
      sets: exStates[i]?.sets ?? [],
      previousBestKg: prevLoads[e.exercise_id] ?? null,
    })));
    const discard = async () => {
      if (sum.setsDone > 0 && !(await confirm({ title: 'Descartar este treino?', description: `As ${sum.setsDone} séries registradas serão perdidas e não entram no histórico.`, confirmLabel: 'Descartar treino', destructive: true }))) return;
      clearProgress(); router.back();
    };
    return (
    <div className="max-w-2xl mx-auto space-y-4 pb-28 animate-in fade-in-0 duration-200">
      <div className="flex items-center gap-3 pt-[env(safe-area-inset-top,0px)]">
        <Trophy className="h-7 w-7 text-edn-primary shrink-0" aria-hidden="true" />
        <div>
          <h1 className="text-xl font-bold text-zinc-100">Treino finalizado</h1>
          <p className="text-sm text-zinc-400">{dayName} · ainda não salvo</p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Duração', value: fmtTime(elapsed) },
          { label: 'Séries efetivas', value: `${sum.effectiveSets}`, sub: `${sum.setsDone}/${sum.setsTotal} séries` },
          { label: 'Volume', value: `${sum.volumeKg.toLocaleString('pt-BR')} kg` },
          { label: 'RIR médio', value: sum.avgRir != null ? sum.avgRir.toLocaleString('pt-BR') : '—', sub: sum.avgRir == null ? 'sem séries efetivas' : 'séries efetivas' },
        ].map(s => (
          <div key={s.label} className="rounded-xl border border-zinc-800 bg-zinc-900 p-3.5">
            <p className="text-xs text-zinc-400">{s.label}</p>
            <p className="text-xl font-black text-zinc-100 tabular-nums mt-0.5">{s.value}</p>
            {s.sub && <p className="text-[11px] text-zinc-500 mt-0.5">{s.sub}</p>}
          </div>
        ))}
      </div>

      {sum.records.length > 0 && (
        <div className="rounded-xl border border-edn-success/30 bg-edn-success/10 p-4">
          <p className="text-sm font-bold text-edn-success flex items-center gap-2"><TrendingUp className="h-4 w-4" aria-hidden="true" /> Recorde de carga</p>
          <ul className="mt-1.5 space-y-0.5">
            {sum.records.map(r => (
              <li key={r.name} className="text-sm text-zinc-200">{r.name}: <strong className="tabular-nums">{r.kg} kg</strong> <span className="text-zinc-400">(antes {r.previousKg} kg)</span></li>
            ))}
          </ul>
        </div>
      )}

      {sum.rest && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
          <p className="text-xs text-zinc-400">Descanso entre séries</p>
          <p className="text-sm text-zinc-200 mt-1">
            Média realizada <strong className="tabular-nums">{fmtTime(sum.rest.avgActualSec)}</strong> · recomendada <strong className="tabular-nums">{fmtTime(sum.rest.avgPrescribedSec)}</strong>
            <span className="text-zinc-500"> ({sum.rest.count} {sum.rest.count === 1 ? 'descanso' : 'descansos'})</span>
          </p>
        </div>
      )}
      {metrics && (metrics.avgHr || metrics.maxHr || metrics.calories) && (
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'FC média', value: metrics.avgHr ? `${metrics.avgHr}` : '—', icon: <Heart className="h-4 w-4" />, color: 'text-red-400' },
            { label: 'FC máx', value: metrics.maxHr ? `${metrics.maxHr}` : '—', icon: <Heart className="h-4 w-4" />, color: 'text-red-400' },
            { label: 'Calorias', value: metrics.calories ? `${metrics.calories}` : '—', icon: <Flame className="h-4 w-4" />, color: 'text-orange-400' },
          ].map(s2 => (
            <div key={s2.label} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-center">
              <div className={cn('flex justify-center mb-1.5', s2.color)}>{s2.icon}</div>
              <p className={cn('text-xl font-black', s2.color)}>{s2.value}</p>
              <p className="text-[10px] text-zinc-500 mt-0.5 uppercase tracking-wider">{s2.label}{(s2.label !== 'Calorias') ? ' bpm' : ' kcal'}</p>
            </div>
          ))}
        </div>
      )}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden divide-y divide-zinc-800">
        <p className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-400">Exercícios · {sum.exercisesDone}/{sum.exercisesTotal} completos</p>
        {sum.exercises.map((e, i) => {
          const complete = e.setsTotal > 0 && e.setsDone === e.setsTotal;
          return (
            <div key={exercises[i].id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="flex items-center gap-3 min-w-0">
                {complete ? <CheckCircle2 className="h-5 w-5 text-edn-success shrink-0" aria-label="Completo" /> : <Circle className="h-5 w-5 text-zinc-600 shrink-0" aria-label="Incompleto" />}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-100 truncate">{e.name}</p>
                  <p className="text-xs text-zinc-400">
                    {e.bestSet ? <>Melhor: <span className="tabular-nums">{e.bestSet.kg} kg × {e.bestSet.reps}</span></> : 'Sem série efetiva com carga'}
                    {e.loadRecord && <span className="ml-1.5 text-edn-success font-semibold">· recorde</span>}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs font-semibold text-zinc-300 tabular-nums">{e.setsDone}/{e.setsTotal} séries</p>
                {e.volumeKg > 0 && <p className="text-[11px] text-zinc-500 tabular-nums">{e.volumeKg.toLocaleString('pt-BR')} kg</p>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-2">
        <p className="text-sm font-semibold text-zinc-200">Sentiu algum desconforto?</p>
        <div className="grid grid-cols-4 gap-2">
          {([['none','Sem'],['mild','Leve'],['moderate','Moderado'],['strong','Forte']] as const).map(([k,l]) => (
            <button key={k} onClick={() => logDiscomfort(k, discomfort.region)} className={cn('py-2 rounded-lg text-xs font-semibold border', discomfort.severity===k ? 'border-edn-primary bg-edn-primary/10 text-edn-primary-soft' : 'border-zinc-700 text-zinc-400')}>{l}</button>
          ))}
        </div>
        {discomfort.severity !== 'none' && (
          <p className="text-[11px] text-zinc-500">Fica registrado quando você salvar o treino.</p>
        )}
        {discomfort.severity !== 'none' && (
          <select value={discomfort.region} aria-label="Local do desconforto" onChange={e => logDiscomfort(discomfort.severity, e.target.value)} className="w-full mt-1 bg-zinc-800 rounded-lg p-2 text-sm text-zinc-100">
            <option value="">Local (opcional)…</option>
            {['knee','shoulder','spine','hip','wrist','elbow','ankle','foot','other'].map(r => <option key={r} value={r}>{({knee:'Joelho',shoulder:'Ombro',spine:'Coluna',hip:'Quadril',wrist:'Punho',elbow:'Cotovelo',ankle:'Tornozelo',foot:'Pé',other:'Outro'} as Record<string,string>)[r]}</option>)}
          </select>
        )}
      </div>
      {/* Ações fixas no rodapé: salvar é a ação principal; descartar pede confirmação */}
      <div className="fixed bottom-0 left-0 right-0 md:left-[76px] lg:left-60 z-30 border-t border-zinc-800 bg-zinc-950/95 backdrop-blur px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+12px)]">
        <div className="max-w-2xl mx-auto flex gap-3">
          <button onClick={discard} disabled={saving} className="px-5 min-h-[52px] rounded-xl border border-zinc-700 text-zinc-300 font-semibold hover:bg-zinc-800 transition-colors disabled:opacity-50">Descartar</button>
          <button onClick={saveSession} disabled={saving} className="flex-1 min-h-[52px] rounded-xl bg-edn-primary hover:bg-edn-primary-strong disabled:opacity-60 text-edn-on-primary font-bold flex items-center justify-center gap-2 transition-colors">
            {saving ? <Loader2 className="h-5 w-5 animate-spin" aria-label="Salvando" /> : <><CheckCircle2 className="h-5 w-5" aria-hidden="true" /> Salvar treino</>}
          </button>
        </div>
      </div>
    </div>
    );
  }

  // ACTIVE
  return (
    <div className="max-w-2xl mx-auto space-y-4 animate-in fade-in-0 duration-200">

      {/* Sticky header */}
      {/* Cabeçalho da sessão (V10 Bloco 15). No celular o app esconde o próprio cabeçalho durante a
          execução (modo imersivo), então este fica sempre visível; respeita a área segura do topo. */}
      <div className="sticky top-0 z-20 bg-zinc-950/95 backdrop-blur-sm -mx-4 px-4 -mt-8 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] pb-3 border-b border-zinc-800/60 md:-mx-6 md:px-6">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <button onClick={() => router.back()} aria-label="Voltar" className="flex h-11 w-11 -ml-2 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100">
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-bold text-zinc-100 leading-tight truncate">{dayName}</p>
              <p className="text-xs text-zinc-400 mt-0.5">Exercício {currentIdx + 1} de {exercises.length}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-1.5 text-zinc-200 mr-1" aria-label={`Tempo de treino ${fmtTime(elapsed)}`}>
              <Clock className={cn('h-4 w-4', isPaused ? 'text-edn-warning' : 'text-zinc-500')} aria-hidden="true" />
              <span className={cn('font-mono font-bold text-base tabular-nums', isPaused ? 'text-edn-warning' : 'text-edn-primary')}>{fmtTime(elapsed)}</span>
              {liveHr != null && (<span className="hidden min-[400px]:flex items-center gap-1 ml-1.5 text-edn-danger"><Heart className="h-3.5 w-3.5 fill-current" aria-hidden="true" /><span className="font-mono font-bold text-sm tabular-nums">{liveHr}</span></span>)}
            </div>
            {!isPaused ? (
              <button onClick={pauseWorkout} aria-label="Pausar treino" className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-800 hover:bg-zinc-700 text-edn-warning transition-colors">
                <Pause className="h-4 w-4" />
              </button>
            ) : (
              <button onClick={resumeWorkout} aria-label="Retomar treino" className="flex h-11 w-11 items-center justify-center rounded-xl bg-edn-warning/15 hover:bg-edn-warning/25 text-edn-warning transition-colors">
                <PlayCircle className="h-4 w-4" />
              </button>
            )}
            <button onClick={endWorkout} aria-label="Encerrar treino" className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-800 hover:bg-edn-danger/20 text-zinc-400 hover:text-edn-danger transition-colors">
              <Square className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="flex gap-1" role="tablist" aria-label="Exercícios do treino">
          {exercises.map((e, i) => {
            const isDone = exStates[i]?.sets.length > 0 && exStates[i]?.sets.every(s => s.completed);
            return (
              <button key={i} onClick={() => goTo(i)} role="tab" aria-selected={i === currentIdx} aria-label={`${i + 1}. ${e.exercise.name}${isDone ? ' (concluído)' : ''}`}
                className="flex-1 py-2 -my-2 group">
                <span className={cn('block h-1.5 rounded-full transition-all', {
                  'bg-edn-primary': i === currentIdx,
                  'bg-edn-success': isDone && i !== currentIdx,
                  'bg-zinc-700 group-hover:bg-zinc-600': !isDone && i !== currentIdx,
                })} />
              </button>
            );
          })}
        </div>
      </div>

      {/* Paused overlay */}
      {isPaused && (
        <div className="rounded-2xl border border-yellow-600/30 bg-yellow-600/5 p-6 text-center space-y-3">
          <Pause className="h-8 w-8 text-yellow-400 mx-auto" />
          <p className="font-bold text-yellow-300 text-lg">Treino pausado</p>
          <p className="text-sm text-zinc-500">Descanse, hidrate-se, volte quando estiver pronto.</p>
          <button onClick={resumeWorkout} className="w-full py-3 rounded-xl bg-yellow-500/20 hover:bg-yellow-500/30 text-yellow-300 font-bold flex items-center justify-center gap-2 transition-colors">
            <PlayCircle className="h-4 w-4" /> Retomar treino
          </button>
        </div>
      )}

      {!isPaused && (
        <>
          {/* Exercise name */}
          {ex && (
            <div className="flex items-start justify-between pt-1">
              <div>
                <h1 className="text-2xl font-black text-zinc-100 leading-tight">{wave3 && substitutes[currentIdx] ? substitutes[currentIdx].name : ex.exercise.name}</h1>
                {wave3 && substitutes[currentIdx] && (
                  <p className="text-xs text-edn-primary font-semibold mt-0.5">Hoje, no lugar de {ex.exercise.name}</p>
                )}
                <p className="text-sm text-zinc-500 mt-0.5">
                  {MUSCLE_PT[ex.exercise.muscle_group] ?? ex.exercise.muscle_group}
                  {' · '}{iso ? `${ex.sets}× ${ex.reps_min}-${ex.reps_max}s` : `${ex.sets}x${ex.reps_min}-${ex.reps_max} reps`}{' · '}{iso ? 'isométrico' : (wave3 ? rirPhrase(plannedRirOf(currentIdx)) : `RIR ${plannedRirOf(currentIdx)}`)}
                </p>
                {ex.notes && <p className="text-xs text-zinc-600 mt-1 italic">{ex.notes}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-1 ml-3">
                <Link
                  href={`/app/ia?contexto=treino&ask=${encodeURIComponent(`Estou no treino ${dayName || ''}, exercício ${wave3 && substitutes[currentIdx] ? substitutes[currentIdx].name : ex.exercise.name}. `)}`}
                  aria-label="Perguntar ao Coach sobre este exercício"
                  title="Perguntar ao Coach"
                  onClick={() => saveProgressRef.current?.()}
                  className="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
                >
                  <Bot className="h-5 w-5" aria-hidden="true" />
                </Link>
                <span className={cn('mt-1 text-xs font-bold px-2.5 py-1 rounded-full', doneCount === ex.sets ? 'bg-green-500/15 text-green-400' : 'bg-zinc-800 text-zinc-400')}>
                  {doneCount}/{ex.sets}
                </span>
              </div>
            </div>
          )}

          {/* Sugestão EDN + alerta de estagnação */}
          {ex && iso && (() => {
            const pt = prevTimes[ex.exercise_id] ?? 0;
            const target = pt > 0 ? pt + 5 : ex.reps_max;
            return (
              <div className="rounded-lg border px-3 py-2.5 flex items-center gap-3 border-edn-primary/20 bg-edn-primary/5">
                <TrendingUp className="h-4 w-4 shrink-0 text-edn-primary" />
                <div>
                  <p className="text-xs font-bold text-edn-primary-soft">
                    {pt > 0 ? `Sugestão EDN: sustentar ~${target}s (progrida no tempo)` : `Isométrico — alvo ${ex.reps_min}-${ex.reps_max}s com técnica limpa`}
                  </p>
                  <p className="text-[10px] text-zinc-500">{pt > 0 ? `Último: ${pt}s — supere mantendo a técnica` : 'Sem carga e sem reps: progressão por tempo de sustentação'}</p>
                </div>
              </div>
            );
          })()}

          {ex && !iso && (() => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const p = (prescriptions as any)[ex.id];
            if (p && !p.noHistory && p.topSet) {
              return (
                <div className="rounded-lg border px-3 py-2.5 flex items-center gap-3 border-edn-primary/20 bg-edn-primary/5">
                  <TrendingUp className="h-4 w-4 shrink-0 text-edn-primary" />
                  <div>
                    {wave3 ? (
                      <>
                        <p className="text-sm font-bold text-edn-primary-soft">Sugestão: {p.topSet.weightKg} kg × {p.topSet.reps} <span className="font-semibold text-zinc-400">(série principal)</span></p>
                        {prevLoads[ex.exercise_id] ? <p className="text-xs text-zinc-400">Última vez: melhor carga {prevLoads[ex.exercise_id]} kg</p> : null}
                        <details className="text-xs text-zinc-500">
                          <summary className="cursor-pointer list-none text-edn-primary font-semibold min-h-[28px] flex items-center">Por quê?</summary>
                          <p className="mt-0.5">{naturalStrategy(p.strategy)}{p.reason ? ` — ${naturalize(p.reason)}` : ''}{p.confidence != null ? ` · confiança ${p.confidence}%` : ''}. Faixa do exercício: {ex.reps_min}–{ex.reps_max} repetições.</p>
                        </details>
                      </>
                    ) : (
                      <>
                        <p className="text-xs font-bold text-edn-primary-soft">Sugestão EDN: {p.topSet.weightKg}kg × {p.topSet.reps} (Top Set)</p>
                        <p className="text-[10px] text-zinc-600">Faixa do exercício: {ex.reps_min}–{ex.reps_max} reps</p>
                        <p className="text-[10px] text-zinc-500">{p.strategy}{p.confidence != null ? ` · confiança ${p.confidence}%` : ''}</p>
                      </>
                    )}
                  </div>
                </div>
              );
            }
            // QW-09: sem sugestão do motor, mostra a carga que o usuário guardou
            // no banner de progressão (é dele, não do motor — rotulada assim).
            if (hintKg) {
              return (
                <div className="rounded-lg border px-3 py-2.5 flex items-center gap-3 border-zinc-700 bg-zinc-900">
                  <TrendingUp className="h-4 w-4 shrink-0 text-zinc-400" />
                  <div>
                    <p className="text-xs font-bold text-zinc-200">Sua sugestão guardada: {hintKg}kg</p>
                    <p className="text-[10px] text-zinc-500">Vinda do aviso de progressão. Aparece como carga sugerida nas séries.</p>
                  </div>
                </div>
              );
            }
            // Sem histórico suficiente não há sugestão: melhor nada do que um
            // número inventado (TR-14).
            return null;
          })()}

          {/* Próxima série — foco da execução (V10 Blocos 15/17). Registro rápido sem rolar a tela.
              Sugestão só sob demanda ("Usar sugestão"); registrar usa o mesmo fluxo da tabela
              (descanso adaptativo, persistência e aprendizado inalterados). */}
          {st && ex && (() => {
            const ni = st.sets.findIndex(x => !x.completed);
            if (ni < 0) return (
              <div className="rounded-2xl border border-edn-success/30 bg-edn-success/10 p-4 flex items-center gap-3">
                <CheckCircle2 className="h-6 w-6 text-edn-success shrink-0" aria-hidden="true" />
                <div className="flex-1">
                  <p className="font-bold text-zinc-100">Exercício concluído</p>
                  <p className="text-xs text-zinc-400">{st.sets.length} séries registradas</p>
                </div>
              </div>
            );
            const s = st.sets[ni]; const conf = SET_TYPE_CONFIG[s.setType]; const sug = sugForSet[ni];
            const canLog = s.reps !== '' && Number(s.reps) > 0;
            const bigInput = 'mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-800 px-3 h-14 text-2xl font-bold tabular-nums text-zinc-100 text-center placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-edn-primary';
            return (
              <section aria-label="Próxima série" className="rounded-2xl border border-edn-primary/40 bg-zinc-900 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">Próxima série · {ni + 1} de {st.sets.length}</p>
                  <span className={cn('text-xs font-bold px-2 py-0.5 rounded-md border', conf.bg, conf.color)}>{setLabel(s.setType, wave3)}{wave3 && s.technique && TECHNIQUE_NATURAL[s.technique] ? ` · ${TECHNIQUE_NATURAL[s.technique].label}` : ''}</span>
                </div>
                {wave3 && !iso && prevLoads[ex.exercise_id] && !sug ? (
                  <p className="text-xs text-zinc-400">Última vez: melhor carga {prevLoads[ex.exercise_id]} kg</p>
                ) : null}
                <div className={cn('grid gap-3', iso ? 'grid-cols-1' : 'grid-cols-2')}>
                  {!iso && (
                    <label className="block">
                      <span className="text-xs text-zinc-400">Carga (kg)</span>
                      <input type="number" inputMode="decimal" step="0.5" min="0" value={s.weight}
                        placeholder={sug ? String(sug.weightKg) : hintKg ? String(hintKg) : '—'} onChange={e => updateSet(currentIdx, ni, 'weight', e.target.value)} className={bigInput} />
                    </label>
                  )}
                  <label className="block">
                    <span className="text-xs text-zinc-400">{iso ? `Tempo (s) · alvo ${ex.reps_min}–${ex.reps_max}` : `Reps · alvo ${ex.reps_min}–${ex.reps_max}`}</span>
                    <input type="number" inputMode="numeric" step={iso ? 5 : 1} min="0" value={s.reps}
                      placeholder={iso ? 'seg' : (sug ? String(sug.reps) : '—')} onChange={e => updateSet(currentIdx, ni, 'reps', e.target.value)} className={bigInput} />
                  </label>
                </div>
                <div>
                  <span id="rir-proxima" className="text-xs text-zinc-400 inline-flex items-center gap-1">
                    {wave3 ? 'Quantas repetições ainda conseguiria?' : 'RIR — repetições que ainda sobraram'}
                    {wave3 && <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-zinc-800 text-zinc-300" title="Isso é o RIR (repetições em reserva): quantas repetições você ainda faria com boa técnica, mas não fez." aria-label="O que é isso? É o RIR, repetições em reserva: quantas repetições você ainda faria com boa técnica, mas não fez."><Info className="h-3 w-3" aria-hidden /></span>}
                  </span>
                  <div role="radiogroup" aria-labelledby="rir-proxima" className="mt-1 grid grid-cols-5 gap-2">
                    {RIR_OPTS.map(r => (
                      <button key={r} type="button" role="radio" aria-checked={s.rir === r} onClick={() => updateSet(currentIdx, ni, 'rir', r)}
                        className={cn('h-11 rounded-xl text-base font-bold tabular-nums border transition-colors',
                          s.rir === r ? 'bg-edn-primary text-edn-on-primary border-edn-primary' : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:border-zinc-500')}>
                        {r}
                      </button>
                    ))}
                  </div>
                  <button type="button" role="radio" aria-checked={s.rir === RIR_UNKNOWN}
                    onClick={() => updateSet(currentIdx, ni, 'rir', s.rir === RIR_UNKNOWN ? '' : RIR_UNKNOWN)}
                    className={cn('mt-2 w-full h-10 rounded-xl text-sm font-semibold border transition-colors',
                      s.rir === RIR_UNKNOWN ? 'bg-zinc-700 text-zinc-100 border-zinc-500' : 'bg-zinc-900 text-zinc-400 border-zinc-700 hover:border-zinc-500')}>
                    Não sei estimar
                  </button>
                  {s.plannedRir ? <p className="mt-1 text-xs text-zinc-500">{wave3 ? `Plano: ${rirPhrase(s.plannedRir)}` : `Planejado: RIR ${s.plannedRir}`}</p> : null}
                </div>
                <div className="flex gap-2">
                  {sug && !iso && (!s.weight || !s.reps) && (
                    <button type="button" onClick={() => { if (!s.weight) updateSet(currentIdx, ni, 'weight', String(sug.weightKg)); if (!s.reps) updateSet(currentIdx, ni, 'reps', String(sug.reps)); }}
                      className="h-14 px-4 rounded-xl border border-edn-primary/50 text-edn-primary font-semibold text-sm hover:bg-edn-primary/10">
                      Usar sugestão
                    </button>
                  )}
                  <button type="button" disabled={!canLog} onClick={() => toggleComplete(currentIdx, ni)}
                    className="flex-1 h-14 rounded-xl bg-edn-primary text-edn-on-primary font-bold text-base disabled:opacity-40 flex items-center justify-center gap-2 transition-colors hover:bg-edn-primary-strong">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> Registrar série
                  </button>
                </div>
                {!canLog && <p className="text-xs text-zinc-500">Informe {iso ? 'os segundos' : 'as repetições'} feitas para registrar.</p>}
                {wave3 && (
                  <div className="flex flex-wrap gap-2 pt-1" aria-label="Mais opções da série">
                    <button type="button" onClick={() => cycleSetType(currentIdx, ni)} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-zinc-700 px-3 text-xs font-semibold text-zinc-200 hover:bg-zinc-800">
                      <Layers className="h-4 w-4" aria-hidden /> Tipo de série ▸
                    </button>
                    <button type="button" onClick={() => cycleTechnique(currentIdx, ni)} aria-pressed={!!s.technique}
                      title={s.technique && TECHNIQUE_NATURAL[s.technique] ? TECHNIQUE_NATURAL[s.technique].hint : 'Rest-pause: pausa curta e continua · Drop set: reduz a carga e continua'}
                      className={cn('inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold hover:bg-zinc-800', s.technique ? 'border-purple-400/50 text-purple-300' : 'border-zinc-700 text-zinc-200')}>
                      <Sparkles className="h-4 w-4" aria-hidden /> {s.technique && TECHNIQUE_NATURAL[s.technique] ? `Técnica: ${TECHNIQUE_NATURAL[s.technique].label}` : 'Técnica ▸'}
                    </button>
                    <button type="button" onClick={() => setSwapOpen(true)} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-zinc-700 px-3 text-xs font-semibold text-zinc-200 hover:bg-zinc-800">
                      <Repeat className="h-4 w-4" aria-hidden /> Trocar exercício ▸
                    </button>
                  </div>
                )}
              </section>
            );
          })()}

          {/* Sugestão de cargas EDN — inline por série (ver placeholders) */}
          {ex && !iso && prescriptions[ex.id] && !prescriptions[ex.id].noHistory && (() => {
            const p = prescriptions[ex.id];
            const working = (p.sets ?? []).find((x: any) => x.kind === 'working') ?? p.topSet;
            const fillAll = () => { (st?.sets ?? []).forEach((se, si) => { if (st!.sets[si].completed) return; const sg = sugForSet[si]; updateSet(currentIdx, si, 'weight', String((sg ?? working)?.weightKg ?? '')); if (!st!.sets[si].reps) updateSet(currentIdx, si, 'reps', String((sg ?? working)?.reps ?? '')); }); };
            return (
              <div className="flex items-center justify-end mb-2 text-[11px]">
                <button onClick={fillAll} className="text-edn-primary hover:text-edn-primary-soft font-bold underline">Preencher cargas sugeridas</button>
              </div>
            );
          })()}

          {/* Sets table */}
          {st && ex && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-3 pt-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">Todas as séries</p>
                {queuedSets > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-edn-warning/40 bg-edn-warning/10 px-2 py-0.5 text-[11px] font-semibold text-edn-warning" role="status" title="Séries de treinos anteriores salvas neste aparelho, aguardando conexão">
                    <Clock className="h-3 w-3" aria-hidden="true" />{queuedSets} {queuedSets === 1 ? 'série aguardando envio' : 'séries aguardando envio'}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-[68px_1fr_1fr_52px_40px] items-center gap-1.5 px-2 py-2 border-b border-zinc-800">
                <span className="text-[11px] font-bold text-zinc-500 uppercase">Tipo</span>
                <span className="text-[11px] font-bold text-zinc-500 uppercase">{iso ? '' : 'Kg'}</span>
                <span className="text-[11px] font-bold text-zinc-500 uppercase">{iso ? 'Seg' : 'Reps'}</span>
                <span className="text-[11px] font-bold text-zinc-500 uppercase text-center">RIR</span>
                <span />
              </div>
              {st.sets.map((s, si) => {
                const typeConf = SET_TYPE_CONFIG[s.setType];
                const n = si + 1;
                return (
                <div key={si} className={cn('relative grid grid-cols-[68px_1fr_1fr_52px_40px] items-center gap-1.5 px-2 py-2.5 border-b border-zinc-800/50 last:border-0 transition-colors', s.completed && 'bg-edn-success/5')}>
                  <button
                    onClick={() => !s.completed && cycleSetType(currentIdx, si)}
                    onContextMenu={(e) => { if (!s.completed) { e.preventDefault(); cycleTechnique(currentIdx, si); } }}
                    disabled={s.completed}
                    aria-label={`Série ${n}: ${setLabel(s.setType, wave3)}${s.technique ? ` (${TECHNIQUE_LABEL[s.technique]})` : ''}. Toque para mudar o tipo${wave3 ? '' : '; toque longo para marcar a técnica'}`}
                    className={cn('text-[10px] font-bold px-1.5 py-1.5 rounded-md border text-center leading-tight truncate transition-colors', typeConf.bg, typeConf.color, s.completed ? 'cursor-default opacity-70' : 'hover:brightness-110 cursor-pointer')}
                  >
                    {setLabel(s.setType, wave3, true)}
                    {s.technique && <span className="block text-[9px] font-semibold text-purple-300">{TECHNIQUE_LABEL[s.technique]}</span>}
                  </button>
                  {s.addedDuringSession && !s.completed && (
                    <button onClick={async () => { if (parseFloat(s.weight) > 0 && !(await confirm({ title: 'Remover esta série adicionada?', description: 'A carga digitada nela será perdida.', confirmLabel: 'Remover série', destructive: true }))) return; removeSet(currentIdx, si); }} className="absolute right-0.5 top-0.5 z-10 text-[11px] text-edn-danger-soft px-1.5" aria-label={`Remover a série ${n} adicionada`}>✕</button>
                  )}
                  {iso ? (
                    <span className="text-center text-xs text-zinc-600">—</span>
                  ) : (
                    <div className="relative">
                      <input type="number" inputMode="decimal" step="0.5" aria-label={`Carga da série ${n} (kg)`} placeholder={sugForSet[si] ? String(sugForSet[si]!.weightKg) : hintKg ? String(hintKg) : "--"} value={s.weight} onChange={e => updateSet(currentIdx, si, 'weight', e.target.value)} disabled={s.completed}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-800 px-2 py-2 text-sm text-zinc-100 text-center placeholder:text-zinc-700 focus:outline-none focus:ring-1 focus:ring-edn-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors" />
                      {sugForSet[si] && !s.completed && !s.weight && (
                        <button onClick={() => { updateSet(currentIdx, si, 'weight', String(sugForSet[si]!.weightKg)); if (!s.reps) updateSet(currentIdx, si, 'reps', String(sugForSet[si]!.reps)); }} aria-label={`Usar a sugestão na série ${n}`} className="absolute -top-2 -right-2 h-5 w-5 rounded-full bg-edn-primary text-edn-on-primary text-[10px] leading-none flex items-center justify-center">↳</button>
                      )}
                    </div>
                  )}
                  <input type="number" inputMode="numeric" step={iso ? 5 : 1} min="0" aria-label={iso ? `Tempo da série ${n} (segundos)` : `Repetições da série ${n}`} placeholder={iso ? "seg" : (sugForSet[si] ? String(sugForSet[si]!.reps) : "--")} value={s.reps} onChange={e => updateSet(currentIdx, si, 'reps', e.target.value)} disabled={s.completed}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-800 px-2 py-2 text-sm text-zinc-100 text-center placeholder:text-zinc-700 focus:outline-none focus:ring-1 focus:ring-edn-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors" />
                  {/* RIR só com o número (o "RIR 4" não cabia e aparecia cortado) */}
                  <select value={s.rir} onChange={e => updateSet(currentIdx, si, 'rir', e.target.value)} disabled={s.completed} aria-label={`RIR da série ${n}`}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-800 px-1 py-2 text-sm text-zinc-100 text-center focus:outline-none focus:ring-1 focus:ring-edn-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                    <option value="">—</option>
                    {RIR_OPTS.map(r => <option key={r} value={r}>{r}</option>)}
                    <option value={RIR_UNKNOWN}>?</option>
                  </select>
                  <button onClick={() => toggleComplete(currentIdx, si)} aria-pressed={s.completed}
                    aria-label={s.completed ? `Série ${n} concluída — toque para desfazer` : `Concluir a série ${n}`}
                    className="flex h-11 w-11 items-center justify-center rounded-lg mx-auto transition-colors hover:bg-zinc-800">
                    {s.completed ? <CheckCircle2 className="h-6 w-6 text-edn-success" /> : <Circle className="h-6 w-6 text-zinc-500" />}
                  </button>
                </div>
                );
              })}
            </div>
          )}

          {/* Banner de estrutura alterada (Alteração 3 — persistir no plano) */}
          {st && ex && planDirty.has(currentIdx) ? (
            <div className="mt-2 rounded-xl border border-edn-primary/40 bg-edn-primary/10 p-3">
              <p className="text-[12px] text-edn-primary-soft font-semibold">Estrutura de séries alterada</p>
              <p className="text-[11px] text-zinc-400 mt-0.5">Aplicar só nesta sessão ou salvar no plano para as próximas?</p>
              <div className="flex gap-2 mt-2">
                <button onClick={() => setPlanDirty(prev => { const n = new Set(prev); n.delete(currentIdx); return n; })} disabled={savingPlan} className="flex-1 py-2 rounded-lg border border-zinc-700 text-zinc-300 text-[12px] font-semibold disabled:opacity-50">Somente hoje</button>
                <button onClick={() => saveSetConfig(currentIdx)} disabled={savingPlan} className="flex-1 py-2 rounded-lg bg-edn-primary text-edn-on-primary text-[12px] font-semibold disabled:opacity-50">{savingPlan ? 'Salvando…' : 'Salvar no plano'}</button>
              </div>
            </div>
          ) : null}

          {/* + Adicionar série (dinâmica, validada pelo motor EDN) */}
          {st && ex ? (
            <button onClick={() => setShowAddSet(true)} className="w-full mt-1 py-2.5 rounded-xl border border-dashed border-zinc-700 text-zinc-400 text-[13px] font-semibold hover:border-edn-primary/40 hover:text-edn-primary-soft transition-colors">+ Adicionar série</button>
          ) : null}

          {/* Técnica e demonstração — recolhível; antes ficava acima das séries e as empurrava para fora da tela */}
          {st && ex && (
            <details className="group rounded-xl border border-zinc-800 bg-zinc-900 open:pb-3">
              <summary className="flex items-center gap-2 px-4 min-h-[48px] cursor-pointer list-none text-sm font-semibold text-zinc-200">
                <Bot className="h-4 w-4 text-edn-primary" aria-hidden="true" />
                Técnica e demonstração
                <ChevronRight className="h-4 w-4 ml-auto text-zinc-500 transition-transform group-open:rotate-90" aria-hidden="true" />
              </summary>
              <div className="px-4 space-y-3">
                <div className="rounded-lg border border-edn-primary/20 bg-edn-primary/5 p-3">
                  <p className="text-[11px] font-bold text-edn-primary uppercase tracking-widest mb-1.5">Coach EDN diz</p>
                  {st.tipLoading ? (
                    <div className="flex items-center gap-2 text-zinc-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span className="text-xs">Carregando dica…</span>
                    </div>
                  ) : st.tip ? (
                    <p className="text-sm text-zinc-300 leading-relaxed"><Md text={st.tip} /></p>
                  ) : (
                    <p className="text-xs text-zinc-500 italic">Dica indisponível agora (sem conexão com a IA).</p>
                  )}
                </div>
                <ExerciseDemo exercise={ex.exercise} media={motionMedia.map.get(ex.exercise_id) ?? []} variant="full" compact priority="current" contextNote={motionNote} />
                {/* TR-31: a orientação técnica do catálogo (dicas e erros comuns)
                    só aparecia na biblioteca. É na execução que ela importa —
                    e não depende da IA nem de conexão. */}
                {(() => {
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  const meta = ex.exercise as any;
                  const tips: string[] = Array.isArray(meta?.tips) ? meta.tips : [];
                  const errs: string[] = Array.isArray(meta?.common_errors) ? meta.common_errors : [];
                  if (!tips.length && !errs.length) return null;
                  return (
                    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 space-y-2">
                      {tips.length > 0 && (
                        <div>
                          <p className="text-[11px] font-bold text-emerald-300">Execução</p>
                          <ul className="mt-1 list-disc pl-4 space-y-0.5 text-xs text-zinc-300">
                            {tips.slice(0, 4).map((t) => <li key={t}>{t}</li>)}
                          </ul>
                        </div>
                      )}
                      {errs.length > 0 && (
                        <div>
                          <p className="text-[11px] font-bold text-edn-warning">Erros comuns</p>
                          <ul className="mt-1 list-disc pl-4 space-y-0.5 text-xs text-zinc-300">
                            {errs.slice(0, 4).map((t) => <li key={t}>{t}</li>)}
                          </ul>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </details>
          )}

          <BottomSheet
            open={showAddSet}
            onOpenChange={setShowAddSet}
            title="Adicionar série"
            size="sm"
            hideClose
            footer={<button type="button" onClick={() => setShowAddSet(false)} className="w-full min-h-[48px] rounded-xl border border-zinc-700 text-zinc-300 font-semibold">Cancelar</button>}
          >
            <div className="-mx-2">
              {([['aquecimento','Aquecimento','bg-sky-400'],['feeder','Feeder','bg-yellow-400'],['top','Top Set','bg-orange-400'],['working','Working Set','bg-zinc-400'],['backoff','Back-off Set','bg-emerald-400'],['corrective','Série corretiva','bg-purple-400']] as [AddSetType,string,string][]).map(([t,l,c]) => (
                <button key={t} type="button" onClick={() => addDynamicSet(t)} className="w-full flex items-center gap-3 px-4 min-h-[48px] rounded-xl text-[15px] text-zinc-100 hover:bg-zinc-800 active:bg-zinc-700 transition-colors">
                  <span className={cn('h-2.5 w-2.5 rounded-full shrink-0', c)} />{wave3 ? (SET_TYPE_NATURAL[t as SetType] ?? l) : l}
                </button>
              ))}
            </div>
          </BottomSheet>

          {/* AI Feedback */}
          {st && (st.feedbackLoading || st.feedback) && (
            <div className="rounded-xl border border-zinc-700 bg-zinc-900 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-green-500/10">
                  <Bot className="h-3.5 w-3.5 text-green-400" />
                </div>
                <span className="text-[11px] font-bold text-green-400 uppercase tracking-widest">Análise do Coach EDN</span>
              </div>
              {st.feedbackLoading ? (
                <div className="flex items-center gap-2 text-zinc-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span className="text-xs">Analisando suas séries…</span>
                </div>
              ) : (
                <p className="text-sm text-zinc-300 leading-relaxed"><Md text={st.feedback!} /></p>
              )}
            </div>
          )}

          {/* Navigation */}
          <div className="flex gap-3 pb-6">
            {currentIdx > 0 && (
              <button onClick={() => goTo(currentIdx - 1)} className="flex items-center gap-1.5 px-4 py-3 rounded-xl border border-zinc-700 text-zinc-400 font-semibold text-sm hover:bg-zinc-800 transition-colors">
                <ChevronLeft className="h-4 w-4" /> Anterior
              </button>
            )}
            {nextExForMotion && (
              <ExerciseDemo exercise={nextExForMotion} media={motionMedia.map.get(nextExForMotion.id) ?? []} variant="thumb" priority="next" />
            )}
            <button onClick={nextExercise} className="flex-1 py-3.5 rounded-xl bg-edn-primary hover:bg-edn-primary text-edn-on-primary font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-lg shadow-edn-primary/15">
              {currentIdx < exercises.length - 1
                ? <><span>Próximo exercício</span><ChevronRight className="h-4 w-4" /></>
                : <><Trophy className="h-4 w-4" /><span>Finalizar treino</span></>}
            </button>
          </div>
        </>
      )}
    {/* Onda 3 · T-10: trocar exercício durante a execução */}
      {wave3 && ex && (
        <ExecSwapSheet
          open={swapOpen}
          onOpenChange={setSwapOpen}
          currentExerciseId={ex.exercise_id}
          currentName={ex.exercise.name}
          muscleGroup={ex.exercise.muscle_group}
          onPickToday={swapToday}
          onPickPlan={dayId ? swapInPlan : undefined}
        />
      )}
    {/* Rest Timer overlay */}
      {restTimer && (
        <RestTimer
          durationSeconds={restTimer.duration}
          reasonCodes={restTimer.reasons}
          nextLabel={restTimer.next}
          nextExercise={exercises[restTimer.exIdx + 1]?.exercise ?? null}
          nextExerciseMedia={motionMedia.map.get(exercises[restTimer.exIdx + 1]?.exercise_id ?? '') ?? []}
          onRestRecorded={onRestRecorded}
          onComplete={() => setRestTimer(null)}
          onSkip={() => setRestTimer(null)}
        />
      )}
    </div>
  );
}
