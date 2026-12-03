const { computeActivityImpact } = require('./.tmp/ic/edn/activity-impact-engine.js');
const { analyzeConcurrent, proposeConcurrentSchedule } = require('./.tmp/ic/edn/concurrent-training-engine.js');
let pass=0, fail=0; const ok=(n,c)=>{c?pass++:(fail++,console.log('  FAIL:',n));};

// IMPACT
const run=computeActivityImpact({kind:'running',durationMin:50,distanceKm:9,avgHrPctMax:0.8,elevationGainM:120});
ok('corrida => fadiga inferior alta', run.lowerBodyFatigue>run.upperBodyFatigue);
ok('trainingLoad 0..100', run.trainingLoad>0 && run.trainingLoad<=100);
const swim=computeActivityImpact({kind:'swimming',durationMin:40,avgHrPctMax:0.75});
ok('natação => fadiga superior > inferior', swim.upperBodyFatigue>swim.lowerBodyFatigue);
const cyc=computeActivityImpact({kind:'cycling',durationMin:60,avgHrPctMax:0.8});
ok('ciclismo carrega pernas (central+inferior)', cyc.lowerBodyFatigue>0 && cyc.centralFatigue>0);
const legDay=computeActivityImpact({kind:'strength',durationMin:60,strengthMuscles:['legs','glutes']});
ok('força de perna => fadiga inferior alta', legDay.lowerBodyFatigue>=60);
ok('intensidade alta aumenta carga', computeActivityImpact({kind:'hiit',durationMin:30,avgHrPctMax:0.95}).trainingLoad > computeActivityImpact({kind:'hiit',durationMin:30,avgHrPctMax:0.5}).trainingLoad);

// CONCURRENT — perna segunda (1), intervalado terça (2) => conflito
const conflict=analyzeConcurrent({sessions:[
  {weekday:1,kind:'strength_legs',intensity:'high'},
  {weekday:2,kind:'run_interval',intensity:'high'},
  {weekday:4,kind:'strength_upper'},
  {weekday:6,kind:'run_long'},
], priority:'race_first'});
ok('detecta conflito perna×intervalado <24h', conflict.conflicts.length>=1);
ok('risco moderado/alto', conflict.interferenceRisk!=='low');
ok('recomenda afastar 24h', conflict.recommendations.some(r=>/24h/.test(r)));
ok('loads calculados', conflict.strengthLoad>0 && conflict.enduranceLoad>0);
ok('concurrentLoad 0..100', conflict.concurrentLoad>=0 && conflict.concurrentLoad<=100);

// sem conflito (bem distribuído)
const good=analyzeConcurrent({sessions:[
  {weekday:1,kind:'strength_legs'},
  {weekday:3,kind:'run_easy'},
  {weekday:5,kind:'run_interval'},
], priority:'balanced'});
ok('distribuição boa => risco baixo', good.interferenceRisk==='low' && good.conflicts.length===0);

// DOMS + conflito => alto
const doms=analyzeConcurrent({sessions:[{weekday:1,kind:'strength_legs'},{weekday:1,kind:'run_interval'}], priority:'hypertrophy_first', doms:true});
ok('DOMS + conflito => alto risco', doms.interferenceRisk==='high');
ok('hipertrofia => Z2 no dia seguinte', doms.recommendations.some(r=>/Z2|leve/i.test(r)));

// ── CA-18: HIIT e bike de alta intensidade entram na interferência ───────────
const hiit=analyzeConcurrent({sessions:[
  {weekday:1,kind:'strength_legs'},
  {weekday:2,kind:'hiit',intensity:'high'},
], priority:'balanced'});
ok('CA-18 HIIT na véspera de perna gera conflito', hiit.conflicts.length>=1 && hiit.interferenceRisk!=='low');
const bikeHigh=analyzeConcurrent({sessions:[
  {weekday:3,kind:'strength_legs'},
  {weekday:3,kind:'cycling',intensity:'high'},
], priority:'balanced'});
ok('CA-18 bike intensa no dia da perna gera conflito', bikeHigh.conflicts.length>=1);
const bikeLow=analyzeConcurrent({sessions:[
  {weekday:3,kind:'strength_legs'},
  {weekday:3,kind:'cycling',intensity:'low'},
], priority:'balanced'});
ok('CA-18 bike leve não gera conflito neuromuscular', bikeLow.conflicts.length===0);

// ── CA-19: reorganizar a semana mantém o nº de sessões e resolve o conflito ───
const prop=proposeConcurrentSchedule({sessions:[
  {weekday:1,kind:'strength_legs'},
  {weekday:2,kind:'run_interval',intensity:'high'},
  {weekday:4,kind:'strength_upper'},
], priority:'balanced'});
ok('CA-19 propõe mover sessão', prop.moves.length>=1);
ok('CA-19 mantém o nº de sessões', prop.sessions.length===3);
ok('CA-19 reduz conflitos', prop.afterConflicts < prop.beforeConflicts && prop.afterConflicts===0);
ok('CA-19 preserva os tipos (mesmo estímulo)', prop.sessions.filter(s=>s.kind==='run_interval').length===1 && prop.sessions.filter(s=>s.kind==='strength_legs').length===1);
const propOk=proposeConcurrentSchedule({sessions:[
  {weekday:1,kind:'strength_legs'},
  {weekday:5,kind:'run_interval'},
], priority:'balanced'});
ok('CA-19 semana já boa => sem movimentos', propOk.moves.length===0 && propOk.beforeConflicts===0);

// TC-30: recuperacao e volume recente de pernas entram no risco
const week = [{ weekday: 1, kind: 'strength_legs' }, { weekday: 2, kind: 'run_interval' }, { weekday: 5, kind: 'run_long' }];
const recGood = analyzeConcurrent({ priority: 'balanced', sessions: week, recoveryCategory: 'good' });
const recLow = analyzeConcurrent({ priority: 'balanced', sessions: week, recoveryCategory: 'low' });
ok('TC-30 recuperacao baixa eleva o risco', recLow.interferenceRisk === 'high' && recGood.interferenceRisk !== 'high');
ok('TC-30 recuperacao baixa aparece na recomendacao', recLow.recommendations.some(r => /Recupera/i.test(r)));
ok('TC-30 recuperacao boa nao inventa aviso de recuperacao', !recGood.recommendations.some(r => /Recupera/i.test(r)));
ok('TC-30 sem recoveryCategory nada muda', analyzeConcurrent({ priority: 'balanced', sessions: week }).interferenceRisk === recGood.interferenceRisk);
const legsHigh = analyzeConcurrent({ priority: 'balanced', sessions: week, recentLegVolumeHigh: true });
ok('TC-30 volume alto de pernas eleva o risco', legsHigh.interferenceRisk === 'high');
ok('TC-30 volume alto de pernas aparece na recomendacao', legsHigh.recommendations.some(r => /pernas/i.test(r)));
// carga concorrente alta + recuperacao baixa, sem conflito de calendario
const spread = analyzeConcurrent({ priority: 'balanced', recoveryCategory: 'low', sessions: [
  { weekday: 1, kind: 'strength_legs' }, { weekday: 3, kind: 'strength_upper' }, { weekday: 5, kind: 'run_long' }, { weekday: 6, kind: 'run_easy' },
] });
ok('TC-30 sem conflito mas carga alta + recuperacao baixa => moderado', spread.conflicts.length === 0 && spread.interferenceRisk === 'moderate');

// CA-18b: rodagem executada em alta intensidade conta como endurance forte
const hardEasy = analyzeConcurrent({ priority: 'balanced', sessions: [
  { weekday: 3, kind: 'strength_legs' }, { weekday: 4, kind: 'run_easy', intensity: 'high' },
] });
ok('CA-18 rodagem a FC alta na vespera de perna gera conflito', hardEasy.conflicts.length >= 1);
ok('CA-18 rodagem leve de verdade nao gera conflito', analyzeConcurrent({ priority: 'balanced', sessions: [
  { weekday: 3, kind: 'strength_legs' }, { weekday: 4, kind: 'run_easy', intensity: 'low' },
] }).conflicts.length === 0);

console.log(`\nimpact + concurrent: ${pass} passaram, ${fail} falharam`);
if(fail>0) process.exit(1);
