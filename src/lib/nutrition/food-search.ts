// Busca de alimentos: normalização dos resultados do Open Food Facts (search-a-licious), variantes de consulta,
// detecção de líquido e ranking. Puro (sem rede) — testado em scripts/test-food-search.ts.
// Regra: nada é inventado. Produto sem kcal por 100 g/ml não entra; estimativa só com origem 'ai_estimate' e rótulo visível.

export type FoodOrigin = 'edn_base' | 'taco' | 'tbca' | 'off' | 'ai_estimate';

/** Coluna `foods.source` → origem exibida/ranqueada. TBCA (USP/FoRC) entra como fonte verificada, com citação própria. */
export function originFromSource(source: string | null | undefined): FoodOrigin {
  if (source === 'taco' || source === 'tbca') return source;
  if (source === 'open_food_facts' || source === 'off') return 'off';
  if (source === 'ai_estimate') return 'ai_estimate';
  return 'edn_base';
}

export interface FoodHit {
  id: string | null;
  name: string;
  brand: string | null;
  serving_size: number;      // sempre 100
  serving_unit: 'g' | 'ml';
  calories: number;
  protein: number;
  carbohydrates: number;
  fat: number;
  fiber: number | null;
  sodium?: number | null;
  sugar?: number | null;
  saturated_fat?: number | null;
  source: string;
  origin: FoodOrigin;
  /** referência externa (código de barras no OFF) — vai para search_terms ao gravar na base */
  external_code?: string | null;
  /** 0..1: quanto o nome casa com a consulta (só para ordenar) */
  score?: number;
  /** qualidade da fonte (food-quality.ts): nível + bandeiras; 'low' nunca é gravado na base */
  quality?: { level: 'high' | 'medium' | 'low'; flags: string[] };
  /** densidade g/ml quando a base informa (coluna opcional) */
  density_g_ml?: number | null;
}

/** Endpoint novo do Open Food Facts (o antigo cgi/search.pl responde 503 desde 2025). */
export const OFF_SEARCH_URL = 'https://search.openfoodfacts.org/search';
export const OFF_FIELDS = 'code,product_name,product_name_pt,brands,nutriments,quantity,product_quantity_unit,countries_tags,categories_tags';

const GENERIC_WORDS = new Set(['bebida', 'bebidas', 'energetico', 'energetica', 'energeticos', 'refrigerante', 'refri', 'suco', 'sucos', 'lata', 'latinha', 'garrafa', 'copo', 'unidade', 'un', 'de', 'da', 'do', 'das', 'dos', 'com', 'sem', 'e', 'um', 'uma', 'o', 'a', 'sabor', 'original', 'tradicional', 'barra', 'barrinha', 'pacote', 'pote', 'porcao', 'porção', 'ml', 'g', 'kg', 'l']);
// testadas sobre texto SEM acento e em minúsculas (stripAccents) — "Água" com maiúscula acentuada não casava com \b
const LIQUID_WORDS = /\b(bebida|energetic\w*|refrigerante|suco|agua|leite|iogurte liquido|cerveja|vinho|cha|cafe|isotonico|gatorade|powerade|monster|red bull|coca|guarana|pepsi|fanta|sprite|kombucha|shake|smoothie|vitamina de|whey pronto|drink|cola)\b/;
// palavras que denunciam alimento SÓLIDO no nome do candidato (conflito de categoria com pedido de bebida)
const SOLID_WORDS = /\b(cookie|cookies|biscoito|bolacha|barra|barrinha|chocolate|cereal|bolo|pao|chips|snack|salgadinho|bala|goma|pizza|hamburguer|sanduiche|wafer|granola|torta|sorvete|doce|pastel|coxinha)\b/;
// variantes que mudam o produto: pedido com a variante nunca é satisfeito pelo produto sem ela (M2)
const VARIANT_TOKENS = new Set(['zero', 'ultra', 'light', 'diet', 'integral', 'desnatado', 'semidesnatado', 'sem lactose', 'cru', 'crua', 'cozido', 'cozida', 'frito', 'frita', 'assado', 'assada', 'grelhado', 'grelhada', 'defumado', 'magro', 'gordo']);

export function stripAccents(s: string): string { return s.normalize('NFD').replace(/[̀-ͯ]/g, ''); }
export function tokens(s: string): string[] { return stripAccents(s.toLowerCase()).replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean); }

/**
 * Variantes de consulta para a busca online, da mais específica à mais aberta:
 * "bebida energética monster" → ["bebida energética monster", "monster"]. Sem palavras específicas sobrando, só a original.
 */
export function queryVariants(q: string): string[] {
  const base = q.trim().replace(/\s+/g, ' ');
  if (!base) return [];
  const specific = tokens(base).filter((t) => !GENERIC_WORDS.has(t) && t.length > 1);
  const out = [base];
  const joined = specific.join(' ');
  if (joined && stripAccents(joined) !== stripAccents(base.toLowerCase())) out.push(joined);
  return out;
}

/** Líquido quando o OFF diz ml, a quantidade é em ml/l, a categoria é bebida ou o nome/consulta soa a bebida. */
export function isLiquid(p: { product_quantity_unit?: string | null; quantity?: string | null; categories_tags?: string[] | null; name?: string | null }, query = ''): boolean {
  if ((p.product_quantity_unit ?? '').toLowerCase() === 'ml') return true;
  if (/\b\d+([.,]\d+)?\s*(ml|l|cl|fl\.?\s*oz)\b/i.test(p.quantity ?? '')) return true;
  if ((p.categories_tags ?? []).some((c) => /beverage|drink|juice|water|soda|milk|beer|wine|energy/i.test(c))) return true;
  return LIQUID_WORDS.test(stripAccents((p.name ?? '').toLowerCase())) || LIQUID_WORDS.test(stripAccents(query.toLowerCase()));
}

/** Pedido "soa a bebida" mas o candidato é claramente sólido (biscoito, barra…) — conflito de categoria (M1). */
export function categoryConflict(query: string, name: string): boolean {
  const q = stripAccents(query.toLowerCase()), n = stripAccents(name.toLowerCase());
  return LIQUID_WORDS.test(q) && !LIQUID_WORDS.test(n.replace(/\bmonster\b/g, '')) && SOLID_WORDS.test(n);
}

/** Variantes presentes só de um lado (pedido × candidato). */
export function variantConflict(query: string, name: string): { missingInName: string[]; extraInName: string[] } {
  const qt = new Set(tokens(query)), nt = new Set(tokens(name));
  const missingInName = [...qt].filter((t) => VARIANT_TOKENS.has(t) && !nt.has(t));
  const extraInName = [...nt].filter((t) => VARIANT_TOKENS.has(t) && !qt.has(t));
  return { missingInName, extraInName };
}

export interface OffHit {
  code?: string; product_name?: string | null; product_name_pt?: string | null; brands?: string[] | string | null;
  nutriments?: Record<string, number | string | null> | null; quantity?: string | null; product_quantity_unit?: string | null;
  countries_tags?: string[] | null; categories_tags?: string[] | null;
}

function num(v: unknown): number | null { const n = typeof v === 'string' ? parseFloat(v) : (v as number); return typeof n === 'number' && Number.isFinite(n) ? n : null; }
function round1(v: number | null): number | null { return v == null ? null : Math.round(v * 10) / 10; }
function cleanBrand(b: OffHit['brands']): string | null {
  const first = Array.isArray(b) ? b[0] : typeof b === 'string' ? b.split(',')[0] : null;
  if (!first) return null;
  const s = first.replace(/^[a-z]{2}:/, '').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : null;
}

/** Normaliza um produto do OFF para o formato da base (por 100 g/ml). null quando não há kcal (nada inventado). */
export function normalizeOffHit(p: OffHit, query = ''): FoodHit | null {
  const n = p.nutriments ?? {};
  const kcal = num(n['energy-kcal_100g']) ?? (num(n['energy_100g']) != null ? (num(n['energy_100g']) as number) / 4.184 : null);
  const name = (p.product_name_pt || p.product_name || '').trim();
  if (!name || kcal == null || kcal < 0 || kcal > 950) return null;
  const brand = cleanBrand(p.brands);
  const liquid = isLiquid({ ...p, name: `${name} ${brand ?? ''}` }, query);
  return {
    id: null, name, brand, serving_size: 100, serving_unit: liquid ? 'ml' : 'g',
    calories: Math.round(kcal), protein: round1(num(n.proteins_100g)) ?? 0, carbohydrates: round1(num(n.carbohydrates_100g)) ?? 0,
    fat: round1(num(n.fat_100g)) ?? 0, fiber: round1(num(n.fiber_100g)), sodium: round1(num(n.sodium_100g) != null ? (num(n.sodium_100g) as number) * 1000 : null),
    sugar: round1(num(n.sugars_100g)), saturated_fat: round1(num(n['saturated-fat_100g'])),
    source: 'open_food_facts', origin: 'off', external_code: p.code ?? null,
  };
}

/** Quanto o nome (+ marca) casa com a consulta: fração dos termos da consulta presentes, bônus por igualdade. */
export function matchScore(query: string, name: string, brand?: string | null): number {
  const qt = tokens(query).filter((t) => !GENERIC_WORDS.has(t) || tokens(query).length <= 2);
  if (!qt.length) return 0;
  const nameToks = tokens(name);
  const hay = tokens(`${name} ${brand ?? ''}`);
  const match = (t: string, h: string) => h === t || (t.length >= 4 && h.startsWith(t));
  const hit = qt.filter((t) => hay.some((h) => match(t, h))).length;
  const hitInName = qt.filter((t) => nameToks.some((h) => match(t, h))).length;
  let s = hit / qt.length;
  if (stripAccents(name.toLowerCase()) === stripAccents(query.toLowerCase())) s += 0.3;
  if (hay.length > qt.length + 6) s -= 0.1; // nomes gigantes (listas de ingredientes) descem
  // M2: pedido com variante (zero/ultra/cozido…) que o candidato não tem → cai abaixo do limiar
  const vc = variantConflict(query, name);
  if (vc.missingInName.length) s -= 0.45;
  if (vc.extraInName.length) s -= 0.2 * vc.extraInName.length; // candidato com variante que ninguém pediu desce, mas pode ficar
  // M1: bebida pedida, sólido oferecido
  if (categoryConflict(query, name)) s -= 0.5;
  // só a MARCA casou (nome do produto não): nunca cruza o limiar de aceitação sozinha
  if (hit > 0 && hitInName === 0) s = Math.min(s, 0.45);
  return Math.max(0, Math.min(1.3, s));
}

/**
 * Ordena e deduplica: base própria primeiro (edn_base > taco), depois online; dentro de cada origem, por casamento com a
 * consulta; produtos do OFF com mesmo nome+marca aparecem uma vez (fica o mais completo).
 */
export function rankFoods(query: string, foods: FoodHit[], limit = 12): FoodHit[] {
  // bases verificadas (própria, TACO, TBCA) antes do online; TACO e TBCA empatam e decidem pelo casamento com a consulta
  const rank: Record<FoodOrigin, number> = { edn_base: 0, taco: 1, tbca: 1, off: 2, ai_estimate: 3 };
  const seen = new Set<string>();
  const scored = foods.map((f) => ({ ...f, score: matchScore(query, f.name, f.brand) }));
  // quem casa com a consulta (≥ 0.5) vem antes de quem não casa; dentro do grupo, base própria antes do online
  const bucket = (f: FoodHit) => ((f.score ?? 0) >= 0.5 ? 0 : 1);
  scored.sort((a, b) => (bucket(a) - bucket(b)) || (rank[a.origin] - rank[b.origin]) || ((b.score ?? 0) - (a.score ?? 0)) || (completeness(b) - completeness(a)));
  const out: FoodHit[] = [];
  for (const f of scored) {
    const key = `${f.origin === 'off' ? 'off' : 'base'}|${stripAccents(f.name.toLowerCase())}|${stripAccents((f.brand ?? '').toLowerCase())}`;
    if (seen.has(key)) continue;
    seen.add(key); out.push(f);
    if (out.length >= limit) break;
  }
  return out;
}
function completeness(f: FoodHit): number { return (f.protein ? 1 : 0) + (f.carbohydrates ? 1 : 0) + (f.fat ? 1 : 0) + (f.fiber != null ? 1 : 0) + (f.brand ? 1 : 0); }

export const MATCH_THRESHOLD = 0.5;

export interface PickResult {
  best: FoodHit | null;
  /** dois candidatos fortes, nomes diferentes e energia que muda o resultado: a tela deve perguntar */
  ambiguous: boolean;
  candidates: FoodHit[];
}

/** Melhor candidato para resolver um item identificado pela IA: exige casamento mínimo; senão null (a tela pede escolha). */
export function pickBest(query: string, foods: FoodHit[]): FoodHit | null {
  return pickBestDetailed(query, foods).best;
}

/** Igual a pickBest, mas expõe ambiguidade: top-2 com pontuação próxima (< 0,1), nomes distintos e kcal/100 que diverge > 15%. */
export function pickBestDetailed(query: string, foods: FoodHit[]): PickResult {
  const ranked = rankFoods(query, foods, 20);
  const strong = ranked.filter((f) => (f.score ?? 0) >= MATCH_THRESHOLD);
  const best = strong[0] ?? null;
  let ambiguous = false;
  if (best && strong[1]) {
    const b = strong[1];
    const sameName = stripAccents(best.name.toLowerCase()) === stripAccents(b.name.toLowerCase());
    const close = Math.abs((best.score ?? 0) - (b.score ?? 0)) < 0.1 && best.origin === b.origin;
    const kcalGap = Math.abs(best.calories - b.calories) / Math.max(best.calories, b.calories, 1);
    ambiguous = !sameName && close && kcalGap > 0.15;
  }
  return { best, ambiguous, candidates: strong.slice(0, 6) };
}

/** Monta a URL do search-a-licious para uma variante. */
export function offSearchUrl(q: string, pageSize = 10): string {
  const u = new URL(OFF_SEARCH_URL);
  u.searchParams.set('q', q); u.searchParams.set('langs', 'pt,en'); u.searchParams.set('page_size', String(pageSize)); u.searchParams.set('fields', OFF_FIELDS);
  return u.toString();
}

/** Linha para gravar na base própria (cache do OFF) — search_terms guarda consulta, marca e código de barras. */
export function toFoodsRow(f: FoodHit, query: string): Record<string, unknown> {
  return {
    name: f.name.slice(0, 120), brand: f.brand, serving_size: 100, serving_unit: f.serving_unit,
    calories: f.calories, protein: f.protein, carbohydrates: f.carbohydrates, fat: f.fat, fiber: f.fiber,
    sodium: f.sodium ?? null, sugar: f.sugar ?? null, saturated_fat: f.saturated_fat ?? null,
    source: 'open_food_facts', search_terms: [query.toLowerCase(), f.brand?.toLowerCase(), f.external_code ? `off:${f.external_code}` : null].filter(Boolean).join(' | ').slice(0, 200),
  };
}
