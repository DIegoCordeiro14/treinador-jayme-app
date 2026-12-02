// NU-06/07/08 — tendência de peso robusta.
const { execSync } = require('child_process');
execSync('node node_modules/typescript/bin/tsc src/lib/edn/weight-trend.ts --outDir scripts/.tmp/wt --module commonjs --target es2019 --skipLibCheck', { stdio: 'inherit' });
const m = require('./.tmp/wt/weight-trend.js');

let fail = 0;
const ok = (c, msg) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };
const DAY = 86400000;
const T0 = Date.UTC(2025, 0, 1);
/** série determinística: peso verdadeiro + ruído pseudoaleatório fixo */
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function serie(days, trueKg, noise, seed = 7) {
  const r = rng(seed);
  return Array.from({ length: days }, (_, d) => ({ t: T0 + d * DAY, kg: Math.round((trueKg(d) + (r() * 2 - 1) * noise) * 10) / 10 }));
}
const NOW = T0 + 29 * DAY;

console.log('== ritmo lido vs ritmo verdadeiro ==');
{
  const s = serie(30, (d) => 95 - 0.5 * d / 7, 0.4);
  const t = m.robustWeightTrend(s, { nowMs: NOW });
  ok(Math.abs(t.weeklyRateKg - -0.5) < 0.12, `perda de 0,5 kg/sem lida como ${t.weeklyRateKg} kg/sem`);
  ok(t.significant === true, 'ritmo de 0,5 kg/sem é significativo sobre ruído de 0,4 kg');
  // a janela de 28 dias exclui a pesagem do 1º dia (29 dias atras) -- de proposito
  ok(t.n === 29 && t.spanDays === 28, `usa as ${t.n} pesagens da janela, span ${t.spanDays} dias`);
  ok(Math.abs(t.smoothedKg - 92.9) < 0.4, `peso de tendência hoje ${t.smoothedKg} (verdadeiro 92.93)`);
  ok(t.quality === 'good', `qualidade ${t.quality}`);
}

console.log('== 1 pesagem fora da curva NÃO move a reta (o defeito original) ==');
{
  const s = serie(30, (d) => 95 - 0.5 * d / 7, 0.0);
  const base = m.robustWeightTrend(s, { nowMs: NOW });
  for (const bump of [1.8, 2.2, 3.5, -2.0]) {
    const o = s.map((p) => ({ ...p }));
    o[29] = { ...o[29], kg: Math.round((o[29].kg + bump) * 10) / 10 };
    const t = m.robustWeightTrend(o, { nowMs: NOW });
    ok(Math.abs(t.weeklyRateKg - base.weeklyRateKg) < 0.06, `outlier ${bump > 0 ? '+' : ''}${bump} kg no ÚLTIMO dia: ritmo ${t.weeklyRateKg} vs ${base.weeklyRateKg}`);
    ok(Math.abs(t.smoothedKg - base.smoothedKg) <= 0.2, `outlier ${bump > 0 ? '+' : ''}${bump} kg: peso de tendência ${t.smoothedKg} vs ${base.smoothedKg}`);
  }
  // mesma coisa na outra ponta — era onde "primeira menos última" também quebrava
  const f = s.map((p) => ({ ...p }));
  f[0] = { ...f[0], kg: Math.round((f[0].kg + 1.8) * 10) / 10 };
  const tf = m.robustWeightTrend(f, { nowMs: NOW });
  ok(Math.abs(tf.weeklyRateKg - base.weeklyRateKg) < 0.06, `outlier +1,8 kg no PRIMEIRO dia: ritmo ${tf.weeklyRateKg} vs ${base.weeklyRateKg}`);
  // comparação explícita com o estimador antigo, para registrar o ganho
  const antigo = Math.round(((s[29].kg + 2.2 - s[0].kg) / (29 / 7)) * 100) / 100;
  ok(Math.abs(antigo) < Math.abs(base.weeklyRateKg) * 0.6, `estimador antigo (duas pontas) leria ${antigo} kg/sem com o mesmo outlier`);
}

console.log('== ritmo que não se distingue do ruído é lido como ZERO ==');
{
  const s = serie(30, () => 95, 1.2, 11);
  const t = m.robustWeightTrend(s, { nowMs: NOW });
  ok(t.significant === false, `peso verdadeiro parado + ruído ±1,2: significant=${t.significant}`);
  ok(t.trendKg === 0 && t.weeklyRateKg === 0, `tendência reportada ${t.trendKg} kg (crua ${t.trendKgRaw})`);
  ok(typeof t.trendKgRaw === 'number', `a variação crua segue disponível para transparência (${t.trendKgRaw} kg)`);
  ok(/ruído de pesagem/.test(t.note), `nota explica ao atleta: "${t.note.slice(0, 80)}…"`);
  // o ruido estimado acompanha o ruido real da amostra (MAD desta serie = 0,41)
  ok(Math.abs(t.residualKg - 0.41) < 0.2, `ruído estimado ±${t.residualKg} kg vs ±0,41 kg real da amostra`);
}

console.log('== n mínimo: dado faltando não é dado neutro ==');
{
  const poucas = [0, 10, 20, 29].map((d) => ({ t: T0 + d * DAY, kg: 95 - d * 0.07 }));
  const t = m.robustWeightTrend(poucas, { nowMs: NOW });
  ok(t.trendKg === null, `4 pesagens em 28 dias: trendKg=${t.trendKg} (exige ${m.MIN_WEIGH_INS_28D})`);
  ok(t.quality === 'insufficient' && t.confidence === 0, 'qualidade insuficiente e confiança zero');
  ok(t.smoothedKg === poucas[3].kg, `ainda devolve a última pesagem (${t.smoothedKg}) para a prescrição não travar`);
  ok(m.robustWeightTrend([], { nowMs: NOW }).smoothedKg === null, 'série vazia: sem peso');
}

console.log('== span real, não span presumido (NU-08) ==');
{
  // pesagens só nos últimos 9 dias, dentro de uma janela de 28
  const s = Array.from({ length: 9 }, (_, d) => ({ t: NOW - (8 - d) * DAY, kg: 95 - d * 0.1 }));
  const t = m.robustWeightTrend(s, { nowMs: NOW });
  ok(t.spanDays === 8, `span real ${t.spanDays} dias (a janela é 28)`);
  ok(t.trendKg !== null, 'com 9 pesagens em 8 dias ainda há tendência');
  const curto = Array.from({ length: 9 }, (_, d) => ({ t: NOW - (5 - d * 0.5) * DAY, kg: 95 }));
  ok(m.robustWeightTrend(curto, { nowMs: NOW }).trendKg === null, 'span abaixo de 7 dias não vira ritmo');
}

console.log('== saneamento e ordem ==');
{
  const s = serie(30, (d) => 95 - 0.5 * d / 7, 0.2);
  const embaralhada = [...s].reverse();
  const a = m.robustWeightTrend(s, { nowMs: NOW });
  const b = m.robustWeightTrend(embaralhada, { nowMs: NOW });
  ok(a.weeklyRateKg === b.weeklyRateKg, 'ordem da série não altera o resultado');
  const sujo = [...s, { t: NOW, kg: 0 }, { t: NOW, kg: 900 }, { t: NOW, kg: NaN }, { t: NOW + 10 * DAY, kg: 90 }];
  const c = m.robustWeightTrend(sujo, { nowMs: NOW });
  ok(c.n === 29, `descarta peso impossível, NaN e pesagem no futuro (n=${c.n}, igual à série limpa)`);
}

console.log('== trendWeightKg: qual peso foi usado ==');
{
  const s = serie(30, () => 95, 0.3);
  const w = m.trendWeightKg(s, { nowMs: NOW });
  ok(w.source === 'trend' && w.kg != null, `série boa ⇒ source=${w.source}, peso ${w.kg}`);
  const poucas = [{ t: T0, kg: 95 }, { t: NOW, kg: 94 }];
  const w2 = m.trendWeightKg(poucas, { nowMs: NOW });
  ok(w2.source === 'last_weigh_in' && w2.kg === 94, `série curta ⇒ source=${w2.source}, peso ${w2.kg}`);
  ok(m.trendWeightKg([], { nowMs: NOW }).source === 'none', 'sem pesagem ⇒ none');
}

if (fail) { console.error(fail + ' testes falharam'); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
