import { suggestNextSet } from '../src/lib/edn/double-progression-engine';
import { evaluateSafety } from '../src/lib/edn/training-safety-gate';
let pass=0, fail=0;
const ok=(n:string,c:boolean,x='')=>{if(c){pass++;console.log('  ok  '+n);}else{fail++;console.log('FAIL  '+n+(x?'  » '+x:''));}};

// Progressão dupla
{
  // topo da faixa com RIR ok → aumenta carga, reps volta ao min
  const s=suggestNextSet({load:40,reps:12,repsMin:8,repsMax:12,targetRir:2,rir:{planned:2,reportedByAthlete:2,estimated:null},loadIncrement:2.5});
  ok('topo da faixa + RIR ok → aumenta carga', s.action==='increase_load' && s.suggestedLoad===42.5, JSON.stringify(s));
  ok('reps volta ao início da faixa', s.suggestedRepsMin===8 && s.suggestedRepsMax===12);
}
{
  // dentro da faixa com RIR ok → progride reps
  const s=suggestNextSet({load:40,reps:10,repsMin:8,repsMax:12,targetRir:2,rir:{planned:2,reportedByAthlete:2,estimated:null}});
  ok('dentro da faixa → progride reps mantendo carga', s.action==='increase_reps' && s.suggestedLoad===40);
}
{
  // RIR realizado abaixo do alvo → não aumenta
  const s=suggestNextSet({load:40,reps:12,repsMin:8,repsMax:12,targetRir:2,rir:{planned:2,reportedByAthlete:0,estimated:null}});
  ok('RIR abaixo do alvo → hold/reduce (não aumenta)', s.action==='hold' || s.action==='reduce_load', s.action);
}
{
  // desconforto → hold contextual
  const s=suggestNextSet({load:40,reps:12,repsMin:8,repsMax:12,targetRir:2,rir:{planned:2,reportedByAthlete:2,estimated:null},discomfort:true});
  ok('desconforto → hold contextual', s.action==='hold_contextual');
}
{
  // déficit preservando performance → progresso contextual
  const s=suggestNextSet({load:40,reps:10,repsMin:8,repsMax:12,targetRir:2,rir:{planned:2,reportedByAthlete:1,estimated:null},inDeficitPreservingPerf:true});
  ok('déficit preservando performance → contextual', s.action==='hold_contextual' || s.action==='hold');
}
{
  // nunca sugere reps fora da faixa
  const s=suggestNextSet({load:40,reps:15,repsMin:8,repsMax:12,targetRir:2,rir:{planned:2,reportedByAthlete:3,estimated:null}});
  ok('reps sugeridas dentro da faixa mesmo com realizado fora', s.suggestedRepsMin>=8 && s.suggestedRepsMax<=12);
}
{
  // sugestão é sempre on-demand
  const s=suggestNextSet({load:40,reps:10,repsMin:8,repsMax:12,targetRir:2,rir:{planned:2,reportedByAthlete:2,estimated:null}});
  ok('sugestão marcada onlyOnDemand', s.onlyOnDemand===true);
}

// Safety gate
{
  const ctx={conditions:[{region:'ombro',status:'recovering',restrictedMovements:['overhead','desenvolvimento'],confirmed:true}]};
  const block=evaluateSafety(ctx,{kind:'exercise',movements:['desenvolvimento militar'],bodyRegions:['ombro']});
  ok('movimento restrito → block + alternativa', block.verdict==='block' && block.requiresAlternative, JSON.stringify(block));
  const allow=evaluateSafety(ctx,{kind:'exercise',movements:['rosca direta'],bodyRegions:['biceps']});
  ok('movimento não conflitante → allow', allow.verdict==='allow');
  const adapt=evaluateSafety(ctx,{kind:'progression',bodyRegions:['ombro'],intensityUp:true});
  ok('intensidade sobre região em recuperação → adapt', adapt.verdict==='adapt' || adapt.verdict==='block');
}
{
  // condição não confirmada não bloqueia
  const ctx={conditions:[{region:'joelho',status:'recovering',restrictedMovements:['agachamento'],confirmed:false}]};
  const r=evaluateSafety(ctx,{kind:'exercise',movements:['agachamento livre'],bodyRegions:['joelho']});
  ok('condição NÃO confirmada → allow', r.verdict==='allow');
}
{
  // ausência de restrição ≠ liberação, mas gate permite (sem bloqueio)
  const r=evaluateSafety({conditions:[]},{kind:'exercise',movements:['supino'],bodyRegions:['peito']});
  ok('sem condições → allow', r.verdict==='allow');
}

console.log(`\n${pass} passaram, ${fail} falharam`);
process.exit(fail===0?0:1);
