// Regras de RIR/RPE (Bloco 13). Default conservador; faixas EDN-específicas pendentes.
import type { MethodologyRule } from './types';

export const RIR_RPE_RULES: MethodologyRule[] = [
  { id: 'rir.beginner_safety', version: '0.1', category: 'rir_rpe', description: 'Iniciantes NÃO recebem automaticamente prescrições próximas da falha em exercícios complexos; manter margem (RIR maior).',
    verificationStatus: 'partially_verified', origin: 'scientific_reference', applicability: ['beginner'],
    parameters: { minTargetRirComplex: 3, minTargetRirSimple: 2 }, exceptions: [] },
  { id: 'rir.no_universal_failure', version: '0.1', category: 'rir_rpe', description: 'RIR 0 NÃO é meta universal; depende de experiência, exercício, tipo de série, fase e segurança.',
    verificationStatus: 'partially_verified', origin: 'scientific_reference', applicability: ['all'],
    parameters: { universalFailure: false }, exceptions: [] },
  { id: 'rir.estimated_vs_reported', version: '0.1', category: 'rir_rpe', description: 'RIR estimado (IA/motor) NÃO é tratado como RIR relatado pelo atleta; carregam confiança distinta.',
    verificationStatus: 'verified', origin: 'engineering_heuristic', applicability: ['all'],
    parameters: { separateReportedAndEstimated: true }, exceptions: [] },
  { id: 'rir.no_hr_inference', version: '0.1', category: 'rir_rpe', description: 'Não inferir RIR diretamente da frequência cardíaca.',
    verificationStatus: 'verified', origin: 'scientific_reference', applicability: ['all'],
    parameters: { inferRirFromHr: false }, exceptions: [] },
];
