// Sonda de colunas no CLIENTE (browser): descobre se colunas opcionais (migrações propostas, ainda não aplicadas)
// existem antes de incluí-las num insert — um insert com coluna inexistente falha inteiro (PGRST204) e a refeição
// cairia na fila "recusada". Resultado memoizado por sessão (módulo) e por aparelho (localStorage, 1 dia).
// Regra do projeto: o código tolera a ausência de coluna; a migração é aplicada pelo responsável, nunca pelo app.
import type { SupabaseClient } from '@supabase/supabase-js';

const KEY = 'edn_schema_probe_v1';
const TTL = 86_400_000;
const mem = new Map<string, boolean>();

function cacheKey(table: string, cols: string[]) { return `${table}:${[...cols].sort().join(',')}`; }
function readStore(): Record<string, { ok: boolean; at: number }> {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}
function writeStore(k: string, ok: boolean) {
  try { const s = readStore(); s[k] = { ok, at: Date.now() }; localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

/** true quando TODAS as colunas existem na tabela (select limit 0). Falha de rede → false (usa só as básicas). */
export async function schemaHas(supabase: SupabaseClient, table: string, cols: string[]): Promise<boolean> {
  if (!cols.length) return true;
  const k = cacheKey(table, cols);
  const m = mem.get(k); if (m != null) return m;
  if (typeof window !== 'undefined') {
    const st = readStore()[k];
    if (st && Date.now() - st.at < TTL) { mem.set(k, st.ok); return st.ok; }
  }
  let ok = false;
  try {
    const { error } = await supabase.from(table).select(cols.join(',')).limit(0);
    ok = !error;
  } catch { ok = false; }
  mem.set(k, ok);
  if (typeof window !== 'undefined') writeStore(k, ok);
  return ok;
}

/** Devolve a linha só com as colunas que existem: básicas sempre; opcionais quando a sonda confirmou. */
export async function fitRowToSchema<T extends Record<string, unknown>>(supabase: SupabaseClient, table: string, row: T, optionalCols: string[]): Promise<Record<string, unknown>> {
  const present = optionalCols.filter((c) => c in row);
  const ok = await schemaHas(supabase, table, present);
  if (ok) return row;
  const out: Record<string, unknown> = { ...row };
  for (const c of present) delete out[c];
  return out;
}

/** Esquece a sonda (ex.: depois que a migração foi aplicada e o atleta tocou em "atualizar"). */
export function resetSchemaProbe(): void { mem.clear(); try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
