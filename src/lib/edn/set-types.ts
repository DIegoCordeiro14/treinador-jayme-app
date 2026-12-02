// src/lib/edn/set-types.ts
// ─────────────────────────────────────────────────────────────────────────────
// TR-17/TR-01/TR-04/TR-05 — vocabulário ÚNICO de tipo de série. PURO.
//
// Havia quatro vocabulários para a mesma coisa: a tela e o banco em português
// ('aquecimento', 'top'), o motor de descanso em inglês ('warmup'), o módulo de
// progressão com 'topset' e o de estímulo com a sua própria união. Cada mapa
// cobria um conjunto diferente de apelidos, então 'topset' virava 'working' num
// lugar e Top Set em outro — e as garantias escritas na documentação ("warm-up
// não conta como volume") valiam só onde o mapa certo estava sendo usado.
//
// Aqui ficam: o enum do banco/UI, o do motor, a tradução entre eles, quem conta
// como volume efetivo, e os dois geradores que a tela de execução usa (que antes
// viviam dentro da própria página e eram lidos por regex pela auditoria).
// ─────────────────────────────────────────────────────────────────────────────

import { safeTargetRir } from './rir-rpe-engine';

/** Vocabulário do banco e da interface (PT-BR). É o canônico. */
export const UI_SET_TYPES = ['aquecimento', 'feeder', 'top', 'working', 'backoff', 'corrective'] as const;
export type UiSetType = typeof UI_SET_TYPES[number];

/** Vocabulário dos motores (inglês), como o adaptive-rest-engine fala. */
export const ENGINE_SET_TYPES = ['warmup', 'feeder', 'top', 'working', 'backoff', 'corrective'] as const;
export type EngineSetType = typeof ENGINE_SET_TYPES[number];

/** Todo apelido já visto no app/banco/IA → tipo canônico. */
export const SET_TYPE_ALIASES: Record<string, UiSetType> = {
  aquecimento: 'aquecimento', warmup: 'aquecimento', 'warm-up': 'aquecimento', warm_up: 'aquecimento', aquec: 'aquecimento',
  feeder: 'feeder', aproximacao: 'feeder', 'aproximação': 'feeder',
  top: 'top', topset: 'top', top_set: 'top', 'top-set': 'top', pesada: 'top',
  working: 'working', trabalho: 'working', efetiva: 'working', normal: 'working',
  backoff: 'backoff', back_off: 'backoff', 'back-off': 'backoff', 'back off': 'backoff',
  corrective: 'corrective', corretiva: 'corrective',
};

const UI_TO_ENGINE: Record<UiSetType, EngineSetType> = {
  aquecimento: 'warmup', feeder: 'feeder', top: 'top',
  working: 'working', backoff: 'backoff', corrective: 'corrective',
};

/** Tipos que CONTAM como volume efetivo (o que o gerador prescreve como série). */
export const EFFECTIVE_SET_TYPES: readonly UiSetType[] = ['top', 'working', 'backoff'];
/** Tipos preparatórios: existem na tela, nunca entram no volume. */
export const PREPARATORY_SET_TYPES: readonly UiSetType[] = ['aquecimento', 'feeder'];

export function normalizeSetType(raw: string | null | undefined): UiSetType {
  const k = String(raw ?? '').toLowerCase().trim().normalize('NFD').replace(/[̀-ͯ]/g, '');
  // o alias vem com acento nas chaves em PT; compara sem acento dos dois lados
  for (const [alias, canon] of Object.entries(SET_TYPE_ALIASES)) {
    if (alias.normalize('NFD').replace(/[̀-ͯ]/g, '') === k) return canon;
  }
  return 'working'; // desconhecido conta como trabalho — nunca como preparatória
}

export function toEngineSetType(raw: string | null | undefined): EngineSetType {
  return UI_TO_ENGINE[normalizeSetType(raw)];
}

/** Conta como volume? Única resposta do app para qualquer grafia. */
export function isEffectiveSetType(raw: string | null | undefined): boolean {
  return (EFFECTIVE_SET_TYPES as readonly string[]).includes(normalizeSetType(raw));
}

export function isPreparatorySetType(raw: string | null | undefined): boolean {
  return (PREPARATORY_SET_TYPES as readonly string[]).includes(normalizeSetType(raw));
}

export const SET_TYPE_LABEL_PT: Record<UiSetType, string> = {
  aquecimento: 'Aquecimento', feeder: 'Feeder', top: 'Top Set',
  working: 'Working', backoff: 'Back-off', corrective: 'Corretiva',
};

// ── Montagem das séries da sessão ────────────────────────────────────────────

export type Experience = 'beginner' | 'intermediate' | 'advanced';

export interface SetPlanContext {
  /** Exercício composto. null/undefined = desconhecido (tratado como composto). */
  isCompound?: boolean | null;
  experience?: Experience | null;
  /**
   * TR-03/TR-05 — estrutura vinda do PLANO (workout_exercise_sets). Quando
   * existe, manda: é a prescrição, não um padrão.
   */
  prescribed?: { setType?: string | null; targetRir?: number | null }[] | null;
}

export interface SetDraft {
  setType: UiSetType;
  /** RIR prescrito para esta série. */
  plannedRir: string;
  /**
   * TR-04 — RIR RELATADO, e começa VAZIO. Pré-encher com o planejado tornava
   * impossível distinguir "o atleta confirmou RIR 2" de "o atleta não tocou no
   * campo", e progressão, descanso adaptativo e fadiga aprendiam do planejado
   * como se fosse medição.
   */
  rir: string;
  weight: string;
  reps: string;
  completed: boolean;
}

/**
 * TR-01 — `count` são as séries EFETIVAS prescritas pelo gerador (= o volume
 * contado). Aquecimento e feeder são ADICIONADOS à parte e não contam: antes
 * eram descontados do total, e um plano de 13 séries de peito entregava 8.
 *
 * TR-05 — Top Set só onde faz sentido: iniciante e exercício isolado recebiam
 * Top Set automático (Elevação Lateral de iniciante a RIR 2).
 */
export function autoSetTypes(count: number, ctx?: SetPlanContext): UiSetType[] {
  const prescribed = ctx?.prescribed;
  if (prescribed && prescribed.length > 0) {
    return prescribed.map((p) => normalizeSetType(p.setType));
  }
  const n = Math.max(1, Math.floor(count) || 1);
  const compound = ctx?.isCompound !== false; // desconhecido = composto (conservador)
  const warm: UiSetType[] = compound
    ? (n >= 4 ? ['aquecimento', 'feeder'] : n >= 2 ? ['aquecimento'] : [])
    : (n >= 3 ? ['aquecimento'] : []);
  const topAllowed = compound && ctx?.experience !== 'beginner';
  const effective: UiSetType[] = [];
  for (let i = 0; i < n; i++) effective.push(topAllowed && i === 0 ? 'top' : 'working');
  return [...warm, ...effective];
}

/** RIR prescrito por tipo de série, respeitando o piso de segurança por nível. */
export function plannedRirFor(setType: UiSetType, ctx?: SetPlanContext): number {
  const base = setType === 'aquecimento' ? 4 : setType === 'feeder' ? 3 : setType === 'top' ? 2 : setType === 'backoff' ? 3 : 2;
  if (setType === 'aquecimento' || setType === 'feeder') return base;
  // TR-05: safeTargetRir existia e não decidia nada. Iniciante em composto nunca
  // sai abaixo de RIR 3 — treinar na falha sem técnica consolidada é risco, não
  // intensidade.
  return safeTargetRir(ctx?.experience ?? 'intermediate', ctx?.isCompound !== false, base);
}

export function defaultSets(count: number, ctx?: SetPlanContext): SetDraft[] {
  const types = autoSetTypes(count, ctx);
  const prescribed = ctx?.prescribed;
  return types.map((t, i) => {
    const fromPlan = prescribed?.[i]?.targetRir;
    const rir = fromPlan != null
      ? safeTargetRir(ctx?.experience ?? 'intermediate', ctx?.isCompound !== false, fromPlan)
      : plannedRirFor(t, ctx);
    return { setType: t, plannedRir: String(rir), rir: '', weight: '', reps: '', completed: false };
  });
}
