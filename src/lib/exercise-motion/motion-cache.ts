/**
 * Fase 24 · Exercise Motion — gerenciador do cache offline de mídia (docs/exercise-motion/10 §2–4).
 *
 * Regras fixas:
 *  - só entra mídia com `offlineAllowed = true` (licença); nunca por toque manual;
 *  - fila sequencial (1 download por vez) com AbortController; pausa durante `flushQueue` da fila
 *    de escrita e durante sessão com GPS (o atleta e o Multisport têm prioridade);
 *  - teto (padrão 150 MB) com evicção LRU que poupa P0/P1 (treino de hoje e semana);
 *  - padrão de rede: só Wi-Fi; "desconhecido" não baixa sozinho;
 *  - nenhum método público lança; nada aqui identifica o atleta (só URLs públicas de mídia).
 *
 * Quem GRAVA no Cache Storage é este módulo; o service worker só LÊ (public/sw.js).
 */
import type { ExerciseMotionMedia } from '@/types';
import {
  LS_CACHE_LIMIT_KEY,
  LS_DOWNLOAD_PREF_KEY,
  MOTION_CACHE_DEFAULT_LIMIT,
  MOTION_CACHE_LIMIT_OPTIONS,
  MOTION_CACHE_NAME,
} from './constants';

// ── Tipos ────────────────────────────────────────────────────────────────────

export type MotionPriority = 0 | 1 | 2 | 3 | 4; // P0 hoje · P1 semana · P2 favoritos · P3 recentes · P4 planejados
export type DownloadPref = 'wifi' | 'always' | 'never';
export type ConnectionType = 'wifi' | 'cellular' | 'none' | 'unknown';
export type NetworkDecision = 'download' | 'skip' | 'ask';

export interface NetworkStatus { connectionType?: ConnectionType; saveData?: boolean }

export interface ManifestEntry {
  url: string;
  mediaId: string;
  exerciseId: string;
  size: number;
  priority: MotionPriority;
}

export interface IndexEntry extends ManifestEntry {
  lastUsed: number;
  cachedAt: number;
}

export interface CacheAdapter {
  has(url: string): Promise<boolean>;
  put(url: string, response: Response): Promise<void>;
  delete(url: string): Promise<boolean>;
  keys(): Promise<string[]>;
}

export interface IndexStore {
  all(): Promise<IndexEntry[]>;
  get(url: string): Promise<IndexEntry | undefined>;
  put(entry: IndexEntry): Promise<void>;
  delete(url: string): Promise<void>;
  clear(): Promise<void>;
}

export interface StorageInfo { usage: number; quota: number }

export interface ManagerAdapters {
  cache: CacheAdapter;
  index: IndexStore;
  fetch?: (url: string, init?: { signal?: AbortSignal }) => Promise<Response>;
  estimate?: () => Promise<StorageInfo | null>;
  persist?: () => Promise<boolean>;
  now?: () => number;
}

export interface ManagerOptions {
  limitBytes: number;
  isWriteQueueFlushing?: () => boolean;
  isGpsSessionActive?: () => boolean;
  /** Avisa progresso (0–1) sem bloquear. */
  onProgress?: (done: number, total: number) => void;
}

export interface SyncResult {
  downloaded: number;
  skipped: number;
  evicted: number;
  failed: number;
  bytes: number;
  /** 'paused' quando a fila parou por flush/GPS; 'aborted' por `abort()`; 'quota' por espaço no aparelho. */
  stoppedBy: 'done' | 'paused' | 'aborted' | 'quota';
}

export interface UsageInfo { bytes: number; entries: number; exercises: number; limitBytes: number }

// ── Manifesto (10 §2) ────────────────────────────────────────────────────────

export interface ManifestInput {
  today?: ExerciseMotionMedia[][];
  week?: ExerciseMotionMedia[][];
  favorites?: ExerciseMotionMedia[][];
  recent?: ExerciseMotionMedia[][];
  planned?: ExerciseMotionMedia[][];
}

const SETS: Array<[keyof ManifestInput, MotionPriority]> = [['today', 0], ['week', 1], ['favorites', 2], ['recent', 3], ['planned', 4]];

/**
 * Lista ordenada P0 → P4 do que baixar: por exercício, só o ângulo padrão (primeiro `video_mp4`
 * com `offlineAllowed`) mais poster e thumb. Dedup por URL; mídia sem licença offline nunca entra.
 */
export function buildManifest(input: ManifestInput): ManifestEntry[] {
  const seen = new Set<string>();
  const out: ManifestEntry[] = [];
  const push = (url: string | null | undefined, m: ExerciseMotionMedia, size: number, priority: MotionPriority) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    out.push({ url, mediaId: m.mediaId, exerciseId: m.exerciseId, size: Math.max(0, size), priority });
  };
  for (const [key, priority] of SETS) {
    for (const exMedia of input[key] ?? []) {
      const mp4 = exMedia.find((m) => m.mediaType === 'video_mp4' && m.offlineAllowed);
      if (!mp4) continue;
      push(mp4.mediaUrl, mp4, mp4.fileSize, priority);
      // poster e thumb são leves; tamanho estimado quando não há linha própria (09 §4)
      push(mp4.posterUrl, mp4, 45 * 1024, priority);
      push(mp4.thumbnailUrl, mp4, 8 * 1024, priority);
    }
  }
  return out;
}

// ── Rede (10 §4) ─────────────────────────────────────────────────────────────

export function networkPolicy(status: NetworkStatus, pref: DownloadPref): NetworkDecision {
  if (pref === 'never') return 'skip';
  if (status.saveData) return 'skip';
  const type = status.connectionType ?? 'unknown';
  if (type === 'none') return 'skip';
  if (pref === 'always') return 'download';
  if (type === 'wifi') return 'download';
  if (type === 'cellular') return 'skip';
  return 'ask';
}

/** Detecção em camadas: Capacitor → Network Information API → desconhecido. Nunca lança. */
export async function getNetworkStatus(): Promise<NetworkStatus> {
  if (typeof window === 'undefined') return { connectionType: 'unknown' };
  try {
    const cap = (window as unknown as { Capacitor?: { Plugins?: { Network?: { getStatus?: () => Promise<{ connected: boolean; connectionType: string }> } } } }).Capacitor;
    const net = cap?.Plugins?.Network;
    if (net?.getStatus) {
      const s = await net.getStatus();
      if (!s.connected) return { connectionType: 'none' };
      const t = s.connectionType;
      return { connectionType: t === 'wifi' || t === 'cellular' || t === 'none' ? t : 'unknown' };
    }
  } catch { /* segue para a próxima camada */ }
  try {
    const conn = (navigator as unknown as { connection?: { type?: string; saveData?: boolean } }).connection;
    if (conn) {
      const t = conn.type;
      const connectionType: ConnectionType = t === 'wifi' || t === 'ethernet' ? 'wifi' : t === 'cellular' ? 'cellular' : t === 'none' ? 'none' : 'unknown';
      return { connectionType, saveData: !!conn.saveData };
    }
  } catch { /* ignore */ }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { connectionType: 'none' };
  return { connectionType: 'unknown' };
}

// ── Preferências (localStorage) ──────────────────────────────────────────────

export function readDownloadPref(): DownloadPref {
  try {
    const v = typeof window !== 'undefined' ? window.localStorage.getItem(LS_DOWNLOAD_PREF_KEY) : null;
    return v === 'always' || v === 'never' ? v : 'wifi';
  } catch { return 'wifi'; }
}

export function writeDownloadPref(pref: DownloadPref): void {
  try { window.localStorage.setItem(LS_DOWNLOAD_PREF_KEY, pref); } catch { /* ignore */ }
}

/** Teto em bytes. Sem preferência: 150 MB, ou 50 MB quando a quota do aparelho é < 1 GB (10 §8). */
export function readCacheLimitBytes(quotaBytes?: number | null): number {
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(LS_CACHE_LIMIT_KEY) : null;
    const mb = raw ? Number(raw) : NaN;
    if ((MOTION_CACHE_LIMIT_OPTIONS as readonly number[]).includes(mb)) return mb * 1024 * 1024;
  } catch { /* ignore */ }
  if (quotaBytes != null && quotaBytes > 0 && quotaBytes < 1024 * 1024 * 1024) return 50 * 1024 * 1024;
  return MOTION_CACHE_DEFAULT_LIMIT;
}

export function writeCacheLimitBytes(mb: (typeof MOTION_CACHE_LIMIT_OPTIONS)[number]): void {
  try { window.localStorage.setItem(LS_CACHE_LIMIT_KEY, String(mb)); } catch { /* ignore */ }
}

// ── Adaptadores padrão ───────────────────────────────────────────────────────

export function cacheStorageAdapter(cacheName = MOTION_CACHE_NAME): CacheAdapter {
  const open = () => caches.open(cacheName);
  return {
    async has(url) { return !!(await (await open()).match(url, { ignoreVary: true })); },
    async put(url, response) { await (await open()).put(url, response); },
    async delete(url) { return (await open()).delete(url, { ignoreVary: true }); },
    async keys() { return (await (await open()).keys()).map((r) => r.url); },
  };
}

export function memoryCacheAdapter(): CacheAdapter & { store: Map<string, Response> } {
  const store = new Map<string, Response>();
  return {
    store,
    async has(url) { return store.has(url); },
    async put(url, response) { store.set(url, response); },
    async delete(url) { return store.delete(url); },
    async keys() { return [...store.keys()]; },
  };
}

export function memoryIndexStore(): IndexStore & { store: Map<string, IndexEntry> } {
  const store = new Map<string, IndexEntry>();
  return {
    store,
    async all() { return [...store.values()]; },
    async get(url) { return store.get(url); },
    async put(e) { store.set(e.url, e); },
    async delete(url) { store.delete(url); },
    async clear() { store.clear(); },
  };
}

const IDB_NAME = 'coach-edn-motion';
const IDB_STORE = 'entries';

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE, { keyPath: 'url' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbRequest<T>(run: (store: IDBObjectStore) => IDBRequest<T>, mode: IDBTransactionMode): Promise<T> {
  return openIdb().then((db) => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, mode);
    const req = run(tx.objectStore(IDB_STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  }));
}

export function indexedDbIndexStore(): IndexStore {
  const available = typeof indexedDB !== 'undefined';
  const fallback = memoryIndexStore();
  if (!available) return fallback;
  return {
    all: () => idbRequest<IndexEntry[]>((s) => s.getAll(), 'readonly').catch(() => fallback.all()),
    get: (url) => idbRequest<IndexEntry | undefined>((s) => s.get(url), 'readonly').catch(() => fallback.get(url)),
    put: (e) => idbRequest((s) => s.put(e), 'readwrite').then(() => undefined).catch(() => fallback.put(e)),
    delete: (url) => idbRequest((s) => s.delete(url), 'readwrite').then(() => undefined).catch(() => fallback.delete(url)),
    clear: () => idbRequest((s) => s.clear(), 'readwrite').then(() => undefined).catch(() => fallback.clear()),
  };
}

export async function estimateStorage(): Promise<StorageInfo | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
    const e = await navigator.storage.estimate();
    return { usage: e.usage ?? 0, quota: e.quota ?? 0 };
  } catch { return null; }
}

export async function requestPersist(): Promise<boolean> {
  try { return !!(await navigator.storage?.persist?.()); } catch { return false; }
}

/** Adaptadores reais do navegador. */
export function browserAdapters(): ManagerAdapters {
  return {
    cache: cacheStorageAdapter(),
    index: indexedDbIndexStore(),
    fetch: (url, init) => fetch(url, { ...init, cache: 'no-store', credentials: 'omit' }),
    estimate: estimateStorage,
    persist: requestPersist,
  };
}

// ── Gerenciador ──────────────────────────────────────────────────────────────

export class MotionCacheManager {
  private readonly a: ManagerAdapters;
  private readonly o: ManagerOptions;
  private controller: AbortController | null = null;
  private persistedOnce = false;
  private syncing = false;

  constructor(adapters: ManagerAdapters, opts: ManagerOptions) {
    this.a = adapters;
    this.o = opts;
  }

  private now(): number { return this.a.now ? this.a.now() : Date.now(); }
  private paused(): boolean {
    try { return !!(this.o.isWriteQueueFlushing?.() || this.o.isGpsSessionActive?.()); } catch { return false; }
  }

  /** Está em cache? Nunca lança. */
  async has(url: string): Promise<boolean> {
    try { return await this.a.cache.has(url); } catch { return false; }
  }

  /** Marca uso (LRU). Nunca lança. */
  async touch(url: string): Promise<void> {
    try {
      const e = await this.a.index.get(url);
      if (e) await this.a.index.put({ ...e, lastUsed: this.now() });
    } catch { /* ignore */ }
  }

  async usage(): Promise<UsageInfo> {
    try {
      const all = await this.a.index.all();
      const exercises = new Set(all.map((e) => e.exerciseId)).size;
      return { bytes: all.reduce((s, e) => s + e.size, 0), entries: all.length, exercises, limitBytes: this.o.limitBytes };
    } catch { return { bytes: 0, entries: 0, exercises: 0, limitBytes: this.o.limitBytes }; }
  }

  async remove(urls: string[]): Promise<number> {
    let n = 0;
    for (const url of urls) {
      try { await this.a.cache.delete(url); await this.a.index.delete(url); n++; } catch { /* ignore */ }
    }
    return n;
  }

  async clear(): Promise<void> {
    this.abort();
    try {
      for (const url of await this.a.cache.keys()) await this.a.cache.delete(url);
      await this.a.index.clear();
    } catch { /* ignore */ }
  }

  abort(): void {
    try { this.controller?.abort(); } catch { /* ignore */ }
    this.controller = null;
  }

  /** Remove do cache tudo que não está mais no manifesto aprovado (URL nova = entrada nova, 09 §5). */
  async prune(manifest: ManifestEntry[]): Promise<number> {
    try {
      const keep = new Set(manifest.map((m) => m.url));
      const stale = (await this.a.index.all()).filter((e) => !keep.has(e.url)).map((e) => e.url);
      return this.remove(stale);
    } catch { return 0; }
  }

  /** Baixa o manifesto em ordem, 1 por vez, respeitando teto, pausas e espaço do aparelho. */
  async sync(manifest: ManifestEntry[]): Promise<SyncResult> {
    const result: SyncResult = { downloaded: 0, skipped: 0, evicted: 0, failed: 0, bytes: 0, stoppedBy: 'done' };
    if (this.syncing) { result.stoppedBy = 'paused'; return result; }
    this.syncing = true;
    this.controller = new AbortController();
    const signal = this.controller.signal;
    const fetchFn = this.a.fetch ?? ((u: string, init?: { signal?: AbortSignal }) => fetch(u, init));
    try {
      let index = await this.a.index.all();
      const total = manifest.length;
      let done = 0;
      for (const entry of manifest) {
        done++;
        this.o.onProgress?.(done, total);
        if (signal.aborted) { result.stoppedBy = 'aborted'; break; }
        if (this.paused()) { result.stoppedBy = 'paused'; break; }
        if (index.some((e) => e.url === entry.url) && (await this.has(entry.url))) { result.skipped++; continue; }

        // espaço do aparelho (10 §3): precisa de 2× o tamanho livre
        if (this.a.estimate) {
          const est = await this.a.estimate();
          if (est && est.quota > 0 && est.quota - est.usage < 2 * entry.size) { result.stoppedBy = 'quota'; break; }
        }

        // teto com evicção LRU que poupa P0/P1
        let used = index.reduce((s, e) => s + e.size, 0);
        if (entry.size > this.o.limitBytes) { result.skipped++; continue; }
        while (used + entry.size > this.o.limitBytes) {
          const victim = pickEvictionVictim(index, entry.priority);
          if (!victim) break;
          await this.remove([victim.url]);
          index = index.filter((e) => e.url !== victim.url);
          used -= victim.size;
          result.evicted++;
        }
        if (used + entry.size > this.o.limitBytes) { result.skipped++; continue; }

        try {
          const res = await fetchFn(entry.url, { signal });
          if (!res.ok) { result.failed++; continue; }
          const sizeHeader = Number(res.headers.get('content-length'));
          const size = Number.isFinite(sizeHeader) && sizeHeader > 0 ? sizeHeader : entry.size;
          await this.a.cache.put(entry.url, res);
          const t = this.now();
          const rec: IndexEntry = { ...entry, size, lastUsed: t, cachedAt: t };
          await this.a.index.put(rec);
          index = [...index.filter((e) => e.url !== entry.url), rec];
          result.downloaded++;
          result.bytes += size;
          if (!this.persistedOnce && this.a.persist) { this.persistedOnce = true; this.a.persist().catch(() => false); }
        } catch (err) {
          if (signal.aborted) { result.stoppedBy = 'aborted'; break; }
          result.failed++;
          void err;
        }
      }
    } catch { /* nunca propaga */ }
    finally { this.syncing = false; this.controller = null; }
    return result;
  }
}

/** Vítima de evicção: fora de P0/P1 primeiro, mais antiga em `lastUsed`; P0/P1 só cedem para prioridade igual ou maior. */
export function pickEvictionVictim(index: IndexEntry[], incomingPriority: MotionPriority): IndexEntry | null {
  const byAge = (a: IndexEntry, b: IndexEntry) => a.lastUsed - b.lastUsed;
  const low = index.filter((e) => e.priority >= 2).sort(byAge);
  if (low.length) return low[0];
  const high = index.filter((e) => e.priority <= 1 && e.priority >= incomingPriority).sort(byAge);
  return high.length ? high[0] : null;
}

/** Instância única para o app (lazy; nunca cria no servidor). */
let singleton: MotionCacheManager | null = null;
export function getMotionCacheManager(opts?: Partial<ManagerOptions>): MotionCacheManager | null {
  if (typeof window === 'undefined' || typeof caches === 'undefined') return null;
  if (!singleton) singleton = new MotionCacheManager(browserAdapters(), { limitBytes: readCacheLimitBytes(), ...opts });
  return singleton;
}
