// Outbox / fila offline para gravações no Supabase.
// Se uma gravação falhar (sem internet), o registro é salvo no localStorage
// e reenviado automaticamente assim que a conexão voltar. Nada se perde.
//
// Idempotência: cada linha enfileirada já leva um `id` (uuid) gerado no
// cliente, então um reenvio que tenha parcialmente funcionado não duplica
// (PK duplicada -> erro 23505 é tratado como sucesso).

const LEGACY_KEY = 'edn_offline_queue_v1';
/**
 * UX Onda 7 (18 O-D5): a fila passa a ter escopo por usuário. Trocar de conta no mesmo aparelho
 * não mistura registros (que bateriam em RLS e ficariam "pendentes para sempre").
 * Enquanto nenhum usuário foi informado (ou com a flag 7 desligada) a chave legada continua valendo.
 */
let currentUserId: string | null = null;
function KEY_FOR(uid: string | null): string { return uid ? `${LEGACY_KEY}:${uid}` : LEGACY_KEY; }
function KEY(): string { return KEY_FOR(currentUserId); }

/**
 * Define o usuário dono da fila. Na primeira vez em que um usuário é definido neste aparelho,
 * a fila legada (global) é migrada para ele — uma vez só — e esvaziada.
 */
export function setQueueUser(userId: string | null): void {
  currentUserId = userId;
  if (!userId || typeof localStorage === 'undefined') return;
  try {
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy && legacy !== '[]' && !localStorage.getItem(`${LEGACY_KEY}:migrated`)) {
      const mine = JSON.parse(localStorage.getItem(KEY_FOR(userId)) || '[]');
      localStorage.setItem(KEY_FOR(userId), JSON.stringify([...mine, ...JSON.parse(legacy)]));
      localStorage.removeItem(LEGACY_KEY);
      localStorage.setItem(`${LEGACY_KEY}:migrated`, userId);
    }
  } catch { /* ignore */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(QUEUE_EVENT, { detail: read().length }));
}

export function queueUser(): string | null { return currentUserId; }
/** Disparado em window sempre que a fila muda (detail = tamanho). */
export const QUEUE_EVENT = 'edn-offline-queue-changed';

export interface QueuedInsert {
  table: string;
  rows: Record<string, unknown>[];
  onConflict?: string; // se definido, usa upsert(...) em vez de insert(...)
}

export interface QueuedTx {
  id: string;
  createdAt: number;
  label?: string;
  inserts: QueuedInsert[];
  /** recusado pelo servidor (erro permanente): fica guardado e visível; só reenvia quando o atleta pede */
  failedAt?: number;
  error?: string;
}

function read(): QueuedTx[] {
  try {
    return JSON.parse(localStorage.getItem(KEY()) || '[]');
  } catch {
    return [];
  }
}

function write(q: QueuedTx[]): void {
  try {
    localStorage.setItem(KEY(), JSON.stringify(q));
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(QUEUE_EVENT, { detail: q.length }));
  } catch {
    /* ignore */
  }
}

export function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch {
    /* fallback */
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function enqueueTx(tx: Omit<QueuedTx, 'id' | 'createdAt'>): void {
  const q = read();
  q.push({ ...tx, id: newId(), createdAt: Date.now() });
  write(q);
}

/** Pendentes (ainda não enviados), do mais antigo para o mais novo — para listas mostrarem "aguardando envio". */
export function listPending(table?: string): QueuedTx[] {
  return read().filter((t) => !t.failedAt && (!table || t.inserts.some((i) => i.table === table)));
}

/** Observa mudanças na fila (enfileirar, enviar, descartar, trocar usuário). Devolve o cancelamento. */
export function subscribe(cb: (pending: QueuedTx[]) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const on = () => cb(listPending());
  window.addEventListener(QUEUE_EVENT, on);
  window.addEventListener('storage', on);
  return () => { window.removeEventListener(QUEUE_EVENT, on); window.removeEventListener('storage', on); };
}

export function queueSize(): number {
  return read().filter((t) => !t.failedAt).length;
}

/** Registros recusados pelo servidor — nunca descartados em silêncio (APEX V14 · M-06). */
export function failedTxs(): QueuedTx[] {
  return read().filter((t) => !!t.failedAt);
}

/** Devolve os recusados para a fila normal (ex.: depois de entrar de novo). */
export function retryFailed(): void {
  write(read().map((t) => (t.failedAt ? { ...t, failedAt: undefined, error: undefined } : t)));
}

/** Exclui um registro da fila (decisão explícita do atleta). */
export function discardTx(id: string): void {
  write(read().filter((t) => t.id !== id));
}

// Sessão expirada / sem autorização: não é erro do registro — volta a enviar após o login.
function isAuthError(err: unknown): boolean {
  const e = err as { message?: string; code?: string; status?: number };
  const msg = (e?.message || '').toLowerCase();
  // Sessão expirada: volta a tentar depois do login. Violação de RLS (42501 / "row-level security")
  // NÃO é transitória: o registro é de outra conta ou inválido — fica como recusado, visível, nunca em loop (O-D5).
  return e?.status === 401 || e?.code === 'PGRST301' || msg.includes('jwt') || msg.includes('not authenticated');
}

// Detecta erro de rede/offline (vs. erro de validação do servidor).
function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!err) return false;
  const e = err as { message?: string; name?: string; code?: string };
  const msg = (e.message || '').toLowerCase();
  return (
    e.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    e.code === 'ENOTFOUND' ||
    e.code === 'ECONNREFUSED'
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseClient = any;

// Tenta enviar a fila. Retorna quantas transações foram enviadas.
export async function flushQueue(supabase: SupabaseClient): Promise<number> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
  const q = read();
  if (!q.length) return 0;

  let flushed = 0;
  const remaining: QueuedTx[] = [];

  for (const tx of q) {
    if (tx.failedAt) { remaining.push(tx); continue; } // recusado: espera decisão do atleta
    let state: 'ok' | 'retry' | 'failed' = 'ok';
    let errMsg = '';
    for (const ins of tx.inserts) {
      if (!ins.rows?.length) continue;
      try {
        const { error } = ins.onConflict
          ? await supabase.from(ins.table).upsert(ins.rows, { onConflict: ins.onConflict })
          : await supabase.from(ins.table).insert(ins.rows);
        // 23505 = PK duplicada (já inserido num envio anterior) -> idempotente
        if (error && error.code !== '23505') {
          if (isNetworkError(error) || isAuthError(error)) { state = 'retry'; break; }
          // erro permanente (validação): NÃO descarta em silêncio — guarda como recusado (APEX V14 · M-06)
          state = 'failed'; errMsg = error.message ?? 'recusado pelo servidor'; break;
        }
      } catch (err) {
        if (isNetworkError(err) || isAuthError(err)) { state = 'retry'; break; }
        state = 'failed'; errMsg = (err as Error)?.message ?? 'erro inesperado'; break;
      }
    }
    if (state === 'ok') flushed++;
    else if (state === 'retry') remaining.push(tx);
    else remaining.push({ ...tx, failedAt: Date.now(), error: errMsg.slice(0, 200) });
  }

  write(remaining);
  return flushed;
}

// Tenta gravar online; se falhar por rede, enfileira. Retorna 'sent' | 'queued' | 'error'.
export async function insertOrQueue(
  supabase: SupabaseClient,
  inserts: QueuedInsert[],
  label?: string,
): Promise<'sent' | 'queued' | 'error'> {
  try {
    for (const ins of inserts) {
      if (!ins.rows?.length) continue;
      const { error } = ins.onConflict
        ? await supabase.from(ins.table).upsert(ins.rows, { onConflict: ins.onConflict })
        : await supabase.from(ins.table).insert(ins.rows);
      if (error) {
        if (isNetworkError(error) || isAuthError(error)) {
          enqueueTx({ label, inserts });
          return 'queued';
        }
        return 'error';
      }
    }
    return 'sent';
  } catch (err) {
    if (isNetworkError(err) || isAuthError(err)) {
      enqueueTx({ label, inserts });
      return 'queued';
    }
    return 'error';
  }
}

// Registra o auto-flush: tenta esvaziar a fila ao carregar, ao voltar a
// conexão e periodicamente. Devolve uma função de cleanup.
export function startQueueAutoFlush(supabase: SupabaseClient, onFlushed?: (n: number) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  let stopped = false;
  const run = async () => {
    if (stopped) return;
    const n = await flushQueue(supabase);
    if (n > 0 && onFlushed) onFlushed(n);
  };
  window.addEventListener('online', run);
  const interval = window.setInterval(run, 30000);
  run();
  return () => {
    stopped = true;
    window.removeEventListener('online', run);
    window.clearInterval(interval);
  };
}
