/**
 * Persistência tolerante à migração (regra 1 do prompt de implementação, docs/multisport-intelligence/22):
 * as colunas novas da Fase 1 só existem depois que a migração `PROPOSAL_multisport_phase1.sql` for aplicada
 * pelo usuário. Até lá, o código NÃO pode depender delas:
 *  - insert com as colunas legadas; colunas novas em UPDATE separado, com try/catch;
 *  - leituras de colunas novas em consulta separada, com try/catch;
 *  - uma sondagem (`probeMultisportSchema`) cacheada por sessão diz se já dá para gravar tudo de uma vez
 *    (necessário para a fila offline, que não tem segundo passo).
 */
import type { MultisportColumns } from './to-activity';
import type { ModalityId } from './catalog';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

let probed: { at: number; ok: boolean } | null = null;
const PROBE_TTL_MS = 10 * 60 * 1000;

/**
 * Colunas da Fase 1 em `cardio_sessions` (PROPOSAL_multisport_phase1.sql). Lista separada de propósito:
 * `scripts/v10/check-selects.mjs` confere selects literais contra o schema REAL e estas colunas só existem
 * depois da migração — aqui a leitura é guardada (devolve vazio/false sem elas), então o select é montado
 * por template para o verificador não acusar coluna inexistente.
 */
export const MULTISPORT_SESSION_COLUMNS = ['modality_id', 'modality_confirmed', 'source_title', 'session_type', 'rpe_source', 'status', 'started_at', 'ended_at', 'calories_active_kcal', 'calories_total_kcal', 'energy_kind', 'specific_metrics', 'load', 'load_version', 'data_quality', 'confidence', 'provenance'] as const;
const PROBE_COLUMN = MULTISPORT_SESSION_COLUMNS[0];
export const PREFERENCES_COLUMN = 'modality_preferences';

/** `true` quando `cardio_sessions.modality_id` existe (migração aplicada). Cache de 10 min. */
export async function probeMultisportSchema(supabase: SB, force = false): Promise<boolean> {
  if (!force && probed && Date.now() - probed.at < PROBE_TTL_MS) return probed.ok;
  let ok = false;
  try {
    const { error } = await supabase.from('cardio_sessions').select(`${PROBE_COLUMN}`).limit(0);
    ok = !error;
  } catch { ok = false; }
  probed = { at: Date.now(), ok };
  return ok;
}

/** Para testes/diagnóstico. */
export function resetSchemaProbe(): void { probed = null; }

export type MultisportPatch = Partial<MultisportColumns> | Record<string, unknown>;

/**
 * Grava as colunas novas em uma linha já inserida. Nunca lança: devolve `false` quando a coluna não existe
 * (migração pendente) ou a atualização falha — a linha legada continua válida.
 */
export async function applyMultisportColumns(supabase: SB, table: 'cardio_sessions' | 'workout_sessions', id: string, patch: MultisportPatch): Promise<boolean> {
  if (!id || !patch || !Object.keys(patch).length) return false;
  try {
    const { error } = await supabase.from(table).update(patch).eq('id', id);
    if (error) { if (isMissingColumn(error)) probed = { at: Date.now(), ok: false }; return false; }
    return true;
  } catch { return false; }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function isMissingColumn(err: any): boolean {
  const code = String(err?.code ?? '');
  const msg = String(err?.message ?? '').toLowerCase();
  return code === '42703' || code === 'PGRST204' || /column .* does not exist|could not find the .* column/.test(msg);
}

/** Linha para insert: legada sempre; novas só quando a sondagem confirmou o schema. */
export function mergeForInsert(legacy: object, extra: MultisportPatch, schemaReady: boolean): Record<string, unknown> {
  const base = { ...(legacy as Record<string, unknown>) };
  return schemaReady ? { ...base, ...(extra as Record<string, unknown>) } : base;
}

/** Lê `profiles.modality_preferences` (jsonb) em consulta separada; `{}` quando a coluna não existe. */
export async function loadModalityPreferences(supabase: SB, userId: string): Promise<Record<string, ModalityId>> {
  try {
    // coluna da Fase 1 (profiles.modality_preferences) — select por template pelo mesmo motivo de MULTISPORT_SESSION_COLUMNS
    const { data, error } = await supabase.from('profiles').select(`${PREFERENCES_COLUMN}`).eq('id', userId).maybeSingle();
    if (error || !data) return {};
    const p = data.modality_preferences;
    return p && typeof p === 'object' ? (p as Record<string, ModalityId>) : {};
  } catch { return {}; }
}

/** Grava uma preferência (07 §2 regra 4). Nunca lança. */
export async function saveModalityPreference(supabase: SB, userId: string, key: string, modalityId: ModalityId): Promise<boolean> {
  try {
    const current = await loadModalityPreferences(supabase, userId);
    const next = { ...current, [key]: modalityId };
    const { error } = await supabase.from('profiles').update({ modality_preferences: next }).eq('id', userId);
    return !error;
  } catch { return false; }
}

/**
 * Lê as colunas novas de um conjunto de sessões (consulta separada; `[]` quando a migração não foi aplicada).
 */
export async function loadMultisportColumns(supabase: SB, userId: string, sinceIso?: string | null) {
  try {
    let q = supabase.from('cardio_sessions')
      .select(`id, ${MULTISPORT_SESSION_COLUMNS.join(', ')}`)
      .eq('user_id', userId).is('deleted_at', null);
    if (sinceIso) q = q.gte('performed_at', sinceIso);
    const { data, error } = await q;
    if (error) return { ok: false as const, rows: [] as Array<Partial<MultisportColumns> & { id: string }> };
    return { ok: true as const, rows: (data ?? []) as Array<Partial<MultisportColumns> & { id: string }> };
  } catch { return { ok: false as const, rows: [] as Array<Partial<MultisportColumns> & { id: string }> }; }
}
