// IN-07a: os três normalizadores de objetivo (goal.ts, nutrition-goal-map.ts,
// goal-progress-engine.ts) usam conjuntos canônicos diferentes, mas DEVEM
// concordar na FAMÍLIA do objetivo — em especial para corrida/força/saúde, que
// o set_goal passou a aceitar. Este teste cruza os três e falha se divergirem.
const { execSync } = require('child_process');
execSync('node node_modules/typescript/bin/tsc src/lib/edn/goal.ts src/lib/edn/nutrition-goal-map.ts src/lib/edn/goal-progress-engine.ts src/lib/edn/nutrition-autopilot.ts --outDir scripts/.tmp/goalfam --module commonjs --target es2019 --skipLibCheck', { stdio: 'inherit' });
const A = require('./.tmp/goalfam/goal.js');            // canonicalGoal
const B = require('./.tmp/goalfam/nutrition-goal-map.js'); // normalizeGoal
const C = require('./.tmp/goalfam/goal-progress-engine.js'); // normalizeGoal

let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; } else { fail++; console.log('  FAIL:', n); } };

// Reduz cada saída canônica à família comum.
const famA = (g) => ({ fat_loss: 'cut', definition: 'cut', recomposition: 'recomp', hypertrophy: 'hyper', mass_gain: 'bulk', performance: 'perf', maintenance: 'maint' }[g]);
const famB = (g) => ({ weight_loss: 'cut', definition: 'cut', recomposition: 'recomp', hypertrophy: 'hyper', lean_bulk: 'bulk', performance: 'perf', maintenance: 'maint' }[g]);
const famC = (g) => ({ cutting: 'cut', recomposition: 'recomp', hypertrophy: 'hyper', lean_bulk: 'bulk', performance: 'perf', maintenance: 'maint' }[g]);

const famOf = (raw) => [famA(A.canonicalGoal(raw)), famB(B.normalizeGoal(raw)), famC(C.normalizeGoal(raw))];

// Famílias que o set_goal aceita e que precisam concordar.
const cases = {
  running: 'perf', corrida: 'perf', endurance: 'perf',
  strength: 'perf', 'força': 'perf', forca: 'perf', powerlifting: 'perf',
  health: 'maint', saude: 'maint',
  // sanity das famílias clássicas
  fat_loss: 'cut', weight_loss: 'cut', emagrecimento: 'cut',
  hipertrofia: 'hyper', hypertrophy: 'hyper',
  recomp: 'recomp', maintenance: 'maint',
};

for (const [raw, expected] of Object.entries(cases)) {
  const [a, b, c] = famOf(raw);
  ok(`'${raw}': goal.ts=${a} nutrition=${b} progress=${c} concordam`, a === b && b === c);
  ok(`'${raw}': família = ${expected}`, a === expected);
}

// objetivo vazio/desconhecido NÃO vira hipertrofia em nenhum (default neutro)
for (const raw of [null, '', 'xyz']) {
  const [a, b, c] = famOf(raw);
  ok(`vazio '${raw}' neutro (não hyper)`, a !== 'hyper' && b !== 'hyper' && c !== 'hyper');
}

console.log(`\ngoal-family-consistency: ${pass} passaram, ${fail} falharam`);
if (fail > 0) process.exit(1);
