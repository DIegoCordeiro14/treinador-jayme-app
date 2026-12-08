/**
 * Nutrition Calculation Engine (V9.X → Nutrition Vision 3.0) — determinístico.
 * (alimento da base + quantidade + unidade + preparação) → macros.
 * Usado por TODOS os caminhos (foto/voz/texto/manual) para o mesmo resultado.
 * A IA NUNCA fornece macros; ela só identifica o alimento e estima a porção.
 *
 * Vision 3.0 (docs/nutrition-vision-v3/13-NUTRITION-CALCULATION.md):
 *  C1 — a energia declarada pela fonte é preservada; divergência com Atwater 4/4/9 vira FLAG
 *       (`atwater_mismatch`), não substituição. Só estimativa de IA / item marcado como baixa
 *       qualidade é reconciliado pelos macros (álcool, fibra e polióis não cabem em 4/4/9).
 *  C2 — ml↔g só converte com densidade conhecida; sem densidade, assume 1:1 e rebaixa a confiança.
 *  C6 — itens repetidos na mesma refeição recebem `possible_duplicate` (nunca são somados em silêncio).
 *  C7 — faixa por item (quantidade mínima/máxima quando a IA fornece; senão margem pela confiança);
 *       a faixa dos totais é a soma das faixas.
 */

export interface FoodBaseItem {
  id?: string;
  name: string;
  serving_size: number;   // ex.: 100
  serving_unit: string;   // 'g' | 'ml'
  calories: number;       // por serving_size
  protein: number;
  carbohydrates: number;
  fat: number;
  fiber?: number | null;
  /** origem do registro: 'edn_base' | 'taco' | 'tbca' | 'off' | 'ai_estimate' (decide se Atwater pode sobrescrever) */
  origin?: string | null;
  /** densidade g/ml quando conhecida (permite ml↔g com confiança) */
  density_g_ml?: number | null;
  /** bandeiras de qualidade da fonte (ex.: 'low_quality', 'atwater_mismatch') */
  quality_flags?: string[] | null;
  /** gramas por medida caseira ESPECÍFICAS deste alimento (ex.: { colher_sopa: 25 }) — Onda 4 preenche */
  portion_grams?: Record<string, number> | null;
}

export interface MealItemInput {
  food: FoodBaseItem;
  quantity: number;       // quantidade consumida
  unit?: string;          // 'g' | 'ml' | 'un' | 'colher' | 'fatia'...
  preparation?: string | null;
  confidence?: number | null;  // qualidade da identificação (0..1)
  /** faixa estimada pela IA/porção (mesma unidade de `quantity`) — C7 */
  quantity_low?: number | null;
  quantity_high?: number | null;
  /** gramas por unidade já resolvidos pelo motor de porção (sobrepõe a tabela universal) */
  unit_grams?: number | null;
}

export interface CalculatedItem {
  name: string;
  quantity: number;
  unit: string;
  preparation: string | null;
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  confidence: number | null;
  /** avisos determinísticos (C1/C2/C6): nunca mudam o número sem avisar */
  flags: string[];
  /** faixa de kcal do item (C7) — ausente quando a confiança é alta e não há faixa de quantidade */
  range?: { calories_kcal: [number, number] };
  /** quantidade convertida para a unidade da base (g ou ml), antes do teto */
  base_amount?: number;
}

export interface CalculatedMeal {
  items: CalculatedItem[];
  totals: {
    calories_kcal: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number;
    // NU-23/C7: faixa de incerteza (soma das faixas dos itens) quando a confiança não é alta.
    range?: { calories_kcal: [number, number] };
  };
  confidenceLevel: 'alta' | 'moderada' | 'baixa' | null;
  avgConfidence: number | null;
  /** união das flags dos itens (para a tela e a telemetria) */
  flags: string[];
}

// Aproximação UNIVERSAL de unidades caseiras → gramas (fallback; o motor de porção dá o valor por alimento).
export const HOUSEHOLD_GRAMS: Record<string, number> = {
  colher_sopa: 15, colher_cha: 5, xicara: 120, copo: 200, concha: 80,
  fatia: 30, unidade: 50, un: 50, prato: 300, filé: 120, file: 120, escumadeira: 60,
};

/** Fator multiplicador do preparo (só quando não há entrada específica na base). */
function preparationFactor(preparation: string | null | undefined): number {
  const p = (preparation ?? '').toLowerCase();
  if (/frit/.test(p)) return 1.35;   // absorção de óleo
  if (/empanad|milanesa/.test(p)) return 1.5;
  if (/refogad|saltead/.test(p)) return 1.1;
  return 1;                          // grelhado/cozido/assado/cru: base
}

// Apelidos "soltos" de medidas caseiras (NU-19): uma "colher" sem qualificador é
// interpretada como colher de sopa; "xícara"/"copo" pelo valor padrão.
const HOUSEHOLD_ALIAS: Record<string, string> = {
  colher: 'colher_sopa', colheres: 'colher_sopa', colher_de_sopa: 'colher_sopa', colheres_de_sopa: 'colher_sopa',
  colher_de_cha: 'colher_cha', colheres_de_cha: 'colher_cha', xicara: 'xicara', xicaras: 'xicara',
  copo: 'copo', copos: 'copo', concha: 'concha', conchas: 'concha', fatia: 'fatia', fatias: 'fatia', unidades: 'un', uni: 'un',
};

/** chave normalizada da unidade: "Colher de Sopa" → "colher_de_sopa" → alias "colher_sopa" */
export function unitKey(unit: string): string {
  const k = unit.toLowerCase().trim().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '_');
  return HOUSEHOLD_ALIAS[k] ?? k;
}

const ATWATER_TOLERANCE = 0.25;

/** Converte a quantidade informada para a unidade da base (g/ml). */
function toBaseAmount(quantity: number, input: MealItemInput): { amount: number; known: boolean; flags: string[]; confidenceCap: number | null } {
  const food = input.food;
  const servingUnit = (food.serving_unit ?? 'g').toLowerCase().trim();
  const u = (input.unit ?? food.serving_unit ?? 'g').toLowerCase().trim();
  const flags: string[] = [];

  if (u === servingUnit) return { amount: quantity, known: true, flags, confidenceCap: null };

  // C2: g ↔ ml
  if ((u === 'g' || u === 'ml') && (servingUnit === 'g' || servingUnit === 'ml')) {
    const d = food.density_g_ml;
    if (d && d > 0) {
      flags.push('density_converted');
      return { amount: u === 'ml' ? quantity * d : quantity / d, known: true, flags, confidenceCap: null };
    }
    // sem densidade: 1 ml ≡ 1 g é uma suposição — fica visível e rebaixa a confiança
    flags.push('unit_mismatch_no_density');
    return { amount: quantity, known: true, flags, confidenceCap: 0.5 };
  }
  if (u === 'g' || u === 'ml') {
    // base por unidade/porção (ex.: 'un') recebendo gramas: não dá para converter sem o peso da unidade
    flags.push('unit_mismatch');
    return { amount: quantity * (food.serving_size || 1), known: false, flags, confidenceCap: 0.5 };
  }

  const key = unitKey(u);
  if (input.unit_grams && input.unit_grams > 0) return { amount: quantity * input.unit_grams, known: true, flags, confidenceCap: null };
  const specific = food.portion_grams?.[key];
  if (specific && specific > 0) return { amount: quantity * specific, known: true, flags, confidenceCap: null };
  const grams = HOUSEHOLD_GRAMS[key];
  if (grams) { flags.push('household_generic'); return { amount: quantity * grams, known: true, flags, confidenceCap: null }; }
  // unidade desconhecida: não tratamos silenciosamente como gramas — assumimos a porção
  // padrão da base e sinalizamos baixa confiança.
  flags.push('unit_unknown');
  return { amount: quantity * (food.serving_size || 1), known: false, flags, confidenceCap: 0.5 };
}

function isUntrustedSource(f: FoodBaseItem): boolean {
  if ((f.origin ?? '').toLowerCase() === 'ai_estimate') return true;
  return (f.quality_flags ?? []).includes('low_quality');
}

export function calculateItem(input: MealItemInput): CalculatedItem {
  const f = input.food;
  const qty = Math.max(0, Number.isFinite(input.quantity) ? input.quantity : 0); // NU-20: sem quantidade negativa
  const base0 = toBaseAmount(qty, input);
  const flags = [...base0.flags];
  const PLAUSIBLE_MAX_G = 1500; // NU-21: teto por item (uma refeição não tem 5 kg de um alimento)
  if (base0.amount > PLAUSIBLE_MAX_G) flags.push('capped_1500');
  const baseAmount = Math.min(base0.amount, PLAUSIBLE_MAX_G);
  const baseRatio = f.serving_size > 0 ? baseAmount / f.serving_size : 0;

  // C1 (ex-NU-22): energia declarada é preservada; divergência com Atwater vira flag.
  // Só fonte não confiável (estimativa de IA / baixa qualidade) é reconciliada pelos macros.
  const atwaterBase = (f.protein ?? 0) * 4 + (f.carbohydrates ?? 0) * 4 + (f.fat ?? 0) * 9;
  const declaredBase = f.calories ?? 0;
  const mismatch = atwaterBase > 0 && Math.abs(declaredBase - atwaterBase) / atwaterBase > ATWATER_TOLERANCE;
  let caloriesPerBase = declaredBase;
  if (mismatch) {
    if (isUntrustedSource(f)) { caloriesPerBase = atwaterBase; flags.push('atwater_reconciled'); }
    else flags.push('atwater_mismatch');
  }

  // NU-18: a fritura adiciona ÓLEO — aumenta GORDURA e calorias, não proteína/carbo.
  // Se o alimento da base já é frito/empanado, não aplica o fator de novo (evita dupla contagem).
  const alreadyFried = /frit|empanad|milanesa|à\s*dorê|a\s*dore/i.test(f.name);
  const prep = alreadyFried ? 1 : preparationFactor(input.preparation);
  if (alreadyFried && preparationFactor(input.preparation) > 1) flags.push('preparation_already_in_food');
  const r = (n: number | undefined) => Math.round((n ?? 0) * baseRatio * 10) / 10;

  const protein = r(f.protein);
  const carbs = r(f.carbohydrates);
  const baseFat = (f.fat ?? 0) * baseRatio;
  const extraFat = baseFat * (prep - 1);            // gordura absorvida do óleo
  const fat = Math.round((baseFat + extraFat) * 10) / 10;
  const kcalFor = (ratio: number) => Math.round(caloriesPerBase * ratio + (f.fat ?? 0) * ratio * (prep - 1) * 9);
  const calories = kcalFor(baseRatio);

  // confiança: rebaixada quando a unidade é desconhecida (NU-19) ou a conversão foi suposta (C2)
  let confidence: number | null = base0.known ? (input.confidence ?? null) : Math.min(input.confidence ?? 0.5, 0.5);
  if (base0.confidenceCap != null) confidence = Math.min(confidence ?? base0.confidenceCap, base0.confidenceCap);

  // C7: faixa por item
  let range: CalculatedItem['range'];
  const lo = input.quantity_low, hi = input.quantity_high;
  if (qty > 0 && lo != null && hi != null && Number.isFinite(lo) && Number.isFinite(hi) && hi >= lo && lo >= 0) {
    range = { calories_kcal: [kcalFor(baseRatio * (lo / qty)), kcalFor(baseRatio * (hi / qty))] };
  } else if (confidence != null && confidence < 0.8) {
    const margin = confidence < 0.55 ? 0.25 : 0.15;
    range = { calories_kcal: [Math.round(calories * (1 - margin)), Math.round(calories * (1 + margin))] };
  }

  return {
    name: f.name,
    quantity: qty,
    unit: input.unit ?? f.serving_unit ?? 'g',
    preparation: input.preparation ?? null,
    calories_kcal: calories,
    protein_g: protein,
    carbs_g: carbs,
    fat_g: fat,
    fiber_g: r(f.fiber ?? 0),
    confidence,
    flags,
    ...(range ? { range } : {}),
    base_amount: Math.round(base0.amount * 10) / 10,
  };
}

export function confidenceLabel(c: number): 'alta' | 'moderada' | 'baixa' {
  if (c >= 0.8) return 'alta';
  if (c >= 0.55) return 'moderada';
  return 'baixa';
}

function dupKey(name: string): string {
  return name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function calculateMeal(items: MealItemInput[]): CalculatedMeal {
  const calc = items.map(calculateItem);
  // C6: mesmo alimento duas vezes na refeição → marca (a tela pergunta; nunca soma em silêncio)
  const seen = new Map<string, number>();
  calc.forEach((it, idx) => {
    const k = dupKey(it.name);
    if (seen.has(k)) { it.flags.push('possible_duplicate'); calc[seen.get(k)!].flags.includes('possible_duplicate') || calc[seen.get(k)!].flags.push('possible_duplicate'); }
    else seen.set(k, idx);
  });
  const totals = calc.reduce((t, i) => ({
    calories_kcal: t.calories_kcal + i.calories_kcal,
    protein_g: Math.round((t.protein_g + i.protein_g) * 10) / 10,
    carbs_g: Math.round((t.carbs_g + i.carbs_g) * 10) / 10,
    fat_g: Math.round((t.fat_g + i.fat_g) * 10) / 10,
    fiber_g: Math.round((t.fiber_g + i.fiber_g) * 10) / 10,
  }), { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 });
  const confs = calc.map(i => i.confidence).filter((c): c is number => c != null);
  const avg = confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : null;
  // NU-23/C7: a faixa dos totais é a soma das faixas dos itens (item sem faixa entra como valor pontual).
  const totalsOut = { ...totals } as CalculatedMeal['totals'];
  if (calc.some(i => i.range)) {
    const lo = calc.reduce((a, i) => a + (i.range ? i.range.calories_kcal[0] : i.calories_kcal), 0);
    const hi = calc.reduce((a, i) => a + (i.range ? i.range.calories_kcal[1] : i.calories_kcal), 0);
    if (lo !== hi) totalsOut.range = { calories_kcal: [lo, hi] };
  }
  const flags = Array.from(new Set(calc.flatMap(i => i.flags)));
  return { items: calc, totals: totalsOut, avgConfidence: avg, confidenceLevel: avg != null ? confidenceLabel(avg) : null, flags };
}

/** Texto curto, em PT-BR direto, para cada flag (a tela mostra; o Coach explica). */
export const FLAG_LABEL: Record<string, string> = {
  atwater_mismatch: 'Calorias da fonte não batem com os macros (pode ter álcool, fibra ou erro de rótulo).',
  atwater_reconciled: 'Calorias recalculadas pelos macros (fonte estimada).',
  density_converted: 'Convertido entre ml e g pela densidade do alimento.',
  unit_mismatch_no_density: 'Medida em ml para alimento por grama: assumido 1 ml = 1 g.',
  unit_mismatch: 'Unidade não conversível para esta base; usada a porção padrão.',
  unit_unknown: 'Medida não reconhecida; usada a porção padrão da base.',
  household_generic: 'Medida caseira genérica (não específica deste alimento).',
  capped_1500: 'Quantidade limitada a 1,5 kg por item.',
  preparation_already_in_food: 'O alimento da base já é frito/empanado: o preparo não foi aplicado de novo.',
  possible_duplicate: 'Item repetido na refeição — confirme se são porções diferentes.',
};

// ─── Comparação refeição/consumo × meta (§13/§35) ────────────────────────────
export interface MacroTargets { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null }
export type MacroStatus = 'ok' | 'below' | 'above';
export interface MealComparison {
  status: Record<'calories' | 'protein' | 'carbs' | 'fat', MacroStatus | 'na'>;
  messages: string[];
}

/** Compara valores consumidos com a meta (tolerância ±15%). Não altera a dieta — só interpreta. */
export function compareToTargets(
  consumed: { kcal: number; protein: number; carbs: number; fat: number },
  target: MacroTargets,
  tol = 0.15,
): MealComparison {
  const cmp = (v: number, t: number | null): MacroStatus | 'na' => {
    if (t == null || t <= 0) return 'na';
    if (v < t * (1 - tol)) return 'below';
    if (v > t * (1 + tol)) return 'above';
    return 'ok';
  };
  const status = { calories: cmp(consumed.kcal, target.kcal), protein: cmp(consumed.protein, target.protein), carbs: cmp(consumed.carbs, target.carbs), fat: cmp(consumed.fat, target.fat) };
  const messages: string[] = [];
  if (status.protein === 'below') messages.push('Proteína abaixo do planejado.');
  if (status.carbs === 'below') messages.push('Carboidrato abaixo do planejado.');
  if (status.calories === 'below') messages.push('Calorias abaixo da estratégia do dia.');
  if (status.calories === 'above') messages.push('Calorias acima da estratégia do dia.');
  return { status, messages };
}
