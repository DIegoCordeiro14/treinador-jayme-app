// Código de barras (doc 08): validação EAN-8/EAN-13/UPC-A (checksum GS1) e detecção via BarcodeDetector quando o
// navegador tem a API. Puro, exceto `detectFromImage`, que só roda no cliente.
export function normalizeBarcode(raw: string): string | null {
  const d = (raw ?? '').replace(/\D/g, '');
  if (d.length === 12) return `0${d}`; // UPC-A → EAN-13
  if (d.length === 8 || d.length === 13 || d.length === 14) return d;
  return null;
}

/** Checksum GS1 (EAN-8, EAN-13, GTIN-14). */
export function isValidBarcode(code: string): boolean {
  const c = normalizeBarcode(code); if (!c) return false;
  const digits = c.split('').map(Number);
  const check = digits.pop() as number;
  let sum = 0;
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += digits[i] * w;
  return (10 - (sum % 10)) % 10 === check;
}

export function hasNativeDetector(): boolean { return typeof window !== 'undefined' && 'BarcodeDetector' in window; }

/** Detecta códigos numa imagem (File/Blob) com a API nativa; [] quando não há suporte ou nada foi lido. */
export async function detectFromImage(file: Blob): Promise<string[]> {
  if (!hasNativeDetector()) return [];
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const Detector = (window as any).BarcodeDetector;
    const det = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
    const bmp = await createImageBitmap(file);
    const found: { rawValue: string }[] = await det.detect(bmp);
    return Array.from(new Set(found.map((f) => normalizeBarcode(f.rawValue)).filter((x): x is string => !!x && isValidBarcode(x))));
  } catch { return []; }
}
