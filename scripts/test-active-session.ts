import { parseSession, pickActiveSession, formatElapsed, PROGRESS_PREFIX } from '../src/lib/ui/active-session';

let pass=0, fail=0;
const ok=(n:string,c:boolean,x='')=>{if(c){pass++;console.log('  ok  '+n);}else{fail++;console.log('FAIL  '+n+(x?'  » '+x:''));}};

const NOW = Date.UTC(2026, 11, 1, 20, 0, 0);
const PLAN = '5ce76149-5a8e-4016-8f7c-4bb24aad5aad', DAY = 'd6d7469e-a497-436f-9345-d81345cac652';
const key = `${PROGRESS_PREFIX}${PLAN}_${DAY}`;
const prog = (o: object) => JSON.stringify({ v: 1, exStates: [{ sets: [{ completed: true }, { completed: true }, { completed: false }] }, { sets: [{ completed: false }] }], ...o });

{
  const s = parseSession(key, prog({ elapsed: 600, isPaused: false, savedAt: NOW - 30_000, startedAt: new Date(NOW - 700_000).toISOString(), dayName: 'Treino A' }), NOW)!;
  ok('lê plano e dia da chave', s.planId === PLAN && s.dayId === DAY);
  ok('link volta para a execução', s.href === `/app/treinos/${PLAN}/executar?day=${DAY}`);
  ok('séries feitas/total', s.setsDone === 2 && s.setsTotal === 4);
  ok('relógio segue correndo fora da tela', s.elapsedSec === 630, String(s.elapsedSec));
  ok('nome do treino', s.dayName === 'Treino A');
}
ok('pausado: tempo congelado', parseSession(key, prog({ elapsed: 600, isPaused: true, savedAt: NOW - 30_000 }), NOW)!.elapsedSec === 600);
ok('progresso antigo (sem savedAt) usa startedAt e não soma tempo', parseSession(key, prog({ elapsed: 300, startedAt: new Date(NOW - 3_600_000).toISOString() }), NOW)!.elapsedSec === 300);
ok('abandonado há > 24 h: ignorado', parseSession(key, prog({ elapsed: 10, savedAt: NOW - 25 * 3_600_000 }), NOW) === null);
ok('JSON inválido: ignorado', parseSession(key, '{oops', NOW) === null);
ok('outra chave: ignorada', parseSession('edn_outra_coisa', prog({ savedAt: NOW }), NOW) === null);
ok('chave sem dia: ignorada', parseSession(`${PROGRESS_PREFIX}${PLAN}`, prog({ savedAt: NOW }), NOW) === null);
ok('sem exStates: ignorado', parseSession(key, JSON.stringify({ savedAt: NOW }), NOW) === null);
ok('sem nome: null (a barra usa "Treino em andamento")', parseSession(key, prog({ savedAt: NOW }), NOW)!.dayName === null);

{
  const k2 = `${PROGRESS_PREFIX}${PLAN}_aaaaaaaa-0000-0000-0000-000000000000`;
  const s = pickActiveSession([[key, prog({ savedAt: NOW - 60_000, dayName: 'velho' })], [k2, prog({ savedAt: NOW - 5_000, dayName: 'novo' })], ['x', 'y']], NOW);
  ok('escolhe a sessão mais recente', s?.dayName === 'novo');
  ok('nenhuma válida → null', pickActiveSession([['x', 'y']], NOW) === null);
}
ok('formato mm:ss', formatElapsed(65) === '01:05');
ok('formato h:mm:ss', formatElapsed(3725) === '1:02:05');

console.log(`\n${pass} passaram, ${fail} falharam`);
if (fail) process.exit(1);
