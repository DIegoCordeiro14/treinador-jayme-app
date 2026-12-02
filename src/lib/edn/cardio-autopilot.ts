/**
 * Cardio Autopilot — EDN V6.5 (Pilar 7)
 * Prescreve e progride o cardio automaticamente a partir de:
 *  - BF% / objetivo (quanto cardio é necessário)
 *  - Semanas de adesão (progressão gradual: 3x20min → 4x25min → 5x35min)
 *  - Recuperação atual (corta cardio quando a prontidão está baixa)
 */

import type { RecoveryState } from './recovery-engine';

/** CA-13 — objetivos em que o ferro é a prioridade e o cardio é o mínimo efetivo. */
export const STRENGTH_FIRST_GOALS = /hyper|hipert|massa|bulk/i;

/** Velocidade suposta de Z2 (caminhada rápida/trote leve) quando não há pace real. */
export const ASSUMED_Z2_KMH = 9;

export interface CardioAutopilotInput {
  mainGoal: string | null;          // fat_loss | hypertrophy | recomposition | performance
  bodyFatPct: number | null;
  gender: string | null;
  weeksOnPlan: number;              // semanas desde o início do plano ativo (>=0)
  recovery: RecoveryState | null;
  cardioKmThisWeek: number;
  cardioSessionsThisWeek: number;
  /**
   * CA-13 — prioridade já resolvida pelo plano. O teto de hipertrofia (≤3×30) vive
   * AQUI, numa só função: antes o autopilot dizia 3×35 e o cardio-plan 3×30 para a
   * mesma pessoa, na mesma tela.
   */
  priority?: 'hypertrophy_first' | 'race_first' | 'balanced' | null;
  /** CA-10 — pace habitual real (min/km); sem ele a meta de km usa a velocidade suposta. */
  habitualPaceMinPerKm?: number | null;
}

export interface CardioPrescription {
  sessionsPerWeek: number;
  minutesPerSession: number;
  intensity: 'zona2' | 'zona2_3' | 'intervalado_leve';
  weeklyTargetKm: number;
  phaseLabel: string;        // ex: "Fase 2 (semanas 4-7)"
  explanation: string[];     // Camada 2
  adjustedForRecovery: boolean;
}

export function computeCardioPrescription(input: CardioAutopilotInput): CardioPrescription {
  const explanation: string[] = [];
  const isCutting = input.mainGoal === 'fat_loss' || input.mainGoal === 'recomposition';
  const highBf = input.bodyFatPct != null && (input.gender === 'female' ? input.bodyFatPct >= 32 : input.bodyFatPct >= 25);

  // ── 1. Base por objetivo/BF ───────────────────────────────────────────────
  let baseSessions: number;
  let baseMinutes: number;
  if (isCutting || highBf) {
    baseSessions = 3; baseMinutes = 20;
    explanation.push(highBf
      ? `BF ${input.bodyFatPct}% acima da faixa-alvo — cardio entra como acelerador do déficit.`
      : 'Objetivo de emagrecimento/recomposição — cardio regular em Zona 2.');
  } else if (input.mainGoal === 'performance') {
    baseSessions = 3; baseMinutes = 25;
    explanation.push('Objetivo performance — base aeróbica mantida o ano todo.');
  } else {
    baseSessions = 2; baseMinutes = 20;
    explanation.push('Objetivo hipertrofia — cardio mínimo para saúde cardiovascular, sem competir com a recuperação.');
  }

  // ── 2. Progressão por fase (semanas no plano) ─────────────────────────────
  let phaseLabel: string;
  let sessions = baseSessions;
  let minutes = baseMinutes;
  if (input.weeksOnPlan < 4) {
    phaseLabel = 'Fase 1 (semanas 1-3)';
  } else if (input.weeksOnPlan < 8) {
    sessions = baseSessions + 1;
    minutes = baseMinutes + 5;
    phaseLabel = 'Fase 2 (semanas 4-7)';
  } else {
    sessions = baseSessions + 2;
    minutes = baseMinutes + 15;
    phaseLabel = 'Fase 3 (semana 8+)';
  }
  // Hipertrofia nunca passa de 3 sessões — prioridade é o ferro
  if (!isCutting && input.mainGoal !== 'performance') sessions = Math.min(sessions, 3);
  // CA-13: teto único quando a hipertrofia é a prioridade declarada
  if (input.priority === 'hypertrophy_first') { sessions = Math.min(sessions, 3); minutes = Math.min(minutes, 30); }
  explanation.push(`${phaseLabel}: progressão automática para ${sessions}x${minutes}min.`);

  // ── 3. Ajuste pela recuperação atual ──────────────────────────────────────
  let adjustedForRecovery = false;
  if (input.recovery && (input.recovery.category === 'low' || input.recovery.category === 'critical')) {
    sessions = Math.max(1, sessions - 1);
    minutes = Math.max(15, minutes - 10);
    adjustedForRecovery = true;
    explanation.push(`Recuperação ${input.recovery.category === 'critical' ? 'crítica' : 'baixa'} (${input.recovery.score}/100) — cardio reduzido nesta semana para proteger a musculação.`);
  }

  const intensity: CardioPrescription['intensity'] =
    input.mainGoal === 'performance' && input.weeksOnPlan >= 8 ? 'intervalado_leve' :
    input.weeksOnPlan >= 4 ? 'zona2_3' : 'zona2';

  // CA-10/TC-04: a meta de km sai do pace REAL quando existe. Sem histórico, usa a
  // velocidade suposta declarada (ASSUMED_Z2_KMH) — antes o fator 0,12 km/min
  // equivalia a 7,2 km/h enquanto o próprio comentário dizia ~9 km/h.
  const paceMinPerKm = input.habitualPaceMinPerKm && input.habitualPaceMinPerKm > 0
    ? input.habitualPaceMinPerKm
    : 60 / ASSUMED_Z2_KMH;
  const weeklyTargetKm = Math.round((sessions * minutes) / paceMinPerKm);

  return {
    sessionsPerWeek: sessions,
    minutesPerSession: minutes,
    intensity,
    weeklyTargetKm,
    phaseLabel,
    explanation,
    adjustedForRecovery,
  };
}
