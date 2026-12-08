'use client';

// Refeições registradas hoje, com editar quantidade e excluir (APEX V14 · M-11).
// Editar a quantidade reescala calorias e macros na mesma proporção — o motor de cálculo é linear na
// quantidade (o fator de preparo é constante por item), então o resultado é o mesmo de um novo cálculo.
// UX Evolution · Onda 5 (N-04/N-07): edição completa (quantidade, unidade, refeição) e exclusão com "Desfazer"
// em vez do segundo toque "Excluir?".
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Trash2, Check, X } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { localDateISO } from '@/lib/ui/local-date';
import { uxWave } from '@/lib/ux-flags';
import { toastWithUndo } from '@/components/ui/confirm-dialog';
import { householdGrams } from '@/lib/nutrition/portion-engine';

interface FoodLog { id: string; meal: string | null; name: string; quantity: number | null; unit: string | null; calories_kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; logged_at: string; photo_path?: string | null; [k: string]: unknown }
const MEAL_PT: Record<string, string> = { cafe: 'Café da manhã', almoco: 'Almoço', lanche: 'Lanche', jantar: 'Jantar', ceia: 'Ceia', outro: 'Outro' };
const ORDER = ['cafe', 'almoco', 'lanche', 'jantar', 'ceia', 'outro'];
// DN-7
const UNIT_PT: Record<string, string> = { g: 'g', ml: 'ml', un: 'unidade', colher_sopa: 'colher de sopa', colher_cha: 'colher de chá', xicara: 'xícara', copo: 'copo', fatia: 'fatia', concha: 'concha', file: 'filé' };
const unitLabel = (u: string | null) => UNIT_PT[u ?? 'g'] ?? u ?? 'g';
// gramas por 1 unidade (g/ml = 1; medida caseira pelo motor de porção)
const gramsPerUnit = (name: string, u: string | null) => (!u || u === 'g' || u === 'ml') ? 1 : (householdGrams(name, u, 'media')?.grams ?? null);

export function TodayMeals({ refreshKey = 0, onChanged }: { refreshKey?: number; onChanged?: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const wave5 = uxWave(5);
  const [logs, setLogs] = useState<FoodLog[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('g');
  const [mealEdit, setMealEdit] = useState('outro');
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const cols = wave5 ? '*' : 'id, meal, name, quantity, unit, calories_kcal, protein_g, carbs_g, fat_g, logged_at, photo_path';
    const { data } = await supabase.from('food_logs').select(cols).eq('user_id', user.id).eq('log_date', localDateISO()).order('logged_at', { ascending: true });
    setLogs((data ?? []) as unknown as FoodLog[]);
  }, [supabase, wave5]);
  useEffect(() => { load(); }, [load, refreshKey]);

  function startEdit(l: FoodLog) { setEditing(l.id); setQty(String(l.quantity ?? '')); setUnit(l.unit ?? 'g'); setMealEdit(l.meal ?? 'outro'); setConfirmDel(null); }

  async function saveQty(l: FoodLog) {
    const n = parseFloat(qty.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0 || !l.quantity) { toast.error('Quantidade inválida'); return; }
    // Onda 5: a reescala é em GRAMAS, então trocar de unidade também fecha a conta (DN-2)
    let k = n / l.quantity;
    if (wave5 && unit !== (l.unit ?? 'g')) {
      const gFrom = gramsPerUnit(l.name, l.unit), gTo = gramsPerUnit(l.name, unit);
      if (gFrom == null || gTo == null) { toast.error(`Não sei converter ${unitLabel(l.unit)} em ${unitLabel(unit)} para ${l.name}.`); return; }
      k = (n * gTo) / (l.quantity * gFrom);
    }
    const r1 = (v: number | null) => (v == null ? null : Math.round(v * k * 10) / 10);
    setBusy(true);
    const patch: Record<string, unknown> = { quantity: n, calories_kcal: l.calories_kcal == null ? null : Math.round(l.calories_kcal * k), protein_g: r1(l.protein_g), carbs_g: r1(l.carbs_g), fat_g: r1(l.fat_g) };
    if (wave5) { patch.unit = unit; patch.meal = mealEdit; }
    const { error } = await supabase.from('food_logs').update(patch).eq('id', l.id);
    setBusy(false);
    if (error) { toast.error('Não foi possível salvar'); return; }
    setEditing(null); toast.success(wave5 ? 'Item atualizado' : 'Quantidade atualizada'); await load(); onChanged?.();
  }

  async function remove(l: FoodLog) {
    if (!wave5 && confirmDel !== l.id) { setConfirmDel(l.id); return; }
    setBusy(true);
    const { error } = await supabase.from('food_logs').delete().eq('id', l.id);
    setBusy(false); setConfirmDel(null);
    if (error) { toast.error('Não foi possível excluir'); return; }
    await load(); onChanged?.();
    if (wave5) {
      // Onda 5: a foto só sai quando o "Desfazer" expira; até lá o registro inteiro pode voltar
      const row = { ...l }; delete (row as Record<string, unknown>).photo_url;
      toastWithUndo(`${l.name} excluído`, {
        onUndo: async () => {
          const { error: e2 } = await supabase.from('food_logs').insert(row);
          if (e2) throw e2;
          await load(); onChanged?.();
        },
        onExpire: async () => { if (l.photo_path) { try { await supabase.storage.from('meal-photos').remove([l.photo_path]); } catch { /* best-effort */ } } },
      });
      return;
    }
    // a foto da refeição é do atleta: excluir o registro exclui a foto (best-effort; o bucket é privado e só ele acessa)
    if (l.photo_path) { try { await supabase.storage.from('meal-photos').remove([l.photo_path]); } catch { /* best-effort */ } }
    toast('Item excluído');
  }

  if (!logs.length) return <p className="text-sm text-zinc-500">Nada registrado hoje ainda.</p>;
  const groups = ORDER.map((m) => [m, logs.filter((l) => (l.meal ?? 'outro') === m)] as const).filter(([, ls]) => ls.length);

  return (
    <div className="space-y-3" aria-label="Refeições de hoje">
      {groups.map(([m, ls]) => (
        <div key={m}>
          <p className="text-xs font-bold text-zinc-400 mb-1">{MEAL_PT[m] ?? m} · {Math.round(ls.reduce((a, l) => a + (l.calories_kcal ?? 0), 0))} kcal</p>
          <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
            {ls.map((l) => (
              <li key={l.id} className="flex items-center gap-2 px-3 py-2 min-h-[48px]">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-zinc-100">{l.name}</p>
                  {editing === l.id ? (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <input autoFocus aria-label={`Nova quantidade de ${l.name}`} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} className="w-20 min-h-[40px] rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm text-zinc-100" />
                      {wave5 ? (
                        <>
                          <select aria-label={`Unidade de ${l.name}`} value={unit} onChange={(e) => setUnit(e.target.value)} className="min-h-[40px] rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-100">
                            {Object.keys(UNIT_PT).map((u) => <option key={u} value={u}>{UNIT_PT[u]}</option>)}
                          </select>
                          <select aria-label={`Refeição de ${l.name}`} value={mealEdit} onChange={(e) => setMealEdit(e.target.value)} className="min-h-[40px] rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-100">
                            {ORDER.map((k) => <option key={k} value={k}>{MEAL_PT[k]}</option>)}
                          </select>
                        </>
                      ) : <span className="text-xs text-zinc-500">{l.unit ?? 'g'}</span>}
                      <button type="button" disabled={busy} onClick={() => saveQty(l)} aria-label="Salvar alterações" className="p-2 min-h-[44px] min-w-[44px] text-edn-success"><Check className="h-4 w-4" /></button>
                      <button type="button" onClick={() => setEditing(null)} aria-label="Cancelar edição" className="p-2 min-h-[44px] min-w-[44px] text-zinc-400"><X className="h-4 w-4" /></button>
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-500 tabular-nums">{l.quantity ?? '—'} {wave5 ? unitLabel(l.unit) : (l.unit ?? 'g')} · {Math.round(l.calories_kcal ?? 0)} kcal · {Math.round(l.protein_g ?? 0)} g proteína</p>
                  )}
                </div>
                {editing !== l.id && (
                  <>
                    <button type="button" onClick={() => startEdit(l)} aria-label={`Editar ${l.name}`} className="p-2 min-h-[44px] min-w-[44px] text-zinc-400 hover:text-zinc-100"><Pencil className="h-4 w-4" /></button>
                    <button type="button" disabled={busy} onClick={() => remove(l)} aria-label={confirmDel === l.id ? `Confirmar exclusão de ${l.name}` : `Excluir ${l.name}`}
                      className={confirmDel === l.id ? 'rounded-lg bg-edn-danger px-2 min-h-[44px] text-xs font-bold text-edn-on-primary' : 'p-2 min-h-[44px] min-w-[44px] text-zinc-400 hover:text-edn-danger'}>
                      {confirmDel === l.id ? 'Excluir?' : <Trash2 className="h-4 w-4" />}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
