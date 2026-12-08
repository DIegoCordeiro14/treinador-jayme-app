/**
 * Completude da anamnese — espelho, no cliente, da pontuação do servidor
 * (`calculate_profile_completion_row`, 20 pontos; gate do gerador = 80 %).
 * UX Evolution Onda 7 (18 §2.1 / O-02): usado pelo Perfil ("O que falta") e pelo onboarding.
 * Nada aqui recalcula o banco; só orienta a pessoa.
 */

export interface ProfileLike {
  gender?: string | null;
  age?: number | string | null;
  height_cm?: number | string | null;
  weight_kg?: number | string | null;
  main_goal?: string | null;
  aesthetic_goal?: string | null;
  priority_muscle_1?: string | null;
  experience_level?: string | null;
  training_years?: string | null;
  weekly_frequency?: number | string | null;
  session_duration_min?: number | string | null;
  available_equipment?: unknown[] | null;
  training_location?: string | null;
  sleep_hours?: string | number | null;
  stress_level?: string | null;
  limitations?: unknown[] | null;
}

export interface MissingItem {
  key: keyof ProfileLike | 'bio';
  label: string;
  /** Onde preencher. */
  href?: string;
  /** Essencial = pedido no Nível 1 do onboarding. */
  essential: boolean;
}

const filled = (v: unknown) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0);
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

/** Campos que faltam, na ordem dos blocos da pontuação do servidor. */
export function missingProfileItems(p: ProfileLike, opts: { hasBio?: boolean } = {}): MissingItem[] {
  const items: MissingItem[] = [];
  const add = (cond: boolean, it: MissingItem) => { if (cond) items.push(it); };
  add(!filled(p.gender), { key: 'gender', label: 'sexo', essential: true, href: '/app/onboarding?passo=1' });
  add(!filled(p.age), { key: 'age', label: 'idade', essential: true, href: '/app/onboarding?passo=1' });
  add(!filled(p.height_cm), { key: 'height_cm', label: 'altura', essential: true, href: '/app/onboarding?passo=1' });
  add(!filled(p.weight_kg), { key: 'weight_kg', label: 'peso atual', essential: true, href: '/app/onboarding?passo=1' });
  add(!opts.hasBio, { key: 'bio', label: 'bioimpedância (opcional, vale mais pontos)', essential: false, href: '/app/evolucao?tab=bioimpedancia' });
  add(!filled(p.main_goal), { key: 'main_goal', label: 'objetivo principal', essential: true, href: '/app/onboarding?passo=2' });
  add(!filled(p.aesthetic_goal), { key: 'aesthetic_goal', label: 'objetivo estético', essential: false, href: '/app/perfil' });
  add(!filled(p.priority_muscle_1), { key: 'priority_muscle_1', label: 'músculo prioritário', essential: false, href: '/app/perfil' });
  add(!filled(p.experience_level), { key: 'experience_level', label: 'nível de treino', essential: true, href: '/app/onboarding?passo=2' });
  add(!filled(p.training_years), { key: 'training_years', label: 'tempo de treino', essential: true, href: '/app/onboarding?passo=2' });
  add((num(p.weekly_frequency) ?? 0) <= 0, { key: 'weekly_frequency', label: 'frequência semanal', essential: true, href: '/app/onboarding?passo=3' });
  add(!filled(p.session_duration_min), { key: 'session_duration_min', label: 'tempo por sessão', essential: true, href: '/app/onboarding?passo=3' });
  add(!filled(p.available_equipment), { key: 'available_equipment', label: 'equipamentos disponíveis', essential: true, href: '/app/onboarding?passo=3' });
  add(!filled(p.training_location), { key: 'training_location', label: 'onde treina', essential: true, href: '/app/onboarding?passo=3' });
  add(!filled(p.sleep_hours), { key: 'sleep_hours', label: 'horas de sono', essential: false, href: '/app/perfil' });
  add(!filled(p.stress_level), { key: 'stress_level', label: 'nível de estresse', essential: false, href: '/app/perfil' });
  // Limitações: o servidor pontua `limitations is not null` — um array vazio ("não tenho") conta.
  add(p.limitations === null || p.limitations === undefined, { key: 'limitations', label: 'dores ou limitações (ou "não tenho")', essential: true, href: '/app/onboarding?passo=4' });
  return items;
}

/** Pontuação estimada (0–100) com a mesma tabela do servidor. Útil para a barra do onboarding. */
export function estimateCompletionPct(p: ProfileLike, opts: { hasBio?: boolean } = {}): number {
  let s = 0;
  if (filled(p.gender)) s++; if (filled(p.age)) s++; if (filled(p.height_cm)) s++; if (filled(p.weight_kg)) s++;
  if (opts.hasBio) s += 2; else if (filled(p.weight_kg)) s += 1;
  if (filled(p.main_goal)) s++; if (filled(p.aesthetic_goal)) s++; if (filled(p.priority_muscle_1)) s++;
  if (filled(p.experience_level)) s++; if (filled(p.training_years)) s++;
  if ((num(p.weekly_frequency) ?? 0) > 0) s++; if (filled(p.session_duration_min)) s++;
  if (filled(p.available_equipment)) s++; if (filled(p.training_location)) s++;
  if (filled(p.sleep_hours)) s++; if (filled(p.stress_level)) s++;
  if (p.limitations !== null && p.limitations !== undefined) s++;
  return Math.min(100, Math.round((s / 20) * 100));
}

/** Primeiro passo do onboarding ainda incompleto (1–4) ou null se o Nível 1 está completo. */
export function firstIncompleteStep(p: ProfileLike): 1 | 2 | 3 | 4 | null {
  const miss = missingProfileItems(p, { hasBio: true }).filter((m) => m.essential);
  if (!miss.length) return null;
  const step = (k: MissingItem['key']): 1 | 2 | 3 | 4 =>
    (['gender', 'age', 'height_cm', 'weight_kg'] as string[]).includes(k) ? 1
    : (['main_goal', 'experience_level', 'training_years'] as string[]).includes(k) ? 2
    : k === 'limitations' ? 4 : 3;
  return miss.map((m) => step(m.key)).sort()[0] as 1 | 2 | 3 | 4;
}

/** Nível 1 completo = pode montar o primeiro plano sem surpresas. */
export function essentialComplete(p: ProfileLike): boolean {
  return firstIncompleteStep(p) === null;
}
