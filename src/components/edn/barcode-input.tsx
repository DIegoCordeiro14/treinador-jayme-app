'use client';

// Entrada por código de barras (NV3 · doc 08): foto do código lida com o BarcodeDetector do navegador quando existe
// (Chrome/Edge Android), senão digitação manual. No app Android nativo o plugin @capacitor-mlkit/barcode-scanning fica
// pendente (precisa de build de APK) — documentado em docs/nutrition-vision-v3/26-IMPLEMENTATION-ROADMAP.md.
import { useState } from 'react';
import { Barcode, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { detectFromImage, hasNativeDetector, isValidBarcode, normalizeBarcode } from '@/lib/nutrition/barcode';
import type { FoodHit } from '@/lib/nutrition/food-search';

export interface BarcodeHit { code: string; checksumOk: boolean; found: boolean; source?: 'base' | 'off'; food: FoodHit | null; quantity?: string | null; reason?: string; name?: string | null }

export function BarcodeInput({ onFound, onClose }: { onFound: (hit: BarcodeHit) => void; onClose: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  async function lookup(raw: string) {
    const c = normalizeBarcode(raw);
    if (!c) { toast.error('Código inválido: use 8, 12 ou 13 dígitos.'); return; }
    if (!isValidBarcode(c)) toast('Dígito verificador não bate — vou tentar mesmo assim.');
    setBusy(true);
    try {
      const r = await fetch(`/api/nutrition/barcode?code=${encodeURIComponent(c)}`);
      const d = (await r.json()) as BarcodeHit & { error?: string };
      if (!r.ok || d.error) { toast.error(d.error ?? 'Não consegui consultar o código'); return; }
      if (!d.found) { toast.error('Produto não está no Open Food Facts. Busque pelo nome ou fotografe o rótulo.'); return; }
      if (!d.food) { toast.error(`${d.name ?? 'Produto'} sem tabela nutricional cadastrada. Fotografe o rótulo para eu ler os valores.`); return; }
      onFound(d);
    } catch { toast.error('Sem conexão para consultar o código'); }
    finally { setBusy(false); }
  }

  async function onPhoto(file: File) {
    if (!hasNativeDetector()) { toast('Este navegador não lê código pela câmera — digite os números abaixo.'); return; }
    setBusy(true);
    const codes = await detectFromImage(file);
    setBusy(false);
    if (!codes.length) { toast.error('Não achei um código de barras nítido na foto. Aproxime e tente de novo, ou digite.'); return; }
    setCode(codes[0]);
    void lookup(codes[0]);
  }

  return (
    <div className="rounded-xl border border-zinc-700 bg-zinc-900 p-3 space-y-2" role="dialog" aria-label="Código de barras">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-zinc-100 flex items-center gap-2"><Barcode className="h-4 w-4" aria-hidden="true" /> Código de barras</p>
        <button type="button" onClick={onClose} className="text-xs text-zinc-400 min-h-[32px] px-2">fechar</button>
      </div>
      <div className="flex gap-2">
        <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 14))} inputMode="numeric" placeholder="Digite os números do código" aria-label="Número do código de barras" className="flex-1 bg-zinc-800 rounded-lg p-2 text-sm text-zinc-100" />
        <button type="button" disabled={busy || code.length < 8} onClick={() => lookup(code)} className="min-h-[40px] rounded-lg bg-edn-primary px-3 text-sm font-bold text-edn-on-primary disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Buscar'}</button>
      </div>
      {hasNativeDetector() && (
        <label className="flex items-center justify-center gap-2 min-h-[40px] rounded-lg border border-zinc-700 text-xs font-semibold text-zinc-200 cursor-pointer">
          <Barcode className="h-4 w-4" aria-hidden="true" /> Fotografar o código
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onPhoto(f); }} />
        </label>
      )}
      <p className="text-[11px] text-zinc-500">O código identifica o produto; a quantidade consumida é sempre você quem informa. Dados do Open Food Facts (ODbL) passam pela checagem de consistência.</p>
    </div>
  );
}
