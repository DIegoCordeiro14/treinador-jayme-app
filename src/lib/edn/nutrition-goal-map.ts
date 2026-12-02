// nutrition-goal-map.ts
// ─────────────────────────────────────────────────────────────────────────────
// v-Nutrição §3 — Fonte ÚNICA de conversão objetivo → fase nutricional.
//
// Nenhuma rota deve interpretar strings de objetivo manualmente. Toda conversão
// passa por normalizeGoal() (objetivo canônico) e deriveGoalPhase() (NutritionPhase).
// Corrige o mapeamento incoerente anterior (hypertrophy/muscle_gain caíam no default
// silenciosamente; 'cutting' ia para 'definicao'). Puro/determinístico.
// ─────────────────────────────────────────────────────────────────────────────

import type { NutritionPhase } from './nutrition-autopilot';
import { canonicalGoal as edenGoal, GOAL_VOCABULARY, type NutritionGoalKey } from './goal';

// Objetivo canônico (inglês) usado internamente pelos motores.
export type CanonicalGoal = NutritionGoalKey;

// objetivo canônico → fase nutricional (valores PT-BR do NutritionPhase existente)
const CANONICAL_TO_PHASE: Record<CanonicalGoal, NutritionPhase> = {
  weight_loss: 'cutting',
  definition: 'definicao',
  hypertrophy: 'hipertrofia',
  lean_bulk: 'lean_bulk',
  recomposition: 'recomposicao',
  performance: 'performance',
  maintenance: 'manutencao',
};

export function normalizeGoal(raw: string | null | undefined): CanonicalGoal {
  // IN-07a: uma só tabela de sinônimos, em goal.ts. Este módulo continua dono do
  // VOCABULÁRIO da nutrição ('weight_loss', 'lean_bulk'…), mas não decide mais
  // sozinho o que cada string significa.
  return GOAL_VOCABULARY[edenGoal(raw)].nutrition;
}

export function deriveGoalPhase(raw: string | null | undefined): NutritionPhase {
  return CANONICAL_TO_PHASE[normalizeGoal(raw)];
}

// Conveniência: rótulo humano do objetivo canônico.
export const CANONICAL_GOAL_LABEL: Record<CanonicalGoal, string> = {
  weight_loss: 'Emagrecimento', definition: 'Definição', hypertrophy: 'Hipertrofia',
  lean_bulk: 'Lean Bulk', recomposition: 'Recomposição', performance: 'Performance',
  maintenance: 'Manutenção',
};
