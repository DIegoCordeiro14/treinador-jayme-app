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

// 2) Wearable desatualizado (o motor não recebe a data da leitura).
const stale = computeRecoveryState({ daysSinceLastWorkout: 1, avgRir: null, sessionsLast7: 3, plannedPerWeek: 4,
  wearable: { hrvMs: 70, hrvBaselineMs: 55, trainingReadiness: 92, sleepHoursMeasured: 8 } });
record({ id: 'SF-04c', scenario: S, check: 'Leitura de wearable de 3 semanas atrás é tratada como atual?',
  observed: `WearableMetrics não tem recordedAt; athlete-360 e athlete-context buscam a última linha SEM limite de data (performance-engine limita a 2 dias) → score ${stale.score} (${stale.category})`,
  expected: 'idade do dado como entrada; >48 h = ignorar ou rebaixar confiança', coordinated: false });

// 3) Mesma pessoa, três rotas: pre-workout (dias reais = 0), athlete-360 (dias fixo = 1), autopilot (dias reais).
const base = { sleepHours: '7_8h', sleepQuality: 'good', stressLevel: 'medium', workType: 'sedentary', avgRir: null, sessionsLast7: 5, plannedPerWeek: 4, wearable: null } as const;
const preWorkout = computeRecoveryState({ ...base, daysSinceLastWorkout: 0, avgRir: 0.6 });
const a360 = computeRecoveryState({ ...base, daysSinceLastWorkout: 1, avgRir: null });
console.log({ preWorkout: [preWorkout.score, preWorkout.category], athlete360: [a360.score, a360.category] });
record({ id: 'IN-04d', scenario: S, check: 'Mesma pessoa/mesmo dia: pre-workout-check × athlete-360 dão a mesma recuperação?',
  observed: { preWorkout: `${preWorkout.score} ${preWorkout.category}`, athlete360_diasFixo1_rirNull: `${a360.score} ${a360.category}` },
  expected: 'uma única avaliação de recuperação por dia, reutilizada', coordinated: preWorkout.category === a360.category });

// 4) athlete-context (Coach IA) usa outra fórmula: só dias desde o treino e RIR; sleepSignal vem do RIR.
function ctxRecovery(daysSinceLast: number, avgRir: number | null) {
  let s = 80; if (daysSinceLast === 0) s = 60; else if (daysSinceLast === 1) s = 90; else if (daysSinceLast >= 100) s = 85;
  else if (daysSinceLast >= 4) s = Math.max(40, 90 - (daysSinceLast - 1) * 8);
  if (avgRir !== null && avgRir < 1) s = Math.max(40, s - 15);
  return { s, sleepSignal: avgRir !== null && avgRir < 1 ? 'low' : 'unknown' };
}
const ctx = ctxRecovery(1, null);
record({ id: 'IN-04e', scenario: S, check: 'Contexto do Coach IA (athlete-context) — recuperação sem wearable',
  observed: `score ${ctx.s}/100 (cópia literal da fórmula de athlete-context.ts:~436), sleepSignal derivado do RIR='${ctx.sleepSignal}'`,
  expected: 'Coach recebe a recuperação do recovery-engine, com fonte e confiança', coordinated: false });

summary(S);
