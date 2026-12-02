import {
  prescribeSessionRest, exerciseRestMeta, toEngineSetType, pendingRestFrom, closeRestOutcome,
  classifyPerformanceChange, estimateSessionFatigue, REST_RULE_VERSION, type SessionSetLite,
} from '../src/lib/edn/session-rest-integration';
import type { RestObservation } from '../src/lib/edn/rest-response-profile';

let pass=0, fail=0;
const ok=(n:string,c:boolean,x='')=>{if(c){pass++;console.log('  ok  '+n);}else{fail++;console.log('FAIL  '+n+(x?'  » '+x:''));}};

const squat = { name: 'Agachamento livre', muscle_group: 'legs', equipment: 'barbell', difficulty: 'advanced' };
const curl  = { name: 'Rosca direta', muscle_group: 'biceps', equipment: 'barbell', difficulty: 'beginner' };
const S = (setType: string, weight: string, reps: string, rir: string, completed: boolean, plannedRir = '2'): SessionSetLite =>
  ({ setType, weight, reps, rir, plannedRir, completed });

// 1) tradução de tipos da UI
ok('aquecimento → warmup', toEngineSetType('aquecimento') === 'warmup');
ok('tipo desconhecido → working', toEngineSetType('xyz') === 'working');

// 2) metadados biomecânicos derivados do nome
{
  const m1 = exerciseRestMeta(squat), m2 = exerciseRestMeta(curl);
  ok('agachamento = multiarticular', m1.isCompound && !m1.isIsolation);
  ok('rosca = isolador', m2.isIsolation && !m2.isCompound);
  ok('demanda sistêmica agachamento > rosca', m1.systemicDemand > m2.systemicDemand);
}

// 3) composto descansa mais que isolador na mesma situação
{
  const base = (ex: typeof squat) => prescribeSessionRest({ exerciseId: 'e', exercise: ex,
    sets: [S('working','100','8','2',true), S('working','','','2',false)], completedIdx: 0,
    effectiveSetsDoneInSession: 3, observations: [] }).prescription.recommendedSeconds;
  ok('composto > isolador na sessão', base(squat) > base(curl), `${base(squat)} vs ${base(curl)}`);
}

// 4) RIR informado abaixo do planejado aumenta o descanso (usa plannedRir, não o rir editado)
{
  const run = (rir: string) => prescribeSessionRest({ exerciseId: 'e', exercise: curl,
    sets: [S('working','20','12',rir,true,'2'), S('working','','','2',false)], completedIdx: 0,
    effectiveSetsDoneInSession: 2, observations: [] }).prescription.recommendedSeconds;
  ok('RIR 0 (planejado 2) > RIR 2', run('0') > run('2'), `${run('0')} vs ${run('2')}`);
}

// 5) queda de reps com a mesma carga vs série anterior do mesmo tipo → mais descanso
{
  const run = (reps: string) => prescribeSessionRest({ exerciseId: 'e', exercise: curl,
    sets: [S('working','20','12','2',true), S('working','20',reps,'2',true), S('working','','','2',false)], completedIdx: 1,
    effectiveSetsDoneInSession: 4, observations: [] }).prescription;
  const drop = run('9'), keep = run('12');
  ok('queda de rendimento aumenta descanso', drop.recommendedSeconds > keep.recommendedSeconds);
  ok('motivo de recuperação citado', drop.reasonCodes.some(r => /Recuperar/.test(r)));
}

// 6) próxima série: índice correto; última série → próximo exercício (null)
{
  const sets = [S('feeder','60','5','3',true,'3'), S('top','','','1',false,'1')];
  const r = prescribeSessionRest({ exerciseId: 'e', exercise: squat, sets, completedIdx: 0, effectiveSetsDoneInSession: 0, observations: [] });
  ok('feeder → top: próxima é índice 1', r.nextSetIdx === 1);
  ok('feeder → top: protege a efetiva', r.prescription.methodologyRuleIds.includes('rest.preserve_next_effective'));
  const last = prescribeSessionRest({ exerciseId: 'e', exercise: squat, sets: [S('working','100','8','2',true)], completedIdx: 0, effectiveSetsDoneInSession: 1, observations: [] });
  ok('última série → nextSetIdx null', last.nextSetIdx === null);
}

// 7) aprendizado individual entra só com amostra suficiente
{
  const obs = (n: number): RestObservation[] => Array.from({ length: n }, () => ({ exerciseId: 'e', setType: 'working', restActualSeconds: 200,
    previousReps: 10, nextReps: 10, previousLoad: 20, nextLoad: 20, previousRir: 2, nextRir: 2 }));
  const run = (n: number) => prescribeSessionRest({ exerciseId: 'e', exercise: curl,
    sets: [S('working','20','10','2',true), S('working','','','2',false)], completedIdx: 0, effectiveSetsDoneInSession: 2, observations: obs(n) });
  ok('amostra 3 → sem aprendizado', run(3).learning.learnedPreferredSeconds === null);
  const r8 = run(8);
  ok('amostra 8 → aprendizado aplicado e confiança alta', r8.learning.learnedPreferredSeconds === 200 && r8.prescription.confidence === 'high');
  ok('aprendizado puxa o descanso para o preferido', r8.prescription.recommendedSeconds > run(0).prescription.recommendedSeconds);
}

// 8) fadiga é estimativa limitada a 0..1
ok('fadiga 0 séries = 0', estimateSessionFatigue(0) === 0);
ok('fadiga satura em 1', estimateSessionFatigue(100) === 1);

// 9) registro do par descanso → próxima série
{
  const prev = S('working','20','12','2',true);
  const p = pendingRestFrom('e', prev, 90);
  ok('sem descanso medido → não registra', closeRestOutcome(p, 'e', S('working','20','11','2',true)) === null);
  const measured = { ...p, actualSeconds: 95 };
  ok('outro exercício → não registra', closeRestOutcome(measured, 'outro', S('working','20','11','2',true)) === null);
  const row = closeRestOutcome(measured, 'e', S('working','20','11','2',true));
  ok('mesmo exercício → registra', row != null && row.actualSeconds === 95 && row.prescribedSeconds === 90);
  ok('versão da regra registrada', row?.ruleVersion === REST_RULE_VERSION);
  ok('-1 rep com mesma carga = mantido', row?.performanceChange === 'maintained');
}

// 10) classificação de rendimento não atribui ao descanso o que não é comparável
ok('carga diferente → not_comparable', classifyPerformanceChange({load:20,reps:12,rir:2},{load:22.5,reps:10,rir:2}) === 'not_comparable');
ok('-3 reps mesma carga → dropped', classifyPerformanceChange({load:20,reps:12,rir:2},{load:20,reps:9,rir:2}) === 'dropped');
ok('+1 rep → improved', classifyPerformanceChange({load:20,reps:10,rir:2},{load:20,reps:11,rir:2}) === 'improved');
ok('sem dados → not_comparable', classifyPerformanceChange({load:null,reps:null,rir:null},{load:null,reps:null,rir:null}) === 'not_comparable');

// 11) RS-08 via integração: rest-pause entre mini-séries = 15s; drop-set = 0s
{
  const ST = (technique: string, completed: boolean): SessionSetLite =>
    ({ setType: 'working', weight: '80', reps: '8', rir: '0', plannedRir: '0', completed, technique });
  const rp = prescribeSessionRest({ exerciseId: 'e', exercise: squat,
    sets: [ST('rest_pause', true), ST('rest_pause', false)], completedIdx: 0,
    effectiveSetsDoneInSession: 3, observations: [] as RestObservation[] });
  ok('integração rest-pause → 15s', rp.prescription.recommendedSeconds === 15, JSON.stringify(rp.prescription.recommendedSeconds));
  const dr = prescribeSessionRest({ exerciseId: 'e', exercise: curl,
    sets: [ST('drop_set', true), ST('drop_set', false)], completedIdx: 0,
    effectiveSetsDoneInSession: 3, observations: [] as RestObservation[] });
  ok('integração drop-set → 0s', dr.prescription.recommendedSeconds === 0);
  // técnica seguida de série normal (fim do bloco) → descanso normal
  const end = prescribeSessionRest({ exerciseId: 'e', exercise: squat,
    sets: [ST('rest_pause', true), { setType: 'working', weight: '80', reps: '8', rir: '2', plannedRir: '2', completed: false, technique: 'normal' }], completedIdx: 0,
    effectiveSetsDoneInSession: 3, observations: [] as RestObservation[] });
  ok('integração fim de técnica → descanso normal (>60s)', end.prescription.recommendedSeconds > 60);
}

// 12) RS-18 via integração: contexto de força descansa mais que hipertrofia
{
  const sets = [S('working','100','8','2',true), S('working','','','2',false)];
  const strength = prescribeSessionRest({ exerciseId: 'e', exercise: squat, sets, completedIdx: 0, effectiveSetsDoneInSession: 4, observations: [] as RestObservation[], context: { goal: 'strength' } });
  const hyper = prescribeSessionRest({ exerciseId: 'e', exercise: squat, sets, completedIdx: 0, effectiveSetsDoneInSession: 4, observations: [] as RestObservation[], context: { goal: 'hypertrophy' } });
  ok('integração força > hipertrofia', strength.prescription.recommendedSeconds > hyper.prescription.recommendedSeconds);
}

console.log(`\n${pass} passaram, ${fail} falharam`);
if (fail) process.exit(1);
