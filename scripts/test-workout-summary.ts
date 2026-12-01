import { summarizeWorkout, type SummarySet } from '../src/lib/ui/workout-summary';

let pass=0, fail=0;
const ok=(n:string,c:boolean,x='')=>{if(c){pass++;console.log('  ok  '+n);}else{fail++;console.log('FAIL  '+n+(x?'  » '+x:''));}};
const S = (setType: string, weight: string, reps: string, rir: string, completed = true, extra: Partial<SummarySet> = {}): SummarySet => ({ setType, weight, reps, rir, completed, ...extra });

const r = summarizeWorkout([
  { name: 'Supino', exerciseId: 'a', isometric: false, previousBestKg: 85, sets: [
    S('aquecimento', '40', '10', '4'), S('feeder', '60', '5', '3'),
    S('top', '90', '6', '1', true, { restPrescribedSec: 180, restActualSec: 200 }),
    S('working', '85', '8', '2', true, { restPrescribedSec: 150, restActualSec: 140 }),
  ] },
  { name: 'Prancha', exerciseId: 'b', isometric: true, previousBestKg: null, sets: [S('working', '', '45', '2'), S('working', '', '', '2', false)] },
  { name: 'Rosca', exerciseId: 'c', isometric: false, previousBestKg: null, sets: [S('working', '30', '10', '2'), S('working', '30', '9', '1')] },
]);

ok('séries feitas / total', r.setsDone === 7 && r.setsTotal === 8, `${r.setsDone}/${r.setsTotal}`);
ok('aquecimento e feeder não são efetivas', r.effectiveSets === 5, String(r.effectiveSets));
ok('exercícios completos (prancha incompleta)', r.exercisesDone === 2 && r.exercisesTotal === 3);
ok('volume ignora isométrico', r.volumeKg === 40*10 + 60*5 + 90*6 + 85*8 + 30*10 + 30*9, String(r.volumeKg));
ok('RIR médio só das efetivas', r.avgRir === Math.round(((1 + 2 + 2 + 2 + 1) / 5) * 10) / 10, String(r.avgRir));
ok('descanso médio realizado × prescrito', r.rest?.avgActualSec === 170 && r.rest?.avgPrescribedSec === 165 && r.rest?.count === 2, JSON.stringify(r.rest));
ok('recorde de carga com histórico (90 > 85)', r.records.length === 1 && r.records[0].kg === 90 && r.records[0].previousKg === 85);
ok('sem histórico não vira recorde', r.exercises[2].loadRecord === null);
ok('melhor série efetiva (aquecimento fora)', r.exercises[0].bestSet?.kg === 90 && r.exercises[0].bestSet?.reps === 6);
ok('isométrico sem melhor série de carga', r.exercises[1].bestSet === null);
ok('séries adicionadas contam no total (usa as séries reais, não o plano)', r.exercises[2].setsTotal === 2);

const empty = summarizeWorkout([{ name: 'X', exerciseId: 'x', isometric: false, previousBestKg: 50, sets: [S('working', '', '', '2', false)] }]);
ok('nada feito: RIR e descanso ausentes (não zero)', empty.avgRir === null && empty.rest === null && empty.volumeKg === 0);
ok('nada feito: sem recorde', empty.records.length === 0);
const sameLoad = summarizeWorkout([{ name: 'Y', exerciseId: 'y', isometric: false, previousBestKg: 90, sets: [S('top', '90', '8', '1')] }]);
ok('igualar a carga não é recorde', sameLoad.records.length === 0);

console.log(`\n${pass} passaram, ${fail} falharam`);
if (fail) process.exit(1);
