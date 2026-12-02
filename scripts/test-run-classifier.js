const { classifySpeed, zoneBounds, resolveThresholdPace, analyzeRun, ABSOLUTE_BOUNDS } = require('./.tmp/rc/run-classifier.js');
let pass = 0, fail = 0; const ok = (n, c) => { c ? pass++ : (fail++, console.log('  FAIL:', n)); };

// ── faixas absolutas preservadas quando não há referência ───────────────────
ok('5 km/h => caminhada', classifySpeed(5) === 'walk');
ok('9 km/h => leve', classifySpeed(9) === 'easy');
ok('12 km/h => moderado', classifySpeed(12) === 'moderate');
ok('14 km/h => forte', classifySpeed(14) === 'hard');
ok('18 km/h => tiro', classifySpeed(18) === 'sprint');
ok('sem referência => fronteiras absolutas', zoneBounds(null).relative === false && zoneBounds(null).easy === ABSOLUTE_BOUNDS.easy);
ok('referência inválida é ignorada', resolveThresholdPace({ thresholdPaceSecPerKm: 20 }) === null && resolveThresholdPace({}) === null);

// ── CA-24: corredor rápido (limiar 3:45/km = 225 s/km) ──────────────────────
const fast = { thresholdPaceSecPerKm: 225 };
ok('CA-24 TC-46: 13 km/h é rodagem LEVE para quem tem limiar de 3:45/km', classifySpeed(13, fast) === 'easy');
ok('CA-24 16 km/h é limiar/forte para o corredor rápido', classifySpeed(16, fast) === 'hard' || classifySpeed(16, fast) === 'moderate');
ok('CA-24 20 km/h é tiro para o corredor rápido', classifySpeed(20, fast) === 'sprint');
ok('CA-24 referência marca fronteiras como relativas', zoneBounds(fast).relative === true);
ok('CA-24 fronteiras do corredor rápido são mais altas que as absolutas', zoneBounds(fast).easy > ABSOLUTE_BOUNDS.easy);

// ── CA-24: sedentário em esforço máximo (limiar 7:00/km = 420 s/km) ─────────
const slow = { thresholdPaceSecPerKm: 420 };
ok('CA-24 9 km/h é FORTE/tiro para quem tem limiar de 7:00/km', ['hard', 'sprint'].includes(classifySpeed(9, slow)));
ok('CA-24 6 km/h é leve/moderado para o sedentário', ['easy', 'moderate'].includes(classifySpeed(6, slow)));
ok('CA-24 fronteiras do sedentário são mais baixas que as absolutas', zoneBounds(slow).hard < ABSOLUTE_BOUNDS.hard);

// a mesma velocidade muda de rótulo conforme o atleta — é o ponto do CA-24
ok('CA-24 mesma velocidade, rótulos diferentes', classifySpeed(13, fast) !== classifySpeed(13, slow));

// ── fallback por pace de rodagem leve ───────────────────────────────────────
ok('pace de rodagem leve deriva o limiar', resolveThresholdPace({ easyPaceSecPerKm: 300 }) === 225);
ok('limiar explícito tem prioridade sobre rodagem', resolveThresholdPace({ thresholdPaceSecPerKm: 240, easyPaceSecPerKm: 300 }) === 240);

// ── fronteiras sempre crescentes ────────────────────────────────────────────
for (const ref of [null, fast, slow, { easyPaceSecPerKm: 330 }]) {
  const b = zoneBounds(ref);
  ok(`fronteiras crescentes (${ref ? JSON.stringify(ref) : 'absoluta'})`, b.walk < b.easy && b.easy < b.moderate && b.moderate < b.hard);
}

// ── analyzeRun respeita a referência e cita o limiar real nos textos ────────
const samples = [];
for (let i = 0; i < 60; i++) samples.push({ speedKmh: 12.5, dtSec: 10 });
const abs = analyzeRun(samples);
const rel = analyzeRun(samples, fast);
ok('analyzeRun sem referência: 12,5 km/h predomina como moderado', abs.dominant === 'moderate');
ok('CA-24 analyzeRun com referência: 12,5 km/h predomina como leve', rel.dominant === 'easy');
ok('CA-24 analyzeRun avisa que as faixas são do atleta', rel.relativeBounds === true && rel.insights.some((t) => /pace de refer/i.test(t)));
ok('analyzeRun sem referência não promete calibração', abs.relativeBounds === false && !abs.insights.some((t) => /pace de refer/i.test(t)));

const sprints = [{ speedKmh: 14, dtSec: 20 }, { speedKmh: 4, dtSec: 60 }];
const sp = analyzeRun(sprints, slow);
ok('CA-24 tiro do sedentário contado a 14 km/h', sp.sprintCount === 1);
ok('CA-24 texto do tiro usa a velocidade do atleta, não 16 km/h fixo', sp.insights.some((t) => /tiro/.test(t) && !/16 km\/h/.test(t)));

console.log(`\nrun-classifier: ${pass} passaram, ${fail} falharam`);
if (fail > 0) process.exit(1);
