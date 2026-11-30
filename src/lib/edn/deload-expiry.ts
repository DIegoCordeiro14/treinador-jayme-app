// src/lib/edn/deload-expiry.ts
// Janela de deload do plano (V9 P1-02/P2-07). PURO.
// O deload vale ATÉ `deload_until` inclusive, na data LOCAL do atleta (não em UTC:
// à noite no Brasil o UTC já é o dia seguinte e encerraria o deload um dia antes).

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Aceita só 'YYYY-MM-DD' válido; senão null. */
export function parseLocalDate(v: unknown): string | null {
  if (typeof v !== 'string' || !ISO_DATE.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
}

export function isDeloadActive(deloadUntil: string | null | undefined, localDate: string): boolean {
  return !!deloadUntil && deloadUntil >= localDate;
}

export function isDeloadExpired(deloadUntil: string | null | undefined, localDate: string): boolean {
  return !!deloadUntil && deloadUntil < localDate;
}

export interface DeloadExerciseRow {
  id: string;
  sets: number | null;
  deload_active: boolean | null;
  pre_deload_sets: number | null;
}

/** Atualização que devolve um exercício ao volume de antes do deload (null = nada a fazer). */
export function restoreAfterDeload(ex: DeloadExerciseRow) {
  if (!ex.deload_active) return null;
  return { sets: ex.pre_deload_sets ?? ex.sets, deload_active: false, deload_load_kg: null, pre_deload_sets: null };
}
