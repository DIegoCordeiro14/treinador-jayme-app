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

export interface BioReview { errors: string[]; outOfRange: string[]; inconsistencies: string[] }

// ── SF-03a: coerência INTERNA da leitura ─────────────────────────────────────
// Cada valor isolado pode estar na faixa e o conjunto ser impossível: massa
// gorda 30 kg + massa magra 60 kg num corpo de 80 kg, ou 8% de gordura com
// 30 kg de gordura (que dá 37,5%). Isso é a assinatura de OCR trocando dígito
// e de aparelho doméstico fora de calibração — e não há como o app acertar um
// cálculo em cima disso. As tolerâncias são largas de propósito: a conta só
// reclama do que não fecha de jeito nenhum, não de arredondamento.
export const COHERENCE_TOL = {
  /** massa gorda + massa magra vs peso: 2 kg ou 5% do peso, o que for maior. */
  massSumKg: 2,
  massSumPct: 0.05,
  /** %G declarado vs massa gorda/peso. */
  fatPctPp: 5,
  /** IMC declarado vs peso/altura². */
  bmi: 2,
  /** água + gordura não pode passar de 100% do corpo (sobra sempre osso/proteína). */
  waterPlusFatPct: 100,
};

/** Checagens de coerência entre os campos da MESMA leitura. Puro. */
export function checkBioCoherence(form: Record<string, string>, heightCm?: number | null): string[] {
  const out: string[] = [];
  const w = toNum(form.weight_kg), fat = toNum(form.fat_mass_kg), lean = toNum(form.lean_mass_kg);
  const bf = toNum(form.body_fat_pct), bmi = toNum(form.bmi), water = toNum(form.water_pct);
  const smm = toNum(form.skeletal_muscle_mass_kg);

  if (w != null && fat != null && fat >= w) out.push(`massa de gordura (${fat} kg) não pode ser igual ou maior que o peso (${w} kg)`);
  if (w != null && lean != null && lean > w) out.push(`massa magra (${lean} kg) não pode ser maior que o peso (${w} kg)`);
  if (lean != null && smm != null && smm > lean) out.push(`músculo esquelético (${smm} kg) não pode ser maior que a massa magra (${lean} kg)`);

  if (w != null && fat != null && lean != null) {
    const tol = Math.max(COHERENCE_TOL.massSumKg, w * COHERENCE_TOL.massSumPct);
    const sum = fat + lean;
    if (Math.abs(sum - w) > tol) out.push(`massa de gordura + massa magra = ${sum.toFixed(1)} kg, mas o peso informado é ${w} kg`);
  }
  if (w != null && w > 0 && fat != null && bf != null) {
    const derived = (fat / w) * 100;
    if (Math.abs(derived - bf) > COHERENCE_TOL.fatPctPp) out.push(`${fat} kg de gordura em ${w} kg dá ${derived.toFixed(1)}%, mas o percentual informado é ${bf}%`);
  }
  if (w != null && bmi != null && heightCm != null && heightCm > 0) {
    const derived = w / Math.pow(heightCm / 100, 2);
    if (Math.abs(derived - bmi) > COHERENCE_TOL.bmi) out.push(`IMC informado ${bmi}, mas ${w} kg com ${heightCm} cm dá ${derived.toFixed(1)}`);
  }
  if (water != null && bf != null && water + bf > COHERENCE_TOL.waterPlusFatPct) out.push(`água (${water}%) + gordura (${bf}%) passa de 100% do corpo`);

  return out;
}

/** Erros que impedem salvar: data ausente/futura, nenhum valor, valores fora da faixa plausível, leitura incoerente. */
export function reviewBioForm(form: Record<string, string>, today: string, heightCm?: number | null): BioReview {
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
  const inconsistencies = checkBioCoherence(form, heightCm);
  if (inconsistencies.length) errors.push(`Os números não fecham entre si: ${inconsistencies[0]}. Confira o relatório antes de salvar.`);
  return { errors, outOfRange, inconsistencies };
}

// SF-03b: tolerância de duplicata = erro do aparelho. 80,0 kg e 80,2 kg na
// mesma data não são duas avaliações, são a mesma leitura digitada duas vezes
// (ou o OCR rodando de novo). O aviso não bloqueia — o atleta confirma e
// mantém as duas se quiser.
export const DUP_TOLERANCE_KG = 0.5;
export const DUP_TOLERANCE_BF_PP = 1.5;

/** Avaliação já existente na mesma data com peso e gordura praticamente iguais. */
export function findDuplicate<T extends { measured_at: string; weight_kg?: number | null; body_fat_pct?: number | null }>(
  form: Record<string, string>, existing: T[],
): T | null {
  const w = toNum(form.weight_kg), bf = toNum(form.body_fat_pct);
  return existing.find((b) => String(b.measured_at).slice(0, 10) === form.measured_at
    && (w == null || b.weight_kg == null || Math.abs(Number(b.weight_kg) - w) <= DUP_TOLERANCE_KG)
    && (bf == null || b.body_fat_pct == null || Math.abs(Number(b.body_fat_pct) - bf) <= DUP_TOLERANCE_BF_PP)) ?? null;
}
