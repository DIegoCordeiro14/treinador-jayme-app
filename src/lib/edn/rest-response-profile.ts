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
  /**
   * RS-14 — alvo da PRÓXIMA série, quando conhecido. Num par top set → back-off a
   * carga muda de propósito, então comparar a próxima com a anterior nunca dá
   * par comparável e o descanso após top set jamais era aprendido. Com o alvo da
   * própria série, a pergunta certa passa a ser "ela cumpriu o que devia?".
   */
  nextTargetReps?: number | null;
  nextTargetRir?: number | null;
}

export interface RestLearningResult {
  learnedPreferredSeconds: number | null;
  sampleSize: number;
  rationale: string;
}

/**
 * RS-12 — plausibilidade da observação. Um descanso de 3 s é o atleta pulando o
 * timer, não um descanso de 3 s: tratar isso como dado faz o motor "aprender"
 * que ele rende bem sem descansar. Acima de 15 min é interrupção de treino
 * (telefone, série de outra pessoa no aparelho), não descanso prescrito.
 */
export const MIN_PLAUSIBLE_REST_SECONDS = 20;
export const MAX_PLAUSIBLE_REST_SECONDS = 900;
export function isPlausibleRest(seconds: number | null | undefined): boolean {
  return seconds != null && Number.isFinite(seconds)
    && seconds >= MIN_PLAUSIBLE_REST_SECONDS && seconds <= MAX_PLAUSIBLE_REST_SECONDS;
}

// mantém a performance: reps não caem (ou RIR não piora) com carga igual
function maintained(o: RestObservation): boolean | null {
  const loadChanged = o.previousLoad != null && o.nextLoad != null && Math.abs(o.previousLoad - o.nextLoad) > 0.01;
  if (loadChanged) {
    // RS-14: carga diferente é o normal num top set → back-off. Em vez de
    // descartar o par, julga-se a próxima série pelo alvo DELA.
    if (o.nextTargetReps != null && o.nextReps != null) return o.nextReps >= o.nextTargetReps - 1;
    if (o.nextTargetRir != null && o.nextRir != null) return o.nextRir <= o.nextTargetRir + 1;
    // Sem alvo registrado, vale o sinal absoluto: a série seguinte sobreviveu
    // com alguma reserva (RIR ≥ 1) ou foi moída (RIR 0 / falha).
    if (o.nextRir != null) return o.nextRir >= 1;
    return null;
  }
  if (o.previousReps != null && o.nextReps != null) return o.nextReps >= o.previousReps - 1;
  if (o.previousRir != null && o.nextRir != null) return o.nextRir >= o.previousRir - 1;
  return null;
}

export function learnRestPreference(obs: RestObservation[], exerciseId: string, setType: string): RestLearningResult {
  const sameSet = obs.filter(o => o.exerciseId === exerciseId && o.setType === setType);
  const plausible = sameSet.filter(o => isPlausibleRest(o.restActualSeconds));
  const discarded = sameSet.length - plausible.length;
  const comparable = plausible
    .map(o => ({ o, kept: maintained(o) })).filter(x => x.kept != null);
  if (comparable.length < 4) {
    return {
      learnedPreferredSeconds: null, sampleSize: comparable.length,
      rationale: discarded > 0
        ? `Amostra insuficiente (precisa de >=4 observações comparáveis). ${discarded} descanso(s) fora da faixa plausível de ${MIN_PLAUSIBLE_REST_SECONDS}-${MAX_PLAUSIBLE_REST_SECONDS}s foram descartados — timer pulado ou treino interrompido não é descanso praticado.`
        : 'Amostra insuficiente (precisa de >=4 observações comparáveis).',
    };
  }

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
