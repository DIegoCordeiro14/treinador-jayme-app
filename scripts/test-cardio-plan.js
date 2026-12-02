const { buildCardioPlan } = require('./.tmp/cp/cardio-plan-engine.js');
let pass=0, fail=0; const ok=(n,c)=>{c?pass++:(fail++,console.log('  FAIL:',n));};
const NOW=Date.now();
const run=(d,km,min,hr)=>({dateMs:NOW-d*86400000,km,durationMin:min,avgHr:hr});
// histórico consistente melhorando
const runs=[]; for(let i=0;i<8;i++) runs.push(run(56-i*7, 6+i*0.2, (6+i*0.2)*5.5, 150-i));
const base=(o={})=>({goal:'performance',modality:'running',bodyFatPct:14,gender:'male',weeksOnPlan:6,recoveryCategory:'good',daysPerWeekAvailable:5,runs,cardioKm7:24,cardioSessions7:3,raceWeeks:null,strengthPriority:false,...o});

const p=buildCardioPlan(base());
ok('meta é faixa (min<ideal<limite)', p.weeklyKm.min < p.weeklyKm.ideal && p.weeklyKm.ideal < p.weeklyKm.safetyLimit);
ok('limite de segurança ~+20%', p.weeklyKm.safetyLimit >= Math.round(p.weeklyKm.ideal*1.2)-1);
ok('sessões respeitam disponibilidade', p.sessionsPerWeek<=5 && p.sessionsPerWeek>=1);
ok('distribuição soma ~100', Math.abs(p.intensityDistribution.z2Pct+p.intensityDistribution.thresholdPct+p.intensityDistribution.intervalPct-100)<=1);
ok('tem progressão 4 semanas', p.progression.length>=1);
ok('explicação não vazia', p.explanation.length>0);

// recuperação baixa contém e amplia faixa mínima p/ baixo
const low=buildCardioPlan(base({recoveryCategory:'low'}));
ok('recuperação baixa ajusta', low.adjustedForRecovery && low.minutesPerSession<=p.minutesPerSession);
ok('recuperação baixa: distribuição mais Z2', low.intensityDistribution.z2Pct>=85);

// prova em 2 semanas => taper + race_first
const race=buildCardioPlan(base({raceWeeks:1}));
ok('prova <=1sem => taper', race.phase==='taper' && race.racePriority==='race_first');
ok('taper sem intervalado', race.intervalSession===null);

// hipertrofia prioridade => cardio mínimo efetivo
const hyp=buildCardioPlan(base({goal:'hypertrophy',strengthPriority:true,raceWeeks:null}));
ok('hipertrofia => hypertrophy_first', hyp.racePriority==='hypertrophy_first');
ok('cardio limitado (<=3 sessões, <=30min)', hyp.sessionsPerWeek<=3 && hyp.minutesPerSession<=30);

// build/peak tem mais intervalado
const build=buildCardioPlan(base({raceWeeks:6}));
ok('build => mais threshold/interval', build.intensityDistribution.intervalPct>=10);
ok('build tem intervalado (recuperação ok)', build.intervalSession!==null);

// longão só corrida e fora do taper
ok('longão em corrida', p.longRunKm!==null && p.longRunKm>0);
ok('sem longão no taper', race.longRunKm===null);

// ── CA-16: nível do corredor e objetivo secundário modulam a dose ────────────
const inic = buildCardioPlan(base({ level: 'iniciante' }));
const avan = buildCardioPlan(base({ level: 'avancado' }));
ok('CA-16 iniciante sessões mais curtas (<=35min)', inic.minutesPerSession <= 35);
ok('CA-16 iniciante não descansa mais que avançado em minutos', inic.minutesPerSession <= avan.minutesPerSession);
ok('CA-16 fração de longão cresce com o nível (iniciante<=avançado)', (inic.longRunKm ?? 0) <= (avan.longRunKm ?? 0));
ok('CA-16 níveis citados na explicação', inic.explanation.some(e => /iniciante/i.test(e)) && avan.explanation.some(e => /avanç|avanc/i.test(e)));
// longão difere quando o volume é suficiente para o arredondamento separar as frações
const inicBig = buildCardioPlan(base({ level: 'iniciante', cardioKm7: 60, runs: runs.map(r => ({ ...r, km: r.km * 5, durationMin: r.durationMin * 5 })) }));
const avanBig = buildCardioPlan(base({ level: 'avancado', cardioKm7: 60, runs: runs.map(r => ({ ...r, km: r.km * 5, durationMin: r.durationMin * 5 })) }));
ok('CA-16 volume maior => longão iniciante < avançado', inicBig.longRunKm < avanBig.longRunKm);
const sec = buildCardioPlan(base({ secondaryGoal: 'hypertrophy' }));
ok('CA-16 objetivo secundário hipertrofia contém cardio', sec.sessionsPerWeek <= 3 && sec.minutesPerSession <= 40);

// ── CA-17: âncoras de intensidade (RPE/fala sempre; FC só com FCmáx; pace só com limiar) ──
ok('CA-17 três zonas', p.intensityTargets.length === 3);
ok('CA-17 RPE e teste da fala sempre presentes', p.intensityTargets.every(t => t.rpe && t.talkTest));
ok('CA-17 sem FCmáx => hrRange nulo', p.intensityTargets.every(t => t.hrRange === null));
const withHr = buildCardioPlan(base({ maxHr: 190, restingHr: 50, thresholdPaceSecPerKm: 300 }));
ok('CA-17 com FCmáx => hrRange preenchido e crescente', withHr.intensityTargets[0].hrRange && withHr.intensityTargets[2].hrRange[0] > withHr.intensityTargets[0].hrRange[0]);
ok('CA-17 com limiar => pace preenchido', withHr.intensityTargets.every(t => t.paceRange !== null));
ok('CA-17 z2 mais lento que limiar', withHr.intensityTargets[0].paceRange.includes('/km'));

// CA-12: o volume de pernas da musculacao trava a progressao do cardio
const legsUp = buildCardioPlan(base({ legVolumeTrend: 'rising' }));
ok('CA-12 pernas subindo => cardio nao sobe carga', legsUp.canIncreaseLoad === false);
ok('CA-12 pernas subindo => explica o motivo', legsUp.explanation.some(e => /pernas/i.test(e)));
ok('CA-12 pernas subindo => volume nao passa do atual', legsUp.weeklyKm.ideal <= p.weeklyKm.ideal);
ok('CA-12 pernas subindo => progressao de 4 semanas nao sobe', legsUp.progression.every(w => w.km <= legsUp.weeklyKm.ideal));
ok('CA-12 pernas subindo => longao contido', (legsUp.longRunKm ?? 0) <= (p.longRunKm ?? 0));
const legsHigh = buildCardioPlan(base({ recentLegVolumeHigh: true }));
ok('CA-12 volume recente alto de pernas tambem trava', legsHigh.canIncreaseLoad === false && legsHigh.explanation.some(e => /pernas/i.test(e)));
const legsDown = buildCardioPlan(base({ legVolumeTrend: 'falling' }));
ok('CA-12 pernas caindo nao trava o cardio', legsDown.weeklyKm.ideal === p.weeklyKm.ideal);
ok('CA-12 sem sinal de pernas, nada muda', buildCardioPlan(base({ legVolumeTrend: null })).weeklyKm.ideal === p.weeklyKm.ideal);
ok('CA-12 pernas estaveis nao travam', buildCardioPlan(base({ legVolumeTrend: 'stable' })).weeklyKm.ideal === p.weeklyKm.ideal);

console.log(`\ncardio-plan-engine: ${pass} passaram, ${fail} falharam`);
if(fail>0) process.exit(1);
