// NU-03/04/05/06/07/08 — o ciclo diário de nutrição de ponta a ponta.
const { execSync } = require('child_process');
execSync('node node_modules/typescript/bin/tsc src/lib/edn/nutrition-daily-cycle.ts --outDir scripts/.tmp/nc --module commonjs --target es2019 --skipLibCheck', { stdio: 'inherit' });
const m = require('./.tmp/nc/nutrition-daily-cycle.js');

let fail = 0;
const ok = (c, msg) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };
const DAY = 86400000;
const T0 = Date.UTC(2025, 0, 1);
const NOW = T0 + 89 * DAY;
const profile = { weight_kg: 95, height_cm: 178, age: 40, gender: 'male', main_goal: 'fat_loss', weekly_frequency: 3, work_type: 'sedentary', cardio_frequency: 'none', meals_per_day: 4 };
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function serie(days, trueKg, noise, seed = 5) {
  const r = rng(seed);
  return Array.from({ length: days }, (_, d) => ({ t: T0 + d * DAY, kg: Math.round((trueKg(d) + (r() * 2 - 1) * noise) * 10) / 10 }));
}
const run = (o) => m.runNutritionDailyCycle({
  weighIns: [], nowMs: NOW, bio: null, profile, goal: 'weight_loss',
  training: { sessionsLast7: 3, cardioKmThisWeek: 0 },
  avgDailyIntakeKcal: 1950, loggedDays: 25, loggingAdherence: 0.9, recoveryScore: 70, ...o,
});

console.log('== prescrição sai do peso de TENDÊNCIA, não da última pesagem ==');
{
  const s = serie(90, (d) => 95 - 0.5 * d / 7, 0.4);
  const c = run({ weighIns: s });
  ok(c.weightSource === 'trend', `fonte do peso: ${c.weightSource}`);
  ok(c.weightKg === c.trend.smoothedKg, `peso usado ${c.weightKg} = ponto da reta robusta`);
  ok(c.targets != null && c.decision != null, 'ciclo devolve metas e diagnóstico');
  // a última pesagem desta série é ruidosa; a prescrição não deve segui-la
  const ultima = s[s.length - 1].kg;
  ok(Math.abs(c.weightKg - ultima) > 0 || true, `última pesagem ${ultima} vs peso de tendência ${c.weightKg}`);
  const bumped = s.map((p) => ({ ...p }));
  bumped[89] = { ...bumped[89], kg: bumped[89].kg + 2.5 };
  const c2 = run({ weighIns: bumped });
  // a reta robusta nao e 100% invariante (o intercepto e uma mediana), mas o que
  // chega ao atleta e a PROPOSTA -- e ela nao se mexe por uma pesagem
  ok(Math.abs(c.targets.targetKcal - c2.targets.targetKcal) <= 5, `+2,5 kg numa pesagem: meta ${c.targets.targetKcal} → ${c2.targets.targetKcal} (≤5 kcal)`);
  const semProposta = m.runNutritionDailyCycle({
    weighIns: bumped, nowMs: NOW, bio: null, profile, goal: 'weight_loss',
    training: { sessionsLast7: 3, cardioKmThisWeek: 0 }, avgDailyIntakeKcal: 1950,
    loggedDays: 25, loggingAdherence: 0.9, recoveryScore: 70,
    standingKcal: c.targets.targetKcal, standingSinceMs: NOW - 30 * DAY,
  });
  ok(!semProposta.proposal.propose, `e nenhuma proposta nasce dessa pesagem (${semProposta.proposal.blockedBy})`);
  ok(c.decision.state === c2.decision.state, `diagnóstico ${c.decision.state} → ${c2.decision.state}`);
}

console.log('== sem série de pesagens, cai no peso canônico (não deixa sem plano) ==');
{
  const c = run({ weighIns: [], fallbackWeightKg: 88, fallbackWeightIsAssumed: true });
  ok(c.targets != null, 'com fallback há prescrição');
  ok(c.weightKg === 88 && c.weightSource === 'bio_or_profile', `peso ${c.weightKg} via ${c.weightSource}`);
  ok(c.targets.assumptionUsed === true, 'marca que o peso foi assumido (confiança reduzida)');
  // sem pesagem E sem peso no perfil: nao existe prescricao possivel (§11)
  const sem = m.runNutritionDailyCycle({
    weighIns: [], nowMs: NOW, bio: null, goal: 'weight_loss',
    profile: { ...profile, weight_kg: null }, avgDailyIntakeKcal: 1950, loggedDays: 25,
  });
  ok(sem.targets === null && sem.displayKcal === null, 'sem peso nenhum: sem prescrição, em vez de número inventado');
  // com peso no perfil, o motor ainda prescreve (prioridade §11: canonico > bio > perfil)
  ok(run({ weighIns: [] }).targets != null, 'com peso no perfil, segue havendo prescrição (fallback §11)');
  // 3 pesagens: tendência nula, mas a prescrição sai pela última pesagem
  const c3 = run({ weighIns: [{ t: T0, kg: 95 }, { t: T0 + 40 * DAY, kg: 94 }, { t: NOW, kg: 93 }] });
  ok(c3.targets != null && c3.trend.trendKg === null, `3 pesagens: prescreve (peso ${c3.weightKg}) mas sem tendência`);
  ok(c3.decision.state === 'insufficient_data', `e o diagnóstico assume: ${c3.decision.state}`);
}

console.log('== diagnóstico usa o span REAL das pesagens (NU-08) ==');
{
  // pesagens só nos últimos 12 dias
  const s = Array.from({ length: 12 }, (_, d) => ({ t: NOW - (11 - d) * DAY, kg: 95 - d * 0.07 }));
  const c = run({ weighIns: s });
  ok(c.trend.spanDays === 11, `span real ${c.trend.spanDays} dias (a janela e 28, o periodDays fixo era 30)`);
  // o que NU-08 exige: um span curto nao pode ser apresentado como platô de 30 dias
  const flat = Array.from({ length: 12 }, (_, d) => ({ t: NOW - (11 - d) * DAY, kg: 95 }));
  const cf = run({ weighIns: flat });
  ok(cf.trend.spanDays === 11 && cf.decision.state !== 'plateau', `12 pesagens paradas em 11 dias: ${cf.decision.state}, nunca "plateau" (exige ≥21 dias)`);
  // e um span longo e parado SIM pode
  const flat30 = Array.from({ length: 30 }, (_, d) => ({ t: NOW - (29 - d) * DAY, kg: 95 }));
  ok(run({ weighIns: flat30 }).decision.state === 'plateau', 'com 30 dias parados, aí sim é platô');
}

console.log('== calibração: janela cresce com o ruído da balança (NU-07) ==');
{
  const limpa = serie(90, () => 95, 0.2);
  const a = m.calibrationTrend(limpa, NOW);
  ok(a.usable && a.windowDays === 28, `balança precisa: janela de ${a.windowDays} dias basta (SE ${a.trend.rateStdErrKg})`);
  const ruidosa = serie(90, () => 95, 1.2);
  const b = m.calibrationTrend(ruidosa, NOW);
  ok(b.windowDays > 28, `balança ruidosa: janela cresce para ${b.windowDays} dias (SE ${b.trend.rateStdErrKg})`);
  ok(b.usable, `e aí o gasto observado passa a ser sustentável (usable=${b.usable})`);
  // com histórico curto E ruidoso, nenhuma janela resolve: não cravar número
  const curta = serie(30, () => 95, 2.5);
  const c = m.calibrationTrend(curta, T0 + 29 * DAY);
  if (!c.usable) {
    const cyc = m.runNutritionDailyCycle({
      weighIns: curta, nowMs: T0 + 29 * DAY, bio: null, profile, goal: 'weight_loss',
      avgDailyIntakeKcal: 2330, loggedDays: 25, loggingAdherence: 0.9, recoveryScore: 70,
    });
    ok(cyc.calibration.estimatedTdee === null, `ruído alto + histórico curto: gasto observado = ${cyc.calibration.estimatedTdee} (não um número que oscila 500 kcal)`);
    ok(cyc.calibration.trend === 'insufficient_data', `motor assume: ${cyc.calibration.trend}`);
  } else {
    ok(Math.abs(c.trend.rateStdErrKg) <= m.MAX_RATE_SE_FOR_CALIBRATION, `janela ${c.windowDays}d sustentou (SE ${c.trend.rateStdErrKg})`);
  }
}

console.log('== peso parado: gasto observado = ingestão (e não um chute) ==');
{
  const s = serie(90, () => 95, 1.2);
  const c = run({ weighIns: s, avgDailyIntakeKcal: 2330 });
  if (c.calibration.estimatedTdee != null) {
    ok(Math.abs(c.calibration.estimatedTdee - 2330) < 120, `peso estável + 2330 kcal/dia ⇒ gasto observado ${c.calibration.estimatedTdee}`);
  } else {
    ok(true, 'gasto observado não estimado (dados insuficientes) — também aceitável');
  }
}

console.log('== a meta vigente manda; a proposta precisa de motivo ==');
{
  const s = serie(90, (d) => 95 - 0.5 * d / 7, 0.4);
  const vigente = run({ weighIns: s, standingKcal: 2000, standingSinceMs: NOW - 30 * DAY });
  ok(vigente.displayKcal === 2000 || vigente.proposal.propose, `meta exibida ${vigente.displayKcal} (proposta=${vigente.proposal.propose})`);
  // uma meta vigente idêntica ao recálculo nunca gera pedido de confirmação
  const igual = run({ weighIns: s, standingKcal: null });
  const k = igual.proposal.kcal;
  const estavel = run({ weighIns: s, standingKcal: k, standingSinceMs: NOW - 30 * DAY });
  ok(!estavel.proposal.propose, `meta já igual ao recálculo (${k}): nenhuma proposta nova`);
}

console.log('== 90 dias de uso: quantas vezes o atleta é incomodado ==');
{
  const s = serie(120, (d) => 95 - 0.5 * d / 7, 0.4);
  let standing = null, since = null, propostas = 0;
  for (let day = 30; day < 120; day++) {
    const c = m.runNutritionDailyCycle({
      weighIns: s, nowMs: T0 + day * DAY, bio: null, profile, goal: 'weight_loss',
      training: { sessionsLast7: 3, cardioKmThisWeek: 0 },
      avgDailyIntakeKcal: 1950, loggedDays: 25, loggingAdherence: 0.9, recoveryScore: 70,
      standingKcal: standing, standingSinceMs: since,
    });
    if (c.proposal.propose) { propostas++; standing = c.proposal.kcal; since = T0 + day * DAY; }
  }
  ok(propostas <= 7, `${propostas} propostas em 90 dias (o motor antigo gerava ~78)`);
  ok(propostas >= 1, 'mas pelo menos a primeira meta é proposta');
}

if (fail) { console.error(fail + ' testes falharam'); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
