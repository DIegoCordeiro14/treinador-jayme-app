// Auditoria de qualidade da base `foods` (Nutrition Vision 3.0 · Onda 2).
// Uso: npx tsx scripts/nutrition/audit-foods-quality.ts --from-json <export.json> [--out <relatorio.md>]
//   ou: NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx scripts/nutrition/audit-foods-quality.ts [--out ...]
// Só LÊ. Não grava nada no banco. O relatório traz agregados e os nomes dos registros marcados (dados do catálogo, não do atleta).
import { readFileSync, writeFileSync } from 'node:fs';
import { assessFoodQuality } from '../../src/lib/nutrition/food-quality';
import type { FoodHit } from '../../src/lib/nutrition/food-search';

type Row = Record<string, unknown>;
const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };

async function load(): Promise<Row[]> {
  const p = arg('--from-json');
  if (p) return JSON.parse(readFileSync(p, 'utf8')) as Row[];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Informe --from-json <arquivo> ou as variáveis NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY');
  const r = await fetch(`${url}/rest/v1/foods?select=id,name,brand,serving_size,serving_unit,calories,protein,carbohydrates,fat,fiber,sodium,sugar,saturated_fat,source&limit=5000`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!r.ok) throw new Error(`foods: HTTP ${r.status}`);
  return (await r.json()) as Row[];
}

function toHit(r: Row): FoodHit {
  const n = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN);
  const src = String(r.source ?? 'edn_base');
  const origin = src === 'taco' ? 'taco' : src === 'open_food_facts' ? 'off' : src === 'ai_estimate' ? 'ai_estimate' : 'edn_base';
  const size = n(r.serving_size) || 100;
  // normaliza para 100 g/ml (os 81 itens "por dose" da edn_base têm serving_size ≠ 100)
  const k = 100 / size;
  const per100 = (v: unknown) => (Number.isFinite(n(v)) ? Math.round(n(v) * k * 10) / 10 : null);
  return {
    id: String(r.id ?? ''), name: String(r.name ?? ''), brand: (r.brand as string) ?? null, serving_size: 100, serving_unit: r.serving_unit === 'ml' ? 'ml' : 'g',
    calories: per100(r.calories) ?? 0, protein: per100(r.protein) ?? 0, carbohydrates: per100(r.carbohydrates) ?? 0, fat: per100(r.fat) ?? 0,
    fiber: per100(r.fiber), sodium: per100(r.sodium), sugar: per100(r.sugar), saturated_fat: per100(r.saturated_fat), source: src, origin,
  };
}

async function main() {
  const rows = await load();
  const hits = rows.map(toHit);
  const results = hits.map((h, i) => ({ h, row: rows[i], q: assessFoodQuality(h) }));
  const bySource = new Map<string, { n: number; high: number; medium: number; low: number; perDose: number }>();
  const flagCount = new Map<string, number>();
  for (const { h, row, q } of results) {
    const s = bySource.get(h.source) ?? { n: 0, high: 0, medium: 0, low: 0, perDose: 0 };
    s.n++; s[q.level]++; if (Number(row.serving_size) !== 100) s.perDose++; bySource.set(h.source, s);
    for (const f of q.flags) flagCount.set(f, (flagCount.get(f) ?? 0) + 1);
  }
  const lines: string[] = [];
  lines.push(`# Auditoria de qualidade da base \`foods\``, '', `Gerado em ${new Date().toISOString()} por \`scripts/nutrition/audit-foods-quality.ts\` (só leitura). ${rows.length} registros.`, '');
  lines.push('## Por fonte', '', '| fonte | registros | high | medium | low | serving_size ≠ 100 |', '|---|---|---|---|---|---|');
  for (const [s, v] of bySource) lines.push(`| ${s} | ${v.n} | ${v.high} | ${v.medium} | ${v.low} | ${v.perDose} |`);
  lines.push('', '## Bandeiras', '', '| flag | registros |', '|---|---|');
  for (const [f, n] of [...flagCount].sort((a, b) => b[1] - a[1])) lines.push(`| ${f} | ${n} |`);
  const flagged = results.filter((r) => r.q.level !== 'high');
  lines.push('', `## Registros marcados (${flagged.length})`, '', '| fonte | nome | unid | kcal/100 | P | C | G | flags |', '|---|---|---|---|---|---|---|---|');
  for (const { h, q } of flagged.sort((a, b) => (a.q.level === 'low' ? 0 : 1) - (b.q.level === 'low' ? 0 : 1)))
    lines.push(`| ${h.source} | ${h.name.replace(/\|/g, '/')} | ${h.serving_unit} | ${h.calories} | ${h.protein} | ${h.carbohydrates} | ${h.fat} | ${q.level}: ${q.flags.join(', ')} |`);
  lines.push('', '## Como ler', '', '- `atwater_mismatch` em fonte oficial (TACO/edn_base) não é erro: álcool, fibra, polióis e arredondamento de tabela não cabem em 4/4/9 — o motor preserva a kcal e mostra a flag.',
    '- `low` só é bloqueante para cache do Open Food Facts; registros próprios marcados `low` devem ser revisados manualmente (e, com a migração 01, receber `quality_flags`).',
    '- `serving_size ≠ 100`: a rota/UI devem exibir "por {serving_size} {unidade}", nunca "por 100".');
  const md = lines.join('\n') + '\n';
  const out = arg('--out');
  if (out) { writeFileSync(out, md); console.log(`relatório: ${out}`); } else console.log(md);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
