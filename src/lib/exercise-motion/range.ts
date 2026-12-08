/**
 * Fase 24 · Exercise Motion — fatiamento de `Range` para o service worker (docs/exercise-motion/10 §1).
 * O SW (`public/sw.js`) não importa módulos: a mesma lógica está copiada lá à mão.
 * O teste `sw-motion-route.test.ts` garante que o SW continua referenciando o cache e o prefixo.
 */
export interface ByteRange { start: number; end: number }

/** Interpreta `bytes=a-b`, `bytes=a-`, `bytes=-n`. Null = sem range válido (→ 416 quando o cabeçalho existia). */
export function parseRangeHeader(header: string | null | undefined, total: number): ByteRange | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start: number;
  let end: number;
  if (m[1] === '') {
    const suffix = Number(m[2]);
    if (suffix <= 0) return null;
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? total - 1 : Math.min(Number(m[2]), total - 1);
  }
  if (start > end || start >= total) return null;
  return { start, end };
}

export interface SlicedResponse { status: 200 | 206 | 416; body: ArrayBuffer | null; headers: Record<string, string> }

/** Monta a resposta parcial a partir do corpo completo em cache. Sem Range → corpo inteiro, 200. */
export function sliceForRange(full: ArrayBuffer, rangeHeader: string | null | undefined, baseHeaders: Record<string, string> = {}): SlicedResponse {
  const total = full.byteLength;
  const headers: Record<string, string> = { ...baseHeaders, 'Accept-Ranges': 'bytes' };
  if (!rangeHeader) return { status: 200, body: full, headers: { ...headers, 'Content-Length': String(total) } };
  const range = parseRangeHeader(rangeHeader, total);
  if (!range) return { status: 416, body: null, headers: { ...headers, 'Content-Range': `bytes */${total}` } };
  const body = full.slice(range.start, range.end + 1);
  return {
    status: 206,
    body,
    headers: { ...headers, 'Content-Range': `bytes ${range.start}-${range.end}/${total}`, 'Content-Length': String(body.byteLength) },
  };
}
