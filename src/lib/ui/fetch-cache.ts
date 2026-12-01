// src/lib/ui/fetch-cache.ts — GET de JSON com deduplicação e cache curto no cliente (APEX V14 · M-19).
// Várias partes da mesma tela pediam /api/autopilot, /api/athlete-360… ao mesmo tempo. Agora:
// - pedidos iguais simultâneos viram UM só;
// - a resposta vale por `ttl` ms (padrão 30 s);
// - qualquer `athlete-event` (peso, refeição, treino, ação do Coach…) limpa o cache → nada fica velho.

type Entry = { at: number; p: Promise<unknown> };
const cache = new Map<string, Entry>();

if (typeof window !== 'undefined') {
  window.addEventListener('athlete-event', () => cache.clear());
}

export function invalidateJSON(prefix?: string): void {
  if (!prefix) { cache.clear(); return; }
  for (const k of Array.from(cache.keys())) if (k.startsWith(prefix)) cache.delete(k);
}

export function getJSON<T = any>(url: string, ttl = 30_000): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const now = Date.now();
  const hit = cache.get(url);
  if (hit && now - hit.at < ttl) return hit.p as Promise<T>;
  const p = fetch(url).then((r) => r.json()).catch((e) => { cache.delete(url); throw e; });
  cache.set(url, { at: now, p });
  return p as Promise<T>;
}
