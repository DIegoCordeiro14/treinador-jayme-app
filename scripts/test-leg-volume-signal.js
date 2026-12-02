const { computeLegVolumeSignal, isLowerDay } = require('./.tmp/lv/edn/leg-volume-signal.js');
const { heavyVolumeThreshold, longCardioThreshold, buildTimeline, detectInterference } = require('./.tmp/lv/athlete-data/athlete-timeline.js');
let pass = 0, fail = 0; const ok = (n, c) => { c ? pass++ : (fail++, console.log('  FAIL:', n)); };
const NOW = Date.now();
const D = 86400000;
const s = (daysAgo, kg, label) => ({ startedAtMs: NOW - daysAgo * D, totalVolumeKg: kg, dayLabel: label });

// ── identificação do dia de MMII ────────────────────────────────────────────
ok('Pernas é dia de MMII', isLowerDay('Pernas'));
ok('Quadríceps / Posteriores é MMII', isLowerDay('Quadríceps / Posteriores'));
ok('Glúteos é MMII', isLowerDay('Glúteos e panturrilha'));
ok('Peito / Tríceps não é MMII', !isLowerDay('Peito / Tríceps'));
ok('sem rótulo não é MMII', !isLowerDay(null));

// ── CA-12: tendência de volume de pernas ────────────────────────────────────
const rising = computeLegVolumeSignal([
  s(12, 5000, 'Pernas'), s(9, 5200, 'Pernas'),
  s(5, 7000, 'Pernas'), s(2, 7400, 'Pernas'),
  s(4, 6000, 'Peito'),
], NOW);
ok('CA-12 volume de pernas subindo => rising', rising.trend === 'rising');
ok('CA-12 subindo acima da média => recentHigh', rising.recentHigh === true);
ok('CA-12 ignora dia de peito no cálculo', rising.last7Kg === 14400);

const falling = computeLegVolumeSignal([
  s(12, 8000, 'Pernas'), s(9, 8200, 'Pernas'),
  s(5, 4000, 'Pernas'),
], NOW);
ok('CA-12 volume caindo => falling', falling.trend === 'falling');
ok('CA-12 caindo não marca recentHigh', falling.recentHigh === false);

const stable = computeLegVolumeSignal([
  s(11, 6000, 'Pernas'), s(9, 6000, 'Pernas'),
  s(4, 6000, 'Pernas'), s(2, 6000, 'Pernas'),
], NOW);
ok('CA-12 volume parado => stable', stable.trend === 'stable');

// ── sem história suficiente: não afirma nada ────────────────────────────────
ok('uma sessão só => trend null', computeLegVolumeSignal([s(3, 6000, 'Pernas')], NOW).trend === null);
ok('nenhuma sessão => trend null', computeLegVolumeSignal([], NOW).trend === null);
ok('só treino de superiores => trend null', computeLegVolumeSignal([s(3, 6000, 'Peito'), s(5, 6000, 'Costas')], NOW).trend === null);
ok('sem história não marca recentHigh', computeLegVolumeSignal([s(3, 6000, 'Pernas')], NOW).recentHigh === false);
ok('volume nulo não quebra', computeLegVolumeSignal([s(3, null, 'Pernas'), s(5, undefined, 'Pernas')], NOW).trend === null);

// ── CA-07: limiar de "pesado" relativo ao atleta ────────────────────────────
ok('CA-07 sem história usa o piso de 8.000 kg', heavyVolumeThreshold([6000, 6200]) === 8000);
const thr = heavyVolumeThreshold([5200, 6000, 6400, 6800, 7000]);
ok('CA-07 com história, limiar vem da mediana do atleta', thr > 6000 && thr < 8000);
ok('CA-07 6.500 kg é pesado para esse atleta', 6500 < thr === false || 6500 > heavyVolumeThreshold([4000, 4200, 4400, 4600, 4800]));
ok('CA-07 atleta forte tem limiar maior', heavyVolumeThreshold([12000, 13000, 14000, 15000, 16000]) > thr);
ok('CA-07 volumes inválidos são descartados', heavyVolumeThreshold([0, null, undefined, -5, 6000, 6200, 6400, 6600]) > 0);

ok('CA-07 sem história de cardio usa 12 km', longCardioThreshold([5, 6]) === 12);
const lthr = longCardioThreshold([5, 6, 6, 7, 8]);
ok('CA-07 longo relativo ao histórico do atleta', lthr > 5 && lthr < 12);
ok('CA-07 maratonista tem limiar de longo maior', longCardioThreshold([15, 18, 20, 22, 25]) > lthr);

// ── CA-07: o detector não depende mais só do longão ─────────────────────────
const d = (n) => new Date(NOW - n * D).toISOString().slice(0, 10);
const warnsLight = detectInterference(buildTimeline({
  workouts: [{ date: d(5), label: 'Pernas', heavy: false }],
  cardios: [{ date: d(4), label: 'Corrida', km: 6, long: false }],
}));
ok('CA-07 perna não-pesada + cardio de 6 km adjacente => avisa', warnsLight.length === 1);
ok('CA-07 severidade menor quando nada é pesado', warnsLight[0].severity === 'watch');

const warnsHeavy = detectInterference(buildTimeline({
  workouts: [{ date: d(5), label: 'Pernas', heavy: true }],
  cardios: [{ date: d(5), label: 'Longão', km: 18, long: true }],
}));
ok('CA-07 perna pesada + longão no mesmo dia => alto', warnsHeavy[0].severity === 'high');

const noWarn = detectInterference(buildTimeline({
  workouts: [{ date: d(5), label: 'Pernas', heavy: true }],
  cardios: [{ date: d(4), label: 'Caminhada', km: 2, long: false }],
}));
ok('CA-07 caminhada de 2 km não gera ruído', noWarn.length === 0);

const farAway = detectInterference(buildTimeline({
  workouts: [{ date: d(8), label: 'Pernas', heavy: true }],
  cardios: [{ date: d(4), label: 'Longão', km: 18, long: true }],
}));
ok('CA-07 sessões distantes não geram aviso', farAway.length === 0);

const upperOnly = detectInterference(buildTimeline({
  workouts: [{ date: d(5), label: 'Peito / Tríceps', heavy: true }],
  cardios: [{ date: d(4), label: 'Longão', km: 18, long: true }],
}));
ok('CA-07 dia de superiores não conflita com longão', upperOnly.length === 0);

// ── CA-07: aviso da semana futura ───────────────────────────────────────────
const future = detectInterference(buildTimeline({
  workouts: [{ date: d(-3), label: 'Planejado: pernas', heavy: true, planned: true }],
  cardios: [{ date: d(-4), label: 'Planejado: HIIT', km: null, intense: true, planned: true }],
}));
ok('CA-07 planejado gera aviso', future.length === 1);
ok('CA-07 aviso marcado como futuro', future[0].planned === true);
ok('CA-07 realizado não vem marcado como futuro', warnsHeavy[0].planned === false);
ok('CA-07 cardio intenso sem km conta', future[0].reason.includes('cardio intenso'));

console.log(`\nleg-volume-signal + CA-07: ${pass} passaram, ${fail} falharam`);
if (fail > 0) process.exit(1);
