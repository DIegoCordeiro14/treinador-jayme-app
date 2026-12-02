// NU-04/NU-05 — estabilidade da meta e fechamento do ciclo.
const { execSync } = require('child_process');
execSync('node node_modules/typescript/bin/tsc src/lib/edn/nutrition-target-stability.ts --outDir scripts/.tmp/ts --module commonjs --target es2019 --skipLibCheck', { stdio: 'inherit' });
const m = require('./.tmp/ts/nutrition-target-stability.js');

let fail = 0;
const ok = (c, msg) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };
const DAY = 86400000;
const NOW = Date.UTC(2025, 5, 1);
const base = {
  standingKcal: 2000, standingSinceMs: NOW - 30 * DAY, computedKcal: 2000,
  action: 'maintain', adjustmentAllowed: false, floorKcal: 1600, nowMs: NOW,
};
const p = (o) => m.proposeTarget({ ...base, ...o });

console.log('== banda morta: ruído de pesagem não vira pedido de confirmação ==');
{
  for (const d of [1, 7, 9, 25, 50, 74]) {
    const r = p({ computedKcal: 2000 + d });
    ok(!r.propose && r.kcal === 2000 && r.blockedBy === 'deadband', `recálculo ${2000 + d} (Δ${d}) mantém 2000 sem proposta`);
  }
  const r = p({ computedKcal: 2000 - 60 });
  ok(!r.propose, 'também para baixo: Δ−60 não propõe');
  ok(/variação normal de pesagem/.test(r.reason), `explica o porquê: "${r.reason.slice(0, 70)}…"`);
}

console.log('== fora da banda, com intervalo cumprido, propõe ==');
{
  const r = p({ computedKcal: 2150 });
  ok(r.propose && r.kcal === 2150, `Δ+150 propõe 2150 (direção ${r.direction})`);
  ok(r.deltaKcal === 150 && r.blockedBy === null, `delta ${r.deltaKcal}`);
  const r2 = p({ computedKcal: 1850 });
  ok(r2.propose && r2.kcal === 1850 && r2.direction === 'restrict', `Δ−150 propõe 1850 (${r2.direction})`);
  // a banda morta é a maior entre 75 kcal e 3% — numa meta alta, 3% manda
  const r3 = m.proposeTarget({ ...base, standingKcal: 4000, computedKcal: 4000 + 90, floorKcal: 2000 });
  ok(!r3.propose, `meta de 4000: Δ+90 fica dentro de 3% (120 kcal) e não propõe`);
}

console.log('== intervalo mínimo de 14 dias entre propostas ==');
{
  const r = p({ computedKcal: 2200, standingSinceMs: NOW - 3 * DAY });
  ok(!r.propose && r.blockedBy === 'min_interval', `3 dias depois: trava (faltam ${r.daysUntilEligible})`);
  ok(r.daysUntilEligible === 11, `informa a espera: ${r.daysUntilEligible} dias`);
  const r2 = p({ computedKcal: 2200, standingSinceMs: NOW - 14 * DAY });
  ok(r2.propose, '14 dias depois: libera');
  // direção de SEGURANÇA não espera: deixar alguém subalimentado por 14 dias seria
  // usar a histerese contra o atleta
  const r3 = p({ computedKcal: 2000, action: 'reduce_deficit', adjustmentAllowed: true, standingSinceMs: NOW - 1 * DAY });
  ok(r3.propose && r3.urgent && r3.direction === 'release', `reduce_deficit no dia 1: propõe ${r3.kcal} (urgent=${r3.urgent})`);
}

console.log('== NU-04: o diagnóstico vira passo, e o passo ACUMULA ==');
{
  // platô pedindo recalcular: um passo de 100 kcal por ciclo, a partir da VIGENTE
  let standing = 2000; const historico = [standing];
  for (let ciclo = 0; ciclo < 6; ciclo++) {
    const r = m.proposeTarget({
      standingKcal: standing, standingSinceMs: NOW - 20 * DAY, computedKcal: 2000,
      action: 'recalculate_targets', adjustmentAllowed: true, floorKcal: 1700, nowMs: NOW,
    });
    if (!r.propose) break;
    standing = r.kcal; historico.push(standing);
  }
  ok(historico.length > 2, `platô repetido desce a meta em passos: ${historico.join(' → ')}`);
  ok(standing === 1700, `a descida para no piso de segurança (${standing} = piso), não no infinito`);
  ok(historico.every((v, i) => i === 0 || v < historico[i - 1]), 'cada passo é monotônico para baixo');
  ok(historico[1] === 1900, `o primeiro passo é de ${m.STEP_RESTRICT_KCAL} kcal (${historico[0]} → ${historico[1]})`);
}

console.log('== o último passo até o piso não é engolido pela banda morta ==');
{
  const r = m.proposeTarget({
    standingKcal: 1740, standingSinceMs: NOW - 20 * DAY, computedKcal: 2000,
    action: 'recalculate_targets', adjustmentAllowed: true, floorKcal: 1700, nowMs: NOW,
  });
  ok(r.propose && r.kcal === 1700, `Δ−40 (abaixo da banda) é proposto porque encosta no piso: ${r.kcal}`);
  // mas uma vez NO piso, para de propor
  const r2 = m.proposeTarget({
    standingKcal: 1700, standingSinceMs: NOW - 20 * DAY, computedKcal: 2000,
    action: 'recalculate_targets', adjustmentAllowed: true, floorKcal: 1700, nowMs: NOW,
  });
  ok(!r2.propose, 'já no piso: nenhuma proposta nova (não existe para onde descer)');
}

console.log('== ajuste não autorizado pelo diagnóstico não mexe em número ==');
{
  const r = p({ action: 'recalculate_targets', adjustmentAllowed: false });
  ok(!r.propose && r.kcal === 2000, 'adjustmentAllowed=false ⇒ meta intacta');
  const r2 = p({ action: 'improve_adherence', adjustmentAllowed: true });
  ok(!r2.propose, 'ação de aderência não é ajuste de caloria');
  const r3 = p({ action: 'collect_more_data', adjustmentAllowed: true });
  ok(!r3.propose, 'coletar mais dados não é ajuste de caloria');
}

console.log('== calibração move a meta, mas no máximo um passo ==');
{
  const r = m.proposeTarget({ ...base, adjustmentAllowed: true, calibratedTdee: 3000, predictedTdee: 2400 });
  ok(r.propose && r.deltaKcal === m.STEP_RELEASE_KCAL, `gasto observado 600 kcal acima ⇒ passo limitado a ${r.deltaKcal} kcal`);
  const r2 = m.proposeTarget({ ...base, adjustmentAllowed: true, calibratedTdee: 1800, predictedTdee: 2400 });
  ok(r2.propose && r2.deltaKcal === -m.STEP_RELEASE_KCAL, `gasto 600 abaixo ⇒ ${r2.deltaKcal} kcal`);
  ok(m.calibrationShiftKcal(2450, 2400) === 50, 'divergência pequena passa inteira (50 kcal)');
  ok(m.calibrationShiftKcal(null, 2400) === 0 && m.calibrationShiftKcal(2400, null) === 0, 'sem dado: zero');
}

console.log('== primeira meta e piso ==');
{
  const r = p({ standingKcal: null, standingSinceMs: null, computedKcal: 1900 });
  ok(r.propose && r.kcal === 1900 && r.blockedBy === null, `primeira meta não é "mudança": ${r.kcal}`);
  const r2 = p({ standingKcal: null, computedKcal: 1200 });
  ok(r2.kcal === 1600, `primeira meta respeita o piso: 1200 ⇒ ${r2.kcal}`);
  const r3 = p({ computedKcal: 1000 });
  ok(r3.kcal >= 1600, `nenhuma proposta desce abaixo do piso (${r3.kcal})`);
}

console.log('== a meta proposta é legível (passo de 5 kcal) ==');
{
  const r = p({ computedKcal: 2137 });
  ok(r.kcal % 5 === 0, `2137 ⇒ ${r.kcal} (múltiplo de 5, não "2137")`);
}

if (fail) { console.error(fail + ' testes falharam'); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
