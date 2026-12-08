'use client';

// Minhas receitas (NV3 · doc 10 método "recipe" / doc 13 C5): ingredientes pesados + peso final cozido → composição por
// 100 g com rendimento real. A receita vira um alimento "seu" na busca do registro. Tabela `user_recipes` (migração 03).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChefHat, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { schemaHas } from '@/lib/supabase/schema-probe';
import { calculateMeal } from '@/lib/edn/nutrition-calculation-engine';
import type { FoodHit } from '@/lib/nutrition/food-search';

export interface RecipeIngredient { food_id: string | null; name: string; source: string; quantity: number; unit: 'g' | 'ml'; grams: number; calories: number; protein: number; carbohydrates: number; fat: number; fiber: number | null; serving_size: number; serving_unit: string }
export interface Recipe { id: string; name: string; method: string | null; raw_weight_g: number | null; cooked_weight_g: number | null; servings: number | null; per_100g: { calories: number; protein: number; carbohydrates: number; fat: number; fiber: number | null } | null; ingredients: RecipeIngredient[] }

/** Composição por 100 g do prato final (rendimento real = peso cozido informado; sem ele, soma dos ingredientes). */
export function recipePer100g(ings: RecipeIngredient[], cookedWeightG: number | null) {
  const calc = calculateMeal(ings.map((i) => ({ food: { name: i.name, serving_size: i.serving_size || 100, serving_unit: i.serving_unit || 'g', calories: i.calories, protein: i.protein, carbohydrates: i.carbohydrates, fat: i.fat, fiber: i.fiber }, quantity: i.quantity, unit: i.unit })));
  const raw = ings.reduce((a, i) => a + (i.grams || i.quantity), 0);
  const finalW = cookedWeightG && cookedWeightG > 0 ? cookedWeightG : raw;
  if (!finalW) return { per100: null, rawWeight: raw, finalWeight: finalW, totals: calc.totals };
  const k = 100 / finalW;
  const r1 = (v: number) => Math.round(v * k * 10) / 10;
  return { per100: { calories: Math.round(calc.totals.calories_kcal * k), protein: r1(calc.totals.protein_g), carbohydrates: r1(calc.totals.carbs_g), fat: r1(calc.totals.fat_g), fiber: r1(calc.totals.fiber_g) }, rawWeight: raw, finalWeight: finalW, totals: calc.totals };
}

/** Receita como alimento da busca (origin 'recipe'). */
export function recipeAsFood(r: Recipe): FoodHit | null {
  if (!r.per_100g) return null;
  return { id: null, name: r.name, brand: 'minha receita', serving_size: 100, serving_unit: 'g', calories: r.per_100g.calories, protein: r.per_100g.protein, carbohydrates: r.per_100g.carbohydrates, fat: r.per_100g.fat, fiber: r.per_100g.fiber, source: 'recipe', origin: 'edn_base', score: 1.3 };
}

export function MyRecipes() {
  const supabase = useMemo(() => createClient(), []);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [list, setList] = useState<Recipe[]>([]);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [cooked, setCooked] = useState('');
  const [servings, setServings] = useState('');
  const [ings, setIngs] = useState<RecipeIngredient[]>([]);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<FoodHit[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const ok = await schemaHas(supabase, 'user_recipes', ['id', 'name', 'ingredients']);
    setAvailable(ok); if (!ok) return;
    const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
    const { data } = await supabase.from('user_recipes').select('id, name, method, raw_weight_g, cooked_weight_g, servings, per_100g, ingredients').eq('user_id', user.id).order('updated_at', { ascending: false });
    setList((data ?? []) as Recipe[]);
  }, [supabase]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(async () => { try { const r = await fetch(`/api/nutrition/foods?q=${encodeURIComponent(q)}`); const d = await r.json(); setResults((d.foods ?? []) as FoodHit[]); } catch { /* */ } }, 300);
    return () => clearTimeout(t);
  }, [q]);

  function addIng(f: FoodHit) {
    setIngs((x) => [...x, { food_id: f.id, name: f.name, source: f.source, quantity: 100, unit: f.serving_unit, grams: 100, calories: f.calories, protein: f.protein, carbohydrates: f.carbohydrates, fat: f.fat, fiber: f.fiber, serving_size: f.serving_size, serving_unit: f.serving_unit }]);
    setQ(''); setResults([]);
  }
  const summary = recipePer100g(ings, parseFloat(cooked.replace(',', '.')) || null);

  async function save() {
    if (!name.trim() || !ings.length) { toast.error('Dê um nome e pelo menos um ingrediente.'); return; }
    const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
    setBusy(true);
    const cookedW = parseFloat(cooked.replace(',', '.')) || null;
    const { error } = await supabase.from('user_recipes').insert({ user_id: user.id, name: name.trim().slice(0, 80), method: null, raw_weight_g: summary.rawWeight, cooked_weight_g: cookedW, servings: parseInt(servings) || null, per_100g: summary.per100, ingredients: ings, updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) { toast.error('Não foi possível salvar a receita'); return; }
    toast.success('Receita salva — aparece na busca do registro como "minha receita".');
    setEditing(false); setName(''); setCooked(''); setServings(''); setIngs([]); await load();
  }
  async function remove(id: string) { await supabase.from('user_recipes').delete().eq('id', id); await load(); }

  return (
    <section aria-label="Minhas receitas" className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-zinc-100 flex items-center gap-2"><ChefHat className="h-4 w-4 text-zinc-400" aria-hidden="true" /> Minhas receitas</h2>
        {available && !editing && <button type="button" onClick={() => setEditing(true)} className="text-xs font-semibold text-edn-primary min-h-[32px] px-2 flex items-center gap-1"><Plus className="h-3.5 w-3.5" /> nova</button>}
      </div>
      <p className="text-xs text-zinc-400">Pese os ingredientes e o prato pronto: a composição por 100 g sai com o rendimento real (a água que entra ou sai no preparo). Depois é só registrar &ldquo;2 colheres da minha receita&rdquo;.</p>
      {available === false && <p className="text-xs text-amber-300">Disponível depois que a migração 03 (utensílios, receitas e correções) for aplicada no banco.</p>}
      {list.length > 0 && (
        <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
          {list.map((r) => (
            <li key={r.id} className="flex items-center gap-2 px-3 py-2 min-h-[44px]">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-zinc-100 truncate">{r.name}</p>
                <p className="text-xs text-zinc-500">{r.per_100g ? `${r.per_100g.calories} kcal · ${r.per_100g.protein} g prot por 100 g` : 'sem composição'}{r.cooked_weight_g ? ` · rende ${r.cooked_weight_g} g` : ''}</p>
              </div>
              <button type="button" onClick={() => remove(r.id)} aria-label={`Excluir receita ${r.name}`} className="p-2 text-zinc-500 hover:text-edn-danger"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <div className="space-y-2 rounded-xl border border-zinc-700 p-3">
          <div className="flex items-center justify-between"><p className="text-xs font-bold text-zinc-300">Nova receita</p><button type="button" onClick={() => setEditing(false)} aria-label="Cancelar" className="p-1 text-zinc-400"><X className="h-4 w-4" /></button></div>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome (ex.: frango com batata da semana)" aria-label="Nome da receita" className="w-full bg-zinc-800 rounded-lg p-2 text-sm text-zinc-100" />
          <div className="relative">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Adicionar ingrediente (busca na base)…" aria-label="Buscar ingrediente" className="w-full bg-zinc-800 rounded-lg p-2 text-sm text-zinc-100" />
            {results.length > 0 && <div className="absolute z-10 mt-1 w-full bg-zinc-800 border border-zinc-700 rounded-lg max-h-40 overflow-y-auto">{results.map((f, i) => <button key={i} type="button" onClick={() => addIng(f)} className="w-full text-left px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-700">{f.name}{f.brand ? ` · ${f.brand}` : ''} <span className="text-[10px] text-zinc-500">{f.calories} kcal/{f.serving_size}{f.serving_unit}</span></button>)}</div>}
          </div>
          {ings.map((ing, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <p className="flex-1 truncate text-zinc-100">{ing.name}</p>
              <input type="number" inputMode="decimal" value={ing.quantity} aria-label={`Quantidade de ${ing.name}`} onChange={(e) => setIngs((x) => x.map((y, j) => j === i ? { ...y, quantity: Number(e.target.value), grams: Number(e.target.value) } : y))} className="w-20 bg-zinc-800 rounded p-1 text-xs text-zinc-100" />
              <span className="text-xs text-zinc-500">{ing.unit}</span>
              <button type="button" onClick={() => setIngs((x) => x.filter((_, j) => j !== i))} aria-label={`Remover ${ing.name}`} className="p-1 text-zinc-500"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <input value={cooked} onChange={(e) => setCooked(e.target.value)} inputMode="decimal" placeholder="Peso final pronto (g)" aria-label="Peso final do prato pronto em gramas" className="bg-zinc-800 rounded-lg p-2 text-sm text-zinc-100" />
            <input value={servings} onChange={(e) => setServings(e.target.value)} inputMode="numeric" placeholder="Porções (opcional)" aria-label="Número de porções" className="bg-zinc-800 rounded-lg p-2 text-sm text-zinc-100" />
          </div>
          {ings.length > 0 && (
            <p className="text-xs text-zinc-300">Ingredientes: {summary.rawWeight} g · prato pronto: {summary.finalWeight} g{summary.per100 ? ` · por 100 g: ${summary.per100.calories} kcal, ${summary.per100.protein} g prot, ${summary.per100.carbohydrates} g carbo, ${summary.per100.fat} g gord` : ''}{!cooked && ' · sem o peso final, uso a soma dos ingredientes'}</p>
          )}
          <button type="button" disabled={busy} onClick={save} className="w-full min-h-[44px] rounded-lg bg-edn-primary text-sm font-bold text-edn-on-primary disabled:opacity-50">Salvar receita</button>
        </div>
      )}
    </section>
  );
}
