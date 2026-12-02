// Cenário 1 — déficit agressivo + volume alto + cardio alto + sono ruim.
// Pergunta: cada motor isolado parece certo, mas o CONJUNTO é coordenado?
// Rodar: npx tsx scripts/methodology-audit/integration/01-deficit-volume-cardio-sono.ts
import { computeRecoveryState } from '../../../src/lib/edn/recovery-engine';
import { decide } from '../../../src/lib/edn/decision-engine';
import { orchestrate } from '../../../src/lib/athlete-os';
import { decideNutrition } from '../../../src/lib/edn/nutrition-decision-engine';
import { goalCalorieAdjustment } from '../../../src/lib/edn/goal';
import { computeEdn360 } from '../../../src/lib/edn/athlete-intelligence-engine';
import { buildCoachAlerts } from '../../../src/lib/edn/coach-alert-engine';
import { assessEnergyLoad } from '../../../src/lib/edn/energy-availability-engine';
import { record, summary } from './_lib';

const S = '01-deficit-volume-cardio-sono';

// Atleta sintético: emagrecimento, 6 treinos em 7 dias (plano 5), ~25 km de corrida/semana com ACWR 1.4,
// sono medido 5,2 h, HRV 12% abaixo da linha de base, força caindo 5%, perdendo 0,8 kg/semana.
const wearable = { hrvMs: 44, hrvBaselineMs: 50, restingHr: 62, sleepHoursMeasured: 5.2, bodyBattery: 40, trainingReadiness: null, recoveryTimeHours: null };
const baseRecovery = {
  sleepHours: '5_6h', sleepQuality: 'poor', stressLevel: 'high', workType: 'sedentary',
  daysSinceLastWorkout: 1, avgRir: 1.5, sessionsLast7: 6, plannedPerWeek: 5,
  cardioAcwr: 1.4, recentPerformanceDeltaPct: -5, wearable,
} as const;
// Déficit de 25% do TDEE e perda de 0,8 kg/semana num atleta de 80 kg (1%/semana).
const rec = computeRecoveryState({ ...baseRecovery, energyDeficitPctOfTdee: 0.25, weeklyWeightRatePctBw: 0.01 });
const recSemEnergia = computeRecoveryState({ ...baseRecovery });
console.log('Recovery:', rec.score, rec.category, rec.factors);

// 1) O motor de recuperação não recebe o balanço energético (não existe campo para isso).
record({ id: 'IN-01a', scenario: S, check: 'recovery-engine considera déficit calórico?',
  observed: { comDeficit: `${rec.score} (${rec.category})`, semDeficit: `${recSemEnergia.score} (${recSemEnergia.category})`,
    fatorListado: rec.factors.find((f) => /déficit/i.test(f)) ?? null },
  expected: 'déficit agressivo deve modular a capacidade de recuperação ou, no mínimo, ser fator listado',
  coordinated: rec.score < recSemEnergia.score && rec.factors.some((f) => /déficit/i.test(f)) });

// 2) Ajuste calórico do objetivo independe de recuperação/cardio/volume.
const energia = assessEnergyLoad({ goalIsCut: true, deficitPctOfTdee: 0.25, weeklyRatePctBw: 0.01,
  sessionsLast7: 6, plannedPerWeek: 5, cardioAcwr: 1.4, cardioKmWeek: 25, cardioGoalKm: 20,
  sleepHours: 5.2, recoveryScore: rec.score, strengthTrendPct: -5 });
const kcalSemContexto = goalCalorieAdjustment('fat_loss', 2600);
const kcalComCarga = goalCalorieAdjustment('fat_loss', 2600, { deficitFactor: energia.deficitFactor, recoveryCategory: rec.category });
console.log('energia:', energia.risk, energia.drivers);
record({ id: 'IN-01b', scenario: S, check: 'goalCalorieAdjustment muda com recuperação ruim + cardio alto?',
  observed: { semContexto: kcalSemContexto, comCargaTotal: kcalComCarga, risco: energia.risk, fator: energia.deficitFactor },
  expected: 'déficit contido quando recuperação ruim e carga total alta',
  coordinated: Math.abs(kcalComCarga) < Math.abs(kcalSemContexto) });

// 3) Decision Engine (pré-treino): peso subiu 0,4 kg em 14 d (retenção comum com cardio/estresse).
const d = decide({ recovery: rec, plateauSeverity: 'none', mainGoal: 'fat_loss', weightTrend14d: 0.4, hasPrLast4Weeks: false,
  sessionsLast28: 22, plannedSessions28: 20, daysSinceLastWorkout: 1, cardioKmWeek: 25, cardioGoalKm: 20, proteinDaysBelow: 0, nutritionLogged: true });
console.log('decide():', d.map((x) => `${x.action}(${x.priority})`).join(', '));
const both = ['low', 'critical'].includes(rec.category) && d.some((x) => x.action === 'reduce_calories');
record({ id: 'IN-01c', scenario: S, check: `decide(): com recuperação ${rec.category}, também manda reduzir calorias (aprofundar déficit)?`,
  observed: d.map((x) => x.action), expected: 'com recuperação baixa, não aprofundar déficit (hierarquia recuperação > energia)', coordinated: !both });

// 4) AOS (orquestrador): suprime só decisões de "increase"; não arbitra nutrição × recuperação.
const aos = orchestrate({ recoveryCategory: rec.category as any, recoveryScore: rec.score, hrvDropPct: -12, sleepHours: 5.2,
  injuryRisk: 'none', physicalRestricted: false, recurringDiscomfort: false, overreaching: false, plateau: false, inDeload: false,
  cardioLoadRisk: 'elevado', strengthTrendPct: -5, weightTrendKg: -0.8 * 30 / 7, goalIsCut: true, nutritionScore: 70, adherencePct: 80,
  weakPointMuscle: 'shoulders', prReady: false });
console.log('AOS:', aos.decisions.map((x) => `${x.domain}:${x.kind}${x.suppressed ? '(sup)' : ''}`).join(', '), '→', aos.nextBestAction.action);
const aosEasesDeficit = aos.decisions.some((x) => x.domain === 'nutrition' && /déficit/i.test(x.action) && !x.suppressed);
record({ id: 'IN-01d', scenario: S, check: 'AOS recomenda aliviar o déficit diante de recuperação ruim + força caindo?',
  observed: aos.decisions.map((x) => `${x.domain}:${x.action}`), expected: 'decisão nutricional coordenada (reduzir déficit) junto da redução de carga', coordinated: aosEasesDeficit });
const weakSuppressed = aos.decisions.find((x) => x.action.startsWith('Especializar'));
record({ id: 'IN-01e', scenario: S, check: 'AOS: especialização (+volume) é suprimida pela recuperação ruim?',
  observed: weakSuppressed ? { suppressed: !!weakSuppressed.suppressed, by: weakSuppressed.suppressedBy } : 'sem decisão de especialização',
  expected: 'suprimida', coordinated: !!weakSuppressed?.suppressed });

// 5) Decisor nutricional: exige 5 condições simultâneas para "baixa disponibilidade energética".
const nd = decideNutrition({ goal: 'weight_loss', periodDays: 30, weightTrendKg: -0.8 * 30 / 7, bodyFatTrendPct: null, leanMassTrendKg: null,
  strengthTrendPct: -5, volumeTrendPct: 15, cardioLoad: 25, recoveryScore: rec.score, hrvTrend: 'unknown', sleepTrend: 'unknown',
  loggingAdherence: 0.9, targetAdherence: null, dataConfidence: 0.8 } as any);
console.log('decideNutrition:', nd.state, nd.recommendedAction);
record({ id: 'IN-01f', scenario: S, check: 'decideNutrition reconhece risco energético (perda 0,8 kg/sem, 25 km, força -5%, sono 5,2 h)?',
  observed: `${nd.state} → ${nd.recommendedAction} (autopilot passa hrvTrend/sleepTrend='unknown' fixos; exige perda ≤ -0,9 kg/sem E recovery<45)`,
  expected: 'reduce_deficit ou review_recovery', coordinated: ['reduce_deficit', 'review_recovery'].includes(nd.recommendedAction) });

// 6) Alerta e score agregado.
const alerts = buildCoachAlerts({ recoveryCategory: rec.category as any, hrvDropPct: -12, nutritionScore: 75, adherencePct: 85, weightTrendKg: -3.4,
  goalIsCut: true, strengthTrendPct: -5, volumeTrendPct: 15, cardioLoadRisk: 'elevado', periodDays: 30,
  sessionsLast7: 6, plannedPerWeek: 5, cardioAcwr: 1.4, cardioKmWeek: 25, cardioGoalKm: 20, sleepHours: 5.2,
  recoveryScore: rec.score, deficitPctOfTdee: 0.25, weeklyRatePctBw: 0.01 });
const e360 = computeEdn360({ training: 80, nutrition: 85, recovery: rec.score, cardio: 90 });
console.log('alerts:', alerts.map((a) => `${a.domain}/${a.severity}:${a.title}`).join(' | '));
console.log('EDN360:', e360.overall, e360.limiter);
record({ id: 'IN-01g', scenario: S, check: 'Alguma saída nomeia a COMBINAÇÃO (déficit+volume+cardio+sono) como causa única?',
  observed: alerts.map((a) => a.title), expected: 'um alerta integrado de carga total/energia', coordinated: alerts.some((a) => /energ|disponibilidade|carga total/i.test(a.title + a.reason)) });

summary(S);
