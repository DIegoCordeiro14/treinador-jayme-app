import { readFileSync } from 'fs';
import { join } from 'path';
import { parseRangeHeader, sliceForRange } from '../range';
import { MOTION_CACHE_NAME, MOTION_PUBLIC_PREFIX } from '../constants';
import { isMotionMediaRequest } from '../media-url';

const buf = () => new Uint8Array(Array.from({ length: 100 }, (_, i) => i)).buffer;

describe('Range → 206 (10 §1)', () => {
  it('bytes=0- devolve tudo como 206', () => {
    const r = sliceForRange(buf(), 'bytes=0-');
    expect(r.status).toBe(206);
    expect(r.headers['Content-Range']).toBe('bytes 0-99/100');
    expect(r.headers['Content-Length']).toBe('100');
    expect(r.headers['Accept-Ranges']).toBe('bytes');
  });
  it('bytes=10-19 fatia certo', () => {
    const r = sliceForRange(buf(), 'bytes=10-19');
    expect(r.body!.byteLength).toBe(10);
    expect(new Uint8Array(r.body!)[0]).toBe(10);
    expect(r.headers['Content-Range']).toBe('bytes 10-19/100');
  });
  it('sufixo e fim além do total', () => {
    expect(parseRangeHeader('bytes=-5', 100)).toEqual({ start: 95, end: 99 });
    expect(parseRangeHeader('bytes=90-500', 100)).toEqual({ start: 90, end: 99 });
  });
  it('inválido → 416; sem Range → 200 inteiro', () => {
    expect(sliceForRange(buf(), 'bytes=200-').status).toBe(416);
    expect(parseRangeHeader('bytes=-', 100)).toBeNull();
    expect(parseRangeHeader('items=0-1', 100)).toBeNull();
    const full = sliceForRange(buf(), null);
    expect(full.status).toBe(200);
    expect(full.headers['Content-Length']).toBe('100');
  });
});

describe('public/sw.js segue o contrato (15 §1 sw-motion-route)', () => {
  const sw = readFileSync(join(process.cwd(), 'public', 'sw.js'), 'utf8');
  it('referencia o cache e o prefixo de mídia', () => {
    expect(sw).toContain(`'${MOTION_CACHE_NAME}'`);
    expect(sw).toContain(`'${MOTION_PUBLIC_PREFIX}'`);
  });
  it('não apaga o cache de mídia no activate e mantém o shell v5', () => {
    expect(sw).toContain("k !== CACHE_NAME && k !== MOTION_CACHE");
    expect(sw).toContain("const CACHE_NAME = 'coach-edn-v5'");
  });
  it('mantém /api/* network-only e nada de /app/* no cache', () => {
    expect(sw).toContain("if (url.pathname.startsWith('/api/')) return;");
    expect(sw).toContain("if (url.pathname.startsWith('/app')) return;");
  });
  it('rota do bucket só para o host do Supabase', () => {
    expect(isMotionMediaRequest(new URL('https://p.supabase.co' + MOTION_PUBLIC_PREFIX + 'ex/a/front/v1-00000000.mp4'))).toBe(true);
    expect(isMotionMediaRequest(new URL('https://p.supabase.co/rest/v1/x'))).toBe(false);
  });
});
