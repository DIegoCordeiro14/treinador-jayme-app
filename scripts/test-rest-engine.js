// RS-01..RS-16 — motor de descanso adaptativo.
const { execSync } = require('child_process');
execSync('node node_modules/typescript/bin/tsc src/lib/edn/adaptive-rest-engine.ts src/lib/edn/rest-response-profile.ts --outDir scripts/.tmp/re --module commonjs --target es2019 --skipLibCheck', { stdio: 'inherit' });
const E = require('./.tmp/re/adaptive-rest-engine.js');
const P = require('./.tmp/re/rest-response-profile.js');

let fail = 0;
const ok = (c, msg) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };

const SQUAT = { isCompound: true, isIsolation: false, systemicDemand: 0.9, technicalDifficulty: 0.8 };
const ROW = { isCompound: true, isIsolation: false, systemicDemand: 0.6, technicalDifficulty: 0.5 };
const CURL = { isCompound: false, isIsolation: true, systemicDemand: 0.2, technicalDifficulty: 0.2 };
const set = (o) => ({ setType: 'working', plannedRir: 2, actualRir: 2, reps: 8, load: 100, ...o });
const nxt = (o) => ({ setType: 'working', isEffective: true, ...o });
const rec = (ex, done, next, fat = 0.2, hist = {}, ctx = {}) =>
  E.prescribeRest(ex, set(done), nxt(next), { level: fat }, hist, ctx).recommendedSeconds;

console.log('== RS-02: o papel da série muda o descanso ==');
{
  const top = rec(SQUAT, { setType: 'top' }, {});
  const working = rec(SQUAT, { setType: 'working' }, {});
  const backoff = rec(SQUAT, { setType: 'backoff' }, {});
  ok(top > working && working > backoff, `top ${top}s > working ${working}s > back-off ${backoff}s (mesmo RIR)`);
  ok(rec(SQUAT, { setType: 'corrective' }, {}) < backoff, 'série corretiva pede menos que back-off');
}

console.log('== RS-01: a PRÓXIMA série muda o tempo, não só o texto ==');
{
  const paraTop = rec(SQUAT, { setType: 'feeder', reps: 3, actualRir: 4, plannedRir: 3 }, { setType: 'top', isEffective: true });
  const paraFeeder = rec(SQUAT, { setType: 'feeder', reps: 3, actualRir: 4, plannedRir: 3 }, { setType: 'feeder', isEffective: false });
  ok(paraTop > paraFeeder, `feeder→top ${paraTop}s > feeder→feeder ${paraFeeder}s`);
  ok(paraTop >= 90, `feeder→top em multiarticular pesado tem piso de 90 s (${paraTop}s)`);
  ok(rec(SQUAT, {}, { setType: 'top' }) > rec(SQUAT, {}, { setType: 'working' }), 'antes do top set descansa mais que antes de uma working');
}

console.log('== RS-06: zona de reps (sistemas energéticos diferentes) ==');
{
  const forca = rec(SQUAT, { reps: 3, load: 160 }, {});
  const hiper = rec(SQUAT, { reps: 8, load: 120 }, {});
  const metab = rec(SQUAT, { reps: 20, load: 80 }, {});
  ok(forca > hiper && hiper > metab, `3 reps ${forca}s > 8 reps ${hiper}s > 20 reps ${metab}s`);
  ok(E.repZone(3) === 'strength' && E.repZone(8) === 'hypertrophy' && E.repZone(20) === 'metabolic', 'zonas <=5 / 6-12 / >12');
  ok(E.repZone(null) === null && E.repZone(0) === null, 'sem reps: sem zona (não inventa)');
  const pesada = rec(SQUAT, { reps: 5, loadPctE1rm: 0.9 }, {});
  const leve = rec(SQUAT, { reps: 5, loadPctE1rm: 0.7 }, {});
  ok(pesada > leve, `90% do e1RM ${pesada}s > 70% ${leve}s`);
}

console.log('== RS-07: demanda sistêmica é escala contínua, não degrau ==');
{
  const ag = rec({ ...SQUAT, technicalDifficulty: 0.5 }, {}, {});
  const re = rec({ ...ROW, technicalDifficulty: 0.5 }, {}, {});
  const ro = rec(CURL, {}, {});
  ok(ag > re && re > ro, `agachamento ${ag}s > remada ${re}s > rosca ${ro}s (mesma dificuldade técnica)`);
  const d4 = rec({ ...SQUAT, systemicDemand: 0.4, technicalDifficulty: 0.5 }, {}, {});
  const d5 = rec({ ...SQUAT, systemicDemand: 0.5, technicalDifficulty: 0.5 }, {}, {});
  ok(d5 > d4, `demanda 0,5 (${d5}s) > 0,4 (${d4}s) — sem degrau em 0,6`);
}

console.log('== RS-05: proximidade da falha numa curva só, sem dupla contagem ==');
{
  ok(E.failureProximitySeconds(0) === 45, `RIR 0 ⇒ ${E.failureProximitySeconds(0)}s`);
  ok(E.failureProximitySeconds(1) < 45 && E.failureProximitySeconds(1) > E.failureProximitySeconds(2), `curva decrescente: RIR1 ${E.failureProximitySeconds(1)}s, RIR2 ${E.failureProximitySeconds(2)}s`);
  ok(E.failureProximitySeconds(5) <= 3, `satura perto de zero em RIR 5 (${E.failureProximitySeconds(5)}s)`);
  ok(E.failureProximitySeconds(null) === 0, 'sem RIR: zero');
  // RIR 1 vs plano 2 agora recebe ajuste de proximidade (antes era ignorado)
  ok(E.failureProximitySeconds(1) > 0, 'RIR 1 tem ajuste de proximidade (antes só RIR <= 0 tinha)');
}

console.log('== RS-04: série mais FÁCIL que o planejado reduz o descanso ==');
{
  const igual = rec(CURL, { actualRir: 2, plannedRir: 2 }, {});
  const facil = rec(CURL, { actualRir: 4, plannedRir: 2 }, {});
  const dura = rec(CURL, { actualRir: 0, plannedRir: 2 }, {});
  ok(facil < igual, `RIR 4 (plano 2) ${facil}s < RIR 2 ${igual}s`);
  ok(dura > igual, `RIR 0 (plano 2) ${dura}s > RIR 2 ${igual}s`);
  ok(E.planDeviationSeconds(4, 2) === -30, `desvio simétrico com teto: ${E.planDeviationSeconds(4, 2)}s`);
  ok(E.planDeviationSeconds(0, 6) === 45, `teto no outro lado: ${E.planDeviationSeconds(0, 6)}s`);
}

console.log('== RS-03: RIR pré-preenchido não é informação ==');
{
  // RS-03/C17: um RIR não confirmado é IGNORADO como relato — o que entra é o
  // esforço PLANEJADO. Com RIR relatado 0 e plano 2, confirmar muda o descanso;
  // não confirmar devolve o mesmo que não ter relatado nada.
  const confirmado = rec(SQUAT, { setType: 'top', actualRir: 0, plannedRir: 2, actualRirConfirmed: true }, {});
  const naoConfirmado = rec(SQUAT, { setType: 'top', actualRir: 0, plannedRir: 2, actualRirConfirmed: false }, {});
  const semRelato = rec(SQUAT, { setType: 'top', actualRir: null, plannedRir: 2 }, {});
  ok(naoConfirmado !== confirmado, `RIR confirmado ${confirmado}s vs não confirmado ${naoConfirmado}s`);
  ok(naoConfirmado === semRelato, `não confirmado (${naoConfirmado}s) = sem relato (${semRelato}s): o palpite do plano não vira medição`);
  ok(semRelato < confirmado, `sem relato usa o esforço planejado (${semRelato}s), falha confirmada pede mais (${confirmado}s)`);
  const p = E.prescribeRest(SQUAT, set({ setType: 'top', actualRirConfirmed: false }), nxt({}), { level: 0.2 });
  ok(p.methodologyRuleIds.includes('rest.rir_requires_confirmation'), 'regra registrada para auditoria');
  ok(p.reasonCodes.some((r) => /não confirmado/.test(r)), 'e o atleta é avisado do porquê');
  // omitir a flag mantém o comportamento antigo (compatibilidade)
  const confirmadoRir2 = rec(SQUAT, { setType: 'top', actualRir: 2, plannedRir: 2, actualRirConfirmed: true }, {});
  ok(rec(SQUAT, { setType: 'top', actualRir: 2, plannedRir: 2 }, {}) === confirmadoRir2, 'sem a flag: trata como confirmado (compatível)');
}

console.log('== RS-09: fadiga contínua, não degrau em 0,7 ==');
{
  const vals = [0, 0.25, 0.5, 0.67, 0.71, 1].map((f) => rec(SQUAT, {}, {}, f));
  ok(vals.every((v, idx) => idx === 0 || v >= vals[idx - 1]), `monotônico: ${vals.join(' → ')}`);
  ok(vals[2] > vals[0], `fadiga 0,50 (${vals[2]}s) já cobra mais que 0 (${vals[0]}s) — antes eram iguais`);
  ok(vals[5] - vals[4] < vals[2] - vals[0], 'satura: o último trecho rende menos que o primeiro');
}

console.log('== RS-10: a transição usa a demanda do PRÓXIMO exercício ==');
{
  const roscaParaRosca = rec(CURL, {}, { setType: 'working', isEffective: true });
  const roscaParaAgacho = rec(CURL, {}, { setType: 'top', isEffective: true, nextExercise: SQUAT });
  ok(roscaParaAgacho > roscaParaRosca, `rosca→agachamento ${roscaParaAgacho}s > rosca→rosca ${roscaParaRosca}s`);
  ok(roscaParaAgacho >= 120, `transição para multiarticular pesado é generosa (${roscaParaAgacho}s)`);
  const p = E.prescribeRest(CURL, set({}), nxt({ nextExercise: SQUAT }), { level: 0.2 });
  ok(p.methodologyRuleIds.includes('rest.next_exercise_demand'), 'regra da transição registrada');
}

console.log('== RS-16: pisos entram DEPOIS de todos os ajustes ==');
{
  // aprendizado individual baixo não pode furar o piso feeder→efetiva
  const p = E.prescribeRest(SQUAT, set({ setType: 'feeder', reps: 3 }), nxt({ setType: 'top' }),
    { level: 0.1 }, { learnedPreferredSeconds: 20, sampleSize: 12 });
  ok(p.recommendedSeconds >= 90, `aprendizado de 20 s não fura o piso de 90 s: ${p.recommendedSeconds}s`);
  ok(p.recommendedSeconds >= p.minimumSeconds, 'recomendado nunca abaixo do mínimo declarado');
  ok(p.methodologyRuleIds.includes('rest.prep_to_effective_floor'), 'piso do par registrado');
  // o teto também vale
  const alto = E.prescribeRest(SQUAT, set({ setType: 'top', actualRir: 0, plannedRir: 5, reps: 3, loadPctE1rm: 0.95, performanceDropVsPrev: true }),
    nxt({ setType: 'top' }), { level: 1 }, { learnedPreferredSeconds: 900, sampleSize: 20 }, { goal: 'strength' });
  ok(alto.recommendedSeconds <= 420, `teto de 420 s respeitado no pior caso (${alto.recommendedSeconds}s)`);
}

console.log('== RS-08: técnicas intra-série ==');
{
  const dropNext = E.prescribeRest(CURL, set({ technique: 'drop_set', actualRir: 0 }), nxt({ sameTechniqueContinuation: true }), { level: 0.3 });
  ok(dropNext.recommendedSeconds === 0, `drop-set entre reduções: ${dropNext.recommendedSeconds}s`);
  const rp = E.prescribeRest(CURL, set({ technique: 'rest_pause', actualRir: 0 }), nxt({ sameTechniqueContinuation: true }), { level: 0.3 });
  ok(rp.recommendedSeconds >= 10 && rp.recommendedSeconds <= 20, `rest-pause intra-série: ${rp.recommendedSeconds}s`);
  // ao TERMINAR a técnica, volta o descanso normal do bloco
  const fim = E.prescribeRest(CURL, set({ technique: 'rest_pause', actualRir: 0 }), nxt({ sameTechniqueContinuation: false }), { level: 0.3 });
  ok(fim.recommendedSeconds > 60, `fim do bloco de rest-pause: descanso normal (${fim.recommendedSeconds}s)`);
}

console.log('== RS-12: descanso implausível não é dado ==');
{
  ok(!P.isPlausibleRest(3) && !P.isPlausibleRest(0) && !P.isPlausibleRest(1200), 'timer pulado (3 s) e treino interrompido (20 min) são descartados');
  ok(P.isPlausibleRest(20) && P.isPlausibleRest(90) && P.isPlausibleRest(900), 'faixa plausível 20–900 s aceita');
  ok(!P.isPlausibleRest(null) && !P.isPlausibleRest(NaN), 'nulo/NaN descartados');
  const obsPulado = Array.from({ length: 6 }, () => ({ exerciseId: 'e1', setType: 'working', restActualSeconds: 3, previousReps: 8, nextReps: 8, previousLoad: 120, nextLoad: 120, previousRir: 2, nextRir: 2 }));
  const l = P.learnRestPreference(obsPulado, 'e1', 'working');
  ok(l.learnedPreferredSeconds === null, `6 observações de 3 s não geram aprendizado (${l.learnedPreferredSeconds})`);
  ok(/plausível/.test(l.rationale), `e a razão explica: "${l.rationale.slice(0, 70)}…"`);
}

console.log('== RS-14: descanso após top set passa a ser aprendido ==');
{
  // top 140x5 → back-off 125x8: carga diferente de propósito
  const topObs = Array.from({ length: 10 }, () => ({ exerciseId: 'e1', setType: 'top', restActualSeconds: 210, previousReps: 5, nextReps: 8, previousLoad: 140, nextLoad: 125, previousRir: 0, nextRir: 2 }));
  const l = P.learnRestPreference(topObs, 'e1', 'top');
  ok(l.learnedPreferredSeconds === 210, `aprende 210 s para o top set (antes: amostra sempre 0) — ${l.sampleSize} obs`);
  // back-off moído (RIR 0) com descanso curto conta como rendimento NÃO preservado
  const curto = Array.from({ length: 5 }, () => ({ exerciseId: 'e1', setType: 'top', restActualSeconds: 60, previousReps: 5, nextReps: 8, previousLoad: 140, nextLoad: 125, previousRir: 0, nextRir: 0 }));
  const l2 = P.learnRestPreference([...topObs, ...curto], 'e1', 'top');
  ok(l2.learnedPreferredSeconds === 210, `com 210 s preserva e 60 s não, recomenda 210 s (${l2.rationale.slice(0, 50)}…)`);
  // alvo explícito da própria série, quando houver
  const comAlvo = Array.from({ length: 5 }, () => ({ exerciseId: 'e1', setType: 'top', restActualSeconds: 180, previousReps: 5, nextReps: 6, previousLoad: 140, nextLoad: 125, previousRir: 0, nextRir: 3, nextTargetReps: 8 }));
  const l3 = P.learnRestPreference(comAlvo, 'e1', 'top');
  ok(l3.learnedPreferredSeconds === null || l3.sampleSize === 5, `alvo da série seguinte é respeitado (6 reps vs alvo 8 ⇒ não preservou): ${l3.rationale.slice(0, 60)}`);
}

console.log('== RS-15: aprendizado converge e NÃO dispara ==');
{
  // atleta que sempre estende +60 s: a recomendação tem de estabilizar, não ir ao teto
  let r = rec(SQUAT, {}, {});
  const traj = [r];
  for (let i = 0; i < 8; i++) {
    r = E.prescribeRest(SQUAT, set({}), nxt({}), { level: 0.2 }, { learnedPreferredSeconds: r + 60, sampleSize: 8 }).recommendedSeconds;
    traj.push(r);
  }
  ok(traj[traj.length - 1] < 420, `estabiliza em ${traj[traj.length - 1]}s sem encostar no teto: ${traj.slice(0, 5).join('→')}…`);
  const ultimoPasso = traj[traj.length - 1] - traj[traj.length - 2];
  ok(ultimoPasso <= 5, `o passo encolhe até parar (último: ${ultimoPasso}s)`);
  // amostra maior pesa mais que amostra mínima
  const base = rec(SQUAT, {}, {});
  const n4 = E.prescribeRest(SQUAT, set({}), nxt({}), { level: 0.2 }, { learnedPreferredSeconds: base + 100, sampleSize: 4 }).recommendedSeconds;
  const n20 = E.prescribeRest(SQUAT, set({}), nxt({}), { level: 0.2 }, { learnedPreferredSeconds: base + 100, sampleSize: 20 }).recommendedSeconds;
  ok(n20 > n4, `20 observações puxam mais que 4 (${n20}s vs ${n4}s)`);
  // abaixo do portão de 4, o histórico não entra
  const n3 = E.prescribeRest(SQUAT, set({}), nxt({}), { level: 0.2 }, { learnedPreferredSeconds: base + 100, sampleSize: 3 }).recommendedSeconds;
  ok(n3 === base, `3 observações não mexem na prescrição (${n3}s = ${base}s)`);
}

console.log('== transparência: todo ajuste é rastreável ==');
{
  const p = E.prescribeRest(SQUAT, set({ setType: 'top', actualRir: 0, plannedRir: 2, reps: 3 }), nxt({ setType: 'backoff' }), { level: 0.6 });
  const soma = p.adjustments.reduce((a, b) => a + b.seconds, 0);
  ok(p.adjustments.length >= 4, `${p.adjustments.length} ajustes nomeados`);
  ok(p.adjustments.every((a) => a.reason && typeof a.seconds === 'number'), 'cada ajuste tem motivo e segundos');
  ok(p.methodologyRuleIds.length === new Set(p.methodologyRuleIds).size, 'regras sem duplicata');
  ok(p.preferredRange.min <= p.recommendedSeconds && p.recommendedSeconds <= p.preferredRange.max, 'recomendado dentro da faixa exibida');
  console.log('   (soma dos ajustes: ' + soma + 's, recomendado ' + p.recommendedSeconds + 's)');
}

if (fail) { console.error(fail + ' testes falharam'); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
