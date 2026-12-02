/**
 * Progression Engine — EDN V8
 * Progressão automática de carga a partir da última execução (peso/reps/RIR)
 * vs a meta de repetições. Determinístico — sugere o próximo peso/reps.
 */

export interface LastSetPerformance {
  weightKg: number;
  reps: number;
  rir: number | null;          // reps em reserva (null = não informado)
  repsMin: number;             // alvo mínimo do exercício
  repsMax: number;             // alvo máximo do exercício
  isIsometric?: boolean;
  lastSeconds?: number;        // para isométricos
  /** RIR alvo prescrito (default 2). */
  targetRir?: number | null;
  recoveryCompromised?: boolean;
}

import { suggestNextSet } from './double-progression-engine';

export interface ProgressionSuggestion {
  apply: boolean;
  type: 'increase_load' | 'increase_reps' | 'hold' | 'reduce' | 'increase_time';
  nextWeightKg?: number;
  nextReps?: number;
  nextSeconds?: number;
  reason: string;
  impact: string;
}

// Incremento de carga por faixa de peso (kg). Compostos pesados sobem mais.
function loadStep(weightKg: number): number {
  if (weightKg >= 100) return 5;
  if (weightKg >= 40) return 2.5;
  if (weightKg >= 20) return 2;
  return 1;
}

/**
 * TR-14 — este motor é agora uma FACHADA do double-progression-engine.
 *
 * Havia três progressões divergentes na mesma tela: esta (que subia carga no
 * topo da faixa mesmo sem RIR informado), a do load-intelligence e uma
 * heurística inline. Com a mesma entrada, a sugestão da série contradizia o
 * feedback pós-exercício. A regra do curso (progressão dupla condicionada ao
 * RIR) vive num só lugar; aqui ficou apenas o formato que a tela consome e o
 * caso dos isométricos, que o motor de reps não cobre.
 */
export function suggestProgression(p: LastSetPerformance): ProgressionSuggestion {
  // Isométricos: progressão por tempo (fora do escopo da progressão dupla).
  if (p.isIsometric) {
    const cur = p.lastSeconds ?? p.reps;
    if (cur >= p.repsMax) return { apply: true, type: 'increase_time', nextSeconds: cur + 10, reason: `Sustentou ${cur}s (no topo do alvo).`, impact: '+10s de tempo sob tensão.' };
    return { apply: false, type: 'hold', nextSeconds: cur, reason: `Mantenha ${cur}s até o topo do alvo (${p.repsMax}s).`, impact: 'Consolidar a base antes de progredir.' };
  }

  const targetRir = p.targetRir ?? 2;
  const sug = suggestNextSet({
    load: p.weightKg, reps: p.reps, repsMin: p.repsMin, repsMax: p.repsMax,
    targetRir,
    rir: { planned: targetRir, reportedByAthlete: p.rir ?? null, estimated: null },
    recoveryCompromised: p.recoveryCompromised,
    loadIncrement: loadStep(p.weightKg),
  });
  const rirTxt = p.rir != null ? ` com RIR ${p.rir}` : ' (RIR não informado)';
  const reason = sug.reasonCodes[0] ?? `Dentro da faixa (${p.reps}/${p.repsMin}-${p.repsMax})${rirTxt}.`;

  switch (sug.action) {
    case 'increase_load':
      return { apply: true, type: 'increase_load', nextWeightKg: sug.suggestedLoad ?? p.weightKg, nextReps: p.repsMin,
        reason, impact: `Sobrecarga progressiva: recomeçar em ${p.repsMin} reps com a carga nova.` };
    case 'increase_reps':
      return { apply: true, type: 'increase_reps', nextWeightKg: p.weightKg, nextReps: Math.min(p.repsMax, p.reps + 1),
        reason, impact: '+1 rep mantendo a carga.' };
    case 'reduce_load':
      return { apply: false, type: 'reduce', nextWeightKg: sug.suggestedLoad ?? p.weightKg, nextReps: p.repsMin,
        reason, impact: 'Reduzir carga para treinar dentro da faixa com técnica.' };
    default:
      // TR-13: manter significa MANTER — nem carga, nem reps a mais. Sugerir
      // "+1 rep" para quem já treinou acima do esforço alvo é pedir piora.
      return { apply: false, type: 'hold', nextWeightKg: p.weightKg, nextReps: Math.min(p.repsMax, p.reps),
        reason, impact: 'Repetir a prescrição e buscar a mesma qualidade de execução.' };
  }
}
