/**
 * Rótulos PT-BR (com acento) dos grupos musculares usados em `exercises.muscle_group`.
 * Fonte única para as telas; quem precisar de outra forma (plural, abreviação)
 * monta a partir daqui em vez de duplicar o mapa.
 */
export const MUSCLE_LABELS_PT: Record<string, string> = {
  chest: 'Peito',
  back: 'Costas',
  shoulders: 'Ombros',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  legs: 'Pernas',
  glutes: 'Glúteos',
  abs: 'Abdômen',
  calves: 'Panturrilha',
  forearms: 'Antebraço',
  full_body: 'Corpo todo',
  core: 'Core',
  cardio: 'Cardio',
};

/** Rótulo legível; devolve a chave original quando não há tradução. */
export function muscleLabel(key: string | null | undefined): string {
  if (!key) return '';
  return MUSCLE_LABELS_PT[key] ?? key;
}
