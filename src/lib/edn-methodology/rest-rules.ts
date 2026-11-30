// Regras de DESCANSO (Blocos 14/55). Faixas iniciais = heurística conservadora,
// configuráveis e marcadas como provisórias até validação EDN.
import type { MethodologyRule } from './types';

export const REST_RULES: MethodologyRule[] = [
  { id: 'rest.contextual_not_fixed', version: '0.1', category: 'rest', description: 'Descanso NÃO é fixo por exercício; depende de contexto biomecânico, da série e do atleta.',
    verificationStatus: 'verified', origin: 'engineering_heuristic', applicability: ['all'], parameters: { fixedPerExercise: false }, exceptions: [] },
  { id: 'rest.compound_heavy', version: '0.1', category: 'rest', description: 'Multiarticular livre pesado / alta demanda sistêmica → faixa de descanso maior.',
    verificationStatus: 'pending_review', origin: 'engineering_heuristic', applicability: ['compound'],
    parameters: { baseMinSec: 150, baseMaxSec: 240 }, exceptions: [] },
  { id: 'rest.isolation_light', version: '0.1', category: 'rest', description: 'Isolador / baixa demanda → faixa de descanso menor.',
    verificationStatus: 'pending_review', origin: 'engineering_heuristic', applicability: ['isolation'],
    parameters: { baseMinSec: 60, baseMaxSec: 120 }, exceptions: [] },
  { id: 'rest.effort_increases_rest', version: '0.1', category: 'rest', description: 'Maior intensidade de esforço (RIR realizado baixo) tende a aumentar o descanso necessário.',
    verificationStatus: 'partially_verified', origin: 'scientific_reference', applicability: ['all'],
    parameters: { lowRirAddsRest: true }, exceptions: ['Não forçar relação linear universal entre RIR e descanso.'] },
  { id: 'rest.preserve_next_effective', version: '0.1', category: 'rest', description: 'Feeder antes de Top/Working deve descansar o necessário para não comprometer a série efetiva seguinte.',
    verificationStatus: 'pending_review', origin: 'engineering_heuristic', applicability: ['feeder->top','feeder->working'],
    parameters: { protectNextEffective: true }, exceptions: [] },
  { id: 'rest.not_cut_for_time', version: '0.1', category: 'rest', description: 'Reduções de descanso NÃO são aplicadas apenas para encaixar a ficha no tempo; reduzir complexidade/volume não essencial primeiro.',
    verificationStatus: 'verified', origin: 'engineering_heuristic', applicability: ['all'], parameters: { cutRestForTime: false }, exceptions: [] },
];
