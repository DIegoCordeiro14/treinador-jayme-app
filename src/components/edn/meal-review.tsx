'use client';

// Revisão nutricional (NV3 · tela 17): totais COM faixa, mistura de fontes, "a IA interpretou, o motor calculou" e
// "Coach explica" (4 pontos determinísticos: reconhecido, quantidade, composição, incerto). Nada aqui chama IA.
import { Sparkles } from 'lucide-react';
import { FLAG_LABEL, type CalculatedMeal } from '@/lib/edn/nutrition-calculation-engine';
import { sourceBadge } from '@/components/edn/nutrition-sources';

export interface ReviewRow { name: string; quantity: number; unit: string; origin?: string | null; qualityLevel?: 'high' | 'medium' | 'low' | null; confidence: number | null; aiQuantity?: number | null; method?: string | null; ambiguous?: boolean; hidden?: string[]; evidence?: string[]; quantity_low?: number | null; quantity_high?: number | null; calories: number }

const SOURCE_LABEL: Record<string, string> = { taco: 'TACO', tbca: 'TBCA', edn_base: 'Base EDN', off: 'Open Food Facts', ai_estimate: 'Estimativa', recipe: 'Receita' };

function methodOf(r: ReviewRow, source: string): string {
  if (r.method === 'package') return 'embalagem';
  if (r.method === 'scale') return 'pesado';
  if (!['g', 'ml'].includes(r.unit)) return 'medida caseira';
  if (r.aiQuantity == null) return 'informado por você';
  return r.quantity !== r.aiQuantity ? 'visual, corrigido por você' : source === 'photo' ? 'visual (foto)' : 'estimado do texto';
}

export function buildCoachExplains(calc: CalculatedMeal, rows: ReviewRow[], source: string, description?: string | null, notes?: string | null): { title: string; text: string }[] {
  const n = rows.length;
  const amb = rows.filter((r) => r.ambiguous).map((r) => r.name);
  const methods = new Map<string, number>();
  rows.forEach((r) => { const m = methodOf(r, source); methods.set(m, (methods.get(m) ?? 0) + 1); });
  const sources = new Map<string, number>();
  rows.forEach((r) => { const k = SOURCE_LABEL[r.origin ?? 'edn_base'] ?? 'Base EDN'; sources.set(k, (sources.get(k) ?? 0) + 1); });
  const ranged = calc.items.filter((i) => i.range).length;
  const uncertain: string[] = [];
  rows.forEach((r, i) => { const c = calc.items[i]; if (c && c.confidence != null && c.confidence < 0.55) uncertain.push(`${r.name}: porção com confiança baixa${c.range ? ` (${c.range.calories_kcal[0]}–${c.range.calories_kcal[1]} kcal)` : ''}`); });
  const hidden = Array.from(new Set(rows.flatMap((r) => r.hidden ?? [])));
  if (hidden.length) uncertain.push(`possíveis ingredientes não visíveis: ${hidden.join(', ')} (não somados até você confirmar)`);
  for (const f of calc.flags) if (FLAG_LABEL[f] && !['household_generic', 'density_converted'].includes(f)) uncertain.push(FLAG_LABEL[f]);
  if (notes) uncertain.push(notes);
  return [
    { title: 'O que reconheci', text: `${description ? `${description}. ` : ''}${n} ${n === 1 ? 'item' : 'itens'}${amb.length ? `; em dúvida em ${amb.join(', ')} — você escolheu` : ''}.` },
    { title: 'Como estimei as quantidades', text: `${[...methods].map(([m, c]) => `${c} ${m}`).join(' · ')}${ranged ? `. ${ranged} ${ranged === 1 ? 'item tem' : 'itens têm'} faixa porque a porção foi estimada, não pesada` : ''}.` },
    { title: 'Composição usada', text: `${[...sources].map(([s, c]) => `${s}: ${c}`).join(' · ')}. Calorias e macros vêm dessas tabelas por 100 g/ml; a IA não forneceu nenhum valor nutricional.` },
    { title: 'O que está incerto', text: uncertain.length ? uncertain.join(' · ') : 'Nada relevante além da própria estimativa de porção.' },
  ];
}

export function MealReview({ calc, rows, source, description, notes, knownScale }: { calc: CalculatedMeal; rows: ReviewRow[]; source: string; description?: string | null; notes?: string | null; knownScale?: string | null }) {
  const t = calc.totals;
  const mix = new Map<string, number>();
  rows.forEach((r) => { const k = r.origin ?? 'edn_base'; mix.set(k, (mix.get(k) ?? 0) + 1); });
  const explains = buildCoachExplains(calc, rows, source, description, notes);
  const allMeasured = rows.every((r) => r.method === 'scale' || r.method === 'package' || (r.aiQuantity == null && ['g', 'ml'].includes(r.unit)));
  return (
    <div className="space-y-2" aria-live="polite">
      <div className="rounded-xl border border-edn-primary/30 bg-edn-primary/5 p-3">
        <p className="text-[11px] font-semibold text-zinc-400">{allMeasured ? 'Total desta refeição' : 'Estimativa — confira as porções antes de confirmar'}{knownScale ? ` · ${knownScale}` : ''}</p>
        <p className="text-lg font-black text-zinc-100 tabular-nums">{t.calories_kcal} kcal{t.range && <span className="text-xs font-semibold text-zinc-500"> · faixa {t.range.calories_kcal[0]}–{t.range.calories_kcal[1]} kcal</span>}</p>
        <p className="text-[12px] text-zinc-300 tabular-nums">{t.protein_g} g proteína · {t.carbs_g} g carboidrato · {t.fat_g} g gordura{t.fiber_g ? ` · ${t.fiber_g} g fibra` : ''}</p>
        <div className="mt-1.5 flex flex-wrap gap-1" aria-label="Fontes usadas nesta refeição">
          {[...mix].map(([k, c]) => { const b = sourceBadge(k); return <span key={k} className={`rounded-full border px-1.5 py-0.5 text-[10px] ${b.tone === 'ok' ? 'border-edn-success/40 text-edn-success' : b.tone === 'warn' ? 'border-amber-300/40 text-amber-300' : 'border-sky-300/40 text-sky-300'}`}>{SOURCE_LABEL[k] ?? k} {c}</span>; })}
        </div>
        <p className="text-[11px] text-zinc-500 mt-1">A IA interpretou a foto/texto; o motor calculou com as tabelas das fontes acima.</p>
      </div>
      <details className="rounded-xl border border-zinc-800 bg-black/20 p-3">
        <summary className="cursor-pointer text-[12px] font-bold text-zinc-200 flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-edn-primary" aria-hidden="true" /> Coach explica</summary>
        <ol className="mt-2 space-y-1.5">
          {explains.map((e, i) => <li key={i} className="text-[11px] text-zinc-300"><span className="font-semibold text-zinc-100">{i + 1}. {e.title}.</span> {e.text}</li>)}
        </ol>
        <p className="mt-2 text-[10px] text-zinc-500">Explicação automática a partir dos dados acima. Não substitui a sua conferência.</p>
      </details>
    </div>
  );
}
