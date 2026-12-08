// Food Portion Estimation Engine (Nutrition Vision 3.0 · doc 10). Puro, determinístico.
// Converte "como o atleta descreveu/como a foto mostra" em gramas COM faixa, método, evidência e confiança.
// Nunca inventa precisão: sem base para estimar devolve null e needsReview.
import { CATEGORY_DENSITY, GENERIC_HOUSEHOLD, YIELD_RAW_TO_COOKED, EDIBLE_FACTORS, portionFoodFor, normalizeFoodKeyText, type PortionFood } from './portion-tables';
import { unitKey } from '../edn/nutrition-calculation-engine';

export type Confidence = 'alta' | 'moderada' | 'baixa';
export type PortionMethod = 'scale' | 'package' | 'recipe' | 'household' | 'volume_geometric' | 'visual_ai' | 'prior_blend' | 'unknown';
export type Fill = 'rasa' | 'media' | 'cheia';

export interface PortionEstimate {
  grams: number | null;
  ml?: number | null;
  range: [number, number] | null;
  method: PortionMethod;
  evidence: string[];
  limitations: string[];
  confidence: Confidence;
  needsReview: boolean;
  /** gramas por unidade usados (para o motor: unit_grams) */
  unitGrams?: number | null;
  foodKey?: string | null;
}

export interface PortionInput {
  foodName: string;
  category?: string | null;
  /** quantidade informada pelo atleta (balança/embalagem/receita) */
  measured?: { grams?: number | null; ml?: number | null; kind: 'scale' | 'package' | 'recipe' } | null;
  /** medida caseira: "2 colheres de sopa cheias" */
  household?: { measure: string; count: number; fill?: Fill } | null;
  /** estimativa visual do modelo (g) com faixa opcional */
  modelEstimateG?: number | null;
  modelRange?: [number, number] | null;
  /** geometria: fração da área do prato ocupada + classe de altura */
  visual?: { areaFraction?: number | null; heightClass?: 'rasa' | 'media' | 'alta' | null } | null;
  scale?: { kind: 'known' | 'calibrated' | 'approximate' | 'unavailable'; plateDiameterCm?: number | null; containerCapacityMl?: number | null } | null;
  /** histórico pessoal (correções com método ≥ moderado) */
  userPrior?: { medianG: number; n: number; avgWeight: number } | null;
}

const r0 = (n: number) => Math.round(n);
const pct = (g: number, p: number): [number, number] => [r0(g * (1 - p)), r0(g * (1 + p))];
const matches = (re: RegExp, name: string) => re.test(name.toLowerCase()) || re.test(normalizeFoodKeyText(name));

export function densityFor(foodName: string, category?: string | null): { density: number; source: string } | null {
  const f = portionFoodFor(foodName);
  if (f) return { density: f.density_g_ml, source: `${f.key} (${f.densitySource})` };
  const c = category ? CATEGORY_DENSITY[category] : undefined;
  return c ? { density: c, source: `categoria ${category}` } : null;
}

/** Gramas de UMA medida caseira para o alimento (específica → genérica marcada). */
export function householdGrams(foodName: string, measure: string, fill: Fill = 'media'): { grams: number; range: [number, number]; specific: boolean; label: string; food: PortionFood | null } | null {
  const key = unitKey(measure);
  const food = portionFoodFor(foodName);
  const pick = (lo: number, hi: number) => (fill === 'rasa' ? lo : fill === 'cheia' ? hi : Math.round((lo + hi) / 2));
  const entry = food?.household.find((h) => h.measure === key);
  if (entry && food) {
    const g = pick(entry.rasa_g, entry.cheia_g);
    return { grams: g, range: [entry.rasa_g, entry.cheia_g], specific: true, label: `1 ${key.replace(/_/g, ' ')} ${fill} de ${food.key.replace(/_/g, ' ')} ≈ ${g} g`, food };
  }
  const gen = GENERIC_HOUSEHOLD[key];
  if (!gen) return null;
  const g = pick(gen[0], gen[1]);
  return { grams: g, range: [gen[0], gen[1]], specific: false, label: `1 ${key.replace(/_/g, ' ')} ≈ ${g} g (medida genérica)`, food: food ?? null };
}

/** Peso bruto → comestível (osso, casca, caroço). */
export function edibleFromGross(foodName: string, grossG: number): { grams: number; factor: number; label: string } | null {
  const e = EDIBLE_FACTORS.find((x) => matches(x.match, foodName));
  if (!e) return null;
  return { grams: r0(grossG * e.factor), factor: e.factor, label: `${grossG} g bruto ≈ ${r0(grossG * e.factor)} g comestível (fator ${e.factor})` };
}

/** Rendimento cru ↔ cozido. `from` = como foi pesado; `to` = como está a base. */
export function yieldConvert(foodName: string, grams: number, from: 'raw' | 'cooked', to: 'raw' | 'cooked'): { grams: number; factor: number; label: string } | null {
  if (from === to) return { grams, factor: 1, label: 'sem conversão' };
  const y = YIELD_RAW_TO_COOKED.find((x) => matches(x.match, foodName));
  if (!y) return null;
  const factor = from === 'raw' ? y.factor : 1 / y.factor;
  return { grams: r0(grams * factor), factor, label: `${grams} g ${from === 'raw' ? 'cru' : 'cozido'} ≈ ${r0(grams * factor)} g ${to === 'raw' ? 'cru' : 'cozido'} (${y.label})` };
}

const HEIGHT_CM: Record<'rasa' | 'media' | 'alta', number> = { rasa: 1.5, media: 3, alta: 5 };

export function estimatePortion(input: PortionInput): PortionEstimate {
  const evidence: string[] = [], limitations: string[] = [];
  const food = portionFoodFor(input.foodName);
  const foodKey = food?.key ?? null;

  // 1. pesado / embalagem / receita
  if (input.measured && ((input.measured.grams ?? 0) > 0 || (input.measured.ml ?? 0) > 0)) {
    const d = densityFor(input.foodName, input.category);
    let grams = input.measured.grams ?? null;
    const ml = input.measured.ml ?? null;
    if (grams == null && ml != null) {
      if (d) { grams = r0(ml * d.density); evidence.push(`${ml} ml × densidade ${d.density} (${d.source})`); }
      else { limitations.push('volume sem densidade conhecida: 1 ml ≈ 1 g assumido'); grams = ml; }
    }
    const kindPt = { scale: 'pesado na balança', package: 'embalagem', recipe: 'receita' }[input.measured.kind];
    evidence.unshift(kindPt);
    const p = input.measured.kind === 'scale' ? 0.02 : 0.05;
    return { grams, ml, range: grams != null ? pct(grams, p) : null, method: input.measured.kind, evidence, limitations, confidence: 'alta', needsReview: false, foodKey };
  }

  // 2. medida caseira por alimento
  if (input.household && input.household.count > 0) {
    const h = householdGrams(input.foodName, input.household.measure, input.household.fill ?? 'media');
    if (h) {
      const grams = r0(h.grams * input.household.count);
      const range: [number, number] = [r0(h.range[0] * input.household.count), r0(h.range[1] * input.household.count)];
      evidence.push(`${input.household.count} × ${h.label}`);
      if (!h.specific) limitations.push('medida genérica (não específica deste alimento)');
      const base: PortionEstimate = { grams, range, method: 'household', evidence, limitations, confidence: h.specific ? 'moderada' : 'baixa', needsReview: !h.specific, unitGrams: h.grams, foodKey };
      return blendPrior(base, input.userPrior);
    }
    limitations.push(`medida "${input.household.measure}" desconhecida`);
  }

  // 3. volume geométrico com escala
  const sc = input.scale, vis = input.visual;
  if (vis?.areaFraction && vis.areaFraction > 0 && sc && sc.kind !== 'unavailable' && (sc.plateDiameterCm || sc.kind === 'approximate')) {
    const d = densityFor(input.foodName, input.category);
    if (d) {
      const diam = sc.plateDiameterCm ?? 25; // approximate: faixa 22–28 cm
      const areaCm2 = Math.PI * (diam / 2) ** 2 * vis.areaFraction;
      const h = HEIGHT_CM[vis.heightClass ?? 'media'];
      const ml = areaCm2 * h;
      const grams = r0(ml * d.density);
      evidence.push(`${Math.round(vis.areaFraction * 100)}% de prato de ${diam} cm × altura ${h} cm ≈ ${r0(ml)} ml × densidade ${d.density}`);
      let range = pct(grams, 0.25);
      const confidence: Confidence = sc.kind === 'approximate' ? 'baixa' : 'moderada';
      if (sc.kind === 'approximate') { range = [r0(grams * (22 / 25) ** 2 * 0.75), r0(grams * (28 / 25) ** 2 * 1.25)]; limitations.push('prato sem referência: diâmetro assumido 22–28 cm'); }
      const base: PortionEstimate = { grams, ml: r0(ml), range, method: 'volume_geometric', evidence, limitations, confidence, needsReview: confidence === 'baixa', foodKey };
      return blendPrior(base, input.userPrior);
    }
    limitations.push('sem densidade para converter volume em gramas');
  }

  // 4. estimativa visual do modelo
  if (input.modelEstimateG != null && input.modelEstimateG >= 0) {
    const g = r0(input.modelEstimateG);
    const noScale = !sc || sc.kind === 'unavailable';
    const minP = noScale ? 0.4 : 0.3;
    let range: [number, number] = pct(g, minP);
    if (input.modelRange && input.modelRange[0] <= input.modelRange[1]) range = [Math.min(range[0], r0(input.modelRange[0])), Math.max(range[1], r0(input.modelRange[1]))];
    evidence.push('estimativa visual do modelo');
    if (noScale) limitations.push('sem referência de escala na foto');
    const base: PortionEstimate = { grams: g, range, method: 'visual_ai', evidence, limitations, confidence: 'baixa', needsReview: true, foodKey };
    return blendPrior(base, input.userPrior);
  }

  limitations.push('sem quantidade: informe peso, medida caseira ou escolha uma porção');
  return { grams: null, range: null, method: 'unknown', evidence, limitations, confidence: 'baixa', needsReview: true, foodKey };
}

/** BLOCO 48: prior pessoal só com n ≥ 3 e peso médio ≥ 0,5; blend 60/40; faixa = união. Nunca substitui a foto. */
function blendPrior(base: PortionEstimate, prior?: PortionInput['userPrior']): PortionEstimate {
  if (!prior || prior.n < 3 || prior.avgWeight < 0.5 || base.grams == null) return base;
  const grams = r0(0.6 * base.grams + 0.4 * prior.medianG);
  const lo = Math.min(base.range?.[0] ?? grams, prior.medianG), hi = Math.max(base.range?.[1] ?? grams, prior.medianG);
  return { ...base, grams, range: [r0(lo), r0(hi)], method: 'prior_blend', evidence: [...base.evidence, `você costuma registrar ${r0(prior.medianG)} g (${prior.n} confirmações)`], confidence: base.confidence === 'baixa' ? 'moderada' : base.confidence };
}

/** Peso do método de confirmação para o aprendizado pessoal (doc 16). */
export const METHOD_WEIGHT: Record<string, number> = { scale: 1.0, package: 1.0, recipe: 1.0, household: 0.6, visual_user: 0.3 };

/** Prior pessoal a partir das correções gravadas (food_portion_corrections) ou das preferências. */
export function priorFromCorrections(rows: { corrected_quantity: number | string; method: string }[]): PortionInput['userPrior'] {
  const valid = rows.filter((r) => Number(r.corrected_quantity) > 0 && METHOD_WEIGHT[r.method] != null);
  if (valid.length < 3) return null;
  const vals = valid.map((r) => Number(r.corrected_quantity)).sort((a, b) => a - b);
  const medianG = vals[Math.floor(vals.length / 2)];
  const avgWeight = valid.reduce((a, r) => a + METHOD_WEIGHT[r.method], 0) / valid.length;
  return { medianG, n: valid.length, avgWeight };
}
