// src/lib/edn/double-progression-engine.ts
// Coach EDN V9 — Progressão dupla condicionada ao RIR (Bloco 18). PURO.
// Sugere a próxima prescrição a partir do realizado, respeitando a FAIXA de reps
// e o RIR alvo. Nunca sugere reps fora da faixa. Preserva o realizado no histórico.
import { resolveRir, type RirReading } from './rir-rpe-engine';

export interface LastPerformance {
  load: number | null;
  reps: number | null;
  repsMin: number;
  repsMax: number;
  targetRir: number;
  rir: RirReading;             // relatado/estimado/planejado
  recoveryCompromised?: boolean;
  techniqueDeteriorated?: boolean;
  discomfort?: boolean;
  inDeficitPreservingPerf?: boolean; // emagrecimento preservando performance
  loadIncrement?: number;      // menor incremento disponível no equipamento
}

export type ProgressionAction = 'increase_load' | 'increase_reps' | 'hold' | 'reduce_load' | 'hold_contextual';

export interface ProgressionSuggestion {
  action: ProgressionAction;
  suggestedLoad: number | null;
  suggestedRepsMin: number;
  suggestedRepsMax: number;
  reasonCodes: string[];
  onlyOnDemand: true;          // sugestão NUNCA preenche campos automaticamente (Bloco 19)
}

export function suggestNextSet(p: LastPerformance): ProgressionSuggestion {
  const reasons: string[] = [];
  const inc = p.loadIncrement ?? 2.5;
  const rir = resolveRir(p.rir);
  const base: Omit<ProgressionSuggestion, 'action' | 'suggestedLoad'> = {
    suggestedRepsMin: p.repsMin, suggestedRepsMax: p.repsMax, reasonCodes: reasons, onlyOnDemand: true,
  };

  // Sinais de segurança/contexto → manter ou reduzir (prioridade)
  if (p.discomfort) { reasons.push('Desconforto relatado — não aumentar carga.'); return { ...base, action: 'hold_contextual', suggestedLoad: p.load }; }
  if (p.techniqueDeteriorated) { reasons.push('Técnica deteriorada — manter carga e reforçar execução.'); return { ...base, action: 'hold_contextual', suggestedLoad: p.load }; }
  if (rir.value != null && rir.value < p.targetRir) {
    reasons.push(`Esforço acima do alvo (RIR ${rir.value} < ${p.targetRir}) — manter ou reduzir.`);
    const reduce = p.recoveryCompromised && p.load != null;
    return { ...base, action: reduce ? 'reduce_load' : 'hold', suggestedLoad: reduce ? Math.round((p.load! - inc) * 100) / 100 : p.load };
  }
  if (p.recoveryCompromised) { reasons.push('Recuperação comprometida — manter carga.'); return { ...base, action: 'hold', suggestedLoad: p.load }; }
  if (p.inDeficitPreservingPerf) { reasons.push('Déficit energético — preservar performance já é progresso contextual.'); return { ...base, action: 'hold_contextual', suggestedLoad: p.load }; }

  // Progressão dupla: atingiu topo da faixa com RIR ok → aumenta carga e volta reps ao mínimo da faixa
  if (p.reps != null && p.reps >= p.repsMax && rir.value != null && rir.value >= p.targetRir) {
    reasons.push(`Atingiu ${p.repsMax} reps com RIR ${rir.value} — aumentar carga e retornar ao início da faixa.`);
    return { ...base, action: 'increase_load', suggestedLoad: p.load != null ? Math.round((p.load + inc) * 100) / 100 : null };
  }
  // Dentro da faixa com RIR ok → progredir reps mantendo carga
  if (p.reps != null && p.reps < p.repsMax && rir.value != null && rir.value >= p.targetRir) {
    reasons.push('Dentro da faixa com esforço compatível — progredir repetições mantendo carga.');
    return { ...base, action: 'increase_reps', suggestedLoad: p.load };
  }
  // Default: manter
  reasons.push('Dados insuficientes para progredir — manter prescrição.');
  return { ...base, action: 'hold', suggestedLoad: p.load };
}
