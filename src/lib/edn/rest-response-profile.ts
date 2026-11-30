// src/lib/edn/rest-response-profile.ts
// Aprendizado individual de resposta ao descanso (Bloco 15). PURO.
// A partir de observações COMPARÁVEIS (mesmo exercício/tipo de série, carga
// semelhante), estima se descansos maiores preservam melhor o rendimento e
// sugere um 'preferred' individual — com confiança por tamanho de amostra.
// Não atribui toda queda de rendimento ao descanso; só usa pares comparáveis.

export interface RestObservation {
  exerciseId: string;
  setType: string;
  restActualSeconds: number;
  previousReps: number | null;
  nextReps: number | null;
  previousLoad: number | null;
  nextLoad: number | null;
  previousRir: number | null;
  nextRir: number | null;
}

export interface RestLearningResult {
  learnedPreferredSeconds: number | null;
  sampleSize: number;
  rationale: string;
}

// mantém a performance: reps não caem (ou RIR não piora) com carga igual
function maintained(o: RestObservation): boolean | null {
  if (o.previousLoad != null && o.nextLoad != null && Math.abs(o.previousLoad - o.nextLoad) > 0.01) return null; // carga diferente → não comparável
  if (o.previousReps != null && o.nextReps != null) return o.nextReps >= o.previousReps - 1;
  if (o.previousRir != null && o.nextRir != null) return o.nextRir >= o.previousRir - 1;
  return null;
}

export function learnRestPreference(obs: RestObservation[], exerciseId: string, setType: string): RestLearningResult {
  const comparable = obs.filter(o => o.exerciseId === exerciseId && o.setType === setType)
    .map(o => ({ o, kept: maintained(o) })).filter(x => x.kept != null);
  if (comparable.length < 4) return { learnedPreferredSeconds: null, sampleSize: comparable.length, rationale: 'Amostra insuficiente (precisa de ≥4 observações comparáveis).' };

  const kept = comparable.filter(x => x.kept === true).map(x => x.o.restActualSeconds);
  const dropped = comparable.filter(x => x.kept === false).map(x => x.o.restActualSeconds);
  const avg = (a: number[]) => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
  const keptAvg = avg(kept), dropAvg = avg(dropped);

  // Se as séries em que o rendimento caiu tiveram descanso MENOR, recomenda o descanso
  // médio das que mantiveram (ou um pouco acima). Senão, mantém o médio das mantidas.
  if (keptAvg != null && dropAvg != null && keptAvg > dropAvg + 10) {
    return { learnedPreferredSeconds: Math.round(keptAvg), sampleSize: comparable.length,
      rationale: `Rendimento preservado com ~${Math.round(keptAvg)}s vs quedas com ~${Math.round(dropAvg)}s.` };
  }
  if (keptAvg != null) return { learnedPreferredSeconds: Math.round(keptAvg), sampleSize: comparable.length, rationale: 'Descanso médio das séries com rendimento preservado.' };
  return { learnedPreferredSeconds: null, sampleSize: comparable.length, rationale: 'Sem padrão claro de preservação de rendimento.' };
}
