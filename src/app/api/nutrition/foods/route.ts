import { NextRequest } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@/lib/supabase/server';
import { nutritionErrorPayload } from '@/lib/edn/nutrition-error-handler';
import { normalizeOffHit, offSearchUrl, queryVariants, rankFoods, toFoodsRow, isLiquid, type FoodHit, type OffHit, originFromSource } from '@/lib/nutrition/food-search';
import { withQuality, isCacheable } from '@/lib/nutrition/food-quality';

export const runtime = 'nodejs';
export const maxDuration = 20;

/**
 * GET /api/nutrition/foods?q=...&online=1&estimate=1
 * 1) base própria (edn_base + TACO + cache do Open Food Facts) e Open Food Facts em paralelo;
 * 2) o que veio de fora passa pelo crivo de qualidade (food-quality.ts); só 'high'/'medium' com código de barras é gravado
 *    na base (RPC cache_off_food quando existir; senão insert direto) para a próxima busca ser local;
 * 3) só com `estimate=1` e nada encontrado: estimativa por IA, rotulada como estimativa (origin ai_estimate), nunca gravada.
 * Tudo por 100 g/ml. Nada é inventado: produto sem kcal fica de fora.
 */
export async function GET(req: NextRequest) { try {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  // remove caracteres que alteram a sintaxe do filtro .or() do PostgREST (vírgula, parênteses, curingas)
  const q = (req.nextUrl.searchParams.get('q') ?? '').replace(/[,()%*\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  const forceOnline = req.nextUrl.searchParams.get('online') === '1';
  const allowEstimate = req.nextUrl.searchParams.get('estimate') === '1';
  if (q.length < 2) return Response.json({ foods: [] });

  const variants = queryVariants(q);
  const orFilter = variants.map((v) => `name.ilike.%${v}%,search_terms.ilike.%${v}%`).join(',');

  const [baseRes, prefsRes, offHits] = await Promise.all([
    supabase.from('foods').select('id, name, brand, serving_size, serving_unit, calories, protein, carbohydrates, fat, fiber, sodium, sugar, saturated_fat, source').or(orFilter).limit(20),
    supabase.from('user_food_preferences').select('food_name, usual_quantity, usual_unit, usual_preparation').eq('user_id', user.id).ilike('food_name', `%${q}%`).limit(5),
    searchOpenFoodFacts(variants, q),
  ]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const base: FoodHit[] = ((baseRes.data ?? []) as any[]).map((f) => ({ ...f, serving_unit: f.serving_unit === 'ml' ? 'ml' : 'g', origin: originFromSource(f.source) }));
  const known = new Set(base.map((f) => `${f.name.toLowerCase()}|${(f.brand ?? '').toLowerCase()}`));
  // cache do OFF já gravado conta como base; o que ainda não existe entra como 'off' e é gravado agora
  // qualidade ANTES de ranquear/gravar: 'low' continua visível (com aviso) mas nunca entra na base
  const fresh = offHits.filter((f) => !known.has(`${f.name.toLowerCase()}|${(f.brand ?? '').toLowerCase()}`)).map(withQuality);
  const useOnline = forceOnline || base.length < 4;
  const foods = rankFoods(q, useOnline ? [...base, ...fresh] : base, 12);
  if (useOnline && fresh.length) void cacheInBase(supabase, fresh.filter(isCacheable).slice(0, 6), q);

  let estimate: FoodHit | null = null;
  if (allowEstimate && foods.length === 0) estimate = await aiEstimate(q);

  return Response.json({ foods: estimate ? [estimate] : foods, preferences: prefsRes.data ?? [], online: { attempted: useOnline, found: fresh.length } });
  } catch (err) {
    return Response.json(nutritionErrorPayload('NUTRITION_CONTEXT_UNAVAILABLE', err instanceof Error ? err.message : 'Erro interno', { foods: [], preferences: [] }), { status: 200 });
  }
}

/** Open Food Facts (search-a-licious): tenta as variantes em paralelo, junta, normaliza. Falha de rede → lista vazia. */
async function searchOpenFoodFacts(variants: string[], query: string): Promise<FoodHit[]> {
  const out: FoodHit[] = [];
  await Promise.all(variants.map(async (v) => {
    try {
      const r = await fetch(offSearchUrl(v, 10), { signal: AbortSignal.timeout(7000), headers: { 'User-Agent': 'CoachEDN/1.0 (app de treino; busca de alimentos)' }, cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      for (const p of ((d.hits ?? d.products ?? []) as OffHit[])) { const f = normalizeOffHit(p, query); if (f) out.push(f); }
    } catch { /* offline/timeout: segue só com a base */ }
  }));
  return out;
}

/**
 * Grava na base o que veio de fora. Caminho preferido: RPC `cache_off_food` (SECURITY DEFINER, valida, dedup por código,
 * limite diário — docs/nutrition-vision-v3/sql/PROPOSAL_nv3_01_foods_quality.sql). Se a RPC ainda não existe, cai no insert
 * direto (policy de docs/nutrition/migrations/PROPOSAL_foods_online.sql). Nunca lança.
 */
let rpcAvailable: boolean | null = null; // memoizado por instância: evita bater numa função inexistente a cada busca
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function cacheInBase(supabase: any, foods: FoodHit[], query: string): Promise<void> {
  for (const f of foods) {
    try {
      if (rpcAvailable !== false) {
        const { error } = await supabase.rpc('cache_off_food', {
          p_code: f.external_code, p_name: f.name.slice(0, 120), p_brand: f.brand, p_unit: f.serving_unit,
          p_kcal: f.calories, p_protein: f.protein, p_carbs: f.carbohydrates, p_fat: f.fat, p_fiber: f.fiber,
          p_sodium: f.sodium ?? null, p_sugar: f.sugar ?? null, p_sat_fat: f.saturated_fat ?? null, p_country: null, p_query: query.toLowerCase(),
        });
        if (!error) { rpcAvailable = true; continue; }
        // 42883 = função não existe; PGRST202 = RPC não encontrada no schema cache → usa o caminho antigo
        if (error.code === '42883' || error.code === 'PGRST202' || /function .*cache_off_food/i.test(error.message ?? '')) rpcAvailable = false;
        else continue; // recusado pela validação/limite da RPC: não insere por fora
      }
      const { data: dup } = await supabase.from('foods').select('id').ilike('name', f.name).eq('source', 'open_food_facts').limit(1);
      if (dup?.length) continue;
      await supabase.from('foods').insert(toFoodsRow(f, query));
    } catch { /* sem policy/offline: só não cresce a base */ }
  }
}

/** Último recurso: estimativa típica por 100 g/ml, rotulada como estimativa. Sem chave: null. */
async function aiEstimate(q: string): Promise<FoodHit | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  try {
    const client = new Anthropic({ apiKey });
    const r = await client.messages.create({
      model: 'claude-haiku-4-5-20251001', max_tokens: 200,
      messages: [{ role: 'user', content: `Valores nutricionais TÍPICOS por 100 g (ou 100 ml se for bebida) de: "${q}". Use tabelas de referência (TACO/USDA) ou o rótulo típico do produto. Se não souber ou o nome não for um alimento, responda {"unknown":true}. Responda APENAS JSON: {"name":"nome em pt-BR","liquid":false,"kcal":0,"protein_g":0,"carbs_g":0,"fat_g":0,"fiber_g":null}` }],
    });
    const raw = r.content[0].type === 'text' ? r.content[0].text : '';
    const m = raw.match(/\{[\s\S]*\}/); if (!m) return null;
    const j = JSON.parse(m[0]);
    if (j.unknown || typeof j.kcal !== 'number' || j.kcal < 0 || j.kcal > 950) return null;
    const liquid = j.liquid === true || isLiquid({ name: String(j.name ?? q) }, q);
    return { id: null, name: String(j.name ?? q), brand: null, serving_size: 100, serving_unit: liquid ? 'ml' : 'g', calories: Math.round(j.kcal), protein: Number(j.protein_g) || 0, carbohydrates: Number(j.carbs_g) || 0, fat: Number(j.fat_g) || 0, fiber: typeof j.fiber_g === 'number' ? j.fiber_g : null, source: 'ai_estimate', origin: 'ai_estimate' };
  } catch { return null; }
}
