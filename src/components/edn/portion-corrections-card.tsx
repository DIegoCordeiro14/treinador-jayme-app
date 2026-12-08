'use client';

// Correções anteriores (NV3 · tela 22): estimado → corrigido, método, "usado como referência, não como regra".
// Tabela food_portion_corrections (migração 03) — sem ela, o cartão nem aparece.
import { useEffect, useMemo, useState } from 'react';
import { Scale, Package, Eye, Soup } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { schemaHas } from '@/lib/supabase/schema-probe';
import { priorFromCorrections } from '@/lib/nutrition/portion-engine';

interface Corr { id: string; food_name: string; estimated_quantity: number | null; corrected_quantity: number; unit: string; method: string; created_at: string }
const METHOD: Record<string, { label: string; Icon: typeof Scale }> = { scale: { label: 'balança', Icon: Scale }, package: { label: 'embalagem', Icon: Package }, recipe: { label: 'receita', Icon: Soup }, household: { label: 'medida caseira', Icon: Soup }, visual_user: { label: 'visual', Icon: Eye } };

export function PortionCorrectionsCard() {
  const supabase = useMemo(() => createClient(), []);
  const [rows, setRows] = useState<Corr[] | null>(null);
  useEffect(() => {
    (async () => {
      if (!(await schemaHas(supabase, 'food_portion_corrections', ['id', 'food_name', 'corrected_quantity']))) { setRows(null); return; }
      const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
      const { data } = await supabase.from('food_portion_corrections').select('id, food_name, estimated_quantity, corrected_quantity, unit, method, created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(30);
      setRows((data ?? []) as Corr[]);
    })();
  }, [supabase]);
  if (!rows || rows.length === 0) return null;

  // tendência por alimento: só com ≥ 3 correções (mesmo critério do motor de porção)
  const byFood = new Map<string, Corr[]>();
  rows.forEach((r) => { const l = byFood.get(r.food_name) ?? []; l.push(r); byFood.set(r.food_name, l); });
  const trends = [...byFood].map(([name, list]) => ({ name, prior: priorFromCorrections(list), bias: list.filter((c) => c.estimated_quantity != null).map((c) => c.corrected_quantity - (c.estimated_quantity as number)) })).filter((t) => t.prior);

  return (
    <section aria-label="Correções anteriores" className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
      <h2 className="text-sm font-bold text-zinc-100">Correções anteriores</h2>
      <p className="text-xs text-zinc-400">O que você corrigiu vira referência para a próxima estimativa (aviso na foto), nunca ajuste automático.</p>
      {trends.length > 0 && (
        <ul className="space-y-1">
          {trends.map((t) => { const avg = t.bias.length ? Math.round(t.bias.reduce((a, b) => a + b, 0) / t.bias.length) : null; return <li key={t.name} className="text-xs text-zinc-300">Em <span className="font-semibold text-zinc-100">{t.name}</span> você costuma registrar {Math.round(t.prior!.medianG)} g ({t.prior!.n} confirmações){avg != null && avg !== 0 ? ` — a foto estima ${avg > 0 ? 'abaixo' : 'acima'} em ~${Math.abs(avg)} g` : ''}.</li>; })}
        </ul>
      )}
      <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
        {rows.slice(0, 8).map((r) => { const m = METHOD[r.method] ?? METHOD.visual_user; const Icon = m.Icon; return (
          <li key={r.id} className="flex items-center gap-2 px-3 py-2 text-xs">
            <Icon className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
            <span className="flex-1 truncate text-zinc-100">{r.food_name}</span>
            <span className="tabular-nums text-zinc-400">{r.estimated_quantity ?? '—'} → <span className="text-zinc-100">{r.corrected_quantity}</span> {r.unit}</span>
            <span className="rounded-full border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-300">{m.label}</span>
          </li>
        ); })}
      </ul>
    </section>
  );
}
