'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import { Camera, Mic, Plus, Search, Loader2, X, Trash2, CheckCircle2, UtensilsCrossed, Barcode } from 'lucide-react';
import { calculateMeal, compareToTargets, type MealItemInput } from '@/lib/edn/nutrition-calculation-engine';
import { newId, insertOrQueue } from '@/lib/offline-queue';
import { localDateISO } from '@/lib/ui/local-date';
import { getJSON } from '@/lib/ui/fetch-cache';
import { pickBestDetailed, type FoodHit } from '@/lib/nutrition/food-search';
import { fitRowToSchema } from '@/lib/supabase/schema-probe';
import { sourceBadge } from '@/components/edn/nutrition-sources';
import { BarcodeInput, type BarcodeHit } from '@/components/edn/barcode-input';
import { householdGrams } from '@/lib/nutrition/portion-engine';
import { recipeAsFood, type Recipe } from '@/components/edn/my-recipes';
import { schemaHas } from '@/lib/supabase/schema-probe';
import { MealReview } from '@/components/edn/meal-review';
import { ClarificationQuestions, HiddenIngredientQuestions, ConsumptionFraction, pickQuestions, type ClarificationQuestion } from '@/components/edn/meal-questions';
import { describeUtensil, type Utensil } from '@/components/edn/my-utensils';
import { listDrafts, saveDraft, removeDraft, isOnline, DRAFTS_EVENT, type MealDraft } from '@/lib/nutrition/meal-drafts';
import { uxWave } from '@/lib/ux-flags';
import { Star, CalendarDays } from 'lucide-react';

// DN-7: unidades com nome de gente (antes: "colher_sopa", "file")
const UNIT_PT: Record<string, string> = { g: 'g', ml: 'ml', un: 'unidade', colher_sopa: 'colher de sopa', colher_cha: 'colher de chá', xicara: 'xícara', copo: 'copo', fatia: 'fatia', concha: 'concha', file: 'filé' };
const UNITS = Object.keys(UNIT_PT);
const FAV_KEY = 'edn-food-favorites';
const readFavs = (): string[] => { try { return JSON.parse(localStorage.getItem(FAV_KEY) ?? '[]'); } catch { return []; } };
// DN-2: converte a quantidade ao trocar a unidade (200 g → ~13 colheres de sopa, não "200 colheres")
function convertQty(name: string, qty: number, from: string, to: string): number {
  if (from === to || !Number.isFinite(qty)) return qty;
  const gramsOf = (u: string) => (u === 'g' || u === 'ml') ? 1 : (householdGrams(name, u, 'media')?.grams ?? null);
  const gf = gramsOf(from), gt = gramsOf(to);
  if (gf == null || gt == null || gt <= 0) return qty;
  const out = (qty * gf) / gt;
  return gt === 1 ? Math.round(out) : Math.round(out * 2) / 2; // meia colher/xícara é o menor passo que faz sentido
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Food = any;
interface Row { name: string; quantity: number; unit: string; preparation: string | null; confidence: number | null; alternatives?: Food[]; aiName?: string; origin?: string;
  serving_size: number; serving_unit: string; calories: number; protein: number; carbohydrates: number; fat: number; fiber: number | null; food_id?: string | null;
  /** quantidade/alimento como a IA entregou — para medir correção (items_corrected) e aprender só o que o atleta confirmou */
  aiQuantity?: number | null; aiResolvedName?: string | null; ambiguous?: boolean; quantity_low?: number | null; quantity_high?: number | null;
  qualityLevel?: 'high' | 'medium' | 'low' | null; brand?: string | null; external_code?: string | null;
  itemId?: string | null; hidden?: string[]; evidence?: string[];
  /** método de quantidade já conhecido (ex.: 'package' quando veio do código de barras) */
  method?: string | null;
  /** conteúdo da embalagem (código de barras) — para as frações "inteira / metade / um quarto" */
  packageQty?: number | null;
  /** Onda 5: quantidade de referência (porção inteira) para as frações "comi metade / 3/4" */
  baseQty?: number | null; }

const MEALS = [['cafe','Café'],['almoco','Almoço'],['lanche','Lanche'],['jantar','Jantar'],['ceia','Ceia'],['outro','Outro']] as const;
// QW-07: refeição do horário pré-selecionada (<10h café · 10–14h almoço · 14–18h lanche · depois jantar).
function defaultMealByHour(h = new Date().getHours()): string {
  return h < 10 ? 'cafe' : h < 14 ? 'almoco' : h < 18 ? 'lanche' : 'jantar';
}
// preparos reconhecidos pelo motor de cálculo (fator de óleo/empanado)
const PREPS: [string, string][] = [['', 'Cozido / grelhado / cru'], ['refogado', 'Refogado'], ['frito', 'Frito'], ['empanado', 'Empanado']];
// itens que a foto costuma não mostrar
const HIDDEN = [['azeite', 'Azeite / óleo', 10], ['molho', 'Molho', 30], ['refrigerante', 'Bebida', 300]] as const;
const CONSENT_KEY = 'edn-meal-photo-consent'; // 'keep' | 'nokeep'
const confDot = (c: number | null) => c == null ? '' : c >= 0.8 ? '🟢' : c >= 0.55 ? '🟡' : '🔴';

/** Selo de origem/qualidade da fonte (NV3 · Onda 2): verificado (TACO/base), não verificado (OFF), estimativa. */
function Badge({ origin, level }: { origin?: string | null; level?: 'high' | 'medium' | 'low' | null }) {
  const b = sourceBadge(origin, level);
  const cls = b.tone === 'ok' ? 'text-edn-success' : b.tone === 'warn' ? 'text-amber-300' : 'text-sky-300';
  return <span className={`ml-1 text-[10px] ${cls}`}>{b.label}</span>;
}

/** Registro inteligente de refeição: foto / voz / texto / manual → confirmação → cálculo determinístico. */
export function MealLogger({ onLogged, controlledOpen, onClose }: { onLogged?: () => void; controlledOpen?: boolean; onClose?: () => void }) {
  const supabase = createClient();
  const [openInner, setOpenInner] = useState(false);
  const open = controlledOpen ?? openInner;
  const setOpen = (v: boolean) => { if (controlledOpen !== undefined) { if (!v) onClose?.(); } else { setOpenInner(v); } };
  const [busy, setBusy] = useState(false);
  const [meal, setMeal] = useState<string>(defaultMealByHour());
  const [rows, setRows] = useState<Row[]>([]);
  const [notes, setNotes] = useState('');
  const [description, setDescription] = useState('');
  const [source, setSource] = useState<'manual'|'photo'|'voice'|'text'>('manual');
  const [photo, setPhoto] = useState<{ b64: string; type: string } | null>(null);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<Food[]>([]);
  const [textInput, setTextInput] = useState('');
  const [onlineBusy, setOnlineBusy] = useState<number | null>(null);
  // Nutrition Vision 3.0: resultado estruturado (perguntas, qualidade da imagem, rótulo) e metadados da análise
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [vision, setVision] = useState<any>(null);
  const [analysis, setAnalysis] = useState<{ model: string; prompt_version: string; mode: string } | null>(null);
  const [visionMode] = useState<'fast' | 'auto' | 'precision'>('auto');
  const [showBarcode, setShowBarcode] = useState(false);
  // NV3 · Onda 5: várias fotos (ângulos), perguntas respondidas, utensílio padrão, rascunhos offline, erro de foto inline
  const [images, setImages] = useState<{ data: string; mediaType: string; label?: string }[]>([]);
  const [answered, setAnswered] = useState<Record<string, string>>({});
  const [hiddenAnswers, setHiddenAnswers] = useState<Record<string, 'sim' | 'nao' | 'naosei'>>({});
  const [utensil, setUtensil] = useState<Utensil | null>(null);
  const [drafts, setDrafts] = useState<MealDraft[]>([]);
  const [imageError, setImageError] = useState<{ issues: string[]; advice: string | null } | null>(null);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [fit, setFit] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [templates, setTemplates] = useState<any[]>([]);
  // consentimento para enviar a foto à IA e, opcionalmente, guardá-la (APEX V14 · M-05)
  const [consent, setConsent] = useState<string | null>(() => { try { return typeof window !== 'undefined' ? localStorage.getItem(CONSENT_KEY) : null; } catch { return null; } });
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [keepPhoto, setKeepPhoto] = useState(true);
  // ── UX Evolution · Onda 5 (N-02/N-03/N-04): recentes, favoritos, data retroativa ──
  const wave5 = uxWave(5);
  const [logDate, setLogDate] = useState<string>(() => localDateISO());
  const [showDate, setShowDate] = useState(false);
  const [recents, setRecents] = useState<{ name: string; quantity: number | null; unit: string | null; food_id: string | null }[]>([]);
  const [favs, setFavs] = useState<string[]>([]);
  const [recentBusy, setRecentBusy] = useState<string | null>(null);
  const minDate = localDateISO(new Date(Date.now() - 7 * 86400000));
  function toggleFav(name: string) {
    const k = name.toLowerCase();
    const next = favs.includes(k) ? favs.filter((f) => f !== k) : [k, ...favs].slice(0, 30);
    setFavs(next); try { localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch { /* */ }
  }
  /** Recente/favorito → resolve na base (mesma busca de sempre) e entra com a última quantidade usada. */
  async function addRecent(r: { name: string; quantity: number | null; unit: string | null }) {
    setRecentBusy(r.name);
    try {
      const { best } = await resolveCandidate(r.name);
      if (!best) { toast(`Não achei "${r.name}" na base agora — busque pelo nome.`); return; }
      addFood(best, r.quantity ?? undefined);
      if (r.unit) setRows((x) => x.map((y, i) => (i === x.length - 1 ? { ...y, unit: r.unit as string } : y)));
    } finally { setRecentBusy(null); }
  }
  const analyzeStart = { t: 0 };

  const loadTemplates = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase.from('user_meal_templates').select('meal, signature, items, times_used').eq('user_id', user.id).order('last_used', { ascending: false }).limit(4);
    setTemplates(data ?? []);
    // Onda 5 · N-02: recentes = últimos 14 dias de food_logs (sem tabela nova); favoritos = lista local
    if (uxWave(5)) {
      setFavs(readFavs());
      try {
        const since = localDateISO(new Date(Date.now() - 14 * 86400000));
        const { data: fl } = await supabase.from('food_logs').select('name, quantity, unit, food_id, logged_at').eq('user_id', user.id).gte('log_date', since).order('logged_at', { ascending: false }).limit(200);
        const seen = new Set<string>(); const out: typeof recents = [];
        for (const r of (fl ?? []) as typeof recents) { const k = r.name.toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push(r); if (out.length >= 12) break; }
        setRecents(out);
      } catch { setRecents([]); }
    }
    // receitas do atleta (migração 03) entram na busca como alimento próprio
    try { if (await schemaHas(supabase, 'user_utensils', ['id', 'kind', 'is_default'])) { const { data: ut } = await supabase.from('user_utensils').select('id, kind, label, diameter_cm, capacity_ml, length_cm, width_cm, height_cm, is_default').eq('user_id', user.id).eq('is_default', true).limit(1); setUtensil(((ut ?? [])[0] as Utensil) ?? null); } } catch { /* sem tabela */ }
    try { if (await schemaHas(supabase, 'user_recipes', ['id', 'name', 'per_100g'])) { const { data: rc } = await supabase.from('user_recipes').select('id, name, method, raw_weight_g, cooked_weight_g, servings, per_100g, ingredients').eq('user_id', user.id).limit(30); setRecipes((rc ?? []) as Recipe[]); } } catch { /* sem tabela */ }
  }, [supabase]);
  useEffect(() => { if (open) loadTemplates(); }, [open, loadTemplates]);
  // rascunhos offline: lista ao abrir, reage a mudanças e à volta da conexão
  useEffect(() => {
    const refresh = () => setDrafts(listDrafts());
    refresh();
    window.addEventListener(DRAFTS_EVENT, refresh); window.addEventListener('online', refresh);
    return () => { window.removeEventListener(DRAFTS_EVENT, refresh); window.removeEventListener('online', refresh); };
  }, [open]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyTemplate(t: any) {
    setRows((t.items ?? []).map((f: any) => ({ name: f.name, quantity: f.quantity ?? 100, unit: f.unit ?? 'g', preparation: f.preparation ?? null, confidence: null, serving_size: f.serving_size ?? 100, serving_unit: f.serving_unit ?? 'g', calories: f.calories ?? 0, protein: f.protein ?? 0, carbohydrates: f.carbohydrates ?? 0, fat: f.fat ?? 0, fiber: f.fiber ?? null, food_id: f.food_id ?? null })));
    if (t.meal) setMeal(t.meal);
    toast('Refeição habitual carregada — ajuste se precisar.');
  }
  const reset = () => { setRows([]); setNotes(''); setPhoto(null); setSearch(''); setResults([]); setTextInput(''); setSource('manual'); setFit(null); setDescription(''); setVision(null); setAnalysis(null); setImages([]); setAnswered({}); setHiddenAnswers({}); setImageError(null); };
  // QW-07: no modo controlado (Nutrição) cada abertura começa limpa — sem a tela "Refeição registrada"
  // nem os itens da refeição anterior.
  const prevControlledOpen = useRef<boolean | undefined>(controlledOpen);
  useEffect(() => {
    if (controlledOpen && !prevControlledOpen.current) { reset(); setMeal(defaultMealByHour()); setLogDate(localDateISO()); setShowDate(false); }
    prevControlledOpen.current = controlledOpen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controlledOpen]);

  // ── Busca na base ──
  const doSearch = useCallback(async (q: string) => {
    if (q.trim().length < 2) { setResults([]); return; }
    try {
      const r = await fetch(`/api/nutrition/foods?q=${encodeURIComponent(q)}`); const d = await r.json();
      const mine = recipes.filter((rc) => rc.name.toLowerCase().includes(q.trim().toLowerCase())).map(recipeAsFood).filter(Boolean) as Food[];
      setResults([...mine, ...(d.foods ?? [])]);
    } catch { /* */ }
  }, [recipes]);
  useEffect(() => { const t = setTimeout(() => doSearch(search), 300); return () => clearTimeout(t); }, [search, doSearch]);

  function addFood(f: Food, qty?: number) {
    const defQty = f.usual_quantity ?? qty ?? f.serving_size ?? 100;
    setRows(r => [...r, { name: f.name, quantity: defQty, unit: f.serving_unit ?? 'g', baseQty: defQty, preparation: f.usual_preparation ?? null, confidence: null, origin: f.origin, qualityLevel: f.quality?.level ?? null, brand: f.brand ?? null, external_code: f.external_code ?? null,
      serving_size: f.serving_size ?? 100, serving_unit: f.serving_unit ?? 'g', calories: f.calories ?? 0, protein: f.protein ?? 0, carbohydrates: f.carbohydrates ?? 0, fat: f.fat ?? 0, fiber: f.fiber ?? null, food_id: f.id ?? null }]);
    setSearch(''); setResults([]);
  }

  // resolve um candidato (nome) para um alimento: base própria → Open Food Facts (gravado na base) → estimativa rotulada.
  // O melhor só é aceito quando o nome casa de verdade com o pedido; senão a linha fica para o atleta escolher.
  async function resolveCandidate(name: string, opts: { online?: boolean; estimate?: boolean } = {}): Promise<{ best: Food | null; alternatives: Food[]; ambiguous: boolean }> {
    try {
      const r = await fetch(`/api/nutrition/foods?q=${encodeURIComponent(name)}${opts.online ? '&online=1' : ''}${opts.estimate ? '&estimate=1' : ''}`);
      const d = await r.json(); const list = (d.foods ?? []) as FoodHit[];
      if (list.length === 1 && list[0].origin === 'ai_estimate') return { best: list[0], alternatives: list, ambiguous: false };
      const pick = pickBestDetailed(name, list);
      return { best: pick.best, alternatives: list.slice(0, 6), ambiguous: pick.ambiguous };
    } catch { return { best: null, alternatives: [], ambiguous: false }; }
  }
  // linha sem valores: busca online de novo (com estimativa rotulada se nem o Open Food Facts tiver) e substitui
  async function fetchOnline(i: number) {
    const row = rows[i]; if (!row) return;
    setOnlineBusy(i);
    const { best, alternatives } = await resolveCandidate(row.aiName ?? row.name, { online: true, estimate: true });
    setOnlineBusy(null);
    if (!best) { toast('Não achei esse alimento nem online — tente outro nome na busca acima.'); return; }
    setRows((x) => x.map((y, j) => j === i ? { ...y, name: best.name, origin: best.origin, qualityLevel: best.quality?.level ?? null, brand: best.brand ?? null, external_code: best.external_code ?? null, alternatives, serving_size: best.serving_size ?? 100, serving_unit: best.serving_unit ?? 'g', unit: y.unit === 'g' || y.unit === 'ml' ? (best.serving_unit ?? 'g') : y.unit, calories: best.calories ?? 0, protein: best.protein ?? 0, carbohydrates: best.carbohydrates ?? 0, fat: best.fat ?? 0, fiber: best.fiber ?? null, food_id: best.id ?? null } : y));
    toast(best.origin === 'ai_estimate' ? `${best.name}: valores estimados — confira antes de confirmar.` : `${best.name}: encontrado online${best.brand ? ` (${best.brand})` : ''}.`);
  }
  // troca o alimento da base mantendo porção e preparo (o atleta escolhe entre as alternativas)
  function swapFood(i: number, food: Food) {
    setRows((x) => x.map((y, j) => j === i ? { ...y, name: food.name, origin: food.origin, qualityLevel: food.quality?.level ?? null, brand: food.brand ?? null, external_code: food.external_code ?? null, serving_size: food.serving_size ?? 100, serving_unit: food.serving_unit ?? 'g', calories: food.calories ?? 0, protein: food.protein ?? 0, carbohydrates: food.carbohydrates ?? 0, fat: food.fat ?? 0, fiber: food.fiber ?? null, food_id: food.id ?? null } : y));
  }
  // entrada do motor para uma linha: medida caseira resolvida POR ALIMENTO pelo motor de porção (doc 10/11), faixa da IA e origem
  function rowInput(r: Row): MealItemInput {
    const isHousehold = !['g', 'ml'].includes(r.unit);
    const h = isHousehold ? householdGrams(r.name, r.unit, 'media') : null;
    return {
      food: { name: r.name, serving_size: r.serving_size, serving_unit: r.serving_unit, calories: r.calories, protein: r.protein, carbohydrates: r.carbohydrates, fat: r.fat, fiber: r.fiber, origin: r.origin ?? null },
      quantity: r.quantity, unit: r.unit, preparation: r.preparation, confidence: r.confidence,
      quantity_low: r.quantity_low ?? null, quantity_high: r.quantity_high ?? null,
      unit_grams: h && h.specific ? h.grams : null,
    };
  }
  function onBarcode(hit: BarcodeHit) {
    if (!hit.food) return;
    const m = /(\d+(?:[.,]\d+)?)\s*(ml|g|l|kg)/i.exec(hit.quantity ?? '');
    let qty: number | undefined;
    if (m) { const v = parseFloat(m[1].replace(',', '.')); qty = /^l$/i.test(m[2]) ? v * 1000 : /^kg$/i.test(m[2]) ? v * 1000 : v; }
    addFood({ ...hit.food, external_code: hit.code }, qty);
    setRows((x) => x.map((y, i) => (i === x.length - 1 ? { ...y, method: 'package', external_code: hit.code, packageQty: qty ?? null } : y)));
    setShowBarcode(false);
    toast.success(`${hit.food.name}${hit.food.brand ? ` (${hit.food.brand})` : ''}: embalagem ${hit.quantity ?? ''} — ajuste quanto você consumiu.`);
  }

  async function addHidden(q: string, qty: number) {
    const { best } = await resolveCandidate(q);
    if (best) addFood(best, qty); else toast('Não achei esse item na base — busque pelo nome.');
  }

  // resolve pelo nome de busca da IA (marca + linha + variante quando há evidência) e, se não casar, pelo nome genérico
  async function resolveItem(it: { candidate_name: string; search_query?: string | null }) {
    const q = (it.search_query ?? '').trim();
    if (q && q.toLowerCase() !== (it.candidate_name ?? '').toLowerCase()) {
      const first = await resolveCandidate(q);
      if (first.best) return first;
      const second = await resolveCandidate(it.candidate_name);
      return { ...second, alternatives: [...first.alternatives, ...second.alternatives].slice(0, 6) };
    }
    return resolveCandidate(it.candidate_name);
  }

  async function analyze(payload: { image?: string; mediaType?: string; text?: string; images?: { data: string; mediaType: string; label?: string }[] }, src: 'photo'|'voice'|'text') {
    setBusy(true); setSource(src); analyzeStart.t = Date.now(); setImageError(null);
    // sem internet: a foto/texto vira rascunho no aparelho (tela 25) — nada é inventado offline
    if (!isOnline()) {
      saveDraft({ meal, photo: payload.image ? { b64: payload.image, type: payload.mediaType ?? 'image/jpeg' } : null, text: payload.text ?? null, label: payload.text ? payload.text.slice(0, 60) : 'Foto da refeição' });
      toast('Sem internet agora. Guardei como rascunho — analiso quando a conexão voltar.');
      setBusy(false); return;
    }
    const mode = (payload.images?.length ?? 0) >= 2 ? 'precision' : visionMode;
    const knownUtensil = utensil ? describeUtensil(utensil) : undefined;
    try {
      const r = await fetch('/api/nutrition/analyze-meal', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ ...payload, mode, knownUtensil }) });
      const d = await r.json();
      if (!r.ok) { toast.error(d?.error ?? 'Não consegui analisar'); setBusy(false); return; }
      setVision(d.vision ?? null); setAnalysis(d.analysis ?? null);
      if (d.vision && d.vision.imageQuality && d.vision.imageQuality.usable === false) {
        setImageError({ issues: d.vision.imageQuality.issues ?? [], advice: d.vision.imageQuality.advice ?? null });
      }
      // resolução em PARALELO (antes era sequencial: 5 itens = 5 buscas em fila)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const items: any[] = d.items ?? [];
      const resolved = await Promise.all(items.map((it) => resolveItem(it)));
      const newRows: Row[] = items.map((it, k) => {
        const { best: f, alternatives, ambiguous } = resolved[k];
        const qty = it.estimated_quantity ?? f?.usual_quantity ?? 100;
        const common = { aiName: it.candidate_name, alternatives, preparation: it.preparation ?? null, confidence: it.confidence, aiQuantity: qty, quantity_low: it.quantity_low ?? null, quantity_high: it.quantity_high ?? null, itemId: it.itemId ?? null, hidden: it.hidden ?? [], evidence: it.evidence ?? [] };
        // sem casamento forte, ou dois candidatos fortes com energia diferente: a linha fica para o atleta escolher
        if (!f || ambiguous) return { ...common, ambiguous, name: f?.name ?? it.candidate_name, aiResolvedName: null, quantity: qty, unit: it.unit ?? 'g', serving_size: 100, serving_unit: 'g', calories: 0, protein: 0, carbohydrates: 0, fat: 0, fiber: null };
        return { ...common, name: f.name, aiResolvedName: f.name, origin: f.origin, qualityLevel: f.quality?.level ?? null, brand: f.brand ?? null, external_code: f.external_code ?? null, quantity: qty, unit: (it.unit === 'g' || it.unit === 'ml' || !it.unit) ? (f.serving_unit ?? it.unit ?? 'g') : it.unit,
          serving_size: f.serving_size ?? 100, serving_unit: f.serving_unit ?? 'g', calories: f.calories, protein: f.protein, carbohydrates: f.carbohydrates, fat: f.fat, fiber: f.fiber ?? null, food_id: f.id ?? null };
      });
      setRows(newRows); setNotes(d.notes ?? ''); setDescription(d.description ?? '');
      if (d.description) toast(`Identifiquei: ${d.description}`);
      else if (!newRows.length) toast.error('Não consegui identificar alimentos na foto. Tente uma foto mais nítida ou registre por texto.');
      const confs = newRows.map(r => r.confidence).filter((c): c is number => c != null);
      const { data: { user } } = await supabase.auth.getUser();
      if (user) fitRowToSchema(supabase, 'nutrition_vision_events', { user_id: user.id, kind: newRows.length ? 'photo_analysis_success' : 'photo_analysis_failure', source: src, items_detected: newRows.length, avg_confidence: confs.length ? confs.reduce((a,b)=>a+b,0)/confs.length : null, latency_ms: Date.now() - analyzeStart.t,
        model: d.analysis?.model ?? null, prompt_version: d.analysis?.prompt_version ?? null, mode: d.analysis?.mode ?? null, scale_reference: knownUtensil ? 'utensil' : (d.vision?.scaleReferences?.length ? 'visual' : null) }, ['model', 'prompt_version', 'mode', 'scale_reference'])
        .then((ev) => supabase.from('nutrition_vision_events').insert(ev)).then(() => {}, () => {});
    } catch {
      if (!isOnline()) { saveDraft({ meal, photo: payload.image ? { b64: payload.image, type: payload.mediaType ?? 'image/jpeg' } : null, text: payload.text ?? null, label: payload.text ? payload.text.slice(0, 60) : 'Foto da refeição' }); toast('A conexão caiu. Guardei como rascunho.'); }
      else toast.error('Erro ao analisar');
    }
    setBusy(false);
  }

  /** Foto adicional ("+ outro ângulo"): reanalisa com todas as imagens em modo precisão. */
  async function analyzeWithImages(next: { data: string; mediaType: string; label?: string }[]) {
    setImages(next);
    if (next.length === 1) return analyze({ image: next[0].data, mediaType: next[0].mediaType }, 'photo');
    return analyze({ images: next }, 'photo');
  }
  async function onExtraPhoto(file: File) {
    const conv = await fileToJpeg(file);
    const b64 = conv?.b64 ?? await new Promise<string>((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result).split(',')[1]); rd.onerror = rej; rd.readAsDataURL(file); }).catch(() => '');
    if (!b64) { toast.error('Não consegui ler a imagem'); return; }
    const type = conv ? 'image/jpeg' : (file.type || 'image/jpeg');
    const next = [...images, { data: b64, mediaType: type, label: images.length === 1 ? 'ângulo lateral' : `foto ${images.length + 1}` }].slice(0, 3);
    await analyzeWithImages(next);
  }
  /** Rascunho offline → análise normal (só com internet). */
  async function processDraft(d: MealDraft) {
    if (!isOnline()) { toast('Ainda sem internet.'); return; }
    removeDraft(d.id); setMeal(d.meal);
    if (d.photo) { setPhoto(d.photo); setImages([{ data: d.photo.b64, mediaType: d.photo.type, label: 'foto de cima' }]); await analyze({ image: d.photo.b64, mediaType: d.photo.type }, 'photo'); }
    else if (d.text) { setTextInput(d.text); await analyze({ text: d.text }, 'text'); }
  }
  /** Resposta a pergunta de esclarecimento: refaz a busca do item com a opção escolhida; nada é assumido. */
  async function answerClarification(q: ClarificationQuestion, option: string) {
    setAnswered((a) => ({ ...a, [q.itemId + q.question]: option }));
    const idx = rows.findIndex((r) => r.itemId === q.itemId);
    if (idx < 0) return;
    const r = rows[idx];
    const { best } = await resolveCandidate(`${r.aiName ?? r.name} ${option}`);
    if (best && best.name !== r.name) { swapFood(idx, best); toast(`${r.name} → ${best.name}`); }
    else if (!best) toast(`Mantive ${r.name}; não achei "${option}" na base.`);
  }

  // Converte QUALQUER foto (inclusive HEIC do iPhone) para JPEG reduzido — evita
  // formato não suportado pela IA e payload grande demais.
  async function fileToJpeg(file: File, maxDim = 1280, quality = 0.82): Promise<{ b64: string } | null> {
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d'); if (!ctx) { URL.revokeObjectURL(url); return null; }
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      return { b64: dataUrl.split(',')[1] };
    } catch { return null; }
  }

  async function onPhoto(file: File) {
    if (!consent) { setPendingFile(file); return; } // pede consentimento antes do 1º envio
    setBusy(true); setSource('photo');
    const conv = await fileToJpeg(file);
    if (!conv) {
      // fallback: envia como está se a conversão falhar
      try {
        const b64 = await new Promise<string>((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result).split(',')[1]); rd.onerror = rej; rd.readAsDataURL(file); });
        setPhoto({ b64, type: file.type || 'image/jpeg' }); setImages([{ data: b64, mediaType: file.type || 'image/jpeg', label: 'foto de cima' }]);
        analyze({ image: b64, mediaType: file.type || 'image/jpeg' }, 'photo');
      } catch { toast.error('Não consegui ler a imagem'); setBusy(false); }
      return;
    }
    setPhoto({ b64: conv.b64, type: 'image/jpeg' }); setImages([{ data: conv.b64, mediaType: 'image/jpeg', label: 'foto de cima' }]);
    analyze({ image: conv.b64, mediaType: 'image/jpeg' }, 'photo');
  }

  function giveConsent(keep: boolean) {
    const v = keep ? 'keep' : 'nokeep';
    try { localStorage.setItem(CONSENT_KEY, v); } catch { /* */ }
    setConsent(v);
    const file = pendingFile; setPendingFile(null);
    if (file) setTimeout(() => onPhotoAfterConsent(file), 0);
  }
  function onPhotoAfterConsent(file: File) { setConsent((c) => c ?? 'keep'); void onPhotoInner(file); }
  async function onPhotoInner(file: File) {
    setBusy(true); setSource('photo');
    const conv = await fileToJpeg(file);
    const b64 = conv?.b64 ?? await new Promise<string>((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result).split(',')[1]); rd.onerror = rej; rd.readAsDataURL(file); }).catch(() => '');
    if (!b64) { toast.error('Não consegui ler a imagem'); setBusy(false); return; }
    const type = conv ? 'image/jpeg' : (file.type || 'image/jpeg');
    setPhoto({ b64, type }); setImages([{ data: b64, mediaType: type, label: 'foto de cima' }]);
    analyze({ image: b64, mediaType: type }, 'photo');
  }

  function onVoice() {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { toast('Voz indisponível neste dispositivo — use texto.'); return; }
    const rec = new SR(); rec.lang = 'pt-BR'; rec.interimResults = false;
    rec.onresult = (e: any) => { const t = e.results[0][0].transcript; setTextInput(t); analyze({ text: t }, 'voice'); };
    rec.onerror = () => toast.error('Não consegui captar o áudio');
    rec.start(); toast('Fale sua refeição…');
  }

  async function save() {
    if (!rows.length) return;
    setBusy(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { toast.error('Sessão expirada'); setBusy(false); return; }

    // Cálculo DETERMINÍSTICO no cliente (mesmo motor da API) — permite offline-first.
    const inputs: MealItemInput[] = rows.map(rowInput);
    // quantas linhas o atleta corrigiu em relação ao que a IA entregou (quantidade ou alimento)
    const wasCorrected = (r: Row) => r.aiQuantity != null && (r.quantity !== r.aiQuantity || (r.aiResolvedName != null && r.name !== r.aiResolvedName) || (r.aiResolvedName == null && r.food_id != null));
    const itemsCorrected = rows.filter(wasCorrected).length;
    const calc = calculateMeal(inputs);

    // Foto (opcional) — só quando online; falha não impede o registro.
    let photoPath: string | null = null;
    if (photo?.b64 && consent === 'keep') {
      try {
        const path = `${user.id}/${crypto.randomUUID()}.${photo.type.includes('png') ? 'png' : 'jpg'}`;
        const bytes = Uint8Array.from(atob(photo.b64), c => c.charCodeAt(0));
        const up = await supabase.storage.from('meal-photos').upload(path, bytes, { contentType: photo.type });
        if (!up.error) photoPath = path;
      } catch { /* foto opcional */ }
    }

    // Onda 5 · N-04: data retroativa (até 7 dias). Hoje → agora; outro dia → mesma hora do relógio nesse dia.
    const today = localDateISO();
    const useDate = wave5 && logDate && logDate !== today && logDate >= minDate ? logDate : today;
    const nowIso = useDate === today ? new Date().toISOString() : (() => { const d = new Date(`${useDate}T12:00:00`); const n = new Date(); d.setHours(n.getHours(), n.getMinutes(), 0, 0); return d.toISOString(); })();
    const logDateSave = useDate; // dia LOCAL da refeição (em UTC, o jantar das 22h caía no dia seguinte)
    const analysisId = newId(); // liga as linhas desta refeição entre si e à telemetria
    const HOUSEHOLD = ['un', 'colher_sopa', 'colher_cha', 'xicara', 'copo', 'fatia', 'concha', 'file'];
    const methodFor = (r: Row | undefined, it: { unit: string }): string => {
      if (!r) return 'manual';
      if (r.method) return r.method;
      if (HOUSEHOLD.includes(it.unit)) return 'household';
      if (r.aiQuantity == null) return 'manual';                 // digitado pelo atleta (busca/template)
      return r.quantity !== r.aiQuantity ? 'visual_user' : (source === 'photo' ? 'visual_ai' : 'text_ai');
    };
    // colunas da migração 02 (food_source, quantity_method, faixa, analysis_id, brand): só entram se existirem no banco
    const PROVENANCE_COLS = ['food_source', 'food_external_code', 'quantity_method', 'estimated_quantity', 'quantity_low', 'quantity_high', 'analysis_id', 'brand'];
    const fullRows = calc.items.map((it, idx) => ({
      id: newId(), user_id: user.id, logged_at: nowIso, log_date: logDateSave, meal, food_id: rows[idx]?.food_id ?? null,
      name: it.name, quantity: it.quantity, unit: it.unit, preparation: it.preparation,
      calories_kcal: it.calories_kcal, protein_g: it.protein_g, carbs_g: it.carbs_g, fat_g: it.fat_g, fiber_g: it.fiber_g,
      source, confidence: it.confidence, photo_path: idx === 0 ? photoPath : null,
      food_source: rows[idx]?.origin ?? (rows[idx]?.food_id ? 'edn_base' : 'unknown'), food_external_code: rows[idx]?.external_code ?? null,
      quantity_method: methodFor(rows[idx], it), estimated_quantity: rows[idx]?.aiQuantity ?? null,
      quantity_low: rows[idx]?.quantity_low ?? null, quantity_high: rows[idx]?.quantity_high ?? null, analysis_id: analysisId, brand: rows[idx]?.brand ?? null,
    }));
    const foodRows = await Promise.all(fullRows.map((r) => fitRowToSchema(supabase, 'food_logs', r, PROVENANCE_COLS)));
    // Persistência idêntica ao peso/plano (escrita client-side com fila offline).
    const res = await insertOrQueue(supabase, [{ table: 'food_logs', rows: foodRows }], 'Refeição');
    if (res === 'error') { toast.error('Erro ao salvar refeição'); setBusy(false); return; }
    // correções de porção (doc 16): estimado × corrigido, com método — só quando a tabela da migração 03 existe
    try {
      const corr = rows.filter((r) => r.aiQuantity != null && r.quantity !== r.aiQuantity);
      if (corr.length && (await schemaHas(supabase, 'food_portion_corrections', ['id', 'food_name', 'corrected_quantity']))) {
        void supabase.from('food_portion_corrections').insert(corr.map((r) => ({ user_id: user.id, analysis_id: analysisId, food_name: r.name.toLowerCase(), food_id: r.food_id ?? null, estimated_quantity: r.aiQuantity, corrected_quantity: r.quantity, unit: r.unit, method: HOUSEHOLD.includes(r.unit) ? 'household' : 'visual_user', model: analysis?.model ?? null, prompt_version: analysis?.prompt_version ?? null, scale_reference: utensil ? 'utensil' : null, utensil_id: utensil?.id ?? null }))).then(() => {}, () => {});
      }
    } catch { /* best-effort */ }
    fitRowToSchema(supabase, 'nutrition_vision_events', { user_id: user.id, kind: 'meal_logged', source, items_confirmed: foodRows.length, items_corrected: itemsCorrected, avg_confidence: calc.avgConfidence, analysis_id: analysisId, mode: analysis?.mode ?? source, model: analysis?.model ?? null, prompt_version: analysis?.prompt_version ?? null }, ['analysis_id', 'mode', 'model', 'prompt_version'])
      .then((ev) => supabase.from('nutrition_vision_events').insert(ev)).then(() => {}, () => {});

    // Aprendizado das quantidades habituais (best-effort, não bloqueia). Só aprende o que o ATLETA informou/corrigiu:
    // uma estimativa da IA aceita sem mexer não vira "quantidade habitual".
    calc.items.forEach((it, idx) => {
      const r = rows[idx]; if (!r) return;
      const athleteChose = r.aiQuantity == null || r.quantity !== r.aiQuantity;
      if (!athleteChose) return;
      supabase.from('user_food_preferences').upsert({ user_id: user.id, food_name: it.name.toLowerCase(), usual_quantity: it.quantity, usual_unit: it.unit, usual_preparation: it.preparation, updated_at: nowIso }, { onConflict: 'user_id,food_name' }).then(() => {}, () => {});
    });
    // Refeição recorrente como template reutilizável (§25).
    supabase.from('user_meal_templates').upsert({ user_id: user.id, meal, signature: calc.items.map(i => i.name.toLowerCase()).sort().join('|'), items: foodRows.map(r => ({ name: r.name, quantity: r.quantity, unit: r.unit, food_id: r.food_id, serving_size: rows.find(x=>x.name===r.name)?.serving_size ?? 100, serving_unit: rows.find(x=>x.name===r.name)?.serving_unit ?? 'g', calories: rows.find(x=>x.name===r.name)?.calories ?? 0, protein: rows.find(x=>x.name===r.name)?.protein ?? 0, carbohydrates: rows.find(x=>x.name===r.name)?.carbohydrates ?? 0, fat: rows.find(x=>x.name===r.name)?.fat ?? 0, fiber: rows.find(x=>x.name===r.name)?.fiber ?? null })), last_used: nowIso }, { onConflict: 'user_id,signature' }).then(() => {}, () => {});

    // "Como isso se encaixa no seu dia" (§35) — consumido do dia vs meta.
    try {
      const { data: fl } = await supabase.from('food_logs').select('calories_kcal, protein_g, carbs_g, fat_g').eq('user_id', user.id).eq('log_date', logDateSave);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const all = (fl ?? []) as any[];
      const consumed = { kcal: all.reduce((a, r) => a + (r.calories_kcal ?? 0), 0) + (res === 'queued' ? calc.totals.calories_kcal : 0),
        protein: all.reduce((a, r) => a + (r.protein_g ?? 0), 0) + (res === 'queued' ? calc.totals.protein_g : 0),
        carbs: all.reduce((a, r) => a + (r.carbs_g ?? 0), 0) + (res === 'queued' ? calc.totals.carbs_g : 0),
        fat: all.reduce((a, r) => a + (r.fat_g ?? 0), 0) + (res === 'queued' ? calc.totals.fat_g : 0) };
      const ad = await getJSON('/api/autopilot').catch(() => null);
      const t = ad?.targets ?? ad?.nutrition ?? {};
      const cmp = compareToTargets(consumed, { kcal: t.targetKcal ?? t.target_calories ?? null, protein: t.proteinG ?? t.protein_g ?? null, carbs: t.carbsG ?? t.carbs_g ?? null, fat: t.fatG ?? t.fat_g ?? null });
      setFit({ totals: calc.totals, status: cmp.status, messages: cmp.messages });
    } catch { setFit({ totals: calc.totals, status: {}, messages: [] }); }

    toast.success(res === 'queued' ? 'Refeição salva offline — será enviada ao reconectar.' : `Refeição registrada${useDate !== today ? ` em ${useDate.slice(8, 10)}/${useDate.slice(5, 7)}` : ''} — ${calc.totals.calories_kcal} kcal · ${calc.totals.protein_g} g de proteína`);
    setBusy(false); onLogged?.();
  }

  // DN-5: um item sem valor não pode esconder o total dos outros. Sob a flag, a prévia soma só os
  // itens com valor e avisa quantos ficaram de fora; sem a flag, mantém o comportamento antigo.
  const pricedIdx = rows.map((r, i) => (r.calories > 0 ? i : -1)).filter((i) => i >= 0);
  const preview = wave5
    ? (pricedIdx.length ? calculateMeal(pricedIdx.map((i) => rowInput(rows[i]))) : null)
    : (rows.length && rows.every((r) => r.calories > 0) ? calculateMeal(rows.map(rowInput)) : null);
  const previewItemFor = (i: number) => (wave5 ? (pricedIdx.indexOf(i) >= 0 ? preview?.items[pricedIdx.indexOf(i)] : undefined) : preview?.items[i]);
  const unpricedCount = rows.length - pricedIdx.length;

  if (!open) return controlledOpen !== undefined ? null : (
    <div className="grid grid-cols-3 gap-2">
      <button onClick={() => { reset(); setOpen(true); }} className="flex flex-col items-center gap-1 py-3 rounded-xl bg-edn-primary text-edn-on-primary text-xs font-semibold"><Camera className="h-4 w-4" />Foto</button>
      <button onClick={() => { reset(); setOpen(true); setTimeout(onVoice, 300); }} className="flex flex-col items-center gap-1 py-3 rounded-xl border border-zinc-700 text-zinc-200 text-xs font-semibold"><Mic className="h-4 w-4" />Voz</button>
      <button onClick={() => { reset(); setOpen(true); }} className="flex flex-col items-center gap-1 py-3 rounded-xl border border-zinc-700 text-zinc-200 text-xs font-semibold"><Plus className="h-4 w-4" />Manual</button>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/70 p-2">
      <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-3 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-zinc-100 flex items-center gap-1.5"><UtensilsCrossed className="h-4 w-4 text-edn-primary" />Registrar refeição</h2>
          <button onClick={() => { setOpen(false); reset(); }} aria-label="Fechar" className="p-2 -m-2"><X className="h-5 w-5 text-zinc-400" /></button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {MEALS.map(([k,l]) => <button key={k} onClick={() => setMeal(k)} className={`text-[11px] font-semibold px-2 py-1 rounded-full border ${meal===k?'border-edn-primary bg-edn-primary/10 text-edn-primary-soft':'border-zinc-700 text-zinc-400'}`}>{l}</button>)}
          {wave5 && !fit && (
            <button type="button" onClick={() => setShowDate((v) => !v)} aria-expanded={showDate} className={`ml-auto inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-full border ${logDate !== localDateISO() ? 'border-edn-primary text-edn-primary' : 'border-zinc-700 text-zinc-400'}`}>
              <CalendarDays className="h-3.5 w-3.5" aria-hidden /> {logDate === localDateISO() ? 'Hoje' : `${logDate.slice(8, 10)}/${logDate.slice(5, 7)}`}
            </button>
          )}
        </div>
        {wave5 && !fit && showDate && (
          <label className="flex items-center gap-2 text-xs text-zinc-300">
            Dia da refeição
            <input type="date" value={logDate} min={minDate} max={localDateISO()} onChange={(e) => { if (e.target.value) setLogDate(e.target.value); }} className="h-10 rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100" />
            <span className="text-zinc-500">até 7 dias atrás</span>
          </label>
        )}
        {wave5 && !fit && rows.length === 0 && (favs.length > 0 || recents.length > 0) && (
          <div className="space-y-1.5">
            {favs.length > 0 && (
              <div>
                <p className="text-xs text-zinc-500">Favoritos</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {favs.slice(0, 8).map((f) => { const r = recents.find((x) => x.name.toLowerCase() === f); return (
                    <button key={f} type="button" disabled={recentBusy != null} onClick={() => addRecent(r ?? { name: f, quantity: null, unit: null })} className="inline-flex items-center gap-1 min-h-[32px] rounded-full border border-edn-primary/40 px-2.5 text-xs text-zinc-200 disabled:opacity-50"><Star className="h-3 w-3 text-edn-primary" fill="currentColor" aria-hidden />{recentBusy === f ? 'adicionando…' : f}</button>
                  ); })}
                </div>
              </div>
            )}
            {recents.filter((r) => !favs.includes(r.name.toLowerCase())).length > 0 && (
              <div>
                <p className="text-xs text-zinc-500">Recentes (14 dias)</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {recents.filter((r) => !favs.includes(r.name.toLowerCase())).slice(0, 8).map((r) => (
                    <button key={r.name} type="button" disabled={recentBusy != null} onClick={() => addRecent(r)} className="min-h-[32px] rounded-full border border-zinc-700 px-2.5 text-xs text-zinc-300 disabled:opacity-50">{recentBusy === r.name ? 'adicionando…' : `${r.name}${r.quantity ? ` · ${r.quantity} ${UNIT_PT[r.unit ?? 'g'] ?? r.unit ?? 'g'}` : ''}`}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        {!fit && templates.length > 0 && rows.length === 0 && (
          <div className="space-y-1">
            <p className="text-[10px] text-zinc-500">Refeições habituais</p>
            <div className="flex flex-wrap gap-1.5">
              {templates.map((t, i) => <button key={i} onClick={() => applyTemplate(t)} className="text-[11px] px-2 py-1 rounded-full border border-zinc-700 text-zinc-300">↺ {(t.items ?? []).slice(0,3).map((x:any)=>x.name).join(', ')}</button>)}
            </div>
          </div>
        )}

        {!fit && drafts.length > 0 && rows.length === 0 && (
          <div className="rounded-xl border border-zinc-700 bg-black/20 p-3 space-y-1.5" aria-label="Rascunhos guardados sem internet">
            <p className="text-[11px] font-semibold text-zinc-300">Rascunhos guardados sem internet</p>
            {drafts.map((d) => (
              <div key={d.id} className="flex items-center gap-2 text-[11px] text-zinc-300">
                <span className="flex-1 truncate">{d.label} · {new Date(d.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                <button type="button" onClick={() => processDraft(d)} disabled={busy || !isOnline()} className="min-h-[32px] rounded-lg bg-edn-primary px-2 text-[11px] font-bold text-edn-on-primary disabled:opacity-50">{isOnline() ? 'Analisar agora' : 'sem internet'}</button>
                <button type="button" onClick={() => removeDraft(d.id)} aria-label="Descartar rascunho" className="p-1 text-zinc-500"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>
        )}
        {!fit && imageError && (
          <div className="rounded-xl border border-amber-300/40 bg-amber-300/5 p-3 space-y-2" role="alert">
            <p className="text-sm font-semibold text-zinc-100">Não consegui ler bem a foto</p>
            <p className="text-xs text-zinc-300">{imageError.advice || 'Tente com mais luz, mais perto e com o prato inteiro visível.'}{imageError.issues.length ? ` (${imageError.issues.join(', ')})` : ''}</p>
            <div className="flex flex-wrap gap-2">
              <label className="min-h-[40px] inline-flex items-center rounded-lg bg-edn-primary px-3 text-sm font-bold text-edn-on-primary cursor-pointer">Tirar outra foto<input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setImages([]); onPhoto(f); } }} /></label>
              <button type="button" onClick={() => { setImageError(null); document.getElementById('meal-text-input')?.focus(); }} className="min-h-[40px] rounded-lg border border-zinc-700 px-3 text-sm text-zinc-200">Descrever por texto</button>
              <button type="button" onClick={() => { setImageError(null); document.getElementById('meal-search-input')?.focus(); }} className="min-h-[40px] rounded-lg border border-zinc-700 px-3 text-sm text-zinc-200">Buscar na base</button>
            </div>
          </div>
        )}
        {pendingFile && (
          <div className="rounded-xl border border-edn-cardio/40 bg-edn-cardio/5 p-3 space-y-2" role="group" aria-label="Consentimento para a foto">
            <p className="text-sm font-semibold text-zinc-100">Antes da primeira foto</p>
            <p className="text-xs text-zinc-300">A imagem é enviada a um serviço de IA só para identificar os alimentos. As calorias são calculadas pela base de alimentos do app.</p>
            <label className="flex items-center gap-2 text-xs text-zinc-200 min-h-[40px]"><input type="checkbox" checked={keepPhoto} onChange={(e) => setKeepPhoto(e.target.checked)} /> Guardar as fotos no meu histórico (privado; posso apagar depois)</label>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => giveConsent(keepPhoto)} className="min-h-[40px] rounded-lg bg-edn-primary px-3 text-sm font-bold text-edn-on-primary">Concordo, analisar</button>
              <button type="button" onClick={() => setPendingFile(null)} className="min-h-[40px] rounded-lg border border-zinc-700 px-3 text-sm text-zinc-300">Usar texto ou busca</button>
            </div>
          </div>
        )}

        {/* entradas */}
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col items-center gap-1 py-2 rounded-lg bg-zinc-800 text-zinc-200 text-[11px] font-semibold cursor-pointer">
            {busy && source==='photo' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}Foto
            <input type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) onPhoto(f); }} />
          </label>
          <button onClick={onVoice} className="flex flex-col items-center gap-1 py-2 rounded-lg bg-zinc-800 text-zinc-200 text-[11px] font-semibold"><Mic className="h-4 w-4" />Voz</button>
          <button type="button" onClick={() => setShowBarcode((v) => !v)} aria-pressed={showBarcode} className="flex flex-col items-center gap-1 py-2 rounded-lg bg-zinc-800 text-zinc-200 text-[11px] font-semibold"><Barcode className="h-4 w-4" />Código</button>
        </div>
        {showBarcode && <BarcodeInput onFound={onBarcode} onClose={() => setShowBarcode(false)} />}
        {/* QW-07: o botão fica ao lado do campo e Enter envia. */}
        <div className="flex gap-2">
          <input id="meal-text-input" value={textInput} onChange={e=>setTextInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && textInput.trim() && !busy) { e.preventDefault(); analyze({ text: textInput }, 'text'); } }} placeholder='ex.: 150g arroz, 180g frango, 100g feijão' aria-label="Descreva a refeição em texto" className="min-w-0 flex-1 bg-zinc-800 rounded-lg p-2 text-sm text-zinc-100" />
          <button type="button" onClick={() => analyze({ text: textInput }, 'text')} disabled={!textInput.trim()||busy} aria-label="Analisar texto" className="shrink-0 inline-flex items-center gap-1 px-3 min-h-[44px] rounded-lg bg-zinc-800 text-zinc-200 text-[11px] font-semibold disabled:opacity-50">{busy&&source==='text'?<Loader2 className="h-4 w-4 animate-spin" />:<Search className="h-4 w-4" />}Texto</button>
        </div>

        {/* busca manual */}
        <div className="relative">
          <input id="meal-search-input" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar alimento na base…" className="w-full bg-zinc-800 rounded-lg p-2 text-sm text-zinc-100" />
          {results.length > 0 && (
            <div className="absolute z-10 mt-1 w-full bg-zinc-800 border border-zinc-700 rounded-lg max-h-48 overflow-y-auto">
              {results.map((f, i) => <button key={i} onClick={() => addFood(f)} className="w-full text-left px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-700 flex justify-between gap-2"><span className="min-w-0 truncate">{f.name}{f.brand?` · ${f.brand}`:''}<Badge origin={f.origin} level={f.quality?.level} /></span><span className="shrink-0 text-[10px] text-zinc-500">{f.calories} kcal/{f.serving_size ?? 100}{f.serving_unit}</span></button>)}
            </div>
          )}
        </div>

        {!fit && description && <p className="text-[12px] text-zinc-200"><span aria-hidden="true">🍽️</span> <span className="font-semibold">{description}</span></p>}
        {!fit && notes && <p className="text-[11px] text-amber-300/90"><span aria-hidden="true">⚠</span> {notes}</p>}

        {/* Como isso se encaixa no seu dia (§35) */}
        {fit ? (
          <div className="space-y-2">
            <div className="rounded-lg bg-emerald-500/5 border border-emerald-500/20 p-3 text-center">
              <p className="text-sm font-bold text-emerald-300"><span aria-hidden="true">✅</span> Refeição registrada</p>
              <p className="text-[12px] text-zinc-300 mt-0.5">{fit.totals.calories_kcal} kcal · {fit.totals.protein_g}g P · {fit.totals.carbs_g}g C · {fit.totals.fat_g}g G</p>
            </div>
            <p className="text-[11px] font-bold text-zinc-300">Como isso se encaixa no seu dia</p>
            {([['calories','Calorias'],['protein','Proteína'],['carbs','Carboidrato'],['fat','Gordura']] as const).map(([k,l]) => {
              const st = fit.status?.[k];
              const icon = st==='ok'?'✅':st==='below'?'⚠️ abaixo':st==='above'?'⚠️ acima':'—';
              return <div key={k} className="flex justify-between text-[12px]"><span className="text-zinc-400">{l}</span><span className={st==='ok'?'text-emerald-300':st==='na'?'text-zinc-500':'text-amber-300'}>{icon}</span></div>;
            })}
            {fit.messages?.length > 0 && <p className="text-[11px] text-amber-300/90 mt-1">{fit.messages.join(' ')}</p>}
            <button onClick={() => { setOpen(false); reset(); }} className="w-full py-2.5 rounded-xl bg-edn-primary text-edn-on-primary font-semibold">Concluir</button>
          </div>
        ) : null}

        {/* itens confirmáveis */}
        {!fit && rows.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-bold text-zinc-300">Refeição identificada — revise e confirme</p>
            {rows.map((r, i) => (
              <div key={i} className="flex items-center gap-2 rounded-lg bg-black/30 border border-white/[0.06] p-2">
                <div className="flex-1 min-w-0">
                  <p className="text-[12px] text-zinc-100 truncate"><span aria-hidden="true">{confDot(r.confidence)}</span> {r.name}{r.confidence != null && <span className="sr-only"> (confiança {r.confidence >= 0.8 ? 'alta' : r.confidence >= 0.55 ? 'média' : 'baixa'})</span>}</p>
                  {r.aiName && r.aiName.toLowerCase() !== r.name.toLowerCase() && <p className="text-[11px] text-zinc-500">na foto: “{r.aiName}”</p>}
                  {(r.alternatives?.length ?? 0) > 1 && (
                    <select aria-label={`Trocar ${r.name} por outro alimento da base`} value="" onChange={(e) => { const alt = r.alternatives?.[Number(e.target.value)]; if (alt) swapFood(i, alt); }} className="mt-1 w-full rounded bg-zinc-800 p-1 text-[11px] text-zinc-200">
                      <option value="">Não é isso? Trocar por…</option>
                      {r.alternatives!.map((a, k) => a.name !== r.name && <option key={k} value={k}>{a.name} · {a.calories} kcal/{a.serving_size ?? 100}{a.serving_unit ?? 'g'}</option>)}
                    </select>
                  )}
                  <div className="flex items-center gap-1 mt-1">
                    <input type="number" inputMode="decimal" aria-label={`Quantidade de ${r.name}`} value={r.quantity} onChange={e=>setRows(x=>x.map((y,j)=>j===i?{...y,quantity:Number(e.target.value)}:y))} className="w-16 bg-zinc-800 rounded p-1 text-xs text-zinc-100" />
                    <select aria-label={`Unidade de ${r.name}`} value={r.unit} onChange={e=>{ const to = e.target.value; setRows(x=>x.map((y,j)=>j===i?{...y,unit:to,quantity: wave5 ? convertQty(y.name, y.quantity, y.unit, to) : y.quantity, baseQty: wave5 && y.baseQty != null ? convertQty(y.name, y.baseQty, y.unit, to) : y.baseQty}:y)); }} className="bg-zinc-800 rounded p-1 text-xs text-zinc-100">
                      {UNITS.map(u=><option key={u} value={u}>{UNIT_PT[u]}</option>)}
                    </select>
                    <select aria-label={`Preparo de ${r.name}`} value={PREPS.find(([k]) => k && (r.preparation ?? '').toLowerCase().includes(k.slice(0, 5)))?.[0] ?? ''} onChange={e=>setRows(x=>x.map((y,j)=>j===i?{...y,preparation:e.target.value||null}:y))} className="bg-zinc-800 rounded p-1 text-xs text-zinc-100">
                      {PREPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                    {!['g', 'ml'].includes(r.unit) && (() => { const h = householdGrams(r.name, r.unit, 'media'); return h ? <span className={`text-[10px] ${h.specific ? 'text-zinc-400' : 'text-amber-300'}`} title={h.label}>≈ {Math.round(h.grams * (r.quantity || 0))} g{h.specific ? '' : ' (genérico)'}</span> : null; })()}
                    {r.calories === 0 && !r.origin && <button type="button" onClick={() => fetchOnline(i)} disabled={onlineBusy === i} className="text-[11px] font-semibold text-sky-300 underline-offset-2 hover:underline min-h-[32px] px-1 disabled:opacity-50">{onlineBusy === i ? 'buscando…' : 'sem base — buscar online'}</button>}
                    {r.origin && <Badge origin={r.origin} level={r.qualityLevel} />}
                    {r.ambiguous && r.calories === 0 && <span className="text-[10px] text-amber-300">dois candidatos parecidos — escolha acima</span>}
                  </div>
                  {(() => { const c = previewItemFor(i); if (!c) return null; const low = c.confidence != null && c.confidence < 0.55; return (
                    <p className="mt-0.5 text-[10px] tabular-nums text-zinc-400">{c.calories_kcal} kcal{c.range ? ` · ${c.range.calories_kcal[0]}–${c.range.calories_kcal[1]}` : ''} · {c.protein_g} g P{low ? <span className="ml-1 text-amber-300">· confira a porção</span> : null}{r.evidence?.length ? <span className="ml-1 text-zinc-600">· {r.evidence.slice(0, 2).join(', ')}</span> : null}</p>
                  ); })()}
                  {r.method === 'package' && r.packageQty ? <ConsumptionFraction packageQty={r.packageQty} unit={r.unit} value={r.quantity} onChange={(q) => setRows((x) => x.map((y, j) => (j === i ? { ...y, quantity: q } : y)))} />
                    : wave5 && (r.baseQty ?? 0) > 0 ? (
                      /* Onda 5 · N-03: "comi metade" sem fazer conta */
                      <div className="mt-1 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={`Quanto de ${r.name} você comeu`}>
                        <span className="text-xs text-zinc-500">comi:</span>
                        {([['tudo', 1], ['¾', 0.75], ['metade', 0.5], ['¼', 0.25]] as [string, number][]).map(([l, f]) => { const q = (r.unit === 'g' || r.unit === 'ml') ? Math.round((r.baseQty as number) * f) : Math.round((r.baseQty as number) * f * 4) / 4; const on = Math.abs(q - r.quantity) < 0.01; return (
                          <button key={l} type="button" role="radio" aria-checked={on} onClick={() => setRows((x) => x.map((y, j) => (j === i ? { ...y, quantity: q } : y)))} className={`rounded-full border px-2.5 min-h-[32px] text-xs ${on ? 'border-edn-primary text-edn-primary' : 'border-zinc-700 text-zinc-300'}`}>{l}</button>
                        ); })}
                      </div>
                    ) : null}
                </div>
                {wave5 && <button type="button" onClick={() => toggleFav(r.name)} aria-pressed={favs.includes(r.name.toLowerCase())} aria-label={favs.includes(r.name.toLowerCase()) ? `Tirar ${r.name} dos favoritos` : `Favoritar ${r.name}`} className={`p-2 min-h-[44px] ${favs.includes(r.name.toLowerCase()) ? 'text-edn-primary' : 'text-zinc-500 hover:text-zinc-200'}`}><Star className="h-4 w-4" fill={favs.includes(r.name.toLowerCase()) ? 'currentColor' : 'none'} /></button>}
                <button onClick={()=>setRows(x=>x.filter((_,j)=>j!==i))} aria-label={`Remover ${r.name}`} className="p-2 min-h-[44px] text-zinc-500 hover:text-red-400"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            {vision?.clarificationQuestions?.length ? <ClarificationQuestions questions={pickQuestions(vision.clarificationQuestions, 2).filter((q) => rows.some((r) => r.itemId === q.itemId))} answered={answered} onAnswer={answerClarification} /> : null}
            {source === 'photo' && rows.some((r) => r.hidden?.length) ? (
              <HiddenIngredientQuestions hidden={rows.flatMap((r) => r.hidden ?? [])} alreadyFried={rows.some((r) => /frit|empan/i.test(r.preparation ?? ''))} answered={hiddenAnswers}
                onAnswer={(k, a, add) => { setHiddenAnswers((h) => ({ ...h, [k]: a })); if (a === 'sim' && add) addHidden(add.query, add.grams); }} />
            ) : source === 'photo' ? (
              <div className="rounded-lg border border-edn-warning/30 bg-edn-warning/5 p-2">
                <p className="text-[11px] text-edn-warning font-semibold">Pode ter faltado algo que a foto não mostra?</p>
                <div className="mt-1 flex flex-wrap gap-1.5">{HIDDEN.map(([q, l, g]) => <button key={q} type="button" onClick={() => addHidden(q, g)} className="rounded-full border border-zinc-700 px-2.5 py-1 text-[11px] text-zinc-200">+ {l}</button>)}</div>
              </div>
            ) : null}
            {source === 'photo' && images.length > 0 && images.length < 3 && (
              <label className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-700 px-3 text-[11px] text-zinc-200 cursor-pointer">
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />} + outro ângulo (melhora a porção)
                <input type="file" accept="image/*" capture="environment" className="hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) onExtraPhoto(f); }} />
              </label>
            )}
            {wave5 && unpricedCount > 0 && preview && <p className="text-xs text-amber-300">{unpricedCount === 1 ? '1 item ainda sem valor não entra no total.' : `${unpricedCount} itens ainda sem valor não entram no total.`} Escolha o alimento na base ou busque online.</p>}
            {preview && <MealReview calc={preview} rows={wave5 ? pricedIdx.map((i) => rows[i]) : rows} source={source} description={description} notes={notes} knownScale={utensil ? `escala: ${utensil.label}` : (vision?.scaleReferences?.length ? `escala: ${vision.scaleReferences[0]}` : null)} />}
            <button onClick={save} disabled={busy || rows.some(r=>r.calories===0)} className="w-full py-2.5 rounded-xl bg-edn-primary text-edn-on-primary font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50">{busy?<Loader2 className="h-4 w-4 animate-spin" />:<CheckCircle2 className="h-4 w-4" />}Confirmar refeição</button>
          </div>
        )}
      </div>
    </div>
  );
}
