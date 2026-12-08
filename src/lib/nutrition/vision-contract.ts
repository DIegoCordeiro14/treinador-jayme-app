// Contrato de saída do reconhecimento visual (Nutrition Vision 3.0 · doc 14). Puro.
// A IA identifica, localiza, lê rótulo e estima porção COM JUSTIFICATIVA; nunca kcal/macros.
// `toLegacyItems` mantém o formato antigo (`items[]` com candidate_name/estimated_quantity/unit/preparation/confidence)
// que o meal-logger e o bench já consomem — mais os campos novos como extras.
import { z } from 'zod';

export const PROMPT_VERSION = 'nv3-p1';

const Conf = z.enum(['alta', 'moderada', 'baixa']);

export const VisionItem = z.object({
  itemId: z.string().regex(/^i\d+$/).describe('id local da análise (i1, i2…), nunca id de catálogo'),
  detectedName: z.string().min(1).max(80).describe('como o alimento aparece/é chamado na foto ou no texto'),
  normalizedName: z.string().min(1).max(80).describe('nome genérico em pt-BR, minúsculo, sem marca (ex.: "arroz branco cozido")'),
  category: z.enum(['cereal', 'leguminosa', 'carne', 'peixe', 'ovo', 'laticinio', 'hortalica', 'fruta', 'panificado', 'bebida', 'industrializado', 'preparacao', 'gordura', 'molho', 'doce', 'suplemento', 'outro']),
  brand: z.string().max(60).nullable().describe('só com evidência visual/textual; senão null'),
  productLine: z.string().max(60).nullable(),
  productVariant: z.enum(['tradicional', 'zero', 'light', 'diet', 'sem_acucar', 'integral', 'desnatado', 'outro', 'desconhecido']).nullable(),
  flavor: z.string().max(40).nullable(),
  barcodeDigits: z.string().regex(/^\d{8,14}$/).nullable(),
  packageSize: z.object({ value: z.number().positive(), unit: z.enum(['ml', 'g']) }).nullable(),
  candidateFoods: z.array(z.string().max(80)).max(5).describe('nomes alternativos quando ambíguo (frango|peixe)'),
  boundingRegion: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0).max(1), h: z.number().min(0).max(1) }).nullable(),
  preparationMethod: z.enum(['cru', 'cozido', 'grelhado', 'assado', 'frito', 'refogado', 'empanado', 'vapor', 'air_fryer', 'com_molho', 'composto', 'desconhecido']).nullable(),
  isComposite: z.boolean().describe('feijoada, lasanha, pizza: 1 item, não ingredientes'),
  estimatedWeightGrams: z.number().min(0).max(1500).nullable(),
  estimatedVolumeMl: z.number().min(0).max(3000).nullable(),
  weightLowerBound: z.number().min(0).nullable(),
  weightUpperBound: z.number().min(0).nullable(),
  portionMethod: z.enum(['visual', 'package', 'household', 'unknown']),
  identificationConfidence: Conf,
  portionConfidence: Conf,
  preparationConfidence: Conf,
  possibleHiddenIngredients: z.array(z.enum(['oleo', 'azeite', 'manteiga', 'molho', 'maionese', 'acucar', 'mel', 'queijo', 'creme_de_leite', 'farinha'])).max(5),
  evidence: z.array(z.string().max(120)).max(5).describe('o que justifica porção/marca: "lata 473 ml", "rótulo: ZERO SUGAR"'),
  limitations: z.array(z.string().max(120)).max(5),
});
export type VisionItemT = z.infer<typeof VisionItem>;

export const VisionResult = z.object({
  imageQuality: z.object({ usable: z.boolean(), issues: z.array(z.enum(['escura', 'desfocada', 'reflexo', 'cortada', 'longe', 'sem_alimento'])), advice: z.string().max(160).nullable() }),
  context: z.enum(['prato', 'marmita', 'tigela', 'copo_lata', 'embalagem', 'mesa_varios', 'desconhecido']),
  container: z.object({ kind: z.string().max(30).nullable(), estimatedDiameterCm: z.number().nullable(), confidence: Conf }),
  scaleReferences: z.array(z.string().max(60)).max(4),
  items: z.array(VisionItem).max(15),
  clarificationQuestions: z.array(z.object({ itemId: z.string(), question: z.string().max(120), options: z.array(z.string().max(40)).min(2).max(4), impact: z.enum(['alto', 'medio', 'baixo']) })).max(4),
  labelText: z.object({ legible: z.boolean(), brand: z.string().nullable(), productName: z.string().nullable(), netQuantity: z.string().nullable(), servingSize: z.string().nullable(), kcalPerServing: z.number().nullable(), claims: z.array(z.string()).max(6) }).nullable(),
  description: z.string().max(160),
  notes: z.string().max(300),
});
export type VisionResultT = z.infer<typeof VisionResult>;

// ── zod → JSON Schema (subconjunto usado acima) para `tools[].input_schema` ──────────────────────────────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function zodToJsonSchema(schema: z.ZodTypeAny): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const def: any = schema._def;
  const t = def.typeName as string;
  const desc = schema.description ? { description: schema.description } : {};
  switch (t) {
    case 'ZodString': {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const o: any = { type: 'string', ...desc };
      for (const c of def.checks ?? []) { if (c.kind === 'max') o.maxLength = c.value; if (c.kind === 'min') o.minLength = c.value; if (c.kind === 'regex') o.pattern = c.regex.source; }
      return o;
    }
    case 'ZodNumber': {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const o: any = { type: 'number', ...desc };
      for (const c of def.checks ?? []) { if (c.kind === 'max') o.maximum = c.value; if (c.kind === 'min') o[c.inclusive === false ? 'exclusiveMinimum' : 'minimum'] = c.value; }
      return o;
    }
    case 'ZodBoolean': return { type: 'boolean', ...desc };
    case 'ZodEnum': return { type: 'string', enum: def.values, ...desc };
    case 'ZodNullable': { const inner = zodToJsonSchema(def.innerType); return { ...inner, type: Array.isArray(inner.type) ? inner.type : [inner.type ?? 'object', 'null'], ...desc }; }
    case 'ZodOptional': return zodToJsonSchema(def.innerType);
    case 'ZodArray': {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const o: any = { type: 'array', items: zodToJsonSchema(def.type), ...desc };
      if (def.maxLength) o.maxItems = def.maxLength.value; if (def.minLength) o.minItems = def.minLength.value;
      return o;
    }
    case 'ZodObject': {
      const shape = def.shape();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const properties: Record<string, any> = {};
      for (const k of Object.keys(shape)) properties[k] = zodToJsonSchema(shape[k]);
      return { type: 'object', properties, required: Object.keys(shape), additionalProperties: false, ...desc };
    }
    default: return { ...desc };
  }
}

export const VISION_TOOL = {
  name: 'report_meal_analysis',
  description: 'Entrega a análise estruturada da refeição (alimentos, porções com justificativa, marca/variante com evidência, perguntas). Nunca inclui calorias ou macros.',
  input_schema: zodToJsonSchema(VisionResult),
};

// ── Compatibilidade com o formato antigo ────────────────────────────────────────────────────────────────────────────
export const CONF_NUM: Record<'alta' | 'moderada' | 'baixa', number> = { alta: 0.9, moderada: 0.65, baixa: 0.4 };
const PREP_PT: Record<string, string | null> = { cru: 'cru', cozido: 'cozido', grelhado: 'grelhado', assado: 'assado', frito: 'frito', refogado: 'refogado', empanado: 'empanado', vapor: 'cozido', air_fryer: 'assado', com_molho: null, composto: null, desconhecido: null };

export interface LegacyItem {
  candidate_name: string; estimated_quantity: number | null; unit: 'g' | 'ml'; preparation: string | null; confidence: number | null;
  // extras NV3
  itemId: string; quantity_low: number | null; quantity_high: number | null; brand: string | null; variant: string | null; flavor: string | null;
  barcode: string | null; candidate_foods: string[]; hidden: string[]; portion_method: string; evidence: string[]; region: VisionItemT['boundingRegion']; is_composite: boolean;
  search_query: string;
}

/** Nome para a busca na base: genérico + marca + variante (ex.: "monster ultra"), nunca id. */
export function searchQueryFor(it: VisionItemT): string {
  const variant = it.productVariant && !['tradicional', 'outro', 'desconhecido'].includes(it.productVariant) ? it.productVariant.replace('_', ' ') : '';
  const parts = it.brand ? [it.brand, it.productLine ?? '', variant, it.flavor ?? ''] : [it.normalizedName, variant];
  return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().toLowerCase() || it.normalizedName;
}

export function toLegacyItems(r: VisionResultT): LegacyItem[] {
  return r.items.map((it) => {
    const liquid = it.category === 'bebida' || (it.estimatedVolumeMl != null && it.estimatedWeightGrams == null);
    const qty = liquid ? (it.estimatedVolumeMl ?? it.estimatedWeightGrams) : (it.estimatedWeightGrams ?? it.estimatedVolumeMl);
    // confiança do item para o motor: identificação pesa mais, porção rebaixa
    const idc = CONF_NUM[it.identificationConfidence], pc = CONF_NUM[it.portionConfidence];
    const confidence = Math.round(Math.min(idc, (idc + pc) / 2) * 100) / 100;
    return {
      candidate_name: it.normalizedName, estimated_quantity: qty ?? null, unit: liquid ? 'ml' : 'g',
      preparation: it.preparationMethod ? PREP_PT[it.preparationMethod] ?? null : null, confidence,
      itemId: it.itemId, quantity_low: it.weightLowerBound, quantity_high: it.weightUpperBound, brand: it.brand, variant: it.productVariant, flavor: it.flavor,
      barcode: it.barcodeDigits, candidate_foods: it.candidateFoods, hidden: it.possibleHiddenIngredients, portion_method: it.portionMethod, evidence: it.evidence,
      region: it.boundingRegion, is_composite: it.isComposite, search_query: searchQueryFor(it),
    };
  });
}

/** Gatilhos de escalada para o modelo avançado (doc 14, inferência adaptativa). */
export function needsAdvanced(r: VisionResultT): boolean {
  return r.imageQuality.issues.length > 0 || r.items.length >= 4 || r.context === 'mesa_varios';
}
