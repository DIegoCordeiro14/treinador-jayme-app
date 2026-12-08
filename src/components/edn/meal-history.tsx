'use client';

// Histórico de refeições (NV3 · tela 21): 7 dias, por dia e refeição, kcal, mistura de fontes e método quando as
// colunas da migração 02 existem; dias parciais marcados. Nunca diz "meta batida" com estimativa.
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { localDateISO } from '@/lib/ui/local-date';
import { summarizeIntakeDays } from '@/lib/nutrition/nutrition-days';
import { sourceBadge } from '@/components/edn/nutrition-sources';
import { uxWave } from '@/lib/ux-flags';
import { toastWithUndo } from '@/components/ui/confirm-dialog';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';

interface Log { id?: string; quantity?: number | null; unit?: string | null; log_date: string; meal: string | null; name: string; calories_kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; source: string | null; confidence: number | null; food_source?: string | null; quantity_method?: string | null; photo_path?: string | null; logged_at: string }
const MEAL_PT: Record<string, string> = { cafe: 'Café', almoco: 'Almoço', lanche: 'Lanche', jantar: 'Jantar', ceia: 'Ceia', outro: 'Outro' };
const METHOD_PT: Record<string, string> = { scale: 'pesado', package: 'embalagem', recipe: 'receita', household: 'medida caseira', visual_ai: 'visual', visual_user: 'visual corrigido', text_ai: 'texto', manual: 'informado' };

export function MealHistory({ days = 7, mealsPerDay, onChanged }: { days?: number; mealsPerDay?: number | null; onChanged?: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const wave5 = uxWave(5);
  const [logs, setLogs] = useState<Log[]>([]);
  const [hasProvenance, setHasProvenance] = useState(false);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  // Onda 5 · N-07: excluir um item de dias anteriores, com "Desfazer" (o registro inteiro volta)
  async function removeItem(l: Log) {
    if (!l.id) return;
    const { data: full } = await supabase.from('food_logs').select('*').eq('id', l.id).maybeSingle();
    const { error } = await supabase.from('food_logs').delete().eq('id', l.id);
    if (error) { toast.error('Não foi possível excluir'); return; }
    setTick((t) => t + 1); onChanged?.();
    toastWithUndo(`${l.name} excluído`, {
      onUndo: async () => { if (!full) throw new Error('sem cópia'); const { error: e2 } = await supabase.from('food_logs').insert(full); if (e2) throw e2; setTick((t) => t + 1); onChanged?.(); },
      onExpire: async () => { if (l.photo_path) { try { await supabase.storage.from('meal-photos').remove([l.photo_path]); } catch { /* best-effort */ } } },
    });
  }
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
      const since = localDateISO(new Date(Date.now() - (days - 1) * 86400000));
      const basic = `${wave5 ? 'id, quantity, unit, ' : ''}log_date, meal, name, calories_kcal, protein_g, carbs_g, fat_g, source, confidence, photo_path, logged_at`;
      const ext = await supabase.from('food_logs').select(`${basic}, food_source, quantity_method`).eq('user_id', user.id).gte('log_date', since).order('logged_at', { ascending: false });
      if (!ext.error) { setLogs((ext.data ?? []) as unknown as Log[]); setHasProvenance(true); return; }
      const b = await supabase.from('food_logs').select(basic).eq('user_id', user.id).gte('log_date', since).order('logged_at', { ascending: false });
      setLogs((b.data ?? []) as unknown as Log[]);
    })();
  }, [supabase, days, wave5, tick]);

  if (!logs.length) return (
    <section aria-label="Histórico de refeições" className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <h2 className="text-sm font-bold text-zinc-100">Últimos {days} dias</h2>
      <p className="mt-1 text-xs text-zinc-500">Registre a primeira refeição para ver o histórico com fontes e correções.</p>
    </section>
  );
  const summary = summarizeIntakeDays(logs, { today: localDateISO(), mealsPerDay: mealsPerDay ?? null });
  const complete = summary.filter((d) => !d.partial);
  const avg = complete.length ? Math.round(complete.reduce((a, d) => a + d.calories, 0) / complete.length) : null;
  const byDay = new Map<string, Log[]>();
  logs.forEach((l) => { const k = l.log_date.slice(0, 10); const list = byDay.get(k) ?? []; list.push(l); byDay.set(k, list); });

  return (
    <section aria-label="Histórico de refeições" className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-0.5">
        <h2 className="text-sm font-bold text-zinc-100">Últimos {days} dias</h2>
        <p className="text-xs text-zinc-400 tabular-nums">{avg != null ? `média ${avg} kcal em ${complete.length} ${complete.length === 1 ? 'dia completo' : 'dias completos'}` : 'sem dia completo ainda'}</p>
      </div>
      <ul className="space-y-2">
        {[...byDay].sort((a, b) => b[0].localeCompare(a[0])).map(([day, list]) => {
          const s = summary.find((d) => d.dateISO === day);
          const meals = new Map<string, Log[]>();
          list.forEach((l) => { const k = l.meal ?? 'outro'; const m = meals.get(k) ?? []; m.push(l); meals.set(k, m); });
          const sources = new Map<string, number>();
          list.forEach((l) => { const k = l.food_source ?? (l.source === 'manual' ? 'edn_base' : 'edn_base'); sources.set(k, (sources.get(k) ?? 0) + 1); });
          const [y, m, d] = day.split('-');
          return (
            <li key={day} className="rounded-xl border border-zinc-800 p-3">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-bold text-zinc-200"><span>{d}/{m}/{y}</span>{s?.partial ? <span className="inline-block whitespace-nowrap rounded-full border border-amber-300/40 px-1.5 py-0.5 text-[10px] font-normal text-amber-300">dia parcial</span> : null}</p>
                <p className="text-xs tabular-nums text-zinc-300">{s?.calories ?? 0} kcal · {s?.protein ?? 0} g P · confiança {s?.confidence === 'high' ? 'alta' : s?.confidence === 'medium' ? 'moderada' : 'baixa'}</p>
              </div>
              <ul className="mt-1 space-y-0.5">
                {[...meals].map(([mk, ml]) => (
                  <li key={mk} className="text-[11px] text-zinc-400">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">{MEAL_PT[mk] ?? mk} · {ml.map((l) => l.name).slice(0, 4).join(', ')}{ml.length > 4 ? ` +${ml.length - 4}` : ''}</span>
                      <span className="shrink-0 tabular-nums">{Math.round(ml.reduce((a, l) => a + (l.calories_kcal ?? 0), 0))} kcal{hasProvenance && ml[0]?.quantity_method ? ` · ${METHOD_PT[ml[0].quantity_method] ?? ml[0].quantity_method}` : ''}{ml.some((l) => l.photo_path) ? ' · 📷' : ''}</span>
                    </div>
                    {wave5 && openDay === day && (
                      <ul className="mt-1 divide-y divide-zinc-800/70 rounded-lg border border-zinc-800">
                        {ml.map((l) => (
                          <li key={l.id ?? l.logged_at} className="flex items-center gap-2 px-2 min-h-[44px] text-xs">
                            <span className="min-w-0 flex-1 truncate text-zinc-200">{l.name}<span className="text-zinc-500"> · {l.quantity ?? '—'} {l.unit ?? 'g'} · {Math.round(l.calories_kcal ?? 0)} kcal</span></span>
                            <button type="button" onClick={() => removeItem(l)} aria-label={`Excluir ${l.name}`} className="p-2 min-h-[44px] min-w-[44px] text-zinc-500 hover:text-edn-danger"><Trash2 className="h-4 w-4" /></button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
              {wave5 && (
                <button type="button" onClick={() => setOpenDay((d0) => (d0 === day ? null : day))} aria-expanded={openDay === day} className="mt-1 min-h-[36px] text-xs font-semibold text-edn-primary underline-offset-2 hover:underline">
                  {openDay === day ? 'Fechar itens' : 'Ver e editar itens'}
                </button>
              )}
              {hasProvenance && (
                <div className="mt-1 flex flex-wrap gap-1">{[...sources].map(([k, c]) => { const b = sourceBadge(k); return <span key={k} className={`rounded-full border px-1.5 py-0.5 text-[10px] ${b.tone === 'ok' ? 'border-edn-success/40 text-edn-success' : b.tone === 'warn' ? 'border-amber-300/40 text-amber-300' : 'border-sky-300/40 text-sky-300'}`}>{b.label} {c}</span>; })}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
