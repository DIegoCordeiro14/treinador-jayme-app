// Auditoria metodológica — NUTRIÇÃO: simulação 30/60/90 dias do "autopilot" reproduzindo
// a lógica da rota src/app/api/autopilot/route.ts (peso canônico = última pesagem;
// weightTrendKg = última − primeira pesagem dos últimos 30 dias; periodDays fixo 30) e da
// rota /api/nutrition/calibration (28 dias, variação = última − primeira).
// Rodar: npx tsx scripts/methodology-audit/nutrition/nutrition-autopilot-sim.ts
import { computeNutritionTargets } from '../../../src/lib/edn/nutrition-autopilot';
import { decideNutrition } from '../../../src/lib/edn/nutrition-decision-engine';
import { calibrateMetabolism } from '../../../src/lib/edn/metabolic-calibration-engine';
import { check, info, summary } from './_harness';

function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const profile = { weight_kg: 95, height_cm: 178, age: 40, gender: 'male', main_goal: 'fat_loss', weekly_frequency: 3, work_type: 'sedentary', cardio_frequency: 'none', meals_per_day: 4 };

type Scenario = { name: string; trueWeight: (d: number) => number; noiseKg: number; intakeKcal: number; outlierDay?: number };
const scenarios: Scenario[] = [
  { name: 'favoravel (−0,5 kg/sem, ruído ±0,4)', trueWeight: (d) => 95 - 0.5 * d / 7, noiseKg: 0.4, intakeKcal: 1950 },
  { name: 'estagnacao (0 kg/sem, ruído ±0,4)', trueWeight: () => 95, noiseKg: 0.4, intakeKcal: 2330 },
  { name: 'oscilacao (0 kg/sem, ruído ±1,2 — retenção hídrica)', trueWeight: () => 95, noiseKg: 1.2, intakeKcal: 2330 },
];

for (const sc of scenarios) {
  const r = rng(42);
  const weights: number[] = [];
  for (let d = 0; d < 120; d++) weights.push(Math.round((sc.trueWeight(d) + (r() * 2 - 1) * sc.noiseKg) * 10) / 10);
  // dias 30..119 = horizonte de 90 dias de autopilot (precisa de 30 dias de histórico)
  for (const horizon of [30, 60, 90]) {
    const targets: number[] = []; const states: string[] = []; const actions: string[] = []; const calibs: (number | null)[] = []; const applies: boolean[] = [];
    for (let day = 30; day < 30 + horizon; day++) {
      const w = weights[day];
      const t = computeNutritionTargets({ canonicalWeightKg: w, bio: null, profile, training: { sessionsLast7: 3, cardioKmThisWeek: 0 } })!;
      targets.push(t.targetKcal);
      const win = weights.slice(day - 29, day + 1);
      const trend = Math.round((win[win.length - 1] - win[0]) * 10) / 10;
      const dec = decideNutrition({ goal: 'weight_loss', periodDays: 30, weightTrendKg: trend, bodyFatTrendPct: null, leanMassTrendKg: null,
        strengthTrendPct: 0, volumeTrendPct: 0, cardioLoad: 0, recoveryScore: 70, hrvTrend: 'unknown', sleepTrend: 'unknown',
        loggingAdherence: 0.9, targetAdherence: null, dataConfidence: 0.8 });
      states.push(dec.state); actions.push(dec.recommendedAction);
      const cwin = weights.slice(day - 27, day + 1);
      const cal = calibrateMetabolism({ avgDailyIntakeKcal: sc.intakeKcal, loggedDays: 25, periodDays: 28, weightChangeKg: Math.round((cwin[27] - cwin[0]) * 10) / 10, loggingAdherence: 25 / 28, predictedTdee: t.tdeeKcal });
      calibs.push(cal.estimatedTdee); applies.push(cal.applyAdjustment);
    }
    const changes = targets.slice(1).filter((x, i) => x !== targets[i]).length;
    const maxStep = Math.max(...targets.slice(1).map((x, i) => Math.abs(x - targets[i])));
    const flips = states.slice(1).filter((x, i) => x !== states[i]).length;
    const stateCount = states.reduce<Record<string, number>>((a, s) => ((a[s] = (a[s] ?? 0) + 1), a), {});
    const cal = calibs.filter((x): x is number => x != null);
    const applyFlips = applies.slice(1).filter((x, i) => x !== applies[i]).length;
    info(`SIM.${sc.name}.${horizon}d`, `meta kcal: ${Math.min(...targets)}–${Math.max(...targets)} (${changes} mudanças em ${horizon} dias, maior salto ${maxStep} kcal, 1ª=${targets[0]} última=${targets[targets.length - 1]}) · estados: ${JSON.stringify(stateCount)} (${flips} trocas) · ações ≠ manter: ${actions.filter((a) => a !== 'maintain').length} · TDEE calibrado: ${Math.min(...cal)}–${Math.max(...cal)} kcal, applyAdjustment alterna ${applyFlips}x (true em ${applies.filter(Boolean).length} dias)`);
    if (horizon === 90) {
      check(`SIM.${sc.name}.meta-estavel`, changes <= 6, `meta deveria mudar no máximo ~1x/2 semanas; mudou ${changes}x em 90 dias (cada mudança gera "pendente de confirmação")`);
      check(`SIM.${sc.name}.estado-estavel`, flips <= 6, `diagnóstico trocou ${flips}x em 90 dias`);
      if (sc.name.startsWith('estagnacao') || sc.name.startsWith('oscilacao')) {
        check(`SIM.${sc.name}.fecha-o-ciclo`, Math.min(...targets) < targets[0] - 100, `após ${stateCount.plateau ?? 0} dias em "platô/recalcular" a meta mínima foi ${Math.min(...targets)} vs inicial ${targets[0]} — o autopilot não converte platô em ajuste`);
        check(`SIM.${sc.name}.calibracao-robusta`, Math.max(...cal) - Math.min(...cal) <= 300, `TDEE observado varia ${Math.max(...cal) - Math.min(...cal)} kcal só por ruído de pesagem (ingestão constante ${sc.intakeKcal})`);
      }
    }
  }
}

// ── 1 ponto de peso fora da curva não deve mudar a decisão ───────────────────
{
  const series = Array.from({ length: 31 }, (_, d) => Math.round((95 - 0.5 * d / 7) * 10) / 10);
  const dec = (s: number[]) => decideNutrition({ goal: 'weight_loss', periodDays: 30, weightTrendKg: Math.round((s[s.length - 1] - s[0]) * 10) / 10, bodyFatTrendPct: null, leanMassTrendKg: null,
    strengthTrendPct: 0, volumeTrendPct: 0, cardioLoad: 0, recoveryScore: 70, hrvTrend: 'unknown', sleepTrend: 'unknown', loggingAdherence: 0.9, targetAdherence: null, dataConfidence: 0.8 });
  const base = dec(series);
  const outlier = [...series]; outlier[30] = Math.round((outlier[30] + 1.8) * 10) / 10; // pesagem pós-jantar salgado
  const withOut = dec(outlier);
  check('UMPONTO.decisao', base.state === withOut.state, `sem outlier: ${base.state}; com 1 pesagem +1,8 kg no último dia: ${withOut.state} (${withOut.recommendedAction})`);
  const out22 = [...series]; out22[30] = Math.round((out22[30] + 2.2) * 10) / 10;
  const w22 = dec(out22);
  check('UMPONTO.decisao-2.2kg', base.state === w22.state, `1 pesagem +2,2 kg (comum após refeição rica em sódio/carbo) no último dia: ${base.state} → ${w22.state} (${w22.recommendedAction}, ajuste permitido=${w22.adjustmentAllowed})`);
  const outFirst = [...series]; outFirst[0] = Math.round((outFirst[0] + 1.8) * 10) / 10;
  const withOutFirst = dec(outFirst);
  info('UMPONTO.primeiro', `outlier +1,8 kg no PRIMEIRO dia da janela: ${withOutFirst.state} (ritmo lido ${((outFirst[30] - outFirst[0]) / (30 / 7)).toFixed(2)} kg/sem)`);
  const tA = computeNutritionTargets({ canonicalWeightKg: series[30], bio: null, profile, training: { sessionsLast7: 3, cardioKmThisWeek: 0 } })!;
  const tB = computeNutritionTargets({ canonicalWeightKg: outlier[30], bio: null, profile, training: { sessionsLast7: 3, cardioKmThisWeek: 0 } })!;
  check('UMPONTO.meta', tA.targetKcal === tB.targetKcal, `meta com peso real ${series[30]}: ${tA.targetKcal} kcal / ${tA.proteinG} g P; com 1 pesagem ${outlier[30]}: ${tB.targetKcal} kcal / ${tB.proteinG} g P`);
  const c1 = calibrateMetabolism({ avgDailyIntakeKcal: 1950, loggedDays: 25, periodDays: 28, weightChangeKg: Math.round((series[30] - series[2]) * 10) / 10, loggingAdherence: 0.9, predictedTdee: tA.tdeeKcal });
  const c2 = calibrateMetabolism({ avgDailyIntakeKcal: 1950, loggedDays: 25, periodDays: 28, weightChangeKg: Math.round((outlier[30] - series[2]) * 10) / 10, loggingAdherence: 0.9, predictedTdee: tA.tdeeKcal });
  check('UMPONTO.calibracao', Math.abs((c1.estimatedTdee ?? 0) - (c2.estimatedTdee ?? 0)) < 150, `TDEE observado ${c1.estimatedTdee} → ${c2.estimatedTdee} kcal por 1 pesagem (aplica ajuste: ${c1.applyAdjustment} → ${c2.applyAdjustment})`);
}

// ── Divergência de TDEE entre as 4 rotas que chamam computeNutritionTargets ──
{
  const runner = { ...profile, weight_kg: 70, height_cm: 176, age: 30, main_goal: 'performance', weekly_frequency: 2, cardio_frequency: '3_4x' };
  const autopilot = computeNutritionTargets({ canonicalWeightKg: 70, bio: null, profile: runner, training: { sessionsLast7: 4, cardioKmThisWeek: 12 } })!; // semana-calendário (qua)
  const coach = computeNutritionTargets({ bio: null, profile: runner, training: { sessionsLast7: 4, cardioKmThisWeek: 80 } })!;        // nutrition-coach: km de 14 dias
  const gen = computeNutritionTargets({ bio: null, profile: runner })!;                                                                  // generate-nutrition: sem treino real
  const calib = computeNutritionTargets({ bio: null, profile: runner })!;                                                                // calibration: sem treino real
  const vals = [autopilot.targetKcal, coach.targetKcal, gen.targetKcal, calib.targetKcal];
  info('ROTAS.metas', `mesmo atleta, mesmo instante: /api/autopilot=${autopilot.targetKcal} (AF ${autopilot.activityFactor}); /api/nutrition-coach=${coach.targetKcal} (AF ${coach.activityFactor}); /api/generate-nutrition=${gen.targetKcal} (AF ${gen.activityFactor}, grava no perfil sem confirmação); /api/nutrition/calibration TDEE previsto=${calib.tdeeKcal}`);
  check('ROTAS.fonte-unica', Math.max(...vals) - Math.min(...vals) <= 25, `amplitude ${Math.max(...vals) - Math.min(...vals)} kcal entre rotas que se dizem "fonte única"`);
}

summary('nutrition-autopilot-sim');
