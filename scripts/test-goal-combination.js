// IN-07b: objetivos combinados (principal + secundário) com prioridade e conflito.
const { execSync } = require('child_process');
execSync('node node_modules/typescript/bin/tsc src/lib/edn/goal-combination.ts src/lib/edn/goal.ts --outDir scripts/.tmp/goalcomb --module commonjs --target es2019 --skipLibCheck', { stdio: 'inherit' });
const { reconcileGoals } = require('./.tmp/goalcomb/goal-combination.js');

let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; } else { fail++; console.log('  FAIL:', n); } };

// déficit × superávit → conflito forte
const r1 = reconcileGoals('fat_loss', 'mass_gain');
ok('cut + bulk = conflito forte', r1.conflict === 'strong');
ok('prioridade do principal na recomendação', /Emagrecimento/.test(r1.recommendation));

const r1b = reconcileGoals('hypertrophy', 'definition');
ok('bulk + cut = conflito forte (inverso)', r1b.conflict === 'strong');

// principal calórico + secundário performance → moderado
const r2 = reconcileGoals('fat_loss', 'running');
ok('cut + corrida = moderado', r2.conflict === 'moderate');
ok('menção a déficit/treino', /déficit|rendimento|treino/i.test(r2.note));

const r3 = reconcileGoals('mass_gain', 'endurance');
ok('bulk + endurance = moderado', r3.conflict === 'moderate');

// principal performance + secundário estético → moderado
const r4 = reconcileGoals('performance', 'definition');
ok('performance + definição = moderado', r4.conflict === 'moderate');
ok('performance prioriza energia', /disponibilidade energética|performance/i.test(r4.recommendation));

// compatíveis / sem secundário / iguais → none
ok('só principal = none', reconcileGoals('hypertrophy', null).conflict === 'none');
ok('secundário vazio = none', reconcileGoals('fat_loss', '').conflict === 'none');
ok('iguais = none', reconcileGoals('fat_loss', 'weight_loss').conflict === 'none'); // mesma família cut
ok('manutenção + performance = none', reconcileGoals('maintenance', 'performance').conflict === 'none');
ok('recomposição + manutenção = none', reconcileGoals('recomposition', 'maintenance').conflict === 'none');

// rótulos presentes
ok('labels PT-BR', reconcileGoals('fat_loss', 'mass_gain').primaryLabel === 'Emagrecimento' && reconcileGoals('fat_loss', 'mass_gain').secondaryLabel === 'Ganho de massa');

console.log(`\ngoal-combination: ${pass} passaram, ${fail} falharam`);
if (fail > 0) process.exit(1);
