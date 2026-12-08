// Harness do dataset de avaliacao (doc 21/22). Sem dataset real roda em --dry com a fixture sintetica.
//   npx tsx scripts/nutrition/bench-vision.ts --dry
//   npx tsx scripts/nutrition/bench-vision.ts --dataset <pasta> --base http://localhost:3000 --cookie "<sessao>" --out docs/nutrition-vision-v3/bench
// Mede: precision/recall/F1 de reconhecimento (por nome normalizado + sinonimos), omitidos, incorretos,
// MAE/mediana/viés de peso (g) e kcal por refeicao, latencia, falhas. Nao altera nada no banco.
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { stripAccents } from '../../src/lib/nutrition/food-search';

type TruthItem = { name: string; synonyms?: string[]; edible_weight_g: number; preparation?: string | null; brand?: string | null; variant?: string | null };
type Truth = { meal_id: string; split?: string; items: TruthItem[]; totals_truth?: { kcal: number }; photos: { file: string; view: string }[] };
type Pred = { name: string; grams: number | null; kcal?: number | null; latencyMs: number };

const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => a.startsWith('--') ? [a.slice(2), arr[i + 1]?.startsWith('--') || arr[i + 1] == null ? 'true' : arr[i + 1]] : []).filter((x) => x.length));
const dry = args.dry === 'true';
const out = (args.out as string) ?? 'docs/nutrition-vision-v3/bench';
const norm = (s: string) => stripAccents(s.toLowerCase()).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const same = (a: string, t: TruthItem) => { const na = norm(a); return [t.name, ...(t.synonyms ?? [])].some((s) => { const ns = norm(s); return na === ns || na.includes(ns) || ns.includes(na); }); };

function loadTruths(): Truth[] {
  if (dry) return [JSON.parse(readFileSync('docs/nutrition-vision-v3/fixtures/eval-sample-truth.json', 'utf8'))];
  const root = args.dataset as string; const meals = join(root, 'meals');
  return readdirSync(meals).filter((d) => existsSync(join(meals, d, 'truth.json'))).map((d) => ({ ...JSON.parse(readFileSync(join(meals, d, 'truth.json'), 'utf8')), _dir: join(meals, d) }));
}

async function predict(t: Truth & { _dir?: string }): Promise<Pred[]> {
  const t0 = Date.now();
  if (dry) {
    // simulacao deterministica: acerta 3 de 4, omite a salada, erra peso em +20%/-15%
    return t.items.slice(0, 3).map((it, i) => ({ name: it.name, grams: Math.round(it.edible_weight_g * (i % 2 ? 0.85 : 1.2)), latencyMs: Date.now() - t0 + 4200 }));
  }
  const base = (args.base as string) ?? 'http://localhost:3000';
  const img = readFileSync(join(t._dir!, t.photos.find((p) => p.view === 'top')!.file)).toString('base64');
  const r = await fetch(`${base}/api/nutrition/analyze-meal`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: (args.cookie as string) ?? '' }, body: JSON.stringify({ image: img, mediaType: 'image/jpeg' }) });
  const d = await r.json();
  const ms = Date.now() - t0;
  return ((d.items ?? []) as any[]).map((i) => ({ name: String(i.candidate_name ?? i.normalizedName ?? ''), grams: typeof i.estimated_quantity === 'number' ? i.estimated_quantity : (i.estimatedWeightGrams ?? null), latencyMs: ms }));
}

function pct(a: number[], p: number) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]; }

(async () => {
  const truths = loadTruths();
  let tp = 0, fp = 0, fn = 0; const errG: number[] = [], signedG: number[] = [], lat: number[] = []; const rows: string[] = [];
  for (const t of truths) {
    const preds = await predict(t as any);
    lat.push(preds[0]?.latencyMs ?? 0);
    const matched = new Set<number>();
    for (const p of preds) {
      const idx = t.items.findIndex((it, i) => !matched.has(i) && same(p.name, it));
      if (idx < 0) { fp++; rows.push(`| ${t.meal_id} | ${p.name} | — | incorreto | — |`); continue; }
      matched.add(idx); tp++;
      const it = t.items[idx];
      if (p.grams != null) { errG.push(Math.abs(p.grams - it.edible_weight_g)); signedG.push(p.grams - it.edible_weight_g); }
      rows.push(`| ${t.meal_id} | ${p.name} | ${it.name} | ok | ${p.grams ?? '—'} vs ${it.edible_weight_g} g |`);
    }
    t.items.forEach((it, i) => { if (!matched.has(i)) { fn++; rows.push(`| ${t.meal_id} | — | ${it.name} | omitido | — |`); } });
  }
  const precision = tp / Math.max(1, tp + fp), recall = tp / Math.max(1, tp + fn), f1 = precision + recall ? 2 * precision * recall / (precision + recall) : 0;
  const mae = errG.length ? errG.reduce((a, b) => a + b, 0) / errG.length : null;
  const bias = signedG.length ? signedG.reduce((a, b) => a + b, 0) / signedG.length : null;
  const summary = { mode: dry ? 'dry (fixture sintetica — NAO e resultado real)' : 'dataset', meals: truths.length, tp, fp, fn, precision: +precision.toFixed(3), recall: +recall.toFixed(3), f1: +f1.toFixed(3), mae_g: mae, median_abs_err_g: pct(errG, 0.5), bias_g: bias, latency_p50_ms: pct(lat, 0.5), latency_p95_ms: pct(lat, 0.95), generatedAt: new Date().toISOString() };
  mkdirSync(out, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  writeFileSync(join(out, `vision-${dry ? 'dry' : 'run'}-${stamp}.json`), JSON.stringify({ summary, rows }, null, 2));
  writeFileSync(join(out, `vision-${dry ? 'dry' : 'run'}-${stamp}.md`), `# Bench Vision — ${summary.mode}\n\n\`\`\`json\n${JSON.stringify(summary, null, 2)}\n\`\`\`\n\n| refeicao | previsto | verdade | status | peso |\n|---|---|---|---|---|\n${rows.join('\n')}\n`);
  console.log(JSON.stringify(summary, null, 2));
})();
