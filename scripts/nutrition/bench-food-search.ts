// Bench da camada de busca de alimentos contra o Open Food Facts AO VIVO (search-a-licious).
// Reproduz o que a rota /api/nutrition/foods faz com a parte online: variantes em paralelo → normalizeOffHit → rankFoods/pickBest.
// Uso: npx tsx scripts/nutrition/bench-food-search.ts [--runs 2] [--out docs/nutrition-vision-v3/bench]
// Sem dependências (fetch do Node 18+). Não grava nada na base; não toca em src/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalizeOffHit, offSearchUrl, queryVariants, rankFoods, pickBest, type FoodHit, type OffHit } from '../../src/lib/nutrition/food-search';

const UA = 'CoachEDN/1.0 (app de treino; busca de alimentos)';
const QUERIES = [
  'bebida energética monster', 'monster zero sugar', 'monster ultra', 'monster energy zero ultra', 'red bull', 'coca cola zero', 'coca cola',
  'pão francês', 'feijoada', 'whey protein', 'arroz branco cozido', 'frango grelhado', 'feijão carioca cozido', 'açaí', 'pão de queijo', 'tapioca',
  'iogurte natural', 'água com gás', 'guaraná antarctica zero', 'cerveja heineken', 'barra de proteína', 'requeijão', 'leite integral', 'banana',
];
const MONSTER_PICKS = ['monster ultra', 'monster zero', 'monster zero sugar', 'monster energy zero ultra', 'bebida energética monster'];
const ZERO_KCAL_QUERIES = ['coca cola zero', 'água'];
const LEGACY_URL = 'https://world.openfoodfacts.org/cgi/search.pl?search_terms=monster&json=1';

function arg(name: string, def: string): string { const i = process.argv.indexOf(`--${name}`); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def; }
const RUNS = Math.max(1, parseInt(arg('runs', '2'), 10));
const OUT_DIR = arg('out', join('docs', 'nutrition-vision-v3', 'bench'));

interface VariantResult { variant: string; status: number | null; ms: number; raw: OffHit[]; error?: string }
interface QueryResult {
  query: string; variants: string[]; variant_results: { variant: string; status: number | null; ms: number; hits: number }[];
  hits_returned: number; hits_valid: number; hits_dropped_no_kcal: number; hits_dropped_no_name: number; hits_dropped_kcal_range: number;
  zero_kcal_kept: number; best: null | { name: string; brand: string | null; kcal_per_100: number; unit: 'g' | 'ml'; has_barcode: boolean; score: number; code: string | null };
  top3: { name: string; brand: string | null; kcal: number; unit: string; score: number }[]; latency_ms: number;
}

async function fetchVariant(v: string, pageSize = 10): Promise<VariantResult> {
  const t0 = performance.now();
  try {
    const r = await fetch(offSearchUrl(v, pageSize), { signal: AbortSignal.timeout(7000), headers: { 'User-Agent': UA } });
    const ms = Math.round(performance.now() - t0);
    if (!r.ok) return { variant: v, status: r.status, ms, raw: [] };
    const d = await r.json();
    return { variant: v, status: r.status, ms: Math.round(performance.now() - t0), raw: ((d.hits ?? d.products ?? []) as OffHit[]) };
  } catch (e) { return { variant: v, status: null, ms: Math.round(performance.now() - t0), raw: [], error: e instanceof Error ? e.message : String(e) }; }
}

function kcalOf(p: OffHit): number | null {
  const n = p.nutriments ?? {}; const v = n['energy-kcal_100g'] ?? (n['energy_100g'] != null ? Number(n['energy_100g']) / 4.184 : null);
  const x = typeof v === 'string' ? parseFloat(v) : (v as number | null); return typeof x === 'number' && Number.isFinite(x) ? x : null;
}

async function benchQuery(q: string): Promise<QueryResult> {
  const variants = queryVariants(q);
  const t0 = performance.now();
  const vr = await Promise.all(variants.map((v) => fetchVariant(v)));   // mesma estratégia da rota: variantes em paralelo
  const latency_ms = Math.round(performance.now() - t0);
  const raw = vr.flatMap((r) => r.raw);
  const valid: FoodHit[] = []; let noKcal = 0, noName = 0, range = 0, zeroKept = 0;
  for (const p of raw) {
    const f = normalizeOffHit(p, q);
    if (f) { valid.push(f); if (f.calories === 0) zeroKept++; continue; }
    const k = kcalOf(p); const name = (p.product_name_pt || p.product_name || '').trim();
    if (!name) noName++; else if (k == null) noKcal++; else range++;
  }
  const ranked = rankFoods(q, valid, 12); const best = pickBest(q, valid);
  return {
    query: q, variants, variant_results: vr.map((r) => ({ variant: r.variant, status: r.status, ms: r.ms, hits: r.raw.length })),
    hits_returned: raw.length, hits_valid: valid.length, hits_dropped_no_kcal: noKcal, hits_dropped_no_name: noName, hits_dropped_kcal_range: range, zero_kcal_kept: zeroKept,
    best: best ? { name: best.name, brand: best.brand, kcal_per_100: best.calories, unit: best.serving_unit, has_barcode: !!best.external_code, score: +(best.score ?? 0).toFixed(2), code: best.external_code ?? null } : null,
    top3: ranked.slice(0, 3).map((f) => ({ name: f.name, brand: f.brand, kcal: f.calories, unit: f.serving_unit, score: +(f.score ?? 0).toFixed(2) })), latency_ms,
  };
}

function pct(xs: number[], p: number): number { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; }
const esc = (s: unknown) => String(s ?? '—').replace(/\|/g, '\\|');

async function runAll(label: string) {
  const results: QueryResult[] = [];
  for (const q of QUERIES) { results.push(await benchQuery(q)); }   // sequencial: latência por consulta sem concorrência artificial
  const lat = results.map((r) => r.latency_ms);
  return { label, at: new Date().toISOString(), p50_ms: pct(lat, 50), p95_ms: pct(lat, 95), max_ms: Math.max(...lat), found_best: results.filter((r) => r.best).length, total: results.length, results };
}

async function monsterScenario() {
  const raw10 = await fetchVariant('monster', 10); const raw50 = await fetchVariant('monster', 50);
  const dump = (r: VariantResult) => r.raw.map((p) => ({ name: (p.product_name_pt || p.product_name || '').trim() || null, brand: Array.isArray(p.brands) ? p.brands.join(',') : p.brands ?? null, kcal_100: kcalOf(p), quantity: p.quantity ?? null, unit: p.product_quantity_unit ?? null, code: p.code ?? null, kept: !!normalizeOffHit(p, 'monster') }));
  const valid50 = raw50.raw.map((p) => normalizeOffHit(p, 'monster')).filter((f): f is FoodHit => !!f);
  const picks = MONSTER_PICKS.map((q) => {
    // o que a rota faria: variantes da consulta, em paralelo. Reaproveita o pool já baixado quando a variante é "monster".
    const variants = queryVariants(q);
    return (async () => {
      const vr = await Promise.all(variants.map((v) => v === 'monster' ? Promise.resolve(raw10) : fetchVariant(v)));
      const pool = vr.flatMap((r) => r.raw).map((p) => normalizeOffHit(p, q)).filter((f): f is FoodHit => !!f);
      const ranked = rankFoods(q, pool, 20);
      const best = pickBest(q, pool);
      const wantsVariant = /ultra|zero/i.test(q);
      const bestIsOriginal = !!best && !/ultra|zero|sugar|free|sem a[çc][uú]car/i.test(`${best.name} ${best.brand ?? ''}`);
      return { query: q, variants, pool_size: pool.length, best: best ? { name: best.name, brand: best.brand, kcal: best.calories, unit: best.serving_unit, score: best.score } : null, risk_picked_original_for_variant_query: wantsVariant && bestIsOriginal,
        top5: ranked.slice(0, 5).map((f) => ({ name: f.name, brand: f.brand, kcal: f.calories, score: +(f.score ?? 0).toFixed(2) })) };
    })();
  });
  return { raw_monster_page10: dump(raw10), raw_monster_page50_valid_summary: valid50.map((f) => ({ name: f.name, brand: f.brand, kcal: f.calories })), status: { p10: raw10.status, p50: raw50.status }, picks: await Promise.all(picks) };
}

async function zeroKcalScenario() {
  const out = [] as unknown[];
  for (const q of ZERO_KCAL_QUERIES) {
    const vr = await Promise.all(queryVariants(q).map((v) => fetchVariant(v)));
    const raw = vr.flatMap((r) => r.raw);
    const rows = raw.map((p) => { const f = normalizeOffHit(p, q); return { name: (p.product_name_pt || p.product_name || '').trim() || null, brand: Array.isArray(p.brands) ? p.brands[0] : p.brands ?? null, kcal_raw: kcalOf(p), kept: !!f, kcal_out: f?.calories ?? null, unit: f?.serving_unit ?? null }; });
    out.push({ query: q, hits: raw.length, zero_kcal_raw: rows.filter((r) => r.kcal_raw === 0).length, zero_kcal_kept: rows.filter((r) => r.kcal_raw === 0 && r.kept).length, missing_kcal_raw: rows.filter((r) => r.kcal_raw == null).length, missing_kcal_kept: rows.filter((r) => r.kcal_raw == null && r.kept).length, best: pickBest(q, raw.map((p) => normalizeOffHit(p, q)).filter((f): f is FoodHit => !!f)), rows });
  }
  // prova sintética: produto com kcal 0 explícito e produto sem kcal
  const synthetic = { zero: normalizeOffHit({ code: 'x', product_name: 'Refrigerante Zero', nutriments: { 'energy-kcal_100g': 0 } }, 'refrigerante zero'), missing: normalizeOffHit({ code: 'y', product_name: 'Sem Dados', nutriments: {} }, 'sem dados') };
  return { live: out, synthetic: { zero_kept: !!synthetic.zero, zero_kcal_out: synthetic.zero?.calories ?? null, missing_kept: !!synthetic.missing } };
}

async function legacyProbe() {
  const t0 = performance.now();
  try {
    const r = await fetch(LEGACY_URL, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': UA } });
    const body = await r.text(); let parsed: unknown = null; try { parsed = JSON.parse(body); } catch { /* não é JSON */ }
    const j = parsed as { count?: number; products?: unknown[] } | null;
    return { url: LEGACY_URL, status: r.status, ms: Math.round(performance.now() - t0), content_type: r.headers.get('content-type'), is_json: !!parsed, count: j?.count ?? null, products: Array.isArray(j?.products) ? j!.products!.length : null, body_head: body.slice(0, 300).replace(/\s+/g, ' ') };
  } catch (e) { return { url: LEGACY_URL, status: null, ms: Math.round(performance.now() - t0), error: e instanceof Error ? e.message : String(e) }; }
}

function md(all: Awaited<ReturnType<typeof runAll>>[], monster: Awaited<ReturnType<typeof monsterScenario>>, zero: Awaited<ReturnType<typeof zeroKcalScenario>>, legacy: Awaited<ReturnType<typeof legacyProbe>>): string {
  const warm = all[all.length - 1];
  const L: string[] = [];
  L.push('# Baseline da busca de alimentos (Open Food Facts search-a-licious)', '', `Gerado em ${warm.at} por \`scripts/nutrition/bench-food-search.ts\`. Node ${process.version}. ${QUERIES.length} consultas, ${all.length} rodada(s) sequenciais.`, '');
  L.push('## Latência por rodada', '', '| rodada | p50 ms | p95 ms | max ms | consultas com best válido |', '|---|---|---|---|---|');
  for (const r of all) L.push(`| ${r.label} | ${r.p50_ms} | ${r.p95_ms} | ${r.max_ms} | ${r.found_best}/${r.total} |`);
  L.push('', `## Resultado por consulta (rodada ${warm.label})`, '', '| query | variants | hits | válidos (kcal) | best (nome / marca / kcal por 100) | unit | barcode | score | ms |', '|---|---|---|---|---|---|---|---|---|');
  for (const r of warm.results) L.push(`| ${esc(r.query)} | ${esc(r.variants.join(' ; '))} | ${r.hits_returned} | ${r.hits_valid} | ${r.best ? `${esc(r.best.name)} / ${esc(r.best.brand)} / ${r.best.kcal_per_100}` : '— (pickBest=null)'} | ${r.best?.unit ?? '—'} | ${r.best ? (r.best.has_barcode ? 'sim' : 'não') : '—'} | ${r.best?.score ?? '—'} | ${r.latency_ms} |`);
  L.push('', '## Cenário Monster', '', `Status: page_size=10 → ${monster.status.p10}; page_size=50 → ${monster.status.p50}.`, '', '### Candidatos crus para "monster" (page_size=10, como na rota)', '', '| nome | marca | kcal/100 | quantity | unit | código | entra? |', '|---|---|---|---|---|---|---|');
  for (const p of monster.raw_monster_page10) L.push(`| ${esc(p.name)} | ${esc(p.brand)} | ${p.kcal_100 ?? '—'} | ${esc(p.quantity)} | ${esc(p.unit)} | ${esc(p.code)} | ${p.kept ? 'sim' : 'não'} |`);
  L.push('', `### Válidos em page_size=50 (${monster.raw_monster_page50_valid_summary.length})`, '');
  for (const p of monster.raw_monster_page50_valid_summary) L.push(`- ${esc(p.name)} — ${esc(p.brand)} — ${p.kcal} kcal`);
  L.push('', '### pickBest por consulta de variante', '', '| query | variants | pool | best | kcal | score | risco: Original para pedido de variante? | top5 |', '|---|---|---|---|---|---|---|---|');
  for (const p of monster.picks) L.push(`| ${esc(p.query)} | ${esc(p.variants.join(' ; '))} | ${p.pool_size} | ${p.best ? `${esc(p.best.name)} / ${esc(p.best.brand)}` : '— (null)'} | ${p.best?.kcal ?? '—'} | ${p.best ? (p.best.score ?? 0).toFixed(2) : '—'} | ${p.risk_picked_original_for_variant_query ? 'SIM' : 'não'} | ${esc(p.top5.map((t) => `${t.name} (${t.kcal} kcal, ${t.score})`).join(' › '))} |`);
  L.push('', '## Produtos com 0 kcal (legítimos) e sem kcal', '', `Sintético: kcal=0 explícito → ${zero.synthetic.zero_kept ? `mantido (calories=${zero.synthetic.zero_kcal_out})` : 'DESCARTADO'}; sem kcal → ${zero.synthetic.missing_kept ? 'MANTIDO (errado)' : 'descartado (esperado)'}.`, '', '| query | hits | 0 kcal crus | 0 kcal mantidos | sem kcal crus | sem kcal mantidos | best |', '|---|---|---|---|---|---|---|');
  for (const z of zero.live as { query: string; hits: number; zero_kcal_raw: number; zero_kcal_kept: number; missing_kcal_raw: number; missing_kcal_kept: number; best: FoodHit | null }[]) L.push(`| ${esc(z.query)} | ${z.hits} | ${z.zero_kcal_raw} | ${z.zero_kcal_kept} | ${z.missing_kcal_raw} | ${z.missing_kcal_kept} | ${z.best ? `${esc(z.best.name)} / ${esc(z.best.brand)} / ${z.best.calories} kcal` : '— (null)'} |`);
  L.push('', '## Endpoint legado (cgi/search.pl)', '', '```json', JSON.stringify(legacy, null, 2), '```', '');
  return L.join('\n');
}

(async () => {
  const runs = []; for (let i = 1; i <= RUNS; i++) { console.error(`[bench] rodada ${i}/${RUNS}…`); runs.push(await runAll(i === 1 ? 'cold' : `warm${i > 2 ? i : ''}`)); }
  console.error('[bench] cenário monster…'); const monster = await monsterScenario();
  console.error('[bench] cenário 0 kcal…'); const zero = await zeroKcalScenario();
  console.error('[bench] endpoint legado…'); const legacy = await legacyProbe();
  const report = { generated_at: new Date().toISOString(), node: process.version, queries: QUERIES, runs, monster, zero_kcal: zero, legacy_endpoint: legacy };
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, 'food-search-baseline.json'), JSON.stringify(report, null, 2));
  const text = md(runs, monster, zero, legacy); writeFileSync(join(OUT_DIR, 'food-search-baseline.md'), text);
  console.log(text);
  console.log(JSON.stringify({ runs: runs.map((r) => ({ label: r.label, p50_ms: r.p50_ms, p95_ms: r.p95_ms, found_best: `${r.found_best}/${r.total}` })), legacy_status: legacy.status, out: OUT_DIR }));
})().catch((e) => { console.error(e); process.exit(1); });
