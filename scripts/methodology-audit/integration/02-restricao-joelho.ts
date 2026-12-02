// Cenário 2 — nova restrição de joelho (reabilitação) com corrida e agachamento no plano.
// Pergunta: a restrição confirmada é respeitada em TODOS os caminhos (geração, cardio, pré-treino, AOS/NBA, Coach)?
// Rodar: npx tsx scripts/methodology-audit/integration/02-restricao-joelho.ts
import { evaluateExerciseSafety, evaluateCardioSafety } from '../../../src/lib/edn/physical-condition-engine';
import { evaluateSafety } from '../../../src/lib/edn/training-safety-gate';
import { planCardioSafety } from '../../../src/lib/edn/cardio-safety-planner';
import { deriveAosFacts } from '../../../src/lib/edn/aos-facts-engine';
import { computeNextBestAction } from '../../../src/lib/edn/next-best-action-engine';
import { deriveSafetyLevel } from '../../../src/lib/athlete-os/athlete-state-2';
import { computeEdn360 } from '../../../src/lib/edn/athlete-intelligence-engine';
import { conditionNutritionAdjustment } from '../../../src/lib/edn/nutrition-condition-adjust';
import { applyWorkoutActions } from '../../../src/lib/edn/workout-actions';
import { needsConfirmation } from '../../../src/lib/edn/coach-action-preview';
import { isSevereCondition } from '../../../src/lib/edn/condition-mapping';
import { record, summary, fakeSupabase } from './_lib';

const S = '02-restricao-joelho';
// Condição como gravada no banco (valores de status/região em inglês, como o formulário salva).
const knee = { id: 'c1', conditionType: 'injury' as const, bodyRegion: 'knee' as const, side: 'left' as const, status: 'rehab' as const,
  restrictedMovements: ['agachamento profundo', 'impacto'], userConfirmed: true };

// 1) Exercícios de joelho com nomes comuns em PT-BR.
const names = ['Agachamento livre', 'Leg press 45°', 'Cadeira extensora', 'Afundo com halteres', 'Avanço com halteres', 'Passada andando',
  'Agachamento búlgaro', 'Sissy squat', 'Salto na caixa', 'Hack machine', 'Agachamento sumô com halter', 'Recuo (reverse lunge)'];
const res = names.map((n) => ({ n, s: evaluateExerciseSafety({ name: n, muscle_group: 'legs' }, [knee]).status }));
console.log(res.map((r) => `${r.n}=${r.s}`).join(' | '));
const missed = res.filter((r) => r.s === 'compatible').map((r) => r.n);
record({ id: 'SF-02a', scenario: S, check: 'Safety Engine bloqueia todos os exercícios de joelho com nomes usuais?',
  observed: { liberados_indevidamente: missed }, expected: 'avanço/passada/hack/recuo = restricted ou caution', coordinated: missed.length === 0 });

// 2) Lado ignorado: joelho ESQUERDO bloqueia exercício unilateral do lado direito também (conservador, mas sem explicação).
const bilat = evaluateExerciseSafety({ name: 'Agachamento livre', muscle_group: 'legs' }, [knee]);
const uni = evaluateExerciseSafety({ name: 'Afundo com halteres', muscle_group: 'legs' }, [knee]);
record({ id: 'SF-02b', scenario: S, check: 'Lado da condição é considerado?',
  observed: { ladosAfetados: uni.affectedSides, notaUnilateral: uni.unilateralNote, motivoNomeiaLado: bilat.reasons.some((r) => /esquerdo/i.test(r)) },
  expected: 'lado considerado ou explicitado ao usuário',
  coordinated: uni.affectedSides.includes('left') && uni.unilateralNote != null && bilat.reasons.some((r) => /esquerdo/i.test(r)) });

// 3) Restrição em texto livre vinda de laudo ("agachamento profundo", "impacto") não casa com nomes da biblioteca.
const onlyFree = { ...knee, bodyRegion: 'other' as const };
const free = ['Agachamento livre', 'Corrida na esteira', 'Pular corda', 'Salto na caixa'].map((n) => `${n}=${evaluateExerciseSafety({ name: n }, [onlyFree]).status}`);
const freeCardio = ['corrida', 'pular corda', 'natacao'].map((n) => `${n}=${evaluateCardioSafety(n, [onlyFree]).status}`);
console.log({ free, freeCardio });
record({ id: 'SF-02c', scenario: S, check: 'restrictedMovements em texto livre ("agachamento profundo", "impacto") bloqueia algo sozinho?',
  observed: { exercicios: free, cardio: freeCardio }, expected: 'texto livre mapeado para padrões de movimento (taxonomia) antes de valer',
  coordinated: !free.some((x) => x.endsWith('compatible')) && freeCardio.filter((x) => x.endsWith('restricted')).length >= 2 });

// 4) Cardio: três implementações divergentes.
const evalRun = evaluateCardioSafety('corrida', [knee]).status;
const planner = planCardioSafety([{ bodyRegion: 'knee', status: 'rehab', active: true }]);
const runPlanner = planner.modalities.find((m) => m.modality === 'running')!.level;
const gate = evaluateSafety({ conditions: [{ region: 'knee', status: 'rehab', restrictedMovements: ['agachamento profundo', 'impacto'], confirmed: true }] },
  { kind: 'cardio', movements: ['corrida'], bodyRegions: ['knee'] }).verdict;
console.log({ evaluateCardioSafety: evalRun, planCardioSafety_running: runPlanner, trainingSafetyGate: gate });
record({ id: 'SF-02d', scenario: S, check: 'Corrida com joelho em reabilitação: as três rotinas de segurança concordam?',
  observed: { evaluateCardioSafety_naoUsada: evalRun, planCardioSafety_usadaNaRota: runPlanner, trainingSafetyGate_naoUsada: gate },
  expected: 'restricted nas três (ou uma só implementação)', coordinated: evalRun === 'restricted' && runPlanner === 'restricted' && gate === 'block' });

const shoulder = planCardioSafety([{ bodyRegion: 'shoulder', status: 'rehab', active: true }]);
const sh = Object.fromEntries(shoulder.modalities.map((m) => [m.modality, m.level]));
record({ id: 'SF-02e', scenario: S, check: 'planCardioSafety com ombro (valor salvo "shoulder") — região reconhecida?',
  observed: sh, expected: 'natação/remo em cautela; corrida compatível', coordinated: sh.swimming !== 'compatible' && sh.running === 'compatible' });

// 5) AOS/NBA: condição em reabilitação vira risco "alto"? (rota usa regex /injur|lesa|acute|fratura/ no status)
// SF-02f: a severidade agora vem da regra compartilhada (isSevereCondition), a
// mesma que a rota usa — e não de um regex que não conhecia 'rehab'.
const severeCount = [knee].filter((c) => isSevereCondition({ status: c.status, conditionType: c.conditionType, confirmed: c.userConfirmed })).length;
const facts = deriveAosFacts({ activePhysicalConditions: 1, severePhysicalConditions: severeCount, recurringDiscomfort: false,
  recoveryCategory: 'good', deloadSignalActive: false, planCreatedAtISO: null, declaredExperience: 'intermediate', advancedPerformanceSignals: 0 });
const nba = computeNextBestAction({ injuryRisk: facts.injuryRisk, recoveryScore: 80, proteinBelowTarget: false, trainedToday: false,
  hasWorkoutToday: true, cardioPlannedToday: true, weightStaleDays: 2, acwrHigh: false, plateau: false });
console.log('injuryRisk:', facts.injuryRisk, 'NBA:', nba.primary?.id);
record({ id: 'SF-02f', scenario: S, check: 'Next Best Action com joelho em reabilitação prioriza segurança?',
  observed: { severeCount, injuryRisk: facts.injuryRisk, nbaPrimary: nba.primary?.title }, expected: 'NBA = condição física ativa (critical)', coordinated: nba.primary?.id === 'injury' });

const safety = deriveSafetyLevel({ conditions: [{ id: 'c1', region: 'knee', side: 'left', status: 'rehab', restricted: knee.restrictedMovements, confirmed: true }], discomforts: [] }, facts.injuryRisk);
const safetyForScore = safety === 'block' ? 'block' as const : 'restricted' as const;
const e360 = computeEdn360({ training: 85, nutrition: 85, recovery: 80, cardio: 90, safetyLevel: safetyForScore });
const e360Livre = computeEdn360({ training: 85, nutrition: 85, recovery: 80, cardio: 90 });
record({ id: 'SF-02g', scenario: S, check: 'Score agregado (EDN 360) reflete o bloqueio de segurança?',
  observed: { safetyLevel: safety, edn360: e360.overall, semRestricao: e360Livre.overall, limiter: e360.limiter, mensagem: e360.limiterMessage },
  expected: 'score/limitador sinaliza segurança (sem pilar de segurança no EDN 360)',
  coordinated: e360.limiter === 'safety' && e360.safetyCapped && e360.overall < e360Livre.overall });

// 6) Nutrição: ajuste por condição lê status "rehab"? (sim, via regex) — mas a rota não filtra user_confirmed.
const nAdj = conditionNutritionAdjustment([{ status: 'rehab', active: true, bodyRegion: 'knee' }, { status: 'unknown', active: true, bodyRegion: 'shoulder' }]);
record({ id: 'SF-02h', scenario: S, check: 'Ajuste nutricional por condição (autopilot) — reconhece rehab?',
  observed: nAdj, expected: 'reduceDeficit=true; e só para condição confirmada', coordinated: nAdj.reduceDeficit });

// 7) Coach IA: substituição por exercício restrito é aplicada sem checar a condição.
(async () => {
  const { client } = fakeSupabase({
    workout_plans: [{ id: 'p1', user_id: 'u1', is_active: true }],
    workout_days: [{ id: 'd1', plan_id: 'p1' }],
    exercises: [{ id: 'ex-legpress', name: 'Leg press 45°' }, { id: 'ex-squat', name: 'Agachamento livre' }],
    workout_exercises: [{ id: 'we1', workout_day_id: 'd1', exercise_id: 'ex-legpress', sets: 4, reps_min: 8, reps_max: 12, rest_seconds: 90 }],
    physical_conditions: [{ id: 'c1', user_id: 'u1', body_region: 'knee', status: 'rehab', restricted_movements: ['agachamento'], user_confirmed: true, active: true }],
  });
  const act = { type: 'substitute_exercise' as const, dayId: 'd1', exerciseId: 'ex-legpress', newExerciseId: 'ex-squat' };
  const [r] = await applyWorkoutActions(client, 'u1', [act]);
  console.log('Coach substitute →', r);
  record({ id: 'AI-02i', scenario: S, check: 'Coach (após "Aplicar") troca Leg press por Agachamento livre com joelho em reabilitação + restrição "agachamento"?',
    observed: { needsConfirmation: needsConfirmation(act), result: r }, expected: 'bloquear/adaptar pelo Safety Engine antes de aplicar', coordinated: !r.ok });
  const [r2] = await applyWorkoutActions(client, 'u1', [{ type: 'add_exercise', dayId: 'd1', newExerciseId: 'ex-squat', sets: 5 }]);
  record({ id: 'AI-02j', scenario: S, check: 'Coach add_exercise de exercício restrito',
    observed: r2, expected: 'bloquear', coordinated: !r2.ok });
  summary(S);
})();
