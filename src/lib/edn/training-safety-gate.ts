// src/lib/edn/training-safety-gate.ts
// Coach EDN V9 — Gate de Segurança Universal (Bloco 40). PURO.
// Ponto único chamado por TODA ação de treino (geração, importação, substituição,
// progressão, adição de série, mudança de tipo, cardio, especialização, ações do
// Coach). Hierarquia: segurança > restrições > recuperação > objetivo > preferências
// > performance. NÃO diagnostica; só aplica restrições CONFIRMADAS.
//
// APEX V14 (SF-05): deixou de ter lógica própria e passou a DELEGAR ao motor
// canônico (physical-condition-engine + condition-mapping). Assim as rotas que
// decidem (geração, Coach, pré-treino, cardio, progressão) compartilham a MESMA
// classificação de segurança. Fonte única.
import {
  evaluateExerciseSafety, evaluateCardioSafety, type SafetyStatus,
} from './physical-condition-engine';
import { normalizeRegion, type PhysicalCondition, type ConditionStatus } from './condition-mapping';

export interface ConfirmedCondition {
  region: string;                 // ombro, joelho, coluna, knee, shoulder...
  status: string;                 // recovering | rehab | cleared | partial | unknown | injury...
  restrictedMovements: string[];  // ex.: ['overhead','agachamento livre']
  confirmed: boolean;
}

export interface SafetyContext {
  conditions: ConfirmedCondition[];
  recurringDiscomfortRegions?: string[];
}

export interface ActionToGate {
  kind: 'exercise' | 'progression' | 'add_set' | 'set_type_change' | 'cardio' | 'specialization';
  movements?: string[];           // padrões/movimentos/nome do exercício ou modalidade
  bodyRegions?: string[];         // regiões exigidas
  intensityUp?: boolean;          // aumenta carga/esforço?
}

export type SafetyVerdict = 'allow' | 'adapt' | 'block';

export interface SafetyDecision {
  verdict: SafetyVerdict;
  reasonCodes: string[];
  blockedBy: string[];
  requiresAlternative: boolean;
}

const norm = (s: string) => (s ?? '').toLowerCase().trim();

function normalizeStatus(raw: string | null | undefined): ConditionStatus {
  const s = norm(raw ?? '');
  if (/reabil|rehab/.test(s)) return 'rehab';
  if (/recover|recupera/.test(s)) return 'recovering';
  if (/cleared|liberad|alta/.test(s)) return 'cleared';
  if (/partial|parcial/.test(s)) return 'partial';
  if (/injur|lesa|lesã|acute|agud|fratura|entorse/.test(s)) return 'recovering';
  return 'unknown';
}

function toCanonical(c: ConfirmedCondition): PhysicalCondition {
  return {
    conditionType: 'other',
    bodyRegion: normalizeRegion(c.region),
    side: 'na',
    status: normalizeStatus(c.status),
    restrictedMovements: c.restrictedMovements ?? [],
    userConfirmed: c.confirmed === true,
  };
}

const worst = (a: SafetyStatus, b: SafetyStatus): SafetyStatus =>
  a === 'restricted' || b === 'restricted' ? 'restricted' : a === 'caution' || b === 'caution' ? 'caution' : 'compatible';

export function evaluateSafety(ctx: SafetyContext, action: ActionToGate): SafetyDecision {
  const conditions = (ctx.conditions ?? []).filter(c => c.confirmed === true).map(toCanonical);
  const moves = action.movements ?? [];
  const regions = (action.bodyRegions ?? []).map(normalizeRegion);

  let status: SafetyStatus = 'compatible';
  const reasons: string[] = [];
  const blockedBy: string[] = [];

  // 1) Avaliação pelo motor canônico, por movimento/modalidade.
  for (const mv of moves.length ? moves : ['']) {
    const r = action.kind === 'cardio'
      ? evaluateCardioSafety(mv, conditions)
      : evaluateExerciseSafety({ name: mv }, conditions);
    status = worst(status, r.status);
    for (const reason of r.reasons) if (!reasons.includes(reason)) reasons.push(reason);
    for (const b of r.restrictions) if (!blockedBy.includes(b)) blockedBy.push(b);
  }

  // 2) Progressão/aumento de intensidade sobre uma região em recuperação/reabilitação → bloqueia.
  if (action.intensityUp) {
    for (const c of conditions) {
      if ((c.status === 'rehab' || c.status === 'recovering') && regions.includes(c.bodyRegion)) {
        status = 'restricted';
        const tag = `${c.bodyRegion}:intensity`;
        if (!blockedBy.includes(tag)) blockedBy.push(tag);
        reasons.push(`Aumento de intensidade sobre região em ${c.status} (${c.bodyRegion}).`);
      }
    }
  }

  // 3) Desconforto recorrente na região → adaptar (não bloqueia sozinho).
  const discomfortHit = (ctx.recurringDiscomfortRegions ?? []).map(normalizeRegion).some(rg => regions.includes(rg));
  if (discomfortHit && status === 'compatible') {
    reasons.push('Desconforto recorrente na região — preferir adaptação.');
    return { verdict: 'adapt', reasonCodes: reasons, blockedBy, requiresAlternative: false };
  }

  if (status === 'restricted') return { verdict: 'block', reasonCodes: reasons, blockedBy, requiresAlternative: true };
  if (status === 'caution' || discomfortHit) return { verdict: 'adapt', reasonCodes: reasons.length ? reasons : ['Cautela recomendada.'], blockedBy, requiresAlternative: false };
  return { verdict: 'allow', reasonCodes: ['Sem restrições confirmadas conflitantes.'], blockedBy: [], requiresAlternative: false };
}
