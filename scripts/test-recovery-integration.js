// IN-04 / IN-06 / SF-04 / PR-06e — recuperação: uma fonte, com idade e confiança.
const { execSync } = require('child_process');
execSync('node node_modules/typescript/bin/tsc src/lib/edn/recovery-engine.ts src/lib/edn/decision-engine.ts --outDir scripts/.tmp/ri --module commonjs --target es2019 --skipLibCheck', { stdio: 'inherit' });
const R = require('./.tmp/ri/recovery-engine.js');
const D = require('./.tmp/ri/decision-engine.js');

let fail = 0;
const ok = (c, msg) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };
const H = 3600000, DAY = 86400000;
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);
const anamnese = { sleepHours: '7_8h', sleepQuality: 'good', stressLevel: 'medium', workType: 'sedentary' };
const base = (o) => R.computeRecoveryState({ ...anamnese, daysSinceLastWorkout: 1, avgRir: null, sessionsLast7: 3, plannedPerWeek: 4, wearable: null, nowMs: NOW, ...o });

console.log('== SF-04a: ausência de dado não é notícia boa ==');
{
  const vazio = R.computeRecoveryState({ daysSinceLastWorkout: 1, avgRir: null, sessionsLast7: 3, plannedPerWeek: 4, wearable: null, nowMs: NOW });
  ok(vazio.category === 'unknown', `sem anamnese e sem relógio: categoria '${vazio.category}' (era 'good' com 75 pontos)`);
  ok(vazio.confidence === 'none', `confiança '${vazio.confidence}'`);
  ok(vazio.factors[0].includes('não há como avaliar'), 'o atleta é avisado de que não há base');
  ok(vazio.evidence.anamnesis === false && vazio.evidence.wearable === false, 'evidência registrada como ausente');
  // com anamnese, volta a existir leitura
  const comAnamnese = base({});
  ok(comAnamnese.category !== 'unknown' && comAnamnese.confidence === 'medium', `com anamnese: '${comAnamnese.category}', confiança '${comAnamnese.confidence}'`);
  // com relógio E anamnese, confiança alta
  const completo = base({ wearable: { trainingReadiness: 80, recordedAtMs: NOW - 2 * H } });
  ok(completo.confidence === 'high', `relógio + anamnese: confiança '${completo.confidence}'`);
}

console.log('== SF-04c: leitura velha não vale como leitura de hoje ==');
{
  const wear = { hrvMs: 70, hrvBaselineMs: 55, trainingReadiness: 92, sleepHoursMeasured: 8 };
  const fresca = base({ wearable: { ...wear, recordedAtMs: NOW - 6 * H } });
  const limite = base({ wearable: { ...wear, recordedAtMs: NOW - 47 * H } });
  const velha = base({ wearable: { ...wear, recordedAtMs: NOW - 21 * DAY } });
  ok(fresca.usedWearable && fresca.category === 'excellent', `leitura de 6 h: usada (${fresca.score}, ${fresca.category})`);
  ok(limite.usedWearable, `47 h: ainda dentro da janela de ${R.WEARABLE_MAX_AGE_HOURS} h`);
  ok(!velha.usedWearable, `21 dias: descartada (score ${velha.score} vs ${fresca.score})`);
  ok(velha.score < fresca.score, 'e o score cai para o que a anamnese sustenta');
  ok(velha.evidence.wearableAgeHours === 504, `idade registrada: ${velha.evidence.wearableAgeHours}h`);
  ok(velha.factors.some((f) => /velha demais/.test(f)), 'e a tela pode explicar por que o relógio não entrou');
  // sem recordedAtMs mantém o comportamento antigo (compatibilidade)
  ok(base({ wearable: wear }).usedWearable, 'sem data da leitura: usada (compatível com dados antigos)');
}

console.log('== IN-06: destreino não é recuperação ==');
{
  const parado45 = base({ daysSinceLastWorkout: 45, sessionsLast7: 0, sleepHours: 'gt_8h', sleepQuality: 'excellent', stressLevel: 'low' });
  ok(parado45.category !== 'excellent', `45 dias parado: '${parado45.category}' (era 'excellent' com 98 pontos)`);
  ok(parado45.detraining != null, 'sinal de destreino presente');
  ok(parado45.detraining.daysOff === 45 && parado45.detraining.severity === 'moderate', `45 dias: severidade '${parado45.detraining.severity}', ${parado45.detraining.reintroductionWeeks} semana(s) de reintrodução`);
  ok(base({ daysSinceLastWorkout: 60, sessionsLast7: 0 }).detraining.severity === 'high', '60 dias (8+ semanas): severidade alta, 3 semanas de reintrodução');
  ok(parado45.factors.some((f) => /destreino/.test(f)), 'o atleta lê "destreino", não "totalmente recuperado"');
  // limites
  ok(base({ daysSinceLastWorkout: 13 }).detraining === null, '13 dias: ainda é descanso, não destreino');
  ok(base({ daysSinceLastWorkout: 14 }).detraining != null, `14 dias: começa o destreino (limite ${R.DETRAINING_DAYS})`);
  ok(base({ daysSinceLastWorkout: 20 }).detraining.severity === 'mild', '20 dias: leve');
  ok(base({ daysSinceLastWorkout: 30 }).detraining.severity === 'moderate', '30 dias: moderado');
  ok(base({ daysSinceLastWorkout: 999 }).detraining === null, 'nunca treinou: não é destreino, é começo');
}

console.log('== IN-06b: a volta nunca manda aumentar carga ==');
{
  const dec = (rec, extra = {}) => D.decide({
    recovery: rec, plateauSeverity: 'none', mainGoal: 'hypertrophy', weightTrend14d: null, hasPrLast4Weeks: false,
    sessionsLast28: 0, plannedSessions28: 16, daysSinceLastWorkout: rec.detraining?.daysOff ?? 2,
    cardioKmWeek: 0, cardioGoalKm: 20, proteinDaysBelow: 0, nutritionLogged: true, ...extra,
  });
  const volta = dec(base({ daysSinceLastWorkout: 45, sessionsLast7: 0, sleepHours: 'gt_8h', sleepQuality: 'excellent', stressLevel: 'low' }));
  ok(!volta.some((x) => x.action === 'increase_load' || x.action === 'suggest_pr'), `ações na volta: ${volta.map((x) => x.action).join(', ')}`);
  ok(volta.some((x) => x.action === 'reduce_volume' && /reintrodução/.test(x.label)), 'e a ação é explicitamente reintrodução');
  const reintro = volta.find((x) => x.action === 'reduce_volume');
  ok(reintro.magnitudePct >= 20, `volume reduzido em ${reintro.magnitudePct}%`);
  // atleta realmente apto segue progredindo
  const apto = base({ daysSinceLastWorkout: 2, avgRir: 3, sessionsLast7: 3, sleepHours: 'gt_8h', sleepQuality: 'excellent', stressLevel: 'low' });
  ok(apto.category === 'excellent', `atleta apto: '${apto.category}' (${apto.score})`);
  ok(dec(apto, { sessionsLast28: 12 }).some((x) => x.action === 'increase_load'), 'e aí sim o motor libera progressão');
}

console.log('== PR-06e: dado velho não autoriza progressão ==');
{
  const apto = base({ daysSinceLastWorkout: 2, avgRir: 3, sessionsLast7: 3, sleepHours: 'gt_8h', sleepQuality: 'excellent', stressLevel: 'low' });
  const dec = (score) => D.decide({
    recovery: apto, plateauSeverity: 'none', mainGoal: 'hypertrophy', weightTrend14d: null, hasPrLast4Weeks: false,
    sessionsLast28: 12, plannedSessions28: 16, daysSinceLastWorkout: 2, cardioKmWeek: 0, cardioGoalKm: 20,
    proteinDaysBelow: 0, nutritionLogged: true, dataHealthScore: score,
  });
  const progride = (xs) => xs.some((x) => x.action === 'increase_load' || x.action === 'suggest_pr');
  ok(progride(dec(85)), 'dados em dia (85): progressão liberada');
  ok(!progride(dec(25)), 'dados ruins (25): progressão bloqueada');
  ok(progride(dec(null)), 'sem informação de saúde de dados: comportamento anterior preservado');
  ok(!progride(dec(39)) && progride(dec(40)), 'limite em 40 pontos');
}

console.log('== o número é um só em todas as telas ==');
{
  // mesma entrada ⇒ mesmo resultado, qualquer que seja o chamador
  const entrada = { ...anamnese, daysSinceLastWorkout: 0, avgRir: 0.6, sessionsLast7: 5, plannedPerWeek: 4, wearable: null, nowMs: NOW };
  const a = R.computeRecoveryState(entrada);
  const b = R.computeRecoveryState(entrada);
  ok(a.score === b.score && a.category === b.category, `determinístico: ${a.score} (${a.category})`);
  ok(R.RECOVERY_CATEGORY_LABELS.unknown === 'Sem dados', `categoria 'unknown' tem rótulo em PT-BR: "${R.RECOVERY_CATEGORY_LABELS.unknown}"`);
  ok(Object.keys(R.RECOVERY_CATEGORY_LABELS).length === 6, 'todas as categorias têm rótulo');
}

if (fail) { console.error(fail + ' testes falharam'); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
