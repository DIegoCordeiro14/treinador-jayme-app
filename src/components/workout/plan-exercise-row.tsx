"use client";

/**
 * Linha de exercício do plano com edição inline (UX Evolution · Onda 3 · §4.1/§4.2, T-01/T-03/T-04).
 * Toque na linha expande o editor (séries −/+, reps mín–máx, descanso −/+ 15 s, RIR alvo com ⓘ,
 * observação). "Pronto" salva; recolher também salva. O menu ⋯ tem Trocar · Duplicar · Mover · Remover.
 */
import * as React from "react";
import { GripVertical, Minus, Plus, ArrowUp, ArrowDown, Copy, Repeat, Trash2, Check, Info, Loader2, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { MUSCLE_GROUP_LABELS, MUSCLE_GROUP_COLORS } from "@/types";
import type { WorkoutExerciseWithExercise, ExerciseMotionMedia } from "@/types";
import { ExerciseDemo } from "@/components/exercise-motion/exercise-demo";
import { ExercisePreferenceToggle } from "@/components/workout/exercise-preference-toggle";
import { PlanActionsMenu } from "@/components/workout/plan-actions-menu";
import { PLAN_LIMITS, describePrescription, validateExerciseFields, type ExerciseFields } from "@/components/workout/plan-mutations";

export interface PlanExerciseRowProps {
  we: WorkoutExerciseWithExercise;
  index: number;
  total: number;
  /** RIR alvo atual (das linhas de workout_exercise_sets). null = sem estrutura personalizada. */
  plannedRir: number | null;
  expanded: boolean;
  /** Fase 24: mídias aprovadas (thumb fechado; mini só expandido — arrastar não disputa com o player). */
  motionMedia?: ExerciseMotionMedia[];
  onToggle: () => void;
  onSave: (patch: Partial<ExerciseFields>) => Promise<string | null>;
  onSaveRir: (rir: number) => Promise<string | null>;
  onSwap: () => void;
  onDuplicate: () => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  /** Arrastar para reordenar (pointer events, sem lib). O menu ⋯ › Mover continua como alternativa acessível. */
  dragHandleProps?: React.ButtonHTMLAttributes<HTMLButtonElement>;
  dragging?: boolean;
  dropBefore?: boolean;
  dropAfter?: boolean;
  /** Últimas séries principais (opcional, nível 2). */
  history?: { weight_kg: number; reps: number }[];
}

export function PlanExerciseRow({ we, index, total, plannedRir, expanded, onToggle, onSave, onSaveRir, onSwap, onDuplicate, onMove, onRemove, history, dragHandleProps, dragging, dropBefore, dropAfter, motionMedia }: PlanExerciseRowProps) {
  const [form, setForm] = React.useState<ExerciseFields>({ sets: we.sets, reps_min: we.reps_min, reps_max: we.reps_max, rest_seconds: we.rest_seconds, notes: we.notes ?? "" });
  const [rir, setRir] = React.useState<string>(plannedRir == null ? "" : String(plannedRir));
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [showRirHelp, setShowRirHelp] = React.useState(false);

  // Sincroniza quando o plano recarrega.
  React.useEffect(() => {
    setForm({ sets: we.sets, reps_min: we.reps_min, reps_max: we.reps_max, rest_seconds: we.rest_seconds, notes: we.notes ?? "" });
  }, [we.sets, we.reps_min, we.reps_max, we.rest_seconds, we.notes]);
  React.useEffect(() => { setRir(plannedRir == null ? "" : String(plannedRir)); }, [plannedRir]);

  const dirty = form.sets !== we.sets || form.reps_min !== we.reps_min || form.reps_max !== we.reps_max || form.rest_seconds !== we.rest_seconds || (form.notes ?? "") !== (we.notes ?? "");
  const rirDirty = plannedRir != null && rir !== "" && Number(rir) !== plannedRir;
  const liveError = validateExerciseFields(form);

  async function commit(): Promise<boolean> {
    if (!dirty && !rirDirty) return true;
    if (liveError) { setError(liveError); return false; }
    setSaving(true); setError(null);
    let err: string | null = null;
    if (dirty) {
      const patch: Partial<ExerciseFields> = {};
      if (form.sets !== we.sets) patch.sets = form.sets;
      if (form.reps_min !== we.reps_min) patch.reps_min = form.reps_min;
      if (form.reps_max !== we.reps_max) patch.reps_max = form.reps_max;
      if (form.rest_seconds !== we.rest_seconds) patch.rest_seconds = form.rest_seconds;
      if ((form.notes ?? "") !== (we.notes ?? "")) patch.notes = form.notes;
      err = await onSave(patch);
    }
    if (!err && rirDirty) err = await onSaveRir(Number(rir));
    setSaving(false);
    if (err) { setError(err); return false; }
    setSaved(true); window.setTimeout(() => setSaved(false), 2000);
    return true;
  }

  async function handleDone() { if (await commit()) onToggle(); }
  async function handleCollapse() { if (expanded) { await commit(); } onToggle(); }

  const step = (key: "sets" | "rest_seconds", delta: number) => setForm((f) => {
    if (key === "sets") return { ...f, sets: Math.min(PLAN_LIMITS.sets.max, Math.max(PLAN_LIMITS.sets.min, f.sets + delta)) };
    return { ...f, rest_seconds: Math.min(PLAN_LIMITS.rest.max, Math.max(PLAN_LIMITS.rest.min, f.rest_seconds + delta)) };
  });
  const num = (v: string) => { const n = parseInt(v.replace(/\D/g, ""), 10); return Number.isFinite(n) ? n : 0; };

  const name = we.exercise?.name ?? "Exercício";
  const muscle = we.exercise?.muscle_group;
  const panelId = `ex-edit-${we.id}`;

  return (
    <li
      data-we-id={we.id}
      className={cn("relative rounded-xl border bg-zinc-900 transition-colors", expanded ? "border-edn-primary/40" : "border-zinc-800 hover:border-zinc-700", dragging && "opacity-60 ring-2 ring-edn-primary/60")}
      aria-grabbed={dragHandleProps ? !!dragging : undefined}
    >
      {dropBefore && <div className="absolute -top-1.5 left-2 right-2 h-1 rounded-full bg-edn-primary" aria-hidden />}
      {dropAfter && <div className="absolute -bottom-1.5 left-2 right-2 h-1 rounded-full bg-edn-primary" aria-hidden />}
      <div className="flex items-center gap-1 pr-1">
        {dragHandleProps ? (
          <button
            type="button"
            aria-label={`Arrastar ${name} para reordenar (ou use ⋯ › Mover)`}
            title="Arraste para reordenar · ou ⋯ › Mover"
            className="flex h-11 w-9 shrink-0 touch-none select-none items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-200 cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
            {...dragHandleProps}
          >
            <GripVertical className="h-4 w-4" aria-hidden />
          </button>
        ) : (
          <span className="flex h-11 w-8 shrink-0 items-center justify-center text-zinc-600" aria-hidden title="Use ⋯ › Mover para reordenar">
            <GripVertical className="h-4 w-4" />
          </span>
        )}
        <button
          type="button"
          onClick={handleCollapse}
          aria-expanded={expanded}
          aria-controls={panelId}
          className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary rounded-lg"
        >
          <span className="w-5 shrink-0 text-center text-xs font-bold text-zinc-500">{index + 1}</span>
          {!expanded && motionMedia && motionMedia.length > 0 && (
            <ExerciseDemo exercise={we.exercise} media={motionMedia} variant="thumb" className="hidden min-[400px]:block" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-zinc-100">{name}</span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
              <span>{describePrescription(form)}</span>
              {plannedRir != null && <span className="text-zinc-500">· {plannedRir} sobrando</span>}
              {muscle && (
                <span className={cn("inline-flex items-center rounded border px-1.5 py-0 text-xs font-semibold", MUSCLE_GROUP_COLORS[muscle])}>
                  {MUSCLE_GROUP_LABELS[muscle] ?? muscle}
                </span>
              )}
            </span>
          </span>
        </button>
        <ExercisePreferenceToggle exerciseId={we.exercise_id} exerciseName={name} />
        <PlanActionsMenu
          label={`Ações de ${name}`}
          items={[
            { label: "Trocar exercício", icon: Repeat, onSelect: onSwap },
            { label: "Duplicar", icon: Copy, onSelect: onDuplicate },
            { label: "Mover para cima", icon: ArrowUp, onSelect: () => onMove(-1), disabled: index === 0 },
            { label: "Mover para baixo", icon: ArrowDown, onSelect: () => onMove(1), disabled: index >= total - 1 },
            { label: "Remover exercício", icon: Trash2, onSelect: onRemove, destructive: true, separator: true },
          ]}
        />
      </div>

      {expanded && (
        <div id={panelId} className="border-t border-zinc-800 px-4 pb-4 pt-3 space-y-3">
          {motionMedia && motionMedia.length > 0 && (
            <ExerciseDemo exercise={we.exercise} media={motionMedia} variant="mini" />
          )}
          <Stepper label="Séries" value={form.sets} onDec={() => step("sets", -1)} onInc={() => step("sets", 1)} min={PLAN_LIMITS.sets.min} max={PLAN_LIMITS.sets.max} unit="" />

          <div className="flex items-center gap-3">
            <span className="w-24 shrink-0 text-sm text-zinc-300">Reps</span>
            <label className="sr-only" htmlFor={`${panelId}-min`}>Repetições mínimas</label>
            <input id={`${panelId}-min`} inputMode="numeric" value={form.reps_min} onChange={(e) => setForm((f) => ({ ...f, reps_min: num(e.target.value) }))}
              className={cn("h-11 w-16 rounded-lg border bg-zinc-950 text-center text-base font-semibold text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary", liveError && form.reps_min > form.reps_max ? "border-edn-danger" : "border-zinc-700")} />
            <span className="text-sm text-zinc-500">a</span>
            <label className="sr-only" htmlFor={`${panelId}-max`}>Repetições máximas</label>
            <input id={`${panelId}-max`} inputMode="numeric" value={form.reps_max} onChange={(e) => setForm((f) => ({ ...f, reps_max: num(e.target.value) }))}
              className={cn("h-11 w-16 rounded-lg border bg-zinc-950 text-center text-base font-semibold text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary", liveError && form.reps_min > form.reps_max ? "border-edn-danger" : "border-zinc-700")} />
          </div>

          <Stepper label="Descanso" value={form.rest_seconds} onDec={() => step("rest_seconds", -PLAN_LIMITS.rest.step)} onInc={() => step("rest_seconds", PLAN_LIMITS.rest.step)} min={PLAN_LIMITS.rest.min} max={PLAN_LIMITS.rest.max} unit=" s" />

          {plannedRir != null ? (
            <div className="flex items-center gap-3">
              <span className="w-24 shrink-0 text-sm leading-tight text-zinc-300">Quantas ainda conseguiria</span>
              <label className="sr-only" htmlFor={`${panelId}-rir`}>Repetições que ainda conseguiria fazer (RIR alvo)</label>
              <input id={`${panelId}-rir`} inputMode="numeric" value={rir} onChange={(e) => setRir(e.target.value.replace(/\D/g, "").slice(0, 1))}
                className="h-11 w-16 rounded-lg border border-zinc-700 bg-zinc-950 text-center text-base font-semibold text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary" />
              <button type="button" onClick={() => setShowRirHelp((v) => !v)} aria-expanded={showRirHelp} aria-label="O que é isso?" className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100">
                <Info className="h-4 w-4" aria-hidden />
              </button>
            </div>
          ) : null}
          {showRirHelp && (
            <p className="rounded-lg bg-zinc-800/70 px-3 py-2 text-xs text-zinc-300">
              Repetições em reserva (RIR): quantas repetições você ainda conseguiria fazer ao terminar a série, mas não faz. 2 = parar com duas sobrando.
            </p>
          )}

          <label className="block text-sm text-zinc-300">
            Observação
            <input value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Ex.: pegada média, banco a 30°"
              className="mt-1 h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary" />
          </label>

          {(error || liveError) && <p role="alert" className="text-xs text-edn-danger-soft">{error ?? liveError}</p>}

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-zinc-500" aria-live="polite">
              {saved ? <span className="inline-flex items-center gap-1 text-edn-success"><Check className="h-3.5 w-3.5" aria-hidden />Salvo · nova versão do plano criada</span> : dirty || rirDirty ? "Alterações não salvas" : ""}
            </span>
            <button type="button" onClick={handleDone} disabled={saving || !!liveError}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-edn-primary px-5 text-sm font-bold text-edn-on-primary hover:bg-edn-primary-strong disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />} Pronto
            </button>
          </div>

          {history && history.length > 0 && (
            <div className="border-t border-zinc-800 pt-2">
              <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-500"><TrendingUp className="h-3 w-3 text-edn-success" aria-hidden />Série principal · últimas sessões</p>
              <div className="flex flex-wrap gap-1.5">
                {[...history].reverse().map((h, i) => (
                  <span key={i} className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-xs text-zinc-300">{h.weight_kg} kg × {h.reps}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function Stepper({ label, value, onDec, onInc, min, max, unit }: { label: string; value: number; onDec: () => void; onInc: () => void; min: number; max: number; unit: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-24 shrink-0 text-sm text-zinc-300">{label}</span>
      <div className="inline-flex items-center rounded-full border border-zinc-700 bg-zinc-950">
        <button type="button" onClick={onDec} disabled={value <= min} aria-label={`Diminuir ${label.toLowerCase()}`} className="flex h-11 w-11 items-center justify-center rounded-l-full text-zinc-300 hover:bg-zinc-800 disabled:opacity-30"><Minus className="h-4 w-4" aria-hidden /></button>
        <span className="min-w-[3.5rem] text-center text-base font-semibold tabular-nums text-zinc-100" aria-live="polite">{value}{unit}</span>
        <button type="button" onClick={onInc} disabled={value >= max} aria-label={`Aumentar ${label.toLowerCase()}`} className="flex h-11 w-11 items-center justify-center rounded-r-full text-zinc-300 hover:bg-zinc-800 disabled:opacity-30"><Plus className="h-4 w-4" aria-hidden /></button>
      </div>
    </div>
  );
}
