import { computeStrengthTrend, epley1rm, type StrengthSetSample } from '../src/lib/edn/strength-trend';

let pass=0, fail=0;
const ok=(n:string,c:boolean,x='')=>{if(c){pass++;console.log('  ok  '+n);}else{fail++;console.log('FAIL  '+n+(x?'  » '+x:''));}};

const NOW = Date.UTC(2026, 10, 30);
const D = 86400000;
const s = (ex: string, w: number | null, r: number | null, daysAgo: number): StrengthSetSample => ({ exerciseId: ex, weightKg: w, reps: r, performedAtMs: NOW - daysAgo * D });

ok('Epley 100kg×10 ≈ 133.3', Math.abs(epley1rm(100, 10) - 133.33) < 0.01);

// 1) força subindo em 2 exercícios → positivo
{
  const r = computeStrengthTrend([s('sup',100,8,40), s('sup',105,8,5), s('agach',140,6,45), s('agach',150,6,3)], NOW);
  ok('força subindo → positivo', (r.strengthTrendPct ?? 0) > 0, String(r.strengthTrendPct));
  ok('2 exercícios comparáveis', r.comparableExercises === 2);
}
// 2) MAIS volume com MENOS força → negativo (o bug antigo chamaria de "força subindo")
{
  const r = computeStrengthTrend([
    s('sup',100,8,40), s('sup',90,8,5), s('sup',90,8,5), s('sup',90,8,4), // mais séries, carga menor
    s('agach',140,6,45), s('agach',130,6,3), s('agach',130,6,3),
  ], NOW);
  ok('mais volume com carga menor → força negativa', (r.strengthTrendPct ?? 0) < 0, String(r.strengthTrendPct));
}
// 3) amostra insuficiente → null (ausência explícita)
ok('só 1 exercício comparável → null', computeStrengthTrend([s('sup',100,8,40), s('sup',105,8,5)], NOW).strengthTrendPct === null);
ok('sem séries → null', computeStrengthTrend([], NOW).strengthTrendPct === null);
// 4) filtros de qualidade
{
  const r = computeStrengthTrend([
    s('sup',100,8,40), s('sup',100,8,5), s('agach',140,6,45), s('agach',140,6,3),
    s('sup',300,20,5),   // >12 reps: ignorado
    s('agach',0,8,3),    // carga 0 (peso corporal desconhecido): ignorado
    s('agach',null,8,3), // carga ausente: ignorado
    s('sup',500,1,70),   // fora das duas janelas: ignorado
  ], NOW);
  ok('séries fora do critério não distorcem (0%)', r.strengthTrendPct === 0, String(r.strengthTrendPct));
}
// 5) mediana resiste a um exercício discrepante
{
  const r = computeStrengthTrend([
    s('a',100,5,40), s('a',102,5,5),
    s('b',100,5,40), s('b',102,5,5),
    s('c',100,5,40), s('c',160,5,5), // salto discrepante
  ], NOW);
  ok('mediana ignora o discrepante (~2%)', r.strengthTrendPct === 2, String(r.strengthTrendPct));
}

console.log(`\n${pass} passaram, ${fail} falharam`);
if (fail) process.exit(1);
