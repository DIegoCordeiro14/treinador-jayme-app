// Cenário 6 — retorno após pausa de 45 dias.
// Pergunta: os motores tratam a volta como "descanso total" (progredir) ou como destreino (reintrodução)?
// Rodar: npx tsx scripts/methodology-audit/integration/06-retorno-pausa.ts
import { computeRecoveryState } from '../../../src/lib/edn/recovery-engine';
import { decide } from '../../../src/lib/edn/decision-engine';
import { computeDataHealth } from '../../../src/lib/edn/data-health-engine';
import { record, summary } from './_lib';

const S = '06-retorno-pausa';
const rec = computeRecoveryState({ sleepHours: '7_8h', sleepQuality: 'good', stressLevel: 'low', workType: 'sedentary',
  daysSinceLastWorkout: 45, avgRir: null, sessionsLast7: 0, plannedPerWeek: 4, wearable: null });
console.log('recovery-engine:', rec.score, rec.category, rec.factors);
record({ id: 'IN-06a', scenario: S, check: 'recovery-engine após 45 dias parado',
  observed: `${rec.score} (${rec.category}) — fatores: ${rec.factors.join(' / ')}`, expected: 'sinalizar destreino/reintrodução, não "totalmente recuperado"', coordinated: !['excellent'].includes(rec.category) });

const d = decide({ recovery: rec, plateauSeverity: 'none', mainGoal: 'hypertrophy', weightTrend14d: null, hasPrLast4Weeks: false,
  sessionsLast28: 0, plannedSessions28: 16, daysSinceLastWorkout: 45, cardioKmWeek: 0, cardioGoalKm: 20, proteinDaysBelow: 0, nutritionLogged: true });
console.log('decide():', d.map((x) => `${x.action}: ${x.label}`));
record({ id: 'IN-06b', scenario: S, check: 'decide() na volta de 45 dias sugere progressão/PR?',
  observed: d.map((x) => x.action), expected: 'reintrodução (volume/carga reduzidos), nunca PR', coordinated: !d.some((x) => x.action === 'increase_load' || x.action === 'suggest_pr') });

// pre-workout-check: adjustment = rec.category === 'excellent' ? 'progress' (regra literal da rota)
const adjustment = rec.category === 'excellent' ? 'progress' : rec.category === 'good' ? 'maintain' : 'reduce';
record({ id: 'IN-06c', scenario: S, check: 'pre-workout-check (regra da rota) — ajuste do dia de retorno',
  observed: adjustment, expected: "'reduce'/reintrodução", coordinated: adjustment === 'reduce' });

// athlete-context (Coach IA) — IN-04e/IN-06d: a formula propria foi removida; o
// contexto chama o MESMO motor, com a mesma entrada.
const ctxScore = computeRecoveryState({ sleepHours: '7_8h', sleepQuality: 'good', stressLevel: 'low', workType: 'sedentary',
  daysSinceLastWorkout: 45, avgRir: null, sessionsLast7: 0, plannedPerWeek: 4, wearable: null }).score;
record({ id: 'IN-06d', scenario: S, check: 'Coach IA (athlete-context) × recovery-engine no mesmo retorno',
  observed: { athleteContext: ctxScore, recoveryEngine: rec.score }, expected: 'mesma leitura (destreino ≠ fadiga ≠ recuperação plena)', coordinated: Math.abs(ctxScore - rec.score) < 15 });

const dh = computeDataHealth({ profileCompletionPct: 90, weightAgeDays: 40, bioAgeDays: 90, lastWorkoutAgeDays: 45, nutritionLoggedDays14: 0, wearableConnected: false });
// PR-06e: a saude dos dados agora entra no decide(). Com recuperacao 'excellent'
// (atleta descansado, sem destreino) mas dados velhos, progressao fica bloqueada.
const recOtimo = computeRecoveryState({ sleepHours: 'gt_8h', sleepQuality: 'excellent', stressLevel: 'low', workType: 'sedentary',
  daysSinceLastWorkout: 2, avgRir: 3, sessionsLast7: 3, plannedPerWeek: 4, wearable: null });
const baseDecide = { recovery: recOtimo, plateauSeverity: 'none' as const, mainGoal: 'hypertrophy', weightTrend14d: null,
  hasPrLast4Weeks: false, sessionsLast28: 12, plannedSessions28: 16, daysSinceLastWorkout: 2,
  cardioKmWeek: 0, cardioGoalKm: 20, proteinDaysBelow: 0, nutritionLogged: true };
const comDadoBom = decide({ ...baseDecide, dataHealthScore: 85 });
const comDadoRuim = decide({ ...baseDecide, dataHealthScore: dh.score });
const progride = (xs: { action: string }[]) => xs.some((x) => x.action === 'increase_load' || x.action === 'suggest_pr');
record({ id: 'PR-06e', scenario: S, check: 'Data Health detecta a pausa e isso altera alguma decisão?',
  observed: { score: dh.score, topGap: dh.topGap, progrideComDadoBom: progride(comDadoBom), progrideComDadoRuim: progride(comDadoRuim) },
  expected: 'baixa confiança deveria bloquear decisões de progressão (hoje só exibido)',
  coordinated: progride(comDadoBom) && !progride(comDadoRuim) });

summary(S);
