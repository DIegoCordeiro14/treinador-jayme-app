// src/lib/edn/session-duration.ts
// ─────────────────────────────────────────────────────────────────────────────
// TR-23 — duração estimada da sessão. PURO.
//
// O app pedia ao atleta "quanto tempo você tem por sessão" e nunca usava a
// resposta: o plano era validado com `sessionDurationOk: true` fixo no código.
// Um plano de 5 exercícios × 4 séries com 120 s de descanso passa de 50 minutos
// só em descanso — e quem tem 45 min abandona o treino no meio, que é a pior
// forma de "respeitar o volume".
//
// A conta é simples e explicável: tempo de execução por série + descanso
// prescrito, mais as preparatórias (aquecimento/feeder), que existem na tela e
// também consomem tempo.
// ─────────────────────────────────────────────────────────────────────────────

import { autoSetTypes, isPreparatorySetType } from './set-types';

/** Segundos de execução de uma série efetiva (8–12 reps com controle). */
export const SECONDS_PER_EFFECTIVE_SET = 40;
/** Preparatórias são mais curtas e com descanso menor. */
export const SECONDS_PER_PREP_SET = 25;
export const PREP_REST_SECONDS = 45;
/** Transição entre exercícios (ajustar máquina, caminhar, montar carga). */
export const TRANSITION_SECONDS = 60;
/** Tolerância sobre o tempo declarado (um plano de 45 min pode levar 50). */
export const DURATION_TOLERANCE = 1.1;

export interface DurationExercise {
  /** Séries EFETIVAS prescritas (o que o gerador conta como volume). */
  sets: number;
  restSeconds?: number | null;
  isCompound?: boolean | null;
  experience?: 'beginner' | 'intermediate' | 'advanced' | null;
}

export function estimateSessionSeconds(exercises: DurationExercise[]): number {
  let total = 0;
  for (const e of exercises) {
    const n = Math.max(1, Math.floor(e.sets) || 1);
    const rest = e.restSeconds != null && e.restSeconds > 0 ? e.restSeconds : (e.isCompound === false ? 75 : 90);
    const lines = autoSetTypes(n, { isCompound: e.isCompound ?? null, experience: e.experience ?? null });
    for (const t of lines) {
      total += isPreparatorySetType(t)
        ? SECONDS_PER_PREP_SET + PREP_REST_SECONDS
        : SECONDS_PER_EFFECTIVE_SET + rest;
    }
    total += TRANSITION_SECONDS;
  }
  // O último descanso não conta: o treino acabou.
  return Math.max(0, total - TRANSITION_SECONDS);
}

export function estimateSessionMinutes(exercises: DurationExercise[]): number {
  return Math.round(estimateSessionSeconds(exercises) / 60);
}

export interface DurationVerdict {
  estimatedMinutes: number;
  availableMinutes: number | null;
  withinBudget: boolean;
  overBy: number;
  /** Quantas séries efetivas cortar para caber (0 = nenhuma). */
  setsToCut: number;
  note: string;
}

/**
 * Compara a duração estimada com o tempo que o atleta declarou ter. Quando não
 * cabe, diz QUANTAS séries efetivas sobram — cortar volume não essencial é
 * melhor do que encurtar o descanso, que é o que sustenta a qualidade da série.
 */
export function checkSessionDuration(exercises: DurationExercise[], availableMinutes: number | null): DurationVerdict {
  const estimatedMinutes = estimateSessionMinutes(exercises);
  if (availableMinutes == null || availableMinutes <= 0) {
    return { estimatedMinutes, availableMinutes: null, withinBudget: true, overBy: 0, setsToCut: 0, note: `Duração estimada: ${estimatedMinutes} min (sem tempo declarado no perfil).` };
  }
  const budget = availableMinutes * DURATION_TOLERANCE;
  const withinBudget = estimatedMinutes <= budget;
  const overBy = withinBudget ? 0 : Math.round(estimatedMinutes - budget);
  // custo médio de uma série efetiva, para dizer quantas cortar
  const avgRest = exercises.length
    ? exercises.reduce((a, e) => a + (e.restSeconds != null && e.restSeconds > 0 ? e.restSeconds : 90), 0) / exercises.length
    : 90;
  const perSetMin = (SECONDS_PER_EFFECTIVE_SET + avgRest) / 60;
  const setsToCut = withinBudget ? 0 : Math.ceil(overBy / perSetMin);
  return {
    estimatedMinutes, availableMinutes, withinBudget, overBy, setsToCut,
    note: withinBudget
      ? `Duração estimada: ${estimatedMinutes} min, dentro dos ${availableMinutes} min disponíveis.`
      : `Duração estimada: ${estimatedMinutes} min para ${availableMinutes} min disponíveis — ${overBy} min a mais (~${setsToCut} série(s) efetiva(s) a cortar). Reduza volume não essencial, não o descanso.`,
  };
}

export interface TrimmableExercise {
  exerciseId: string;
  sets: number;
  restSeconds?: number | null;
  isCompound?: boolean | null;
  muscle_group?: string | null;
}

export interface TrimResult<T extends TrimmableExercise> {
  exercises: T[];
  removedSets: number;
  note: string | null;
}

/**
 * TR-23 — reparo determinístico: corta VOLUME NÃO ESSENCIAL até a sessão caber
 * no tempo do atleta. A ordem do corte é a do curso: isolado antes de composto,
 * grupo não prioritário antes de prioritário, e nunca abaixo de 2 séries
 * efetivas por exercício (menos que isso não é estímulo, é presença).
 */
export function trimToDuration<T extends TrimmableExercise>(
  exercises: T[],
  availableMinutes: number | null,
  opts?: { priorityMuscles?: string[]; experience?: 'beginner' | 'intermediate' | 'advanced' | null; minSetsPerExercise?: number },
): TrimResult<T> {
  if (availableMinutes == null || availableMinutes <= 0 || !exercises.length) {
    return { exercises, removedSets: 0, note: null };
  }
  const minSets = opts?.minSetsPerExercise ?? 2;
  const priority = new Set(opts?.priorityMuscles ?? []);
  const out = exercises.map((e) => ({ ...e }));
  const budget = availableMinutes * DURATION_TOLERANCE;
  let removed = 0;

  // candidatos ordenados pelo que é mais dispensável
  const order = () => out
    .map((e, idx) => ({ idx, e }))
    .filter(({ e }) => e.sets > minSets)
    .sort((a, b) => {
      const pa = priority.has(a.e.muscle_group ?? '') ? 1 : 0;
      const pb = priority.has(b.e.muscle_group ?? '') ? 1 : 0;
      if (pa !== pb) return pa - pb;                       // não prioritário primeiro
      const ca = a.e.isCompound === true ? 1 : 0;
      const cb = b.e.isCompound === true ? 1 : 0;
      if (ca !== cb) return ca - cb;                       // isolado primeiro
      return b.e.sets - a.e.sets;                          // quem tem mais séries
    });

  let guard = 0;
  while (estimateSessionMinutes(out.map((e) => ({ sets: e.sets, restSeconds: e.restSeconds, isCompound: e.isCompound, experience: opts?.experience ?? null }))) > budget && guard++ < 200) {
    const cands = order();
    if (!cands.length) break;
    out[cands[0].idx].sets -= 1;
    removed++;
  }

  return {
    exercises: out,
    removedSets: removed,
    note: removed > 0
      ? `Sessão ajustada ao seu tempo (${availableMinutes} min): ${removed} série(s) de volume não essencial a menos, mantendo compostos, prioridades e o descanso.`
      : null,
  };
}
