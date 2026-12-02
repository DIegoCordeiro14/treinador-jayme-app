import { prescribeRest, type ExerciseRestMeta } from '../src/lib/edn/adaptive-rest-engine';
import { learnRestPreference, type RestObservation } from '../src/lib/edn/rest-response-profile';
import { computeEffectiveStimulus } from '../src/lib/edn/set-type-engine';
import { resolveRir, safeTargetRir } from '../src/lib/edn/rir-rpe-engine';
import { validatePrescription } from '../src/lib/edn-methodology/methodology-validator';
import { methodologyCoverage } from '../src/lib/edn-methodology/methodology-registry';

let pass=0, fail=0;
const ok=(n:string,c:boolean,x='')=>{if(c){pass++;console.log('  ok  '+n);}else{fail++;console.log('FAIL  '+n+(x?'  » '+x:''));}};

const compound: ExerciseRestMeta = { isCompound:true, isIsolation:false, systemicDemand:0.8, technicalDifficulty:0.8 };
const iso: ExerciseRestMeta = { isCompound:false, isIsolation:true, systemicDemand:0.2, technicalDifficulty:0.2 };

// 1) composto descansa mais que isolador (demais fatores iguais)
{
  const c=prescribeRest(compound,{setType:'working',plannedRir:2,actualRir:2,reps:8,load:100},{setType:'working',isEffective:true},{level:0.3});
  const i=prescribeRest(iso,{setType:'working',plannedRir:2,actualRir:2,reps:12,load:20},{setType:'working',isEffective:true},{level:0.3});
  ok('composto > isolador', c.recommendedSeconds > i.recommendedSeconds, `${c.recommendedSeconds} vs ${i.recommendedSeconds}`);
}
// 2) RIR realizado abaixo do planejado → mais descanso
{
  const normal=prescribeRest(compound,{setType:'working',plannedRir:2,actualRir:2,reps:8,load:100},{setType:'working',isEffective:true},{level:0.3});
  const hard=prescribeRest(compound,{setType:'working',plannedRir:2,actualRir:0,reps:8,load:100},{setType:'working',isEffective:true},{level:0.3});
  ok('esforço > planejado aumenta descanso', hard.recommendedSeconds > normal.recommendedSeconds, `${hard.recommendedSeconds} vs ${normal.recommendedSeconds}`);
  ok('regra rest.effort_increases_rest citada', hard.methodologyRuleIds.includes('rest.effort_increases_rest'));
}
// 3) queda de performance aumenta descanso
{
  const base=prescribeRest(iso,{setType:'working',plannedRir:2,actualRir:2,reps:12,load:20},{setType:'working',isEffective:true},{level:0.3});
  const drop=prescribeRest(iso,{setType:'working',plannedRir:2,actualRir:2,reps:10,load:20,performanceDropVsPrev:true},{setType:'working',isEffective:true},{level:0.3});
  ok('queda de rendimento → mais descanso', drop.recommendedSeconds > base.recommendedSeconds);
}
// 4) feeder antes de top descansa o suficiente (>= 60)
{
  const r=prescribeRest(compound,{setType:'feeder',plannedRir:3,actualRir:3,reps:4,load:80},{setType:'top',isEffective:true},{level:0.2});
  ok('feeder->top garante mínimo p/ efetiva', r.recommendedSeconds >= 60);
}
// 5) nunca corta descanso só por tempo: piso de segurança composto >= 90
{
  const r=prescribeRest(compound,{setType:'working',plannedRir:3,actualRir:3,reps:6,load:120},{setType:'working',isEffective:true},{level:0.1});
  ok('piso composto >= 90s', r.minimumSeconds >= 90);
}
// 6) aprendizado individual: mantém com 120s, cai com 75s → preferido ~120
{
  const obs: RestObservation[] = [
    {exerciseId:'sup',setType:'working',restActualSeconds:120,previousReps:10,nextReps:10,previousLoad:100,nextLoad:100,previousRir:2,nextRir:2},
    {exerciseId:'sup',setType:'working',restActualSeconds:125,previousReps:10,nextReps:10,previousLoad:100,nextLoad:100,previousRir:2,nextRir:2},
    {exerciseId:'sup',setType:'working',restActualSeconds:115,previousReps:9,nextReps:9,previousLoad:100,nextLoad:100,previousRir:2,nextRir:2},
    {exerciseId:'sup',setType:'working',restActualSeconds:75,previousReps:10,nextReps:7,previousLoad:100,nextLoad:100,previousRir:2,nextRir:0},
    {exerciseId:'sup',setType:'working',restActualSeconds:70,previousReps:10,nextReps:7,previousLoad:100,nextLoad:100,previousRir:2,nextRir:0},
  ];
  const r=learnRestPreference(obs,'sup','working');
  ok('aprende preferido ~120s', r.learnedPreferredSeconds!=null && r.learnedPreferredSeconds>=110, JSON.stringify(r));
  ok('amostra insuficiente retorna null', learnRestPreference(obs.slice(0,2),'sup','working').learnedPreferredSeconds===null);
}
// 7) estímulo efetivo: warm-up/feeder não contam; top+backoff sem dupla contagem
{
  const s=computeEffectiveStimulus([
    {setType:'warmup',directMuscle:true},{setType:'feeder',directMuscle:true},
    {setType:'top',directMuscle:true},{setType:'backoff',directMuscle:true},{setType:'working',directMuscle:true},
    {setType:'working',directMuscle:false},
  ]);
  ok('2 preparatórias não efetivas', s.preparatorySets===2);
  ok('3 efetivas diretas (top+backoff+working)', s.effectiveDirectSets===3, String(s.effectiveDirectSets));
  ok('indireta = 0.5 (peso)', s.effectiveIndirectSets===0.5, String(s.effectiveIndirectSets));
}
// 8) RIR: relatado > estimado; estimado nunca vira relatado
{
  const rep=resolveRir({planned:2,reportedByAthlete:1,estimated:3});
  ok('relatado preferido, alta confiança', rep.source==='reported' && rep.confidence==='high' && rep.value===1);
  const est=resolveRir({planned:2,reportedByAthlete:null,estimated:3});
  ok('estimado tem baixa confiança', est.source==='estimated' && est.confidence==='low');
  ok('desvio calculado', rep.deviationFromPlanned===-1);
}
// 9) RIR seguro iniciante composto >= 3
{
  ok('iniciante composto RIR>=3', safeTargetRir('beginner',true,0)===3);
  ok('avançado pode RIR 0', safeTargetRir('advanced',true,0)===0);
}
// 10) validador: warm-up marcado efetivo falha
{
  const checks=validatePrescription({setType:'warmup',countsAsEffective:true,targetRir:4,experience:'beginner',isCompound:true,restSeconds:60});
  ok('validador reprova warm-up efetivo', checks.some(c=>c.ruleId==='set.warmup' && !c.ok));
}
// 11) cobertura: nenhuma regra alega origem edn_course sem fonte
{
  ok('parâmetros EDN pendentes (sem fonte verificada)', methodologyCoverage().ednOfficialParametersPending===true);
}

// 12) RS-08: descanso intra-técnica (rest-pause = 15s; drop-set = 0s)
{
  const rp=prescribeRest(compound,{setType:'working',plannedRir:0,actualRir:0,reps:8,load:100,technique:'rest_pause'},{setType:'working',isEffective:true,sameTechniqueContinuation:true},{level:0.4});
  ok('rest-pause intra = 15s', rp.recommendedSeconds===15 && rp.preferredRange.min===10 && rp.preferredRange.max===20, JSON.stringify(rp));
  ok('rest-pause cita regra', rp.methodologyRuleIds.includes('rest.intra_rest_pause'));
  const dr=prescribeRest(iso,{setType:'working',plannedRir:0,actualRir:0,reps:10,load:20,technique:'drop_set'},{setType:'working',isEffective:true,sameTechniqueContinuation:true},{level:0.4});
  ok('drop-set intra = 0s', dr.recommendedSeconds===0 && dr.minimumSeconds===0, JSON.stringify(dr));
  // ao TERMINAR a técnica (sem continuação) volta ao descanso normal do bloco
  const end=prescribeRest(compound,{setType:'working',plannedRir:0,actualRir:0,reps:8,load:100,technique:'rest_pause'},{setType:'working',isEffective:true,sameTechniqueContinuation:false},{level:0.4});
  ok('fim da técnica volta ao descanso normal (>60s)', end.recommendedSeconds>60);
}
// 13) RS-18: contexto por fase/objetivo
{
  const doneSet={setType:'working' as const,plannedRir:2,actualRir:2,reps:8,load:100};
  const nextSet={setType:'working' as const,isEffective:true};
  const strength=prescribeRest(compound,doneSet,nextSet,{level:0.3},{},{goal:'strength'});
  const hyper=prescribeRest(compound,doneSet,nextSet,{level:0.3},{},{goal:'hypertrophy'});
  const endur=prescribeRest(compound,doneSet,nextSet,{level:0.3},{},{goal:'endurance'});
  ok('força descansa mais que hipertrofia', strength.recommendedSeconds>hyper.recommendedSeconds, `${strength.recommendedSeconds} vs ${hyper.recommendedSeconds}`);
  ok('resistência descansa menos que hipertrofia', endur.recommendedSeconds<hyper.recommendedSeconds);
  const deload=prescribeRest(compound,doneSet,nextSet,{level:0.3},{},{phase:'deload'});
  ok('deload abaixa o piso', deload.minimumSeconds<hyper.minimumSeconds, `${deload.minimumSeconds} vs ${hyper.minimumSeconds}`);
  ok('força/deload citam regra', strength.methodologyRuleIds.includes('rest.goal_strength') && deload.methodologyRuleIds.includes('rest.phase_deload'));
}

console.log(`\n${pass} passaram, ${fail} falharam`);
process.exit(fail===0?0:1);
