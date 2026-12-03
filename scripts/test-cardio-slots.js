const { buildConcurrentSlots, cardioKindFromType, cardioIntensity, ednDayToWeekday } = require('./.tmp/cs/edn/cardio-schedule-slots.js');
const { analyzeConcurrent } = require('./.tmp/cs/edn/concurrent-training-engine.js');
let pass = 0, fail = 0; const ok = (n, c) => { c ? pass++ : (fail++, console.log('  FAIL:', n)); };

// ── mapeamento de modalidade a partir do rótulo livre ────────────────────────
ok('HIIT 15min => hiit', cardioKindFromType('HIIT 15min') === 'hiit');
ok('Z2 LISS => run_easy', cardioKindFromType('Z2 LISS') === 'run_easy');
ok('caminhada => run_easy', cardioKindFromType('caminhada') === 'run_easy');
ok('bike ergométrica => cycling', cardioKindFromType('bike ergométrica') === 'cycling');
ok('natação => swimming', cardioKindFromType('natação 40min') === 'swimming');
ok('longão => run_long', cardioKindFromType('longão de domingo') === 'run_long');
ok('tiros => hiit', cardioKindFromType('4x400m tiros') === 'hiit');
ok('corrida em fase de intervalado => run_interval', cardioKindFromType('corrida', true) === 'run_interval');
ok('corrida fora de fase de intervalado => run_easy', cardioKindFromType('corrida', false) === 'run_easy');

// ── intensidade: FC medida prevalece, depois rótulo, depois a natureza do tipo ─
ok('FC 88% do máx => high', cardioIntensity('corrida', 'leve', 0.88) === 'high');
ok('FC 75% do máx => moderate', cardioIntensity('corrida', null, 0.75) === 'moderate');
ok('FC 60% do máx => low', cardioIntensity('corrida', null, 0.6) === 'low');
ok('rótulo "alta" sem FC => high', cardioIntensity('corrida', 'alta', null) === 'high');
ok('HIIT sem rótulo nem FC => high', cardioIntensity('HIIT 15min', null, null) === 'high');
ok('caminhada leve => low', cardioIntensity('caminhada', 'leve', null) === 'low');

ok('EDN 7 (domingo) => weekday 0', ednDayToWeekday(7) === 0);
ok('EDN 3 => weekday 3', ednDayToWeekday(3) === 3);

// ── CA-05: o caso real da auditoria (TC-24) ─────────────────────────────────
const sched = {
  pattern: [1, 3, 5],
  day_assignments: { '1': 'Peito / Tríceps', '3': 'Pernas', '5': 'Costas / Bíceps' },
  cardio: {
    training_days: { type: 'HIIT 15min', duration_min: 15, intensity: 'alta', when: 'após treino' },
    rest_days: { type: 'caminhada', duration_min: 30, intensity: 'leve' },
    frequency_per_week: 3,
  },
};
const slots = buildConcurrentSlots({ schedule: sched, performed: [], intervalPhase: true });
ok('CA-05 musculação dos 3 dias do pattern', slots.filter((s) => s.kind.startsWith('strength')).length === 3);
ok('CA-05 dia de perna identificado', slots.some((s) => s.weekday === 3 && s.kind === 'strength_legs'));
ok('CA-05 HIIT em TODO dia de treino (3 sessões)', slots.filter((s) => s.kind === 'hiit').length === 3);
ok('CA-05 HIIT também no dia de perna', slots.some((s) => s.weekday === 3 && s.kind === 'hiit'));
ok('CA-05 frequency_per_week=3 respeitada (sem caminhada extra)', slots.filter((s) => s.kind === 'run_easy').length === 0);
const r = analyzeConcurrent({ sessions: slots, priority: 'hypertrophy_first', doms: false });
ok('CA-05 TC-24: conflito de interferência detectado', r.conflicts.length > 0);
ok('CA-05 TC-24: risco deixa de ser low', r.interferenceRisk !== 'low');

// cardio só em dia livre, sem conflito
const schedRest = {
  pattern: [1, 3, 5],
  day_assignments: { '1': 'Peito', '3': 'Pernas', '5': 'Costas' },
  cardio: { rest_days: { type: 'caminhada', duration_min: 30, intensity: 'leve' }, frequency_per_week: 1 },
};
const slotsRest = buildConcurrentSlots({ schedule: schedRest, performed: [] });
ok('CA-05 sem training_days => cardio só em dia livre', slotsRest.filter((s) => s.kind === 'run_easy').length === 1);
ok('CA-05 cardio de dia livre não cai em dia de treino', !slotsRest.some((s) => s.kind === 'run_easy' && [1, 3, 5].includes(s.weekday)));
ok('CA-05 caminhada leve não gera conflito', analyzeConcurrent({ sessions: slotsRest, priority: 'balanced' }).conflicts.length === 0);

// ── realizado dos últimos 7 dias entra com a intensidade real ───────────────
const slotsDone = buildConcurrentSlots({
  schedule: schedRest,
  performed: [{ weekday: 2, type: 'Corrida', avgHrPctMax: 0.9 }],
});
ok('CA-05 realizado entra como slot', slotsDone.some((s) => s.weekday === 2 && s.intensity === 'high'));
ok('CA-05 realizado na véspera de perna gera conflito', analyzeConcurrent({ sessions: slotsDone, priority: 'balanced' }).conflicts.length >= 1);

// realizado prevalece sobre o prescrito no mesmo dia (não duplica)
const slotsDup = buildConcurrentSlots({
  schedule: sched,
  performed: [{ weekday: 3, type: 'HIIT', avgHrPctMax: 0.92 }],
});
ok('CA-05 não duplica cardio no dia já realizado', slotsDup.filter((s) => s.weekday === 3 && s.kind === 'hiit').length === 1);
ok('CA-05 realizado consome a cota semanal', slotsDup.filter((s) => s.kind === 'hiit' || s.kind === 'run_easy').length === 3);

// ── sem plano / sem cardio ──────────────────────────────────────────────────
ok('sem schedule => sem slots', buildConcurrentSlots({ schedule: null }).length === 0);
ok('schedule sem cardio => só musculação', buildConcurrentSlots({ schedule: { pattern: [1, 3], day_assignments: { '1': 'Peito', '3': 'Pernas' } } }).length === 2);
ok('cardio sem type => ignorado', buildConcurrentSlots({ schedule: { pattern: [1], day_assignments: { '1': 'Peito' }, cardio: { training_days: { type: '', duration_min: 20 } } } }).length === 1);

console.log(`\ncardio-schedule-slots: ${pass} passaram, ${fail} falharam`);
if (fail > 0) process.exit(1);
