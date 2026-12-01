// src/lib/ui/bioimpedance-review.ts — revisão de bioimpedância antes de salvar (APEX V14 · M-03).
// Regras puras: data obrigatória e não futura, valores em faixas fisiológicas plausíveis, aviso de duplicata.

export const BIO_RANGES: Record<string, { min: number; max: number; label: string }> = {
  weight_kg: { min: 25, max: 400, label: 'Peso' },
  bmi: { min: 10, max: 80, label: 'IMC' },
  body_fat_pct: { min: 2, max: 75, label: 'Gordura corporal' },
  skeletal_muscle_mass_kg: { min: 10, max: 120, label: 'Músculo esquelético' },
  lean_mass_kg: { min: 15, max: 200, label: 'Massa magra' },
  fat_mass_kg: { min: 1, max: 250, label: 'Massa de gordura' },
  water_pct: { min: 20, max: 80, label: 'Água corporal' },
  protein_pct: { min: 5, max: 30, label: 'Proteína' },
  bone_mass_kg: { min: 0.5, max: 10, label: 'Massa óssea' },
  visceral_fat_level: { min: 1, max: 60, label: 'Gordura visceral' },
  basal_metabolic_rate_kcal: { min: 600, max: 4500, label: 'Metabolismo basal' },
};

export const toNum = (v: string | undefined | null): number | null => {
  if (v == null || String(v).trim() === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

export interface BioReview { errors: string[]; outOfRange: string[] }

/** Erros que impedem salvar: data ausente/futura, nenhum valor, valores fora da faixa plausível. */
export function reviewBioForm(form: Record<string, string>, today: string): BioReview {
  const errors: string[] = [];
  const outOfRange: string[] = [];
  const date = form.measured_at;
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push('Informe a data da medição.');
  else if (date > today) errors.push('A data da medição não pode estar no futuro.');
  let filled = 0;
  for (const [k, r] of Object.entries(BIO_RANGES)) {
    const n = toNum(form[k]);
    if (n == null) continue;
    filled++;
    if (n < r.min || n > r.max) outOfRange.push(k);
  }
  if (!filled) errors.push('Preencha pelo menos um valor.');
  if (outOfRange.length) errors.push(`Valor fora do esperado: ${outOfRange.map((k) => BIO_RANGES[k].label).join(', ')}.`);
  return { errors, outOfRange };
}

/** Avaliação já existente na mesma data com peso e gordura praticamente iguais. */
export function findDuplicate<T extends { measured_at: string; weight_kg?: number | null; body_fat_pct?: number | null }>(
  form: Record<string, string>, existing: T[],
): T | null {
  const w = toNum(form.weight_kg), bf = toNum(form.body_fat_pct);
  return existing.find((b) => String(b.measured_at).slice(0, 10) === form.measured_at
    && (w == null || b.weight_kg == null || Math.abs(Number(b.weight_kg) - w) < 0.15)
    && (bf == null || b.body_fat_pct == null || Math.abs(Number(b.body_fat_pct) - bf) < 0.15)) ?? null;
}
