'use client';

/**
 * Folha "Trocar exercício" na execução (UX Evolution · Onda 3 · T-10, wireframe 12 §4.3).
 * Sugere exercícios do mesmo grupo muscular. Duas saídas:
 *  - "Só hoje": a sessão registra o exercício feito (`session_sets.substitute_exercise_id`), o plano não muda.
 *  - "Também no plano": passa pela MESMA ação `substitute_exercise` que o Coach usa (workout-actions.ts).
 */
import { useEffect, useState } from 'react';
import { Search, Repeat, CalendarCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { EmptyState, LoadingSkeleton } from '@/components/ui/states';
import { muscleLabel } from '@/lib/ui/muscle-labels';
import { cn } from '@/lib/utils';
import { ExerciseDemo } from '@/components/exercise-motion/exercise-demo';
import { ExerciseDemoSheet } from '@/components/exercise-motion/exercise-demo-sheet';
import { useExerciseMediaMap } from '@/components/exercise-motion/use-exercise-media';

export interface SwapCandidate { id: string; name: string; muscle_group: string; equipment?: string | null; is_isometric?: boolean | null }

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  currentExerciseId: string;
  currentName: string;
  muscleGroup: string;
  /** Troca válida só nesta sessão. */
  onPickToday: (ex: SwapCandidate) => void | Promise<void>;
  /** Troca gravada no plano (mesma ação do Coach). Ausente = opção não aparece. */
  onPickPlan?: (ex: SwapCandidate) => void | Promise<void>;
}

export function ExecSwapSheet({ open, onOpenChange, currentExerciseId, currentName, muscleGroup, onPickToday, onPickPlan }: Props) {
  const supabase = createClient();
  const [list, setList] = useState<SwapCandidate[] | null>(null);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<SwapCandidate | null>(null);
  const [busy, setBusy] = useState(false);
  // Fase 24 · thumb por candidato (linha compacta); toque abre a demonstração em folha.
  const motionMedia = useExerciseMediaMap((list ?? []).map(e => e.id));
  const [demo, setDemo] = useState<SwapCandidate | null>(null);

  useEffect(() => {
    if (!open) { setPicked(null); setQ(''); return; }
    let alive = true;
    (async () => {
      setList(null);
      const { data } = await supabase
        .from('exercises')
        .select('id, name, muscle_group, equipment, is_isometric')
        .eq('muscle_group', muscleGroup)
        .neq('id', currentExerciseId)
        .order('name')
        .limit(40);
      if (alive) setList((data ?? []) as SwapCandidate[]);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, muscleGroup, currentExerciseId]);

  const shown = (list ?? []).filter(e => !q.trim() || e.name.toLowerCase().includes(q.trim().toLowerCase()));

  async function run(fn: (ex: SwapCandidate) => void | Promise<void>) {
    if (!picked) return;
    try { setBusy(true); await fn(picked); onOpenChange(false); } finally { setBusy(false); }
  }

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Trocar exercício"
      description={`No lugar de ${currentName} · ${muscleLabel(muscleGroup)}`}
      size="md"
      footer={picked ? (
        <>
          {onPickPlan && (
            <button type="button" disabled={busy} onClick={() => run(onPickPlan)}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-zinc-700 px-4 text-sm font-semibold text-zinc-100 hover:bg-zinc-800 disabled:opacity-50">
              <CalendarCheck className="h-4 w-4" aria-hidden /> Também no plano
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => run(onPickToday)}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-edn-primary px-5 text-sm font-bold text-edn-on-primary hover:bg-edn-primary-strong disabled:opacity-50">
            <Repeat className="h-4 w-4" aria-hidden /> Só hoje
          </button>
        </>
      ) : undefined}
    >
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar pelo nome" aria-label="Buscar exercício"
          className="h-11 w-full rounded-xl border border-zinc-700 bg-zinc-800 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-edn-primary" />
      </label>
      <p className="mt-2 text-xs text-zinc-400">Sugestões do mesmo grupo muscular. A máquina está ocupada? Escolha outro e siga o treino.</p>
      <div className="mt-3 pb-2">
        {list === null ? (
          <LoadingSkeleton preset="list" rows={4} />
        ) : shown.length === 0 ? (
          <EmptyState size="sm" title="Nenhum exercício encontrado" description="Tente outro nome ou peça ao Coach uma alternativa." />
        ) : (
          <ul role="listbox" aria-label="Exercícios alternativos" className="space-y-1">
            {shown.map(e => {
              const sel = picked?.id === e.id;
              return (
                <li key={e.id}>
                  <button type="button" role="option" aria-selected={sel} onClick={() => setPicked(e)}
                    className={cn('flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-3 text-left min-h-[52px]', sel ? 'border-edn-primary bg-edn-primary/10' : 'border-zinc-800 bg-zinc-900 hover:bg-zinc-800')}>
                    <ExerciseDemo exercise={e} media={motionMedia.map.get(e.id) ?? []} variant="thumb" onOpen={() => setDemo(e)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-zinc-100">{e.name}</span>
                      <span className="block text-xs text-zinc-400">{muscleLabel(e.muscle_group)}{e.equipment ? ` · ${e.equipment}` : ''}{e.is_isometric ? ' · isométrico' : ''}</span>
                    </span>
                    {sel && <span className="text-xs font-bold text-edn-primary">Escolhido</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <ExerciseDemoSheet open={!!demo} onOpenChange={(o) => { if (!o) setDemo(null); }} exercise={demo} media={demo ? motionMedia.map.get(demo.id) ?? [] : undefined} />
    </BottomSheet>
  );
}
