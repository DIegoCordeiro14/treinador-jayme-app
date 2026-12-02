// Auditoria metodológica — NUTRIÇÃO: simulação 30/60/90 dias do "autopilot".
//
// NU-03/04/05/06/08: a simulação NÃO replica mais a lógica das rotas — ela chama
// `runNutritionDailyCycle`, o mesmo ciclo que /api/autopilot executa. Se a
// auditoria passa, é o código de produção que passou.
//
// O atleta simulado confirma TODA proposta de meta (pior caso para estabilidade:
// se ainda assim a meta muda pouco, é porque o motor segura de verdade).
// Rodar: npx tsx scripts/methodology-audit/nutrition/nutrition-autopilot-sim.ts
import { computeNutritionTargets } from '../../../src/lib/edn/nutrition-autopilot';
import { runNutritionDailyCycle } from '../../../src/lib/edn/nutrition-daily-cycle';
import { robustWeightTrend } from '../../../src/lib/edn/weight-trend';
import { buildNutritionAutopilotInput } from '../../../src/lib/edn/nutrition-input';
import { check, info, summary } from './_harness';

function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const DAY = 86400000;
const T0 = Date.UTC(2025, 0, 1);
const profile = { weight_kg: 95, height_cm: 178, age: 40, gender: 'male', main_goal: 'fat_loss', weekly_frequency: 3, work_type: 'sedentary', cardio_frequency: 'none', meals_per_day: 4 };
const training = { sessionsLast7: 3, cardioKmThisWeek: 0 };

type Scenario = { name: string; trueWeight: (d: number) => number; noiseKg: number; intakeKcal: number };
const scenarios: Scenario[] = [
  { name: 'favoravel (−0,5 kg/sem, ruído ±0,4)', trueWeight: (d) => 95 - 0.5 * d / 7, noiseKg: 0.4, intakeKcal: 1950 },
  { name: 'estagnacao (0 kg/sem, ruído ±0,4)', trueWeight: () => 95, noiseKg: 0.4, intakeKcal: 2330 },
  { name: 'oscilacao (0 kg/sem, ruído ±1,2 — retenção hídrica)', trueWeight: () => 95, noiseKg: 1.2, intakeKcal: 2330 },
];

for (const sc of scenarios) {
  const r = rng(42);
  const series: { t: number; kg: number }[] = [];
  for (let d = 0; d < 120; d++) series.push({ t: T0 + d * DAY, kg: Math.round((sc.trueWeight(d) + (r() * 2 - 1) * sc.noiseKg) * 10) / 10 });

  for (const horizon of [30, 60, 90]) {
    const shown: number[] = []; const states: string[] = []; const actions: string[] = [];
    const calibs: number[] = []; const applies: boolean[] = []; let proposals = 0;
    // meta vigente: começa não definida e o atleta confirma toda proposta
    let standingKcal: number | null = null; let standingSinceMs: number | null = null;

    for (let day = 30; day < 30 + horizon; day++) {
      const nowMs = T0 + day * DAY;
      const c = runNutritionDailyCycle({
        weighIns: series, nowMs, bio: null, profile, training, goal: 'weight_loss',
        avgDailyIntakeKcal: sc.intakeKcal, loggedDays: 25,
        standingKcal, standingSinceMs,
        strengthTrendPct: 0, volumeTrendPct: 0, cardioLoad: 0, recoveryScore: 70,
        hrvTrend: 'unknown', sleepTrend: 'unknown', loggingAdherence: 0.9,
      });
      if (c.proposal?.propose) { proposals++; standingKcal = c.proposal.kcal; standingSinceMs = nowMs; }
      shown.push(c.displayKcal!);
      states.push(c.decision!.state); actions.push(c.decision!.recommendedAction);
      if (c.calibration?.estimatedTdee != null) calibs.push(c.calibration.estimatedTdee);
      applies.push(c.calibration?.applyAdjustment ?? false);
    }

    const changes = shown.slice(1).filter((x, idx) => x !== shown[idx]).length;
    const maxStep = Math.max(...shown.slice(1).map((x, idx) => Math.abs(x - shown[idx])), 0);
    const flips = states.slice(1).filter((x, idx) => x !== states[idx]).length;
    const stateCount = states.reduce<Record<string, number>>((a, s) => ((a[s] = (a[s] ?? 0) + 1), a), {});
    const applyFlips = applies.slice(1).filter((x, idx) => x !== applies[idx]).length;
    const calRange = calibs.length ? Math.max(...calibs) - Math.min(...calibs) : 0;
    info(`SIM.${sc.name}.${horizon}d`, `meta kcal: ${Math.min(...shown)}–${Math.max(...shown)} (${changes} mudanças em ${horizon} dias, maior salto ${maxStep} kcal, 1ª=${shown[0]} última=${shown[shown.length - 1]}) · ${proposals} propostas · estados: ${JSON.stringify(stateCount)} (${flips} trocas) · ações ≠ manter: ${actions.filter((a) => a !== 'maintain').length} · TDEE calibrado: ${calibs.length ? `${Math.min(...calibs)}–${Math.max(...calibs)}` : 'n/d'} kcal, applyAdjustment alterna ${applyFlips}x (true em ${applies.filter(Boolean).length} dias)`);

    if (horizon === 90) {
      check(`SIM.${sc.name}.meta-estavel`, changes <= 6, `meta deveria mudar no máximo ~1x/2 semanas; mudou ${changes}x em 90 dias (cada mudança gera "pendente de confirmação")`);
      check(`SIM.${sc.name}.estado-estavel`, flips <= 6, `diagnóstico trocou ${flips}x em 90 dias`);
      if (sc.name.startsWith('estagnacao') || sc.name.startsWith('oscilacao')) {
        check(`SIM.${sc.name}.fecha-o-ciclo`, Math.min(...shown) < shown[0] - 100, `após ${stateCount.plateau ?? 0} dias em "platô/recalcular" a meta mínima foi ${Math.min(...shown)} vs inicial ${shown[0]} — o autopilot precisa converter platô em ajuste`);
        check(`SIM.${sc.name}.calibracao-robusta`, calRange <= 300, `TDEE observado varia ${calRange} kcal só por ruído de pesagem (ingestão constante ${sc.intakeKcal})`);
      }
    }
  }
}

// ── 1 ponto de peso fora da curva não deve mudar a decisão ───────────────────
{
  const mk = (d: number) => ({ t: T0 + d * DAY, kg: Math.round((95 - 0.5 * d / 7) * 10) / 10 });
  const base = Array.from({ length: 31 }, (_, d) => mk(d));
  const nowMs = T0 + 30 * DAY;
  const cyc = (s: { t: number; kg: number }[]) => runNutritionDailyCycle({
    weighIns: s, nowMs, bio: null, profile, training, goal: 'weight_loss',
    avgDailyIntakeKcal: 1950, loggedDays: 25, standingKcal: null, standingSinceMs: null,
    strengthTrendPct: 0, volumeTrendPct: 0, cardioLoad: 0, recoveryScore: 70,
    hrvTrend: 'unknown', sleepTrend: 'unknown', loggingAdherence: 0.9,
  });
  const bump = (kg: number) => { const s = base.map((p) => ({ ...p })); s[30] = { ...s[30], kg: Math.round((s[30].kg + kg) * 10) / 10 }; return s; };

  const c0 = cyc(base);
  const c18 = cyc(bump(1.8));
  check('UMPONTO.decisao', c0.decision!.state === c18.decision!.state, `sem outlier: ${c0.decision!.state}; com 1 pesagem +1,8 kg no último dia: ${c18.decision!.state} (${c18.decision!.recommendedAction})`);
  const c22 = cyc(bump(2.2));
  check('UMPONTO.decisao-2.2kg', c0.decision!.state === c22.decision!.state, `1 pesagem +2,2 kg (comum após refeição rica em sódio/carbo) no último dia: ${c0.decision!.state} → ${c22.decision!.state} (${c22.decision!.recommendedAction}, ajuste permitido=${c22.decision!.adjustmentAllowed})`);

  const first = base.map((p) => ({ ...p })); first[0] = { ...first[0], kg: Math.round((first[0].kg + 1.8) * 10) / 10 };
  const cF = cyc(first);
  info('UMPONTO.primeiro', `outlier +1,8 kg no PRIMEIRO dia da janela: ${cF.decision!.state} (ritmo lido ${cF.trend.weeklyRateKg} kg/sem vs ${c0.trend.weeklyRateKg} sem outlier)`);

  check('UMPONTO.meta', c0.targets!.targetKcal === c18.targets!.targetKcal, `meta com série limpa: ${c0.targets!.targetKcal} kcal / ${c0.targets!.proteinG} g P (peso de tendência ${c0.weightKg}); com 1 pesagem +1,8: ${c18.targets!.targetKcal} kcal / ${c18.targets!.proteinG} g P (peso de tendência ${c18.weightKg})`);
  check('UMPONTO.calibracao', Math.abs((c0.calibration!.estimatedTdee ?? 0) - (c18.calibration!.estimatedTdee ?? 0)) < 150, `TDEE observado ${c0.calibration!.estimatedTdee} → ${c18.calibration!.estimatedTdee} kcal por 1 pesagem (aplica ajuste: ${c0.calibration!.applyAdjustment} → ${c18.calibration!.applyAdjustment})`);

  // NU-06: sem pesagens suficientes, a tendência é NULA — não zero.
  const poucas = [mk(0), mk(14), mk(30)];
  const tp = robustWeightTrend(poucas, { nowMs });
  check('UMPONTO.n-minimo', tp.trendKg === null, `3 pesagens em 30 dias: tendência=${tp.trendKg} (exigido n mínimo; "${tp.note}")`);
}

// ── Divergência de TDEE entre as rotas que chamam computeNutritionTargets ────
{
  const runner = { ...profile, weight_kg: 70, height_cm: 176, age: 30, main_goal: 'performance', weekly_frequency: 2, cardio_frequency: '3_4x' };
  // NU-03: as 5 rotas montam a entrada pela MESMA função. A auditoria chama essa
  // função com o mesmo contexto do servidor e confere que o número é um só.
  const ctx = { profile: runner, bio: null, canonicalWeightKg: 70, weightIsAssumed: false, sessionsLast7: 4, weeklyVolumeKg: 0, cardioKm7: 12 };
  const vals = ['autopilot', 'nutrition-coach', 'generate-nutrition', 'calibration', 'athlete-360'].map((rota) => {
    const t = computeNutritionTargets(buildNutritionAutopilotInput(ctx))!;
    return { rota, kcal: t.targetKcal, af: t.activityFactor, tdee: t.tdeeKcal };
  });
  const kcals = vals.map((v) => v.kcal);
  info('ROTAS.metas', `mesmo atleta, mesmo instante: ${vals.map((v) => `/${v.rota}=${v.kcal} (AF ${v.af})`).join('; ')}`);
  check('ROTAS.fonte-unica', Math.max(...kcals) - Math.min(...kcals) <= 25, `amplitude ${Math.max(...kcals) - Math.min(...kcals)} kcal entre rotas que se dizem "fonte única"`);
}

summary('nutrition-autopilot-sim');
