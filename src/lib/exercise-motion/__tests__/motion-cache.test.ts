import {
  MotionCacheManager, buildManifest, memoryCacheAdapter, memoryIndexStore, networkPolicy, pickEvictionVictim, readCacheLimitBytes,
  type ManifestEntry, type IndexEntry,
} from '../motion-cache';
import { media, sideRow } from './fixtures';

const resp = (size: number) => new Response(new Uint8Array(size), { status: 200, headers: { 'content-length': String(size) } });
const entry = (i: number, priority: ManifestEntry['priority'], size = 100): ManifestEntry => ({ url: `https://x.supabase.co/m/${i}`, mediaId: `m${i}`, exerciseId: `e${i}`, size, priority });

function mk(limit: number, extra: Partial<ConstructorParameters<typeof MotionCacheManager>[1]> = {}, fetchImpl?: (u: string) => Promise<Response>) {
  const cache = memoryCacheAdapter();
  const index = memoryIndexStore();
  let t = 1000;
  const fetchCalls: string[] = [];
  const mgr = new MotionCacheManager(
    { cache, index, now: () => (t += 1), fetch: async (u) => { fetchCalls.push(u); return fetchImpl ? fetchImpl(u) : resp(100); } },
    { limitBytes: limit, ...extra },
  );
  return { mgr, cache, index, fetchCalls };
}

describe('buildManifest (10 §2)', () => {
  it('só offline_allowed, ângulo padrão, dedup, ordem P0→P4', () => {
    const ok = media();
    const noLicense = media({ ...sideRow(), offline_allowed: false, exercise_id: '99999999-9999-4999-8999-999999999999' });
    const m = buildManifest({ week: [[ok]], today: [[ok], [noLicense]] });
    expect(m.map((e) => e.priority)).toEqual([0, 0, 0]); // mp4 + poster + thumb do "hoje"; a semana repete e é deduplicada
    expect(m.some((e) => e.exerciseId === noLicense.exerciseId)).toBe(false);
    expect(m[0].url).toMatch(/\.mp4$/);
  });
});

describe('networkPolicy (10 §4)', () => {
  it('wifi baixa; cellular com pref wifi não; desconhecido pergunta; never/saveData pulam', () => {
    expect(networkPolicy({ connectionType: 'wifi' }, 'wifi')).toBe('download');
    expect(networkPolicy({ connectionType: 'cellular' }, 'wifi')).toBe('skip');
    expect(networkPolicy({ connectionType: 'unknown' }, 'wifi')).toBe('ask');
    expect(networkPolicy({}, 'wifi')).toBe('ask');
    expect(networkPolicy({ connectionType: 'cellular' }, 'always')).toBe('download');
    expect(networkPolicy({ connectionType: 'unknown' }, 'always')).toBe('download');
    expect(networkPolicy({ connectionType: 'wifi' }, 'never')).toBe('skip');
    expect(networkPolicy({ connectionType: 'wifi', saveData: true }, 'wifi')).toBe('skip');
    expect(networkPolicy({ connectionType: 'none' }, 'always')).toBe('skip');
  });
});

describe('MotionCacheManager (10 §3)', () => {
  it('baixa em ordem, 1 por vez, e marca o índice', async () => {
    const { mgr, fetchCalls, index } = mk(10_000);
    const r = await mgr.sync([entry(1, 0), entry(2, 1)]);
    expect(r).toMatchObject({ downloaded: 2, failed: 0, stoppedBy: 'done' });
    expect(fetchCalls).toEqual(['https://x.supabase.co/m/1', 'https://x.supabase.co/m/2']);
    expect(await mgr.has('https://x.supabase.co/m/1')).toBe(true);
    expect((await index.all()).length).toBe(2);
    expect((await mgr.usage())).toMatchObject({ entries: 2, exercises: 2, bytes: 200 });
  });
  it('já em cache → skipped, sem rede', async () => {
    const { mgr, fetchCalls } = mk(10_000);
    await mgr.sync([entry(1, 0)]);
    const r = await mgr.sync([entry(1, 0)]);
    expect(r.skipped).toBe(1);
    expect(fetchCalls.length).toBe(1);
  });
  it('respeita o teto com LRU que poupa P0/P1', async () => {
    const { mgr, cache } = mk(250);
    await mgr.sync([entry(1, 0), entry(2, 3)]); // 200 usados
    await mgr.touch('https://x.supabase.co/m/2');
    const r = await mgr.sync([entry(3, 1)]); // precisa expulsar 1 → vítima é P3 (não o P0)
    expect(r.evicted).toBe(1);
    expect(await cache.has('https://x.supabase.co/m/2')).toBe(false);
    expect(await cache.has('https://x.supabase.co/m/1')).toBe(true);
    expect(await cache.has('https://x.supabase.co/m/3')).toBe(true);
  });
  it('item maior que o teto é pulado; P0 não cede lugar a P4', async () => {
    const { mgr } = mk(150);
    await mgr.sync([entry(1, 0)]);
    const r = await mgr.sync([entry(2, 4), entry(3, 4, 500)]);
    expect(r.skipped).toBe(2);
    expect(r.evicted).toBe(0);
  });
  it('pausa durante o flush da fila de escrita e durante GPS', async () => {
    let flushing = true;
    const { mgr, fetchCalls } = mk(10_000, { isWriteQueueFlushing: () => flushing });
    expect((await mgr.sync([entry(1, 0)])).stoppedBy).toBe('paused');
    expect(fetchCalls.length).toBe(0);
    flushing = false;
    expect((await mgr.sync([entry(1, 0)])).downloaded).toBe(1);
    const gps = mk(10_000, { isGpsSessionActive: () => true });
    expect((await gps.mgr.sync([entry(1, 0)])).stoppedBy).toBe('paused');
  });
  it('falha de rede conta como failed e segue; nunca lança', async () => {
    const { mgr } = mk(10_000, {}, async (u) => (u.endsWith('/1') ? new Response(null, { status: 500 }) : resp(100)));
    const r = await mgr.sync([entry(1, 0), entry(2, 0)]);
    expect(r).toMatchObject({ failed: 1, downloaded: 1 });
  });
  it('quota baixa interrompe com stoppedBy=quota', async () => {
    const cache = memoryCacheAdapter(); const index = memoryIndexStore();
    const mgr = new MotionCacheManager({ cache, index, fetch: async () => resp(100), estimate: async () => ({ usage: 950, quota: 1000 }) }, { limitBytes: 10_000 });
    expect((await mgr.sync([entry(1, 0)])).stoppedBy).toBe('quota');
  });
  it('clear e remove limpam cache e índice', async () => {
    const { mgr, cache } = mk(10_000);
    await mgr.sync([entry(1, 0), entry(2, 0)]);
    expect(await mgr.remove(['https://x.supabase.co/m/1'])).toBe(1);
    await mgr.clear();
    expect(await cache.keys()).toEqual([]);
    expect((await mgr.usage()).entries).toBe(0);
  });
  it('prune remove o que saiu do manifesto', async () => {
    const { mgr } = mk(10_000);
    await mgr.sync([entry(1, 0), entry(2, 0)]);
    expect(await mgr.prune([entry(1, 0)])).toBe(1);
  });
});

describe('pickEvictionVictim / readCacheLimitBytes', () => {
  const ie = (p: IndexEntry['priority'], lastUsed: number, url: string): IndexEntry => ({ url, mediaId: url, exerciseId: url, size: 1, priority: p, lastUsed, cachedAt: 0 });
  it('mais antigo fora de P0/P1 primeiro', () => {
    expect(pickEvictionVictim([ie(0, 1, 'a'), ie(3, 5, 'b'), ie(2, 2, 'c')], 1)?.url).toBe('c');
    expect(pickEvictionVictim([ie(0, 1, 'a'), ie(1, 2, 'b')], 1)?.url).toBe('b');
    expect(pickEvictionVictim([ie(0, 1, 'a')], 1)).toBeNull();
  });
  it('quota < 1 GB → 50 MB por padrão', () => {
    expect(readCacheLimitBytes(500 * 1024 * 1024)).toBe(50 * 1024 * 1024);
    expect(readCacheLimitBytes(4 * 1024 * 1024 * 1024)).toBe(150 * 1024 * 1024);
  });
});
