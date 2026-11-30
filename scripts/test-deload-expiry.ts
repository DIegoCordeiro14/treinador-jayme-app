import { parseLocalDate, isDeloadActive, isDeloadExpired, restoreAfterDeload } from '../src/lib/edn/deload-expiry';

let pass=0, fail=0;
const ok=(n:string,c:boolean,x='')=>{if(c){pass++;console.log('  ok  '+n);}else{fail++;console.log('FAIL  '+n+(x?'  » '+x:''));}};

ok('data válida aceita', parseLocalDate('2026-11-30') === '2026-11-30');
ok('data inexistente recusada', parseLocalDate('2026-02-30') === null);
ok('formato errado recusado', parseLocalDate('30/11/2026') === null && parseLocalDate(20261130) === null && parseLocalDate(null) === null);
ok('injeção recusada', parseLocalDate("2026-11-30' or 1=1") === null);

// deload até 30/11 inclusive
ok('último dia do deload ainda ativo', isDeloadActive('2026-11-30', '2026-11-30'));
ok('último dia não está vencido', !isDeloadExpired('2026-11-30', '2026-11-30'));
ok('dia seguinte: vencido', isDeloadExpired('2026-11-30', '2026-12-01') && !isDeloadActive('2026-11-30', '2026-12-01'));
ok('sem deload: nem ativo nem vencido', !isDeloadActive(null, '2026-11-30') && !isDeloadExpired(null, '2026-11-30'));
// cenário do bug: 30/11 às 22h em Brasília = 01/12 em UTC → com data local o deload segue ativo
const local2200 = '2026-11-30', utcSameInstant = '2026-12-01';
ok('22h BRT: data local mantém deload ativo', isDeloadActive('2026-11-30', local2200));
ok('22h BRT: UTC teria encerrado (bug antigo)', isDeloadExpired('2026-11-30', utcSameInstant));

ok('restaura séries de antes do deload', JSON.stringify(restoreAfterDeload({ id: 'a', sets: 2, deload_active: true, pre_deload_sets: 4 })) === JSON.stringify({ sets: 4, deload_active: false, deload_load_kg: null, pre_deload_sets: null }));
ok('sem pre_deload_sets mantém as atuais', restoreAfterDeload({ id: 'a', sets: 3, deload_active: true, pre_deload_sets: null })?.sets === 3);
ok('exercício fora do deload: nada a fazer (idempotente)', restoreAfterDeload({ id: 'a', sets: 4, deload_active: false, pre_deload_sets: null }) === null);

console.log(`\n${pass} passaram, ${fail} falharam`);
if (fail) process.exit(1);
