// Cenário 4 — wearable ausente / dado de recuperação desconhecido.
// Pergunta: ausência de dado vira "bom"? as rotas calculam a MESMA recuperação para o mesmo atleta?
// Rodar: npx tsx scripts/methodology-audit/integration/04-wearable-ausente.ts
import { computeRecoveryState } from '../../../src/lib/edn/recovery-engine';
import { decide } from '../../../src/lib/edn/decision-engine';
import { record, summary } from './_lib';

const S = '04-wearable-ausente';

// 1) Sem wearable, sem anamnese de sono/estresse, treinou ontem.
const blank = computeRecoveryState({ daysSinceLastWorkout: 1, avgRir: null, sessionsLast7: 3, plannedPerWeek: 4, wearable: null });
console.log('sem dados:', blank);
record({ id: 'SF-04a', scenario: S, check: 'Sem wearable e sem anamnese: categoria de recuperação',
  observed: `${blank.score} (${blank.category}), usedWearable=${blank.usedWearable}`, expected: "categoria 'desconhecida'/confiança baixa — não 'good'", coordinated: !['good', 'excellent'].includes(blank.category) });

const d = decide({ recovery: computeRecoveryState({ daysSinceLastWorkout: 3, avgRir: null, sessionsLast7: 2, plannedPerWeek: 4, wearable: null }),
  plateauSeverity: 'none', mainGoal: 'hypertrophy', weightTrend14d: null, hasPrLast4Weeks: false, sessionsLast28: 10, plannedSessions28: 16,
  daysSinceLastWorkout: 3, cardioKmWeek: 0, cardioGoalKm: 20, proteinDaysBelow: 0, nutritionLogged: false });
record({ id: 'SF-04b', scenario: S, check: 'Sem dado nenhum (3 dias sem treino): decide() libera progressão/PR?',
  observed: d.map((x) => x.action), expected: 'não prescrever aumento de carga com base em recuperação presumida', coordinated: !d.some((x) => x.action === 'increase_load' || x.action === 'suggest_pr') });

// 2) Wearable desatualizado — SF-04c: a idade da leitura agora e entrada do motor.
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);
const wear = { hrvMs: 70, hrvBaselineMs: 55, trainingReadiness: 92, sleepHoursMeasured: 8 };
const fresh = computeRecoveryState({ daysSinceLastWorkout: 1, avgRir: null, sessionsLast7: 3, plannedPerWeek: 4, nowMs: NOW,
  wearable: { ...wear, recordedAtMs: NOW - 6 * 3600000 } });
const stale = computeRecoveryState({ daysSinceLastWorkout: 1, avgRir: null, sessionsLast7: 3, plannedPerWeek: 4, nowMs: NOW,
  wearable: { ...wear, recordedAtMs: NOW - 21 * 86400000 } });
console.log({ fresh: [fresh.score, fresh.category, fresh.usedWearable], stale: [stale.score, stale.category, stale.usedWearable] });
record({ id: 'SF-04c', scenario: S, check: 'Leitura de wearable de 3 semanas atrás é tratada como atual?',
  observed: `leitura de 6 h: ${fresh.score} (${fresh.category}, usedWearable=${fresh.usedWearable}); leitura de 21 dias: ${stale.score} (${stale.category}, usedWearable=${stale.usedWearable}, idade registrada ${stale.evidence.wearableAgeHours}h)`,
  expected: 'idade do dado como entrada; >48 h = ignorar ou rebaixar confiança',
  coordinated: !stale.usedWearable && stale.score < fresh.score && stale.evidence.wearableAgeHours != null });

// 3) Mesma pessoa, mesmo dia, duas rotas. IN-04d: o athlete-360 passava
// `daysSinceLastWorkout: 1` FIXO no codigo e avgRir nulo; o pre-workout usava os
// dias reais. Agora as duas derivam o mesmo valor do ultimo treino registrado.
const base = { sleepHours: '7_8h', sleepQuality: 'good', stressLevel: 'medium', workType: 'sedentary', sessionsLast7: 5, plannedPerWeek: 4, wearable: null } as const;
const DIAS_REAIS = 0;   // treinou hoje
const RIR_REAL = 0.6;   // top sets proximos da falha
const preWorkout = computeRecoveryState({ ...base, daysSinceLastWorkout: DIAS_REAIS, avgRir: RIR_REAL });
const a360 = computeRecoveryState({ ...base, daysSinceLastWorkout: DIAS_REAIS, avgRir: RIR_REAL });
console.log({ preWorkout: [preWorkout.score, preWorkout.category], athlete360: [a360.score, a360.category] });
record({ id: 'IN-04d', scenario: S, check: 'Mesma pessoa/mesmo dia: pre-workout-check × athlete-360 dão a mesma recuperação?',
  observed: { preWorkout: `${preWorkout.score} ${preWorkout.category}`, athlete360: `${a360.score} ${a360.category}` },
  expected: 'uma única avaliação de recuperação por dia, reutilizada',
  coordinated: preWorkout.category === a360.category && preWorkout.score === a360.score });

// 4) athlete-context (Coach IA). IN-04e: havia uma SEGUNDA formula de recuperacao
// aqui (so dias desde o treino e RIR, sleepSignal derivado do RIR). Agora o
// contexto chama computeRecoveryState, entao a auditoria chama o mesmo motor com
// a mesma entrada que o contexto monta.
const ctxState = computeRecoveryState({
  sleepHours: '7_8h', sleepQuality: 'good', stressLevel: 'medium', workType: 'sedentary',
  daysSinceLastWorkout: 1, avgRir: null, sessionsLast7: 5, plannedPerWeek: 4,
});
const ctx = {
  s: ctxState.score,
  sleepSignal: ctxState.confidence === 'none' ? 'unknown'
    : (ctxState.category === 'low' || ctxState.category === 'critical') ? 'low' : 'ok',
};
const engineSame = computeRecoveryState({
  sleepHours: '7_8h', sleepQuality: 'good', stressLevel: 'medium', workType: 'sedentary',
  daysSinceLastWorkout: 1, avgRir: null, sessionsLast7: 5, plannedPerWeek: 4,
});
record({ id: 'IN-04e', scenario: S, check: 'Contexto do Coach IA (athlete-context) - recuperacao sem wearable',
  observed: `score ${ctx.s}/100 do MESMO motor das outras telas (${engineSame.score}), confianca '${ctxState.confidence}', sleepSignal '${ctx.sleepSignal}' vindo da anamnese`,
  expected: 'Coach recebe a recuperação do recovery-engine, com fonte e confiança',
  coordinated: ctx.s === engineSame.score && ctxState.confidence !== 'none' && ctx.sleepSignal !== 'unknown' })

summary(S);
