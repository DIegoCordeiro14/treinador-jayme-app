// Qualidade de um registro de alimento ANTES de entrar na base ou de ser oferecido ao atleta.
// Puro (sem rede). Regra: 'low' nunca é gravado como cache do Open Food Facts e é mostrado com aviso.
// Referência: docs/nutrition-vision-v3/05-FOOD-DATABASE-QUALITY.md e 12-FOOD-MATCHING-ENGINE.md.
import type { FoodHit } from './food-search';

export type QualityLevel = 'high' | 'medium' | 'low';
export interface FoodQuality { level: QualityLevel; flags: string[] }

const ATWATER_TOL = 0.25;

export function atwaterKcal(f: Pick<FoodHit, 'protein' | 'carbohydrates' | 'fat'>): number {
  return (f.protein ?? 0) * 4 + (f.carbohydrates ?? 0) * 4 + (f.fat ?? 0) * 9;
}

/** Avalia um alimento por 100 g/ml. Não altera números — só rotula. */
export function assessFoodQuality(f: FoodHit): FoodQuality {
  const flags: string[] = [];
  const macros = (f.protein ?? 0) + (f.carbohydrates ?? 0) + (f.fat ?? 0);
  const atw = atwaterKcal(f);

  if (macros > 100.5) flags.push('macros_over_100g');
  if (f.calories === 0 && macros > 2) flags.push('zero_kcal_with_macros');
  if (atw > 20 && Math.abs(f.calories - atw) / atw > ATWATER_TOL) flags.push('atwater_mismatch');
  if (f.calories > 0 && atw === 0 && f.calories > 60) flags.push('kcal_without_macros'); // ex.: bebida alcoólica sem macros é legítimo até ~60
  // bebida com > 300 kcal/100 ml não existe — exceto óleos/azeites (gordura ≈ 100 g/100 ml), que são líquidos legítimos
  if (f.serving_unit === 'ml' && f.calories > 300 && (f.fat ?? 0) < 50) flags.push('implausible_liquid_kcal');
  if ((f.protein ?? 0) > 95 || (f.fat ?? 0) > 100.5 || (f.carbohydrates ?? 0) > 100.5) flags.push('macro_out_of_range');
  if (f.name.split(/\s+/).length > 12) flags.push('name_too_long');
  if (f.origin === 'off' && !f.brand) flags.push('no_brand');
  if (f.origin === 'off' && f.fiber == null && f.sodium == null && f.sugar == null) flags.push('incomplete_profile');
  if (f.origin === 'ai_estimate') flags.push('ai_estimate');

  const hard = ['macros_over_100g', 'zero_kcal_with_macros', 'implausible_liquid_kcal', 'macro_out_of_range'];
  let level: QualityLevel = 'high';
  if (flags.some((x) => hard.includes(x)) || flags.includes('ai_estimate')) level = 'low';
  else if (flags.includes('atwater_mismatch') && f.origin === 'off') level = 'low'; // OFF é colaborativo: rótulo ou digitação errada
  else if (flags.length) level = 'medium';
  if (level === 'low' && !flags.includes('low_quality')) flags.push('low_quality');
  return { level, flags };
}

/** Pode entrar na base própria como cache do OFF? */
export function isCacheable(f: FoodHit): boolean {
  if (f.origin !== 'off') return false;
  const q = f.quality ?? assessFoodQuality(f);
  return q.level !== 'low' && !!f.external_code && /^\d{6,14}$/.test(f.external_code);
}

/** Anexa a avaliação ao hit (sem mutar o original). */
export function withQuality(f: FoodHit): FoodHit {
  return { ...f, quality: assessFoodQuality(f) };
}
