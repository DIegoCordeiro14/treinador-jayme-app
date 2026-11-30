// src/lib/edn/rir-rpe-engine.ts
// Fonte ÚNICA de interpretação de RIR/RPE (Bloco 13). PURO.
// Distingue planejado / realizado (relatado) / estimado, com confiança.
export type Experience = 'beginner' | 'intermediate' | 'advanced';

export interface RirReading {
  planned: number | null;
  reportedByAthlete: number | null; // preferencial
  estimated: number | null;         // IA/motor — NUNCA confundido com relatado
}

export interface ResolvedRir {
  value: number | null;
  source: 'reported' | 'estimated' | 'planned' | 'none';
  confidence: 'high' | 'medium' | 'low';
  deviationFromPlanned: number | null; // realizado - planejado (negativo = mais intenso)
}

export function resolveRir(r: RirReading): ResolvedRir {
  let value: number | null, source: ResolvedRir['source'], confidence: ResolvedRir['confidence'];
  if (r.reportedByAthlete != null) { value = r.reportedByAthlete; source = 'reported'; confidence = 'high'; }
  else if (r.estimated != null) { value = r.estimated; source = 'estimated'; confidence = 'low'; }
  else if (r.planned != null) { value = r.planned; source = 'planned'; confidence = 'low'; }
  else { value = null; source = 'none'; confidence = 'low'; }
  const dev = (value != null && r.planned != null && source !== 'planned') ? value - r.planned : null;
  return { value, source, confidence, deviationFromPlanned: dev };
}

/** RIR alvo seguro: iniciante em composto nunca perto da falha. */
export function safeTargetRir(experience: Experience, isCompound: boolean, requested: number): number {
  if (experience === 'beginner') return Math.max(requested, isCompound ? 3 : 2);
  if (experience === 'intermediate' && isCompound) return Math.max(requested, 1);
  return Math.max(requested, 0);
}
