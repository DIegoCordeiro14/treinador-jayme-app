/**
 * CW-05 — metas semanais por família de cardio.
 * - Corrida (km): vem do motor (cardio-intelligence → autopilot); NÃO é guardada aqui.
 * - Bike (km), Natação (m) e Outras (min): definidas pelo próprio atleta.
 *   Persistência tolerante: tenta `profiles.cardio_family_goals` (jsonb, PROPOSAL_ux_pendencias_series.sql);
 *   se a coluna ainda não existir, fica só no aparelho (localStorage). Nunca inventa meta.
 */
import type { GoalFamily } from '@/lib/sports/metrics';

export type FamilyGoals = Partial<Record<Exclude<GoalFamily, 'running'>, number>>;

const LS_KEY = 'edn_cardio_family_goals_v1';
const COLUMN = 'cardio_family_goals';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

function sanitize(v: unknown): FamilyGoals {
  const out: FamilyGoals = {};
  if (!v || typeof v !== 'object') return out;
  for (const k of ['cycling', 'swim', 'other'] as const) {
    const n = Number((v as Record<string, unknown>)[k]);
    if (Number.isFinite(n) && n > 0) out[k] = Math.round(n * 10) / 10;
  }
  return out;
}

export function readLocalFamilyGoals(): FamilyGoals {
  try { return sanitize(JSON.parse(localStorage.getItem(LS_KEY) || '{}')); } catch { return {}; }
}

function writeLocal(goals: FamilyGoals): void {
  try { localStorage.setItem(LS_KEY, JSON.stringify(goals)); } catch { /* sem storage */ }
}

function isMissingColumn(err: unknown): boolean {
  const msg = String((err as { message?: string } | null)?.message ?? err ?? '');
  return /does not exist|could not find|schema cache/i.test(msg);
}

/** Lê do perfil quando a coluna existe; senão, do aparelho. */
export async function loadFamilyGoals(supabase: SB, userId: string): Promise<{ goals: FamilyGoals; where: 'profile' | 'device' }> {
  try {
    const { data, error } = await supabase.from('profiles').select(COLUMN).eq('id', userId).maybeSingle();
    if (error) {
      if (!isMissingColumn(error)) console.warn('[family-goals] leitura do perfil falhou; usando o aparelho', error.message);
      return { goals: readLocalFamilyGoals(), where: 'device' };
    }
    const fromProfile = sanitize(data?.[COLUMN]);
    if (Object.keys(fromProfile).length) { writeLocal(fromProfile); return { goals: fromProfile, where: 'profile' }; }
    return { goals: readLocalFamilyGoals(), where: 'profile' };
  } catch {
    return { goals: readLocalFamilyGoals(), where: 'device' };
  }
}

/** Grava no aparelho sempre; no perfil quando a coluna existir. Devolve onde ficou. */
export async function saveFamilyGoals(supabase: SB, userId: string, goals: FamilyGoals): Promise<'profile' | 'device'> {
  const clean = sanitize(goals);
  writeLocal(clean);
  try {
    const { error } = await supabase.from('profiles').update({ [COLUMN]: clean }).eq('id', userId);
    if (error) {
      if (isMissingColumn(error)) console.warn('[family-goals] profiles.cardio_family_goals ainda não existe (PROPOSAL_ux_pendencias_series.sql); meta guardada só no aparelho');
      else console.warn('[family-goals] gravação no perfil falhou', error.message);
      return 'device';
    }
    return 'profile';
  } catch { return 'device'; }
}
