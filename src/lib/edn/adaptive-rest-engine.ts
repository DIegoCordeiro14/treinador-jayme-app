// src/lib/edn/adaptive-rest-engine.ts
// ─────────────────────────────────────────────────────────────────────────────
// Coach EDN V9 — Adaptive Rest Engine (Blocos 14/16). PURO/DETERMINÍSTICO.
//
// Prescreve o descanso ANTES da próxima série considerando: contexto biomecânico
// do exercício, tipo da série concluída e da próxima, esforço realizado (RIR),
// queda de performance, fadiga da sessão, e o perfil histórico de resposta ao
// descanso do atleta. Devolve faixa + motivo + regras aplicadas (rastreável).
//
// Faixas-base vêm de REST_RULES (heurística conservadora, pendente de validação
// EDN). O motor nunca corta descanso só para caber no tempo (rest.not_cut_for_time).
// ─────────────────────────────────────────────────────────────────────────────

export type SetType = 'warmup' | 'feeder' | 'working' | 'top' | 'backoff' | 'corrective';
export type RestConfidence = 'high' | 'medium' | 'low';

export interface ExerciseRestMeta {
  isCompound: boolean;
  isIsolation: boolean;
  systemicDemand: number;   // 0..1 (estimativa documentada, não medição)
  technicalDifficulty: number; // 0..1
}

export interface CompletedSet {
  setType: SetType;
  plannedRir: number | null;
  actualRir: number | null;      // relatado pelo atleta (preferencial)
  reps: number | null;
  load: number | null;
  performanceDropVsPrev?: boolean; // caiu reps/carga vs série equivalente anterior
}

export interface NextSet { setType: SetType; isEffective: boolean }

export interface SessionFatigue { level: number } // 0..1 estimado

export interface RestHistorySignal {
  /** ritmo recomendado pelo aprendizado individual, se houver amostra suficiente. */
  learnedPreferredSeconds?: number | null;
  sampleSize?: number;
}

export interface RestPrescription {
  recommendedSeconds: number;
  minimumSeconds: number;
  preferredRange: { min: number; max: number };
  confidence: RestConfidence;
  reasonCodes: string[];
  methodologyRuleIds: string[];
  adjustments: Array<{ reason: string; seconds: number }>;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

// Faixas-base (segundos) — espelham REST_RULES (provisórias).
function baseRange(ex: ExerciseRestMeta, done: CompletedSet): { min: number; max: number; ruleId: string } {
  if (done.setType === 'warmup' || done.setType === 'feeder') return { min: 45, max: 90, ruleId: 'rest.preserve_next_effective' };
  if (ex.isCompound || ex.systemicDemand >= 0.6) return { min: 150, max: 240, ruleId: 'rest.compound_heavy' };
  if (ex.isIsolation) return { min: 60, max: 120, ruleId: 'rest.isolation_light' };
  return { min: 90, max: 150, ruleId: 'rest.contextual_not_fixed' };
}

export function prescribeRest(
  ex: ExerciseRestMeta,
  done: CompletedSet,
  next: NextSet,
  fatigue: SessionFatigue,
  history: RestHistorySignal = {},
): RestPrescription {
  const base = baseRange(ex, done);
  const reasonCodes: string[] = [];
  const ruleIds: string[] = ['rest.contextual_not_fixed', base.ruleId];
  const adjustments: Array<{ reason: string; seconds: number }> = [];
  let mid = Math.round((base.min + base.max) / 2);

  // contexto biomecânico
  if (ex.isCompound) reasonCodes.push('Exercício multiarticular de maior demanda.');
  else if (ex.isIsolation) reasonCodes.push('Exercício isolador de menor demanda.');
  if (ex.technicalDifficulty >= 0.7) { adjustments.push({ reason: 'Alta complexidade técnica', seconds: 20 }); mid += 20; }

  // esforço realizado: RIR realizado abaixo do planejado → mais descanso
  if (done.actualRir != null && done.plannedRir != null && done.actualRir < done.plannedRir) {
    const extra = 30 + 15 * (done.plannedRir - done.actualRir);
    adjustments.push({ reason: `Esforço acima do planejado (RIR ${done.actualRir} < ${done.plannedRir})`, seconds: extra });
    mid += extra; ruleIds.push('rest.effort_increases_rest');
    reasonCodes.push('Série anterior mais intensa que o planejado.');
  }
  if (done.actualRir != null && done.actualRir <= 0) { adjustments.push({ reason: 'Série levada à/near falha', seconds: 25 }); mid += 25; }

  // queda de performance → recuperar
  if (done.performanceDropVsPrev) { adjustments.push({ reason: 'Queda de rendimento vs série equivalente', seconds: 25 }); mid += 25; reasonCodes.push('Recuperar rendimento para a próxima série.'); }

  // próxima série efetiva/Top → proteger
  if (next.isEffective || next.setType === 'top' || next.setType === 'working') {
    reasonCodes.push('Preservar a qualidade da próxima série efetiva.');
    ruleIds.push('rest.preserve_next_effective');
  }
  // se a PRÓPRIA série concluída foi preparatória e a próxima é efetiva, garante mínimo decente
  if ((done.setType === 'warmup' || done.setType === 'feeder') && (next.isEffective)) {
    mid = Math.max(mid, 60);
  }

  // fadiga acumulada da sessão
  if (fatigue.level >= 0.7) { adjustments.push({ reason: 'Fadiga acumulada alta na sessão', seconds: 20 }); mid += 20; }

  // aprendizado individual (se houver amostra suficiente) puxa em direção ao preferido
  let confidence: RestConfidence = 'low';
  if (history.learnedPreferredSeconds != null && (history.sampleSize ?? 0) >= 4) {
    const pull = Math.round((history.learnedPreferredSeconds - mid) * 0.5);
    if (pull !== 0) { adjustments.push({ reason: 'Resposta histórica individual ao descanso', seconds: pull }); mid += pull; }
    confidence = (history.sampleSize ?? 0) >= 8 ? 'high' : 'medium';
    reasonCodes.push('Ajustado pela sua resposta histórica ao descanso.');
  } else if (ex.isCompound || done.actualRir != null) {
    confidence = 'medium';
  }

  // nunca abaixo de um piso de segurança para séries efetivas pesadas
  const floor = (done.setType === 'warmup' || done.setType === 'feeder') ? 30 : (ex.isCompound ? 90 : 45);
  const recommended = clamp(mid, floor, 420);
  return {
    recommendedSeconds: recommended,
    minimumSeconds: floor,
    preferredRange: { min: clamp(recommended - 30, floor, 420), max: clamp(recommended + 45, floor, 420) },
    confidence,
    reasonCodes,
    methodologyRuleIds: [...new Set(ruleIds)],
    adjustments,
  };
}
