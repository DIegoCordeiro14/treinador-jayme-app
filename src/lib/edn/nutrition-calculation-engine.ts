/**
 * Nutrition Calculation Engine (V9.X) — determinístico.
 * (alimento da base + quantidade + unidade + preparação) → macros.
 * Usado por TODOS os caminhos (foto/voz/texto/manual) para o mesmo resultado.
 * A IA NUNCA fornece macros; ela só identifica o alimento e estima a porção.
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
}

export interface MealItemInput {
  food: FoodBaseItem;
  quantity: number;       // quantidade consumida
  unit?: string;          // 'g' | 'ml' | 'un' | 'colher' | 'fatia'...
  preparation?: string | null;
  confidence?: number | null;  // qualidade da identificação (0..1)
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
}

export interface CalculatedMeal {
  items: CalculatedItem[];
  totals: {
    calories_kcal: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number;
    // NU-23: faixa de incerteza (± margem) quando a confiança não é alta.
    range?: { calories_kcal: [number, number] };
  };
  confidenceLevel: 'alta' | 'moderada' | 'baixa' | null;
  avgConfidence: number | null;
}

// Aproximação de unidades caseiras → gramas (quando a base é por g/ml).
const HOUSEHOLD_GRAMS: Record<string, number> = {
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
  colher: 'colher_sopa', colheres: 'colher_sopa', xicara: 'xicara', xicaras: 'xicara',
  copo: 'copo', copos: 'copo', concha: 'concha', fatia: 'fatia', fatias: 'fatia',
};

/** Converte a quantidade informada para a unidade da base (g/ml). Retorna {amount, known}. */
function toBaseAmount(quantity: number, unit: string | undefined, food: FoodBaseItem): { amount: number; known: boolean } {
  const u = (unit ?? food.serving_unit ?? 'g').toLowerCase().trim();
  if (u === food.serving_unit || (u === 'g' && food.serving_unit === 'g') || (u === 'ml' && food.serving_unit === 'ml') || u === 'g' || u === 'ml') return { amount: quantity, known: true };
  const key = u.replace(/\s+/g, '_').replace(/ç/g, 'c').replace(/í/g, 'i').replace(/á/g, 'a');
  const grams = HOUSEHOLD_GRAMS[key] ?? HOUSEHOLD_GRAMS[HOUSEHOLD_ALIAS[key] ?? ''];
  if (grams) return { amount: quantity * grams, known: true };
  // unidade desconhecida: não tratamos silenciosamente como gramas — assumimos a porção
  // padrão da base e sinalizamos baixa confiança.
  return { amount: quantity * (food.serving_size || 1), known: false };
}

export function calculateItem(input: MealItemInput): CalculatedItem {
  const f = input.food;
  const qty = Math.max(0, Number.isFinite(input.quantity) ? input.quantity : 0); // NU-20: sem quantidade negativa
  const base0 = toBaseAmount(qty, input.unit, f);
  const known = base0.known;
  const PLAUSIBLE_MAX_G = 1500; // NU-21: teto por item (uma refeição não tem 5 kg de um alimento)
  const baseAmount = Math.min(base0.amount, PLAUSIBLE_MAX_G);
  const baseRatio = f.serving_size > 0 ? baseAmount / f.serving_size : 0;

  // NU-22: se as calorias declaradas da base divergem muito do cálculo por macros
  // (Atwater 4/4/9), confia nos macros — evita um item "50 kcal" com 290 kcal de macros.
  const atwaterBase = (f.protein ?? 0) * 4 + (f.carbohydrates ?? 0) * 4 + (f.fat ?? 0) * 9;
  const declaredBase = f.calories ?? 0;
  const caloriesPerBase = atwaterBase > 0 && Math.abs(declaredBase - atwaterBase) / atwaterBase > 0.25
    ? atwaterBase
    : declaredBase;

  // NU-18: a fritura adiciona ÓLEO — aumenta GORDURA e calorias, não proteína/carbo.
  // Se o alimento da base já é frito/empanado, não aplica o fator de novo (evita dupla contagem).
  const alreadyFried = /frit|empanad|milanesa|à\s*dorê|a\s*dore/i.test(f.name);
  const prep = alreadyFried ? 1 : preparationFactor(input.preparation);
  const r = (n: number | undefined) => Math.round((n ?? 0) * baseRatio * 10) / 10;

  const protein = r(f.protein);
  const carbs = r(f.carbohydrates);
  const baseFat = (f.fat ?? 0) * baseRatio;
  const extraFat = baseFat * (prep - 1);            // gordura absorvida do óleo
  const fat = Math.round((baseFat + extraFat) * 10) / 10;
  const calories = Math.round(caloriesPerBase * baseRatio + extraFat * 9); // base (reconciliada) + kcal do óleo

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
    // confiança rebaixada quando a unidade é desconhecida (NU-19)
    confidence: known ? (input.confidence ?? null) : Math.min(input.confidence ?? 0.5, 0.5),
  };
}

export function confidenceLabel(c: number): 'alta' | 'moderada' | 'baixa' {
  if (c >= 0.8) return 'alta';
  if (c >= 0.55) return 'moderada';
  return 'baixa';
}

export function calculateMeal(items: MealItemInput[]): CalculatedMeal {
  const calc = items.map(calculateItem);
  const totals = calc.reduce((t, i) => ({
    calories_kcal: t.calories_kcal + i.calories_kcal,
    protein_g: Math.round((t.protein_g + i.protein_g) * 10) / 10,
    carbs_g: Math.round((t.carbs_g + i.carbs_g) * 10) / 10,
    fat_g: Math.round((t.fat_g + i.fat_g) * 10) / 10,
    fiber_g: Math.round((t.fiber_g + i.fiber_g) * 10) / 10,
  }), { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 });
  const confs = calc.map(i => i.confidence).filter((c): c is number => c != null);
  const avg = confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : null;
  // NU-23: com confiança < alta, os totais carregam uma faixa (± margem ~15–25%).
  const totalsOut = { ...totals } as CalculatedMeal['totals'];
  if (avg != null && avg < 0.8) {
    const margin = avg < 0.55 ? 0.25 : 0.15;
    totalsOut.range = { calories_kcal: [Math.round(totals.calories_kcal * (1 - margin)), Math.round(totals.calories_kcal * (1 + margin))] };
  }
  return { items: calc, totals: totalsOut, avgConfidence: avg, confidenceLevel: avg != null ? confidenceLabel(avg) : null };
}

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
