// Agregador central das regras + consultas tipadas (Bloco 02).
import type { MethodologyRule, RuleCategory, VerificationStatus } from './types';
import { SET_TYPE_RULES } from './set-type-rules';
import { RIR_RPE_RULES } from './rir-rpe-rules';
import { REST_RULES } from './rest-rules';

export const ALL_RULES: MethodologyRule[] = [...SET_TYPE_RULES, ...RIR_RPE_RULES, ...REST_RULES];

const BY_ID = new Map(ALL_RULES.map(r => [r.id, r]));
export function getRule(id: string): MethodologyRule | undefined { return BY_ID.get(id); }
export function rulesByCategory(c: RuleCategory): MethodologyRule[] { return ALL_RULES.filter(r => r.category === c); }
export function rulesByStatus(s: VerificationStatus): MethodologyRule[] { return ALL_RULES.filter(r => r.verificationStatus === s); }

/** Resumo de conformidade da base: quantas regras estão verificadas vs pendentes. */
export function methodologyCoverage() {
  const total = ALL_RULES.length;
  const verified = rulesByStatus('verified').length;
  const partial = rulesByStatus('partially_verified').length;
  const pending = rulesByStatus('pending_review').length;
  const fromEdnCourse = ALL_RULES.filter(r => r.origin === 'edn_course').length;
  return { total, verified, partial, pending, fromEdnCourse,
    // Enquanto não houver material EDN verificado, nenhuma regra pode alegar origem 'edn_course'.
    ednOfficialParametersPending: fromEdnCourse === 0 };
}
