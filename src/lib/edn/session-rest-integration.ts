// src/lib/edn/session-rest-integration.ts
// ─────────────────────────────────────────────────────────────────────────────
// Coach EDN V9 — ponte entre a tela de execução e os motores de descanso
// (Blocos 14/15/16/49). PURO/DETERMINÍSTICO, sem I/O: a página passa o estado
// da sessão e recebe a prescrição + o registro de resultado do descanso.
//
// - Traduz o tipo de série da UI (aquecimento/feeder/top/...) para o do motor.
// - Deriva ExerciseRestMeta do exercício (padrão de movimento por nome/grupo).
//   São ESTIMATIVAS documentadas, não medições.
// - Fadiga da sessão = estimativa pelo nº de séries efetivas já feitas.
// - Aprendizado individual vem de learnRestPreference (rest_prescription_history).
// ─────────────────────────────────────────────────────────────────────────────

import { prescribeRest, type ExerciseRestMeta, type RestPrescription, type SetType, type SetTechnique, type RestContext } from './adaptive-rest-engine';
import { learnRestPreference, type RestLearningResult, type RestObservation } from './rest-response-profile';
import { classifyPattern } from './exercise-rotation-engine';
import { toEngineSetType as toCanonEngineSetType, isEffectiveSetType as canonIsEffective } from './set-types';

export const REST_RULE_VERSION = 'v9-rest-1';

// TR-17: a tradução UI → motor vive em set-types.ts (vocabulário único). Este
// mapa local cobria 7 grafias e ignorava 'topset'/'top_set'/'back-off', que a IA
// e planos antigos usam — e o que não casava virava 'working' em silêncio.
export function toEngineSetType(uiType: string): SetType {
  return toCanonEngineSetType(uiType) as SetType;
}

// RS-08: técnica da série vinda da UI/plano → técnica do motor.
const UI_TO_TECHNIQUE: Record<string, SetTechnique> = {
  rest_pause: 'rest_pause', 'rest-pause': 'rest_pause', restpause: 'rest_pause',
  drop: 'drop_set', drop_set: 'drop_set', dropset: 'drop_set', 'drop-set': 'drop_set',
  normal: 'normal', '': 'normal',
};
export function toEngineTechnique(uiTechnique: string | null | undefined): SetTechnique {
  return UI_TO_TECHNIQUE[(uiTechnique ?? '').toLowerCase().trim()] ?? 'normal';
}

export function isEffectiveSetType(uiType: string): boolean {
  return canonIsEffective(uiType);
}

export interface RestExerciseInfo {
  name: string;
  muscle_group: string;
  equipment?: string | null;
  difficulty?: string | null;
  is_compound?: boolean | null;
}

// Demanda sistêmica por padrão de movimento (heurística provisória, 0..1).
const SYSTEMIC_BY_PATTERN: Record<string, number> = {
  squat: 0.85, hinge: 0.85, lunge: 0.65,
  horizontal_push: 0.6, vertical_push: 0.6, horizontal_pull: 0.6, vertical_pull: 0.6,
  isolation: 0.2, other: 0.4,
};
const TECHNICAL_BY_DIFFICULTY: Record<string, number> = { beginner: 0.3, intermediate: 0.5, advanced: 0.75 };

export function exerciseRestMeta(ex: RestExerciseInfo): ExerciseRestMeta {
  const profile = classifyPattern({
    id: '', name: ex.name ?? '', muscle_group: ex.muscle_group ?? '',
    equipment: ex.equipment ?? '', is_compound: ex.is_compound ?? undefined,
  });
  const isIsolation = profile.pattern === 'isolation';
  const isCompound = !isIsolation && (profile.compound || profile.pattern !== 'other');
  return {
    isCompound,
    isIsolation,
    systemicDemand: SYSTEMIC_BY_PATTERN[profile.pattern] ?? 0.4,
    technicalDifficulty: TECHNICAL_BY_DIFFICULTY[ex.difficulty ?? ''] ?? 0.5,
  };
}

/** Série como a tela guarda (strings dos inputs). */
export interface SessionSetLite {
  setType: string;
  weight: string;
  reps: string;
  rir: string;
  plannedRir?: string | null;
  completed: boolean;
  technique?: string | null;   // RS-08: 'rest_pause' | 'drop_set' | 'normal'
}

const num = (v: string | null | undefined): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const sameLoad = (a: number | null, b: number | null) => a != null && b != null && Math.abs(a - b) <= 0.01;

export interface SessionRestInput {
  exerciseId: string;
  exercise: RestExerciseInfo;
  sets: SessionSetLite[];          // séries do exercício atual (já com a concluída marcada)
  completedIdx: number;            // índice da série recém-concluída
  effectiveSetsDoneInSession: number;
  observations: RestObservation[]; // histórico do atleta (todas ou só deste exercício)
  context?: RestContext;           // RS-18: fase/objetivo (opcional)
  /**
   * RS-10 — exercício que vem DEPOIS deste, e o tipo da primeira série dele.
   * Quando a última série do exercício atual termina, o descanso que importa é o
   * que o PRÓXIMO exercício exige: acabar a rosca e ir para o agachamento pesado
   * não é um descanso de rosca. Sem isto, a transição era tratada como se fosse
   * mais uma série do mesmo exercício.
   */
  nextExercise?: RestExerciseInfo | null;
  nextExerciseFirstSetType?: string | null;
}

export interface SessionRestResult {
  prescription: RestPrescription;
  nextSetIdx: number | null;       // null = próxima série é de outro exercício
  learning: RestLearningResult;
  fatigueLevel: number;
}

// Estimativa simples e conservadora de fadiga da sessão (não é medição).
export function estimateSessionFatigue(effectiveSetsDone: number): number {
  return Math.max(0, Math.min(1, effectiveSetsDone / 24));
}

export function prescribeSessionRest(i: SessionRestInput): SessionRestResult {
  const done = i.sets[i.completedIdx];
  const doneType = toEngineSetType(done.setType);
  const load = num(done.weight), reps = num(done.reps);

  // queda de rendimento: série anterior do MESMO tipo, mesma carga, ≥2 reps a menos
  let performanceDropVsPrev = false;
  for (let k = i.completedIdx - 1; k >= 0; k--) {
    const p = i.sets[k];
    if (!p.completed || toEngineSetType(p.setType) !== doneType) continue;
    const pr = num(p.reps);
    if (sameLoad(num(p.weight), load) && pr != null && reps != null && reps <= pr - 2) performanceDropVsPrev = true;
    break;
  }

  let nextSetIdx: number | null = null;
  for (let k = i.completedIdx + 1; k < i.sets.length; k++) if (!i.sets[k].completed) { nextSetIdx = k; break; }
  // RS-10: sem próxima série neste exercício, a próxima é a primeira série do
  // PRÓXIMO exercício — com o papel dela e a demanda dele.
  const isTransition = nextSetIdx == null;
  const nextType: SetType = nextSetIdx != null
    ? toEngineSetType(i.sets[nextSetIdx].setType)
    : (i.nextExerciseFirstSetType ? toEngineSetType(i.nextExerciseFirstSetType) : 'working');
  const nextExerciseMeta = isTransition && i.nextExercise ? exerciseRestMeta(i.nextExercise) : null;

  // RS-08: técnica da série concluída + se a próxima é continuação da MESMA técnica.
  const doneTechnique = toEngineTechnique(done.technique);
  const nextTechnique = nextSetIdx != null ? toEngineTechnique(i.sets[nextSetIdx].technique) : 'normal';
  const sameTechniqueContinuation = (doneTechnique === 'rest_pause' || doneTechnique === 'drop_set') && nextTechnique === doneTechnique;

  const fatigueLevel = estimateSessionFatigue(i.effectiveSetsDoneInSession);
  const learning = learnRestPreference(i.observations, i.exerciseId, doneType);

  const prescription = prescribeRest(
    exerciseRestMeta(i.exercise),
    { setType: doneType, plannedRir: num(done.plannedRir), actualRir: num(done.rir), reps, load, performanceDropVsPrev, technique: doneTechnique },
    { setType: nextType, isEffective: canonIsEffective(nextType), sameTechniqueContinuation, nextExercise: nextExerciseMeta },
    { level: fatigueLevel },
    { learnedPreferredSeconds: learning.learnedPreferredSeconds, sampleSize: learning.sampleSize },
    i.context ?? {},
  );
  return { prescription, nextSetIdx, learning, fatigueLevel };
}

// ── Registro do resultado do descanso (alimenta o aprendizado — Bloco 15) ──────

export type PerformanceChange = 'maintained' | 'improved' | 'dropped' | 'not_comparable';

/** Descanso iniciado após uma série, aguardando a série seguinte para fechar o par. */
export interface PendingRest {
  exerciseId: string;
  setType: SetType;               // tipo da série ANTERIOR ao descanso (chave do aprendizado)
  prescribedSeconds: number;
  actualSeconds: number | null;   // preenchido quando o timer encerra
  previousLoad: number | null;
  previousReps: number | null;
  previousRir: number | null;
}

export function pendingRestFrom(exerciseId: string, set: SessionSetLite, prescribedSeconds: number): PendingRest {
  return {
    exerciseId, setType: toEngineSetType(set.setType), prescribedSeconds, actualSeconds: null,
    previousLoad: num(set.weight), previousReps: num(set.reps), previousRir: num(set.rir),
  };
}

export function classifyPerformanceChange(
  prev: { load: number | null; reps: number | null; rir: number | null },
  next: { load: number | null; reps: number | null; rir: number | null },
): PerformanceChange {
  if (prev.load != null && next.load != null && !sameLoad(prev.load, next.load)) return 'not_comparable';
  if (prev.reps != null && next.reps != null) {
    if (next.reps > prev.reps) return 'improved';
    return next.reps >= prev.reps - 1 ? 'maintained' : 'dropped';
  }
  if (prev.rir != null && next.rir != null) return next.rir >= prev.rir - 1 ? 'maintained' : 'dropped';
  return 'not_comparable';
}

export interface RestOutcomeRow {
  exerciseId: string;
  setType: SetType;
  prescribedSeconds: number;
  actualSeconds: number;
  ruleVersion: string;
  previousLoad: number | null; nextLoad: number | null;
  previousReps: number | null; nextReps: number | null;
  previousRir: number | null; nextRir: number | null;
  performanceChange: PerformanceChange;
}

/**
 * Fecha o par descanso→próxima série. Só registra quando a próxima série é do
 * MESMO exercício e o descanso realizado foi medido; caso contrário devolve null
 * (não atribui ao descanso o que não é comparável).
 */
export function closeRestOutcome(pending: PendingRest | null, exerciseId: string, nextSet: SessionSetLite): RestOutcomeRow | null {
  if (!pending || pending.exerciseId !== exerciseId || pending.actualSeconds == null) return null;
  const next = { load: num(nextSet.weight), reps: num(nextSet.reps), rir: num(nextSet.rir) };
  return {
    exerciseId, setType: pending.setType,
    prescribedSeconds: pending.prescribedSeconds, actualSeconds: pending.actualSeconds,
    ruleVersion: REST_RULE_VERSION,
    previousLoad: pending.previousLoad, nextLoad: next.load,
    previousReps: pending.previousReps, nextReps: next.reps,
    previousRir: pending.previousRir, nextRir: next.rir,
    performanceChange: classifyPerformanceChange(
      { load: pending.previousLoad, reps: pending.previousReps, rir: pending.previousRir }, next),
  };
}
