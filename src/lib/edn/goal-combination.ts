// goal-combination.ts
// ─────────────────────────────────────────────────────────────────────────────
// IN-07b — Objetivos combinados (principal + secundário) com PRIORIDADE e CONFLITO.
//
// O atleta pode ter um objetivo principal (profiles.main_goal) e um secundário
// (ex.: aesthetic_goal, ou uma meta de corrida). Este motor NÃO altera prescrição:
// só classifica se os dois objetivos são compatíveis, se competem (ex.: cortar
// gordura agressivo + ganhar massa), e dá a orientação honesta — a prioridade é
// sempre do objetivo PRINCIPAL. Puro/determinístico.
// ─────────────────────────────────────────────────────────────────────────────

import { canonicalGoal, goalLabel, type CanonicalGoal } from './goal';

export type GoalConflict = 'none' | 'moderate' | 'strong';

export interface GoalReconciliation {
  primary: CanonicalGoal;
  secondary: CanonicalGoal | null;
  primaryLabel: string;
  secondaryLabel: string | null;
  conflict: GoalConflict;
  note: string;              // explicação em PT-BR
  recommendation: string;    // o que fazer, priorizando o principal
}

// Direção calórica "natural" de cada objetivo (para medir competição).
type Direction = 'deficit' | 'surplus' | 'neutral';
const DIRECTION: Record<CanonicalGoal, Direction> = {
  fat_loss: 'deficit',
  definition: 'deficit',
  recomposition: 'neutral',
  hypertrophy: 'surplus',
  mass_gain: 'surplus',
  strength: 'neutral',
  endurance: 'neutral',
  performance: 'neutral',
  health: 'neutral',
  maintenance: 'neutral',
};

// IN-07a: força, corrida e performance genérica formam a mesma família para
// efeito de conflito calórico — todas são objetivos de rendimento, não estéticos.
const PERF_FAMILY: CanonicalGoal[] = ['strength', 'endurance', 'performance'];

/**
 * Reconcilia objetivo principal + secundário. A prioridade é SEMPRE do principal:
 * em caso de conflito, a orientação é seguir o principal e tratar o secundário como
 * meta de suporte, nunca diluir os dois ao ponto de não progredir em nenhum.
 */
export function reconcileGoals(
  primaryRaw: string | null | undefined,
  secondaryRaw: string | null | undefined,
): GoalReconciliation {
  const primary = canonicalGoal(primaryRaw);
  const hasSecondary = !!(secondaryRaw && String(secondaryRaw).trim());
  const secondary = hasSecondary ? canonicalGoal(secondaryRaw) : null;
  const primaryLabel = goalLabel(primaryRaw);
  const secondaryLabel = hasSecondary ? goalLabel(secondaryRaw) : null;

  if (!secondary || secondary === primary) {
    return {
      primary, secondary, primaryLabel, secondaryLabel,
      conflict: 'none',
      note: hasSecondary ? 'Objetivo secundário igual ao principal — nenhum conflito.' : 'Apenas o objetivo principal definido.',
      recommendation: `Seguir o plano para ${primaryLabel}.`,
    };
  }

  const dP = DIRECTION[primary];
  const dS = DIRECTION[secondary];

  // Déficit × superávit = conflito forte (não dá para cortar gordura agressivo e
  // ganhar massa ao mesmo tempo sem virar recomposição/periodização).
  if ((dP === 'deficit' && dS === 'surplus') || (dP === 'surplus' && dS === 'deficit')) {
    return {
      primary, secondary, primaryLabel, secondaryLabel,
      conflict: 'strong',
      note: `${primaryLabel} e ${secondaryLabel} puxam as calorias em direções opostas (déficit × superávit).`,
      recommendation: `Prioridade do objetivo principal (${primaryLabel}). Para perseguir os dois, considere recomposição ou alternar blocos (um objetivo por fase) — tentar os dois ao mesmo tempo compromete ambos.`,
    };
  }

  // Um lado puxa calorias (déficit/superávit) e o outro é performance/neutro =
  // conflito moderado: o objetivo calórico manda, mas o secundário pede ajuste.
  if ((dP === 'deficit' || dP === 'surplus') && PERF_FAMILY.includes(secondary)) {
    return {
      primary, secondary, primaryLabel, secondaryLabel,
      conflict: 'moderate',
      note: `${secondaryLabel} (performance) convive com ${primaryLabel}, mas ${dP === 'deficit' ? 'o déficit pode limitar o rendimento nos treinos longos' : 'o volume de endurance dilui parte do superávit'}.`,
      recommendation: `Manter o foco em ${primaryLabel}; ${dP === 'deficit' ? 'manter o déficit moderado e carboidrato ao redor dos treinos-chave' : 'manter o superávit modesto e o volume de corrida controlado'}.`,
    };
  }
  if (PERF_FAMILY.includes(primary) && (dS === 'deficit' || dS === 'surplus')) {
    return {
      primary, secondary, primaryLabel, secondaryLabel,
      conflict: 'moderate',
      note: `O objetivo principal é performance; ${secondaryLabel} entra como meta estética de suporte.`,
      recommendation: `Priorizar a disponibilidade energética para a performance; buscar ${secondaryLabel} de forma gradual, sem comprometer o treino.`,
    };
  }

  // Ambos neutros ou compatíveis (ex.: manutenção + performance, recomposição + manutenção).
  return {
    primary, secondary, primaryLabel, secondaryLabel,
    conflict: 'none',
    note: `${primaryLabel} e ${secondaryLabel} são compatíveis.`,
    recommendation: `Seguir o plano para ${primaryLabel}, com ${secondaryLabel} como objetivo de suporte.`,
  };
}
