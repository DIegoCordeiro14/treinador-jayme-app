"use client";

/**
 * Folha "Trocar exercício" (UX Evolution · Onda 3 · §4.3, T-02).
 * Sugestões do mesmo músculo + busca na biblioteca. A troca passa pela MESMA ação do Coach
 * (`substitute_exercise` via /api/coach-actions/apply → workout-actions.ts), com validação de
 * posse e de segurança (condições físicas) feitas lá. Nenhuma lógica nova de prescrição.
 */
import * as React from "react";
import { Search, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MUSCLE_GROUP_LABELS } from "@/types";
import type { Exercise, WorkoutExerciseWithExercise } from "@/types";
import { ExerciseDemo } from "@/components/exercise-motion/exercise-demo";
import { ExerciseDemoSheet } from "@/components/exercise-motion/exercise-demo-sheet";
import { useExerciseMediaMap } from "@/components/exercise-motion/use-exercise-media";

export interface SwapExerciseSheetProps {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  current: WorkoutExerciseWithExercise | null;
  dayId: string | null;
  library: Exercise[];
  /** ids já presentes no dia (não sugerir duplicata). */
  excludeIds?: string[];
  onSwapped: () => void;
}

export function SwapExerciseSheet({ open, onOpenChange, current, dayId, library, excludeIds = [], onSwapped }: SwapExerciseSheetProps) {
  const [q, setQ] = React.useState("");
  const [picked, setPicked] = React.useState<string | null>(null);
  const [keep, setKeep] = React.useState(true);
  const [showAll, setShowAll] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  // Fase 24 · thumb por candidato; toque abre a demonstração em folha.
  const [demo, setDemo] = React.useState<Exercise | null>(null);

  React.useEffect(() => { if (open) { setQ(""); setPicked(null); setKeep(true); setShowAll(false); } }, [open, current?.id]);

  const muscle = current?.exercise?.muscle_group;
  const exclude = new Set([...excludeIds, current?.exercise_id ?? ""]);
  const term = q.trim().toLowerCase();
  const sameMuscle = library.filter((e) => e.muscle_group === muscle && !exclude.has(e.id));
  const list = term
    ? library.filter((e) => !exclude.has(e.id) && (e.name.toLowerCase().includes(term) || (MUSCLE_GROUP_LABELS[e.muscle_group] ?? "").toLowerCase().includes(term))).slice(0, 60)
    : showAll ? library.filter((e) => !exclude.has(e.id)) : sameMuscle.slice(0, 12);
  const motionMedia = useExerciseMediaMap(list.map((e) => e.id));

  async function swap() {
    if (!current || !dayId || !picked || busy) return;
    setBusy(true);
    try {
      const action: Record<string, unknown> = { type: "substitute_exercise", dayId, exerciseId: current.exercise_id, newExerciseId: picked };
      if (!keep) { action.sets = 3; action.repsMin = 8; action.repsMax = 12; action.restSeconds = 90; }
      const r = await fetch("/api/coach-actions/apply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) {
        const msg: string = typeof d?.message === "string" ? d.message.replace(/\*\*/g, "") : "";
        toast.error(msg && !/falhou:|error|column|relation/i.test(msg) ? msg : "Não foi possível trocar o exercício. Tente de novo.");
        return;
      }
      const newName = library.find((e) => e.id === picked)?.name ?? "novo exercício";
      toast.success(`${current.exercise?.name ?? "Exercício"} trocado por ${newName}`);
      onOpenChange(false);
      onSwapped();
    } catch {
      toast.error("Sem conexão. Tente de novo.");
    } finally { setBusy(false); }
  }

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={current ? `Trocar "${current.exercise?.name ?? "exercício"}"` : "Trocar exercício"}
      description={muscle ? `Sugestões para ${MUSCLE_GROUP_LABELS[muscle] ?? muscle}; ou busque na biblioteca.` : undefined}
      size="md"
      hideClose
      footer={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy} className="min-h-[44px]">Cancelar</Button>
          <Button type="button" onClick={swap} disabled={!picked} loading={busy} className="min-h-[44px]">Trocar</Button>
        </>
      }
    >
      <div className="space-y-3">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar na biblioteca"
            aria-label="Buscar exercício na biblioteca"
            className="h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
          />
        </label>

        {!term && <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{showAll ? `Todos os ${library.length}` : "Sugestões para o mesmo músculo"}</p>}

        <ul role="radiogroup" aria-label="Exercício novo" className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
          {list.length === 0 && <li className="px-3 py-4 text-center text-sm text-zinc-500">Nenhum exercício encontrado.</li>}
          {list.map((e) => {
            const on = picked === e.id;
            return (
              <li key={e.id}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setPicked(e.id)}
                  className={cn("flex min-h-[48px] w-full items-center gap-3 px-3 text-left text-sm transition-colors", on ? "bg-edn-primary/15 text-zinc-100" : "text-zinc-300 hover:bg-zinc-800")}
                >
                  <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border", on ? "border-edn-primary bg-edn-primary text-edn-on-primary" : "border-zinc-600")} aria-hidden>
                    {on && <Check className="h-3.5 w-3.5" />}
                  </span>
                  <ExerciseDemo exercise={e} media={motionMedia.map.get(e.id) ?? []} variant="thumb" onOpen={() => setDemo(e)} />
                  <span className="min-w-0 flex-1 truncate">{e.name}</span>
                  <span className="shrink-0 text-xs text-zinc-500">{MUSCLE_GROUP_LABELS[e.muscle_group] ?? e.muscle_group}</span>
                </button>
              </li>
            );
          })}
        </ul>

        {!term && !showAll && sameMuscle.length > 12 && (
          <button type="button" onClick={() => setShowAll(true)} className="min-h-[44px] w-full text-sm text-edn-primary hover:underline">Ver todos os {library.length}</button>
        )}

        <label className="flex min-h-[44px] items-center gap-3 text-sm text-zinc-200">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} className="h-5 w-5 accent-edn-primary" />
          Manter séries, reps e descanso
        </label>
        {!keep && <p className="text-xs text-zinc-500">O exercício novo entra com 3 séries · 8–12 reps · 90 s.</p>}
        {busy && <p className="flex items-center gap-2 text-xs text-zinc-500"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />Trocando…</p>}
      </div>
      <ExerciseDemoSheet open={!!demo} onOpenChange={(o) => { if (!o) setDemo(null); }} exercise={demo} media={demo ? motionMedia.map.get(demo.id) ?? [] : undefined} />
    </BottomSheet>
  );
}
