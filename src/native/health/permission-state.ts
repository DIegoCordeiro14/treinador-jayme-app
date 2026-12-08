/**
 * Último resultado conhecido da permissão do Health Connect, persistido no aparelho.
 *
 * O plugin só sabe dizer "concedida/negada" quando é consultado; aqui guardamos o ÚLTIMO
 * resultado com data para a tela Dispositivos mostrar "Permitida em 08/12" ou "Negada em 08/12"
 * mesmo antes de consultar o plugin de novo (e para o web/fallback, onde não há plugin).
 */
import type { HealthPermissionStatus } from './definitions';

export type HealthPermissionKnownState = 'granted' | 'denied' | 'unknown';
export interface HealthPermissionRecord { state: HealthPermissionKnownState; at: string | null; missing: string[] }

const KEY = 'edn_health_perm';

function storage(): Storage | null {
  try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
}

/** Grava o resultado de uma consulta/pedido de permissão (chamado pela bridge do plugin). */
export function recordHealthPermissionResult(st: HealthPermissionStatus | null | undefined): void {
  if (!st || !st.available) return; // sem plugin/plataforma não há resposta real para guardar
  const rec: HealthPermissionRecord = { state: st.granted ? 'granted' : 'denied', at: new Date().toISOString(), missing: st.granted ? [] : (st.missing ?? []) };
  try { storage()?.setItem(KEY, JSON.stringify(rec)); } catch { /* storage cheio/indisponível: segue sem memória */ }
}

/** Lê o último resultado conhecido; `unknown` quando a permissão nunca foi pedida neste aparelho. */
export function readHealthPermissionState(): HealthPermissionRecord {
  try {
    const raw = storage()?.getItem(KEY);
    if (!raw) return { state: 'unknown', at: null, missing: [] };
    const j = JSON.parse(raw) as Partial<HealthPermissionRecord>;
    const state: HealthPermissionKnownState = j.state === 'granted' || j.state === 'denied' ? j.state : 'unknown';
    return { state, at: typeof j.at === 'string' ? j.at : null, missing: Array.isArray(j.missing) ? j.missing.filter((x): x is string => typeof x === 'string') : [] };
  } catch { return { state: 'unknown', at: null, missing: [] }; }
}

/**
 * Estado da permissão sem abrir diálogo: devolve o último resultado gravado.
 * Equivalente ao `check*Permission` das outras permissões (localização, notificações).
 */
export async function checkHealthPermission(): Promise<HealthPermissionRecord> {
  return readHealthPermissionState();
}

/** Texto curto para a UI: "Permitida em 08/12", "Negada em 08/12" ou "Ainda não pedida". */
export function healthPermissionLabel(rec: HealthPermissionRecord = readHealthPermissionState()): string {
  const day = rec.at ? new Date(rec.at) : null;
  const dd = day && !Number.isNaN(day.getTime()) ? `${String(day.getDate()).padStart(2, '0')}/${String(day.getMonth() + 1).padStart(2, '0')}` : null;
  if (rec.state === 'granted') return dd ? `Permitida em ${dd}` : 'Permitida';
  if (rec.state === 'denied') return dd ? `Negada em ${dd}` : 'Negada';
  return 'Ainda não pedida';
}
