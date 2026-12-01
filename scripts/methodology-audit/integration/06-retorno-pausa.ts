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

// athlete-context (Coach IA): fórmula própria → 45 dias = max(40, 90-44*8) = 40 → recuperação "baixa"
const ctxScore = Math.max(40, 90 - (45 - 1) * 8);
record({ id: 'IN-06d', scenario: S, check: 'Coach IA (athlete-context) × recovery-engine no mesmo retorno',
  observed: { athleteContext: ctxScore, recoveryEngine: rec.score }, expected: 'mesma leitura (destreino ≠ fadiga ≠ recuperação plena)', coordinated: Math.abs(ctxScore - rec.score) < 15 });

const dh = computeDataHealth({ profileCompletionPct: 90, weightAgeDays: 40, bioAgeDays: 90, lastWorkoutAgeDays: 45, nutritionLoggedDays14: 0, wearableConnected: false });
record({ id: 'PR-06e', scenario: S, check: 'Data Health detecta a pausa e isso altera alguma decisão?',
  observed: { score: dh.score, topGap: dh.topGap }, expected: 'baixa confiança deveria bloquear decisões de progressão (hoje só exibido)', coordinated: false });

summary(S);
