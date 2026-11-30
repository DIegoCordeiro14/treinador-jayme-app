// Regras por TIPO DE SÉRIE (Bloco 12). Parâmetros numéricos = heurística
// conservadora até validação com o material EDN.
import type { MethodologyRule } from './types';

export const SET_TYPE_RULES: MethodologyRule[] = [
  { id: 'set.warmup', version: '0.1', category: 'set_type', description: 'Warm-up: aquecimento específico/técnico/articular, baixa fadiga; NÃO conta como série efetiva de hipertrofia; nunca prescrever falha.',
    verificationStatus: 'partially_verified', origin: 'scientific_reference', applicability: ['all'],
    parameters: { countsAsEffective: false, allowFailure: false, targetRirMin: 4 }, exceptions: [] },
  { id: 'set.feeder', version: '0.1', category: 'set_type', description: 'Feeder: aproximação da carga de trabalho, poucas reps, evita fadiga; preparatória (não efetiva).',
    verificationStatus: 'pending_review', origin: 'engineering_heuristic', applicability: ['all'],
    parameters: { countsAsEffective: false, allowFailure: false, targetRirMin: 3, repsHint: 'poucas' },
    exceptions: ['Quantidade de feeders depende da carga, exercício, posição na sessão e regras verificadas do curso (pendente).'] },
  { id: 'set.working', version: '0.1', category: 'set_type', description: 'Working: estímulo efetivo; progressão de carga/reps respeitando RIR e faixa prescrita.',
    verificationStatus: 'partially_verified', origin: 'scientific_reference', applicability: ['all'],
    parameters: { countsAsEffective: true, allowFailure: true }, exceptions: [] },
  { id: 'set.top', version: '0.1', category: 'set_type', description: 'Top Set: maior intensidade de carga quando prevista; referência de progressão; esforço controlado. Maior carga NÃO significa falha obrigatória.',
    verificationStatus: 'pending_review', origin: 'engineering_heuristic', applicability: ['intermediate','advanced'],
    parameters: { countsAsEffective: true, allowFailure: false, mandatoryFailure: false }, exceptions: [] },
  { id: 'set.backoff', version: '0.1', category: 'set_type', description: 'Back-off: reduz intensidade da carga após Top; complementa o estímulo efetivo; sem dupla contagem.',
    verificationStatus: 'pending_review', origin: 'engineering_heuristic', applicability: ['intermediate','advanced'],
    parameters: { countsAsEffective: true, loadReductionPctHint: 12 }, exceptions: [] },
  { id: 'set.corrective', version: '0.1', category: 'set_type', description: 'Corrective: apenas com finalidade clara e compatível com condições confirmadas; não é tratamento médico/fisioterapêutico.',
    verificationStatus: 'partially_verified', origin: 'engineering_heuristic', applicability: ['conditional'],
    parameters: { countsAsEffective: false, medicalTreatment: false }, exceptions: [] },
];
