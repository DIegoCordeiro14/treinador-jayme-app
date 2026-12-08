import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { normalizeOffHit, OFF_FIELDS, type FoodHit, type OffHit } from '@/lib/nutrition/food-search';
import { withQuality } from '@/lib/nutrition/food-quality';
import { normalizeBarcode, isValidBarcode } from '@/lib/nutrition/barcode';

export const runtime = 'nodejs';
export const maxDuration = 15;

/**
 * GET /api/nutrition/barcode?code=7891234567895 — produto pelo código de barras (doc 08).
 * 1) valida o checksum (EAN-8/13, UPC-A); 2) base própria (external_code quando a migração 01 existir; senão o
 *    `off:<código>` gravado em search_terms); 3) Open Food Facts v2 por código (User-Agent próprio, limite de taxa do OFF);
 * 4) passa pelo crivo de qualidade. Código lido é evidência forte, mas kcal/unidade passam pelas mesmas validações.
 * Nunca grava: a gravação acontece pela rota /foods (RPC) quando o atleta confirma a busca.
 */
export async function GET(req: NextRequest) {
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const code = normalizeBarcode(req.nextUrl.searchParams.get('code') ?? '');
    if (!code) return Response.json({ error: 'Código inválido (use 8, 12, 13 ou 14 dígitos).' }, { status: 400 });
    const checksumOk = isValidBarcode(code);

    // base própria: coluna external_code (migração 01) ou search_terms "off:<code>" (cache antigo)
    let local: FoodHit | null = null;
    try {
      const ext = await supabase.from('foods').select('id, name, brand, serving_size, serving_unit, calories, protein, carbohydrates, fat, fiber, sodium, sugar, saturated_fat, source').eq('external_code', code).limit(1);
      const rows = ext.error ? (await supabase.from('foods').select('id, name, brand, serving_size, serving_unit, calories, protein, carbohydrates, fat, fiber, sodium, sugar, saturated_fat, source').ilike('search_terms', `%off:${code}%`).limit(1)).data : ext.data;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const f = (rows ?? [])[0] as any;
      if (f) local = { ...f, serving_unit: f.serving_unit === 'ml' ? 'ml' : 'g', origin: f.source === 'taco' ? 'taco' : f.source === 'open_food_facts' ? 'off' : 'edn_base', external_code: code };
    } catch { /* segue para o OFF */ }
    if (local) return Response.json({ code, checksumOk, found: true, source: 'base', food: withQuality(local) });

    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${OFF_FIELDS}`, {
      signal: AbortSignal.timeout(7000), headers: { 'User-Agent': 'CoachEDN/1.0 (app de treino; leitura de codigo de barras)' }, cache: 'no-store',
    });
    if (r.status === 404) return Response.json({ code, checksumOk, found: false, reason: 'not_in_off' });
    if (!r.ok) return Response.json({ code, checksumOk, found: false, reason: `off_http_${r.status}` });
    const d = await r.json();
    const p = (d.product ?? null) as OffHit | null;
    if (!p || d.status === 0) return Response.json({ code, checksumOk, found: false, reason: 'not_in_off' });
    const hit = normalizeOffHit({ ...p, code }, p.product_name_pt || p.product_name || '');
    if (!hit) return Response.json({ code, checksumOk, found: true, source: 'off', food: null, reason: 'no_energy', name: p.product_name_pt || p.product_name || null, brand: p.brands ?? null });
    return Response.json({ code, checksumOk, found: true, source: 'off', food: withQuality(hit), quantity: p.quantity ?? null });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Erro ao consultar código' }, { status: 500 });
  }
}
