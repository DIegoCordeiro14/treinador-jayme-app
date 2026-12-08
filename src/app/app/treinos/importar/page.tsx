'use client';

// Importar ficha de treino com revisão estruturada (APEX V14 · M-15 / J09).
// A IA lê a ficha (foto, PDF ou texto) e casa os exercícios com o catálogo; o atleta revisa cada linha
// e o plano é salvo INATIVO — ativar é uma decisão separada, em Treinos.
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Camera, FileText, Type, Loader2, AlertTriangle, Trash2, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { uxWave } from '@/lib/ux-flags';

/** TD-8: objetivo herdado do perfil (mesma regra de treinos/page.tsx), não mais fixo em 'hypertrophy'. */
function planGoalFromProfile(mainGoal: string | null, goal: string | null): string {
  if (mainGoal === 'fat_loss') return 'weight_loss';
  return mainGoal ?? goal ?? 'hypertrophy';
}

interface Row { name: string; exerciseId: string | null; sets: number; repsMin: number; repsMax: number; restSeconds: number }
interface Day { name: string; rows: Row[] }
interface Diagnosis { positives?: string[]; problems?: string[]; suggestions?: string[] }

export default function ImportarFichaPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [step, setStep] = useState<'escolher' | 'lendo' | 'revisao'>('escolher');
  const [text, setText] = useState('');
  const [days, setDays] = useState<Day[]>([]);
  const [diag, setDiag] = useState<Diagnosis | null>(null);
  const [planName, setPlanName] = useState('Ficha importada');
  const [lib, setLib] = useState<{ id: string; name: string; muscle_group: string | null }[]>([]);
  const [saving, setSaving] = useState(false);
  const wave3 = uxWave(3);
  const [profileGoal, setProfileGoal] = useState<string>('hypertrophy');

  useEffect(() => {
    supabase.from('exercises').select('id, name, muscle_group').order('name').then(({ data }) => setLib((data ?? []) as typeof lib));
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      supabase.from('profiles').select('main_goal, goal').eq('id', user.id).maybeSingle().then(({ data }) => {
        const pr = data as { main_goal?: string | null; goal?: string | null } | null;
        if (pr) setProfileGoal(planGoalFromProfile(pr.main_goal ?? null, pr.goal ?? null));
      });
    });
  }, [supabase]);

  async function send(body: Record<string, string>) {
    setStep('lendo');
    try {
      const r = await fetch('/api/extract-workout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok || !d?.plan) { toast.error(d?.error ?? 'Não consegui ler a ficha.'); setStep('escolher'); return; }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const parsed: Day[] = (d.plan.days ?? []).map((day: any, i: number) => ({
        name: String(day.name ?? `Treino ${String.fromCharCode(65 + i)}`),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        rows: (day.exercises ?? []).map((ex: any) => ({ name: String(ex.name ?? ''), exerciseId: ex.exerciseId ?? null, sets: Number(ex.sets) || 3, repsMin: Number(ex.repsMin) || 8, repsMax: Number(ex.repsMax) || Number(ex.repsMin) || 12, restSeconds: Number(ex.restSeconds) || 90 })),
      })).filter((day: Day) => day.rows.length);
      if (!parsed.length) { toast.error('Nenhum exercício encontrado na ficha.'); setStep('escolher'); return; }
      setDays(parsed); setDiag(d.plan.diagnosis ?? null); setStep('revisao');
    } catch { toast.error('Sem conexão. Tente de novo.'); setStep('escolher'); }
  }

  async function onFile(file: File) {
    if (file.size > 8 * 1024 * 1024) { toast.error('Arquivo acima de 8 MB.'); return; }
    const b64 = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = rej; r.readAsDataURL(file); }).catch(() => '');
    if (!b64) { toast.error('Não consegui ler o arquivo.'); return; }
    send({ image: b64, mediaType: file.type || 'image/jpeg' });
  }

  const update = (di: number, ri: number, patch: Partial<Row>) => setDays((ds) => ds.map((d, i) => i !== di ? d : { ...d, rows: d.rows.map((r, j) => j === ri ? { ...r, ...patch } : r) }));
  const removeRow = (di: number, ri: number) => setDays((ds) => ds.map((d, i) => i !== di ? d : { ...d, rows: d.rows.filter((_, j) => j !== ri) }).filter((d) => d.rows.length));
  const pending = days.reduce((n, d) => n + d.rows.filter((r) => !r.exerciseId).length, 0);
  const badReps = days.reduce((n, d) => n + d.rows.filter((r) => r.repsMin < 1 || r.repsMax < r.repsMin || r.repsMax > 30 || r.sets < 1 || r.sets > 10 || r.restSeconds < 15 || r.restSeconds > 600).length, 0);

  async function save() {
    if (pending || badReps || saving) return;
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { toast.error('Sessão expirada'); return; }
      const { data: plan, error } = await supabase.from('workout_plans').insert({ user_id: user.id, name: planName.trim() || 'Ficha importada', description: 'Importada de ficha e revisada pelo atleta', days_per_week: days.length, goal: profileGoal, is_active: false }).select('id').single();
      if (error || !plan) { toast.error('Não foi possível salvar o plano'); return; }
      for (let i = 0; i < days.length; i++) {
        const { data: day, error: e2 } = await supabase.from('workout_days').insert({ plan_id: plan.id, name: days[i].name, order_index: i }).select('id').single();
        if (e2 || !day) { toast.error('Erro ao salvar um dos dias'); return; }
        const rows = days[i].rows.map((r, j) => ({ workout_day_id: day.id, exercise_id: r.exerciseId, sets: r.sets, reps_min: r.repsMin, reps_max: r.repsMax, rest_seconds: r.restSeconds || 90, order_index: j }));
        const { error: e3 } = await supabase.from('workout_exercises').insert(rows);
        if (e3) { toast.error('Erro ao salvar exercícios'); return; }
      }
      toast.success('Plano salvo (inativo). Ative quando quiser em Treinos.');
      router.push(`/app/treinos/${plan.id}`);
    } finally { setSaving(false); }
  }

  return (
    <div className="space-y-5 animate-in fade-in-0 duration-300">
      <div className="flex items-center gap-3">
        <Link href="/app/treinos" aria-label="Voltar para Treinos" className="p-2.5 rounded-lg text-zinc-400 hover:bg-zinc-800"><ArrowLeft className="h-4 w-4" /></Link>
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold italic tracking-tight text-zinc-100">Importar ficha de treino</h1>
          <p className="text-sm text-zinc-400">Foto, PDF ou texto. A IA lê; você revisa antes de salvar.</p>
        </div>
      </div>

      {step === 'escolher' && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 hover:border-zinc-600">
              <Camera className="h-6 w-6 text-edn-primary" aria-hidden="true" />
              <span><b className="block text-zinc-100">Câmera ou galeria</b><span className="text-sm text-zinc-400">Foto da ficha impressa ou print</span></span>
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 hover:border-zinc-600">
              <FileText className="h-6 w-6 text-edn-primary" aria-hidden="true" />
              <span><b className="block text-zinc-100">Arquivo</b><span className="text-sm text-zinc-400">PDF ou imagem até 8 MB</span></span>
              <input type="file" accept="application/pdf,image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
            </label>
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 space-y-2">
            <label htmlFor="ficha-txt" className="flex items-center gap-2 text-sm font-semibold text-zinc-200"><Type className="h-4 w-4 text-edn-primary" aria-hidden="true" />Ou cole o texto da ficha</label>
            <textarea id="ficha-txt" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Treino A: Supino reto 4x8-10; Crucifixo 3x12…\nTreino B: Puxada aberta 4x10…'} className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-sm text-zinc-100" />
            <Button variant="outline" disabled={!text.trim()} onClick={() => send({ text })}>Ler texto</Button>
          </div>
        </>
      )}

      {step === 'lendo' && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6 flex items-center gap-3" role="status">
          <Loader2 className="h-5 w-5 animate-spin text-edn-primary" aria-hidden="true" />
          <div><b className="text-zinc-100">Lendo a ficha…</b><p className="text-sm text-zinc-400">Identificando dias, exercícios, séries e repetições.</p></div>
        </div>
      )}

      {step === 'revisao' && (
        <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)] gap-4 items-start">
          <div className="space-y-4 min-w-0">
            {days.map((d, di) => (
              <div key={di} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                <input aria-label={`Nome do dia ${di + 1}`} value={d.name} onChange={(e) => setDays((ds) => ds.map((x, i) => i === di ? { ...x, name: e.target.value } : x))} className="mb-3 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-bold text-zinc-100" />
                <div className="space-y-2">
                  {d.rows.map((r, ri) => {
                    const invalid = r.repsMin < 1 || r.repsMax < r.repsMin || r.repsMax > 30 || r.sets < 1 || r.sets > 10 || r.restSeconds < 15 || r.restSeconds > 600;
                    return (
                      <div key={ri} className={`rounded-xl border p-3 ${!r.exerciseId ? 'border-edn-warning/50 bg-edn-warning/5' : 'border-zinc-800 bg-zinc-950/40'}`}>
                        <div className="flex items-start gap-2">
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-[11px] text-zinc-500">Na ficha: “{r.name}”</p>
                            <select aria-label={`Exercício do catálogo para ${r.name}`} value={r.exerciseId ?? ''} onChange={(e) => update(di, ri, { exerciseId: e.target.value || null })} className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-2 text-sm text-zinc-100">
                              <option value="">Escolher exercício…</option>
                              {lib.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                            </select>
                            {!r.exerciseId && <p className="flex items-center gap-1 text-[11px] text-edn-warning"><AlertTriangle className="h-3 w-3" aria-hidden="true" />Não reconhecido no catálogo — escolha o exercício.</p>}
                          </div>
                          <button type="button" onClick={() => removeRow(di, ri)} aria-label={`Remover ${r.name}`} className="p-2 text-zinc-500 hover:text-edn-danger"><Trash2 className="h-4 w-4" /></button>
                        </div>
                        <div className={`mt-2 grid gap-2 ${wave3 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
                          {([['sets', 'Séries'], ['repsMin', 'Reps mín.'], ['repsMax', 'Reps máx.'], ...(wave3 ? [['restSeconds', 'Descanso (s)']] : [])] as ['sets' | 'repsMin' | 'repsMax' | 'restSeconds', string][]).map(([k, l]) => (
                            <label key={k} className="text-[11px] text-zinc-400">{l}
                              <input inputMode="numeric" value={r[k]} onChange={(e) => update(di, ri, { [k]: Number(e.target.value.replace(/\D/g, '')) || 0 })} className={`mt-1 w-full rounded-lg border bg-zinc-900 px-2 py-1.5 text-sm text-zinc-100 ${invalid ? 'border-edn-danger' : 'border-zinc-700'}`} />
                            </label>
                          ))}
                        </div>
                        {invalid && <p className="mt-1 text-[11px] text-edn-danger-soft">Confira séries (1–10), repetições (1–30, mín. ≤ máx.) e descanso (15–600 s). “Até a falha” precisa de uma faixa.</p>}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <div className="space-y-4 min-w-0 lg:sticky lg:top-4">
            {diag && ((diag.positives?.length ?? 0) + (diag.problems?.length ?? 0) > 0) && (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-sm space-y-2">
                <h2 className="font-bold text-zinc-100">Leitura da ficha</h2>
                {(diag.positives ?? []).map((p, i) => <p key={`p${i}`} className="text-zinc-300"><span aria-hidden="true">✓</span> {p}</p>)}
                {(diag.problems ?? []).map((p, i) => <p key={`q${i}`} className="text-edn-warning"><span aria-hidden="true">⚠</span> {p}</p>)}
                <p className="text-[11px] text-zinc-500">Interpretação automática. As sugestões não são aplicadas sozinhas.</p>
              </div>
            )}
            <div className="rounded-2xl border border-edn-primary/30 bg-zinc-900 p-4 space-y-3">
              <label className="block text-sm font-semibold text-zinc-200" htmlFor="plan-name">Nome do plano</label>
              <input id="plan-name" value={planName} onChange={(e) => setPlanName(e.target.value)} className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100" />
              <p className="text-xs text-zinc-400">{days.length} dias · {days.reduce((n, d) => n + d.rows.length, 0)} exercícios{pending ? ` · ${pending} para escolher` : ''}</p>
              {wave3 && <p className="text-xs text-zinc-500">Objetivo do plano herdado do seu perfil. <Link href="/app/perfil" className="underline">Ajustar</Link></p>}
              <Button className="w-full min-h-[48px] gap-2" disabled={!!pending || !!badReps || saving} onClick={save}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}Salvar como plano (inativo)
              </Button>
              <Button variant="ghost" className="w-full" onClick={() => { setStep('escolher'); setDays([]); }}>Descartar e começar de novo</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
