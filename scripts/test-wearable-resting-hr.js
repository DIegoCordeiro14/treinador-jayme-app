// CA-14 — teste de unidade do adaptador: FC de repouso só do tipo RestingHeartRate.
const fs = require('fs');
const path = require('path');
const { pickRestingHr } = require('./.tmp/wh/wearable-hub.js');
let pass = 0, fail = 0; const ok = (n, c) => { c ? pass++ : (fail++, console.log('  FAIL:', n)); };

ok('sem dados => undefined', pickRestingHr(null) === undefined && pickRestingHr([]) === undefined);
ok('uma leitura => a própria', pickRestingHr([{ value: 54 }]) === 54);
ok('média das leituras do dia', pickRestingHr([{ value: 52 }, { value: 56 }]) === 54);
ok('aceita campo bpm', pickRestingHr([{ bpm: 58 }]) === 58);
ok('aceita campo restingHeartRate', pickRestingHr([{ restingHeartRate: 61 }]) === 61);
ok('descarta valor implausível alto (treino)', pickRestingHr([{ value: 150 }]) === undefined);
ok('descarta valor implausível baixo', pickRestingHr([{ value: 12 }]) === undefined);
ok('mistura: mantém só os plausíveis', pickRestingHr([{ value: 48 }, { value: 170 }, { value: 0 }]) === 48);
ok('valor não numérico é ignorado', pickRestingHr([{ value: 'x' }, { value: 50 }]) === 50);
ok('arredonda', pickRestingHr([{ value: 50 }, { value: 51 }]) === 51);

// ── o código-fonte não pode mais derivar FCrep do mínimo dentro dos treinos ──
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', 'integrations', 'wearable-hub.ts'), 'utf8');
const hcBlock = src.slice(src.indexOf('syncFromHealthConnect'));
ok('CA-14 não usa Math.min dos BPMs dos treinos como FC de repouso', !/restingHr\s*=\s*Math\.round\(Math\.min/.test(hcBlock));
ok('CA-14 lê o tipo RestingHeartRate do Health Connect', /resting-heart-rate/.test(hcBlock));
ok('CA-14 pede a permissão de FC de repouso', /READ_RESTING_HEART_RATE/.test(hcBlock));
ok('CA-14 não pede FC dentro dos treinos para esse fim', /includeHeartRate:\s*false/.test(hcBlock));

console.log(`\nwearable resting HR (CA-14): ${pass} passaram, ${fail} falharam`);
if (fail > 0) process.exit(1);
