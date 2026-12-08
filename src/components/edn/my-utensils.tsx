'use client';

// Meus Utensílios (NV3 · doc 10 "escala known"): prato, marmita, copo, concha com medida real — a foto ganha escala
// confiável. Tabela `user_utensils` vem da migração 03 (PROPOSAL_nv3_03): sem ela, o cartão explica e não quebra.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ruler, Plus, Trash2, Star } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { schemaHas } from '@/lib/supabase/schema-probe';

export interface Utensil { id: string; kind: string; label: string; diameter_cm: number | null; capacity_ml: number | null; length_cm?: number | null; width_cm?: number | null; height_cm?: number | null; is_default: boolean }
const KINDS: [string, string][] = [['prato', 'Prato'], ['marmita', 'Marmita'], ['tigela', 'Tigela'], ['copo', 'Copo'], ['xicara', 'Xícara'], ['concha', 'Concha'], ['colher_servir', 'Colher de servir'], ['outro', 'Outro']];
const BY_DIAMETER = new Set(['prato', 'tigela']);

export function describeUtensil(u: Utensil): string {
  if (u.diameter_cm) return `${u.label} · ${u.diameter_cm} cm`;
  if (u.capacity_ml) return `${u.label} · ${u.capacity_ml} ml`;
  if (u.length_cm && u.width_cm) return `${u.label} · ${u.length_cm}×${u.width_cm}${u.height_cm ? `×${u.height_cm}` : ''} cm`;
  return u.label;
}

export function MyUtensils({ onChanged }: { onChanged?: (list: Utensil[]) => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [list, setList] = useState<Utensil[]>([]);
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState('prato');
  const [label, setLabel] = useState('');
  const [measure, setMeasure] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const ok = await schemaHas(supabase, 'user_utensils', ['id', 'kind', 'label']);
    setAvailable(ok);
    if (!ok) return;
    const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
    const { data } = await supabase.from('user_utensils').select('id, kind, label, diameter_cm, capacity_ml, length_cm, width_cm, height_cm, is_default').eq('user_id', user.id).order('created_at', { ascending: true });
    const l = (data ?? []) as Utensil[]; setList(l); onChanged?.(l);
  }, [supabase, onChanged]);
  useEffect(() => { void load(); }, [load]);

  async function add() {
    const n = parseFloat(measure.replace(',', '.'));
    if (!label.trim() || !Number.isFinite(n) || n <= 0) { toast.error('Dê um nome e a medida (cm ou ml).'); return; }
    const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
    setBusy(true);
    const row = { user_id: user.id, kind, label: label.trim().slice(0, 60), diameter_cm: BY_DIAMETER.has(kind) ? n : null, capacity_ml: BY_DIAMETER.has(kind) ? null : n, is_default: list.length === 0 };
    const { error } = await supabase.from('user_utensils').insert(row);
    setBusy(false);
    if (error) { toast.error('Não foi possível salvar o utensílio'); return; }
    setAdding(false); setLabel(''); setMeasure(''); toast.success('Utensílio salvo — as próximas fotos usam essa escala.'); await load();
  }
  async function remove(id: string) { await supabase.from('user_utensils').delete().eq('id', id); await load(); }
  async function setDefault(id: string) {
    const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
    await supabase.from('user_utensils').update({ is_default: false }).eq('user_id', user.id);
    await supabase.from('user_utensils').update({ is_default: true }).eq('id', id);
    await load();
  }

  return (
    <section aria-label="Meus utensílios" className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-zinc-100 flex items-center gap-2"><Ruler className="h-4 w-4 text-zinc-400" aria-hidden="true" /> Meus utensílios</h2>
        {available && <button type="button" onClick={() => setAdding((v) => !v)} className="text-xs font-semibold text-edn-primary min-h-[32px] px-2 flex items-center gap-1"><Plus className="h-3.5 w-3.5" /> adicionar</button>}
      </div>
      <p className="text-xs text-zinc-400">Prato de 24 cm, copo de 300 ml, concha de 80 ml: com a medida real, a foto vira quantidade com faixa estreita. Meça uma vez com uma régua ou com um cartão (8,56 cm).</p>
      {available === false && <p className="text-xs text-amber-300">Disponível depois que a migração 03 (utensílios, receitas e correções) for aplicada no banco.</p>}
      {available && list.length === 0 && !adding && <p className="text-xs text-zinc-500">Nenhum utensílio ainda.</p>}
      {list.length > 0 && (
        <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
          {list.map((u) => (
            <li key={u.id} className="flex items-center gap-2 px-3 py-2 min-h-[44px]">
              <button type="button" onClick={() => setDefault(u.id)} aria-label={u.is_default ? 'Utensílio padrão' : `Tornar ${u.label} o padrão`} className={`p-1 ${u.is_default ? 'text-edn-primary' : 'text-zinc-600'}`}><Star className="h-4 w-4" fill={u.is_default ? 'currentColor' : 'none'} /></button>
              <p className="flex-1 text-sm text-zinc-100">{describeUtensil(u)} <span className="text-xs text-zinc-500">· {KINDS.find(([k]) => k === u.kind)?.[1] ?? u.kind}</span></p>
              <button type="button" onClick={() => remove(u.id)} aria-label={`Excluir ${u.label}`} className="p-2 text-zinc-500 hover:text-edn-danger"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo de utensílio" className="bg-zinc-800 rounded-lg p-2 text-sm text-zinc-100">{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Nome (ex.: prato branco)" aria-label="Nome do utensílio" className="bg-zinc-800 rounded-lg p-2 text-sm text-zinc-100" />
          <div className="flex gap-2">
            <input value={measure} onChange={(e) => setMeasure(e.target.value)} inputMode="decimal" placeholder={BY_DIAMETER.has(kind) ? 'diâmetro em cm' : 'capacidade em ml'} aria-label={BY_DIAMETER.has(kind) ? 'Diâmetro em centímetros' : 'Capacidade em mililitros'} className="flex-1 bg-zinc-800 rounded-lg p-2 text-sm text-zinc-100" />
            <button type="button" disabled={busy} onClick={add} className="min-h-[40px] rounded-lg bg-edn-primary px-3 text-sm font-bold text-edn-on-primary disabled:opacity-50">Salvar</button>
          </div>
        </div>
      )}
    </section>
  );
}
