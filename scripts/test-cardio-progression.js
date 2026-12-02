const E = require('./.tmp/cardio-progression-engine.js');
let pass=0,fail=0; const check=(n,c,x)=>{c?(pass++,console.log('  ✓ '+n)):(fail++,console.log('  ✗ '+n+(x?' → '+x:'')));};
const day=86400000, now=Date.now();
const mk=(i,km,paceMin,hr)=>({dateMs:now-(20-i)*day, km, durationMin:paceMin*km, avgHr:hr});

console.log('\n== detectPersonalRecords ==');
let prs=E.detectPersonalRecords([mk(0,5,6.4,160), mk(1,5,5.6,158), mk(2,10,6.0,165)]);
check('PR de 5km usa a corrida mais rápida', prs.find(p=>p.label==='5km').paceMinPerKm===5.6, JSON.stringify(prs.find(p=>p.label==='5km')));
check('detecta PR de 10km', prs.some(p=>p.label==='10km'));

console.log('\n== computeCardioEvolution ==');
// pace melhorando + recuperação boa → pode subir, metas progressivas
// TC-40: histórico realista (1 corrida a cada ~3,5 dias) — volume semanal estável,
// para o teste medir ADAPTAÇÃO e não um pico artificial de volume.
const mkd=(daysAgo,km,paceMin,hr)=>({dateMs:now-Math.round(daysAgo*day), km, durationMin:paceMin*km, avgHr:hr});
let runs=[]; for(let i=0;i<8;i++) runs.push(mkd(27-i*3.5, 5, i<4?6.2:5.7, i<4?162:150));
let ev=E.computeCardioEvolution({ runs, recoveryCategory:'good', goal:'performance' });
check('eficiência melhorando', ev.efficiency==='melhorando', ev.efficiency+' pace'+ev.paceTrendPct);
check('validateIncrease true → progressão', ev.validateIncrease===true && ev.nextTargets[0].type==='progressao', JSON.stringify(ev.nextTargets[0]));
check('semana 4 é deload', ev.nextTargets[3].type==='deload');

// volume subindo + FC subindo + pace piorando → não subir
let runs2=[]; for(let i=0;i<10;i++) runs2.push(mk(i, i<5?3:7, i<5?6.0:6.4, i<5?150:165));
let ev2=E.computeCardioEvolution({ runs: runs2, recoveryCategory:'good', goal:'performance' });
check('volume↑+FC↑+pace↓ → validateIncrease false', ev2.validateIncrease===false, JSON.stringify({v:ev2.validateIncrease,p:ev2.paceTrendPct,h:ev2.hrTrendPct}));
check('metas viram consolidação', ev2.nextTargets[0].type==='consolidacao');

// recuperação baixa → não subir
let ev3=E.computeCardioEvolution({ runs, recoveryCategory:'low', goal:'fat_loss' });
check('recuperação baixa → não subir', ev3.validateIncrease===false);

check('relatório tem próxima estratégia', typeof ev.report.nextStrategy==='string' && ev.report.nextStrategy.length>0);
// TC-40: pico de volume bloqueia por si so, inclusive sem relogio (sem FC/pace)
let spike=[]; for(let k=0;k<6;k++) spike.push(mkd(27-k*4.5, 5, 6.0, null));
spike.push(mkd(2, 18, 6.0, null));   // semana com pico sobre a media de 4 semanas
let evSpike=E.computeCardioEvolution({ runs: spike, recoveryCategory:'good', goal:'performance' });
check('TC-40 pico de volume sem relogio bloqueia a progressao', evSpike.validateIncrease===false, JSON.stringify({v:evSpike.validateIncrease,lim:evSpike.report.limiter}));
check('TC-40 limiter explica o pico', /[Pp]ico de volume|sem dado de FC/.test(evSpike.report.limiter||''), evSpike.report.limiter);
check('TC-40 metas viram consolidacao', evSpike.nextTargets[0].type==='consolidacao');
// volume estavel sem relogio NAO e bloqueado (nao punir quem nao tem wearable)
let flat=[]; for(let k=0;k<8;k++) flat.push(mkd(27-k*3.5, 5, 6.0, null));
let evFlat=E.computeCardioEvolution({ runs: flat, recoveryCategory:'good', goal:'performance' });
check('TC-40 volume estavel sem relogio nao e bloqueado', evFlat.validateIncrease===true, JSON.stringify({v:evFlat.validateIncrease,lim:evFlat.report.limiter}));

console.log(`\n== RESULTADO: ${pass} passaram, ${fail} falharam ==\n`); process.exit(fail?1:0);
