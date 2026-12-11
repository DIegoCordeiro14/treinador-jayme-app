"use client";

/**
 * Tela do treino — Nível 1 (UX Evolution · Onda 3 · §4.1, §4.7, §4.8).
 * Cabeçalho com ⋯ (Renomear · Duplicar · Arquivar · Excluir plano), abas de dia com ⋯ e "+",
 * CTA único "Iniciar", linhas com edição inline, "+ Adicionar exercício", nível 2 recolhido.
 * Desktop ≥ lg: lista + painel. Renderizado por `treinos/[id]/page.tsx` quando `uxWave(3)`.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Play, Plus, Sparkles, Pencil, Copy, Archive, ArchiveRestore, Trash2, ChevronDown, ChevronUp, BarChart2, Upload, FilePlus2, Bot } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { GOAL_LABELS } from "@/types";
import type { Exercise, WorkoutDay, WorkoutExerciseWithExercise, WorkoutPlan } from "@/types";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { useConfirm, toastWithUndo } from "@/components/ui/confirm-dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { AutoProgressionBanner } from "@/components/workout/auto-progression-banner";
import { PlanActionsMenu } from "@/components/workout/plan-actions-menu";
import { PlanExerciseRow } from "@/components/workout/plan-exercise-row";
import { useExerciseMediaMap } from "@/components/exercise-motion/use-exercise-media";
import { SwapExerciseSheet } from "@/components/workout/swap-exercise-sheet";
import { PlanNameSheet } from "@/components/workout/plan-name-sheet";
import {
  updatePlanExercise, updatePlannedRir, moveExercise, reorderExercises, duplicateExercise, reinsertExercise, duplicateDay, duplicatePlan,
  renamePlan, renameDay, addDay, deleteDay, archivePlan, restorePlan, activatePlan, lastSessionOfPlan, isArchived,
  type ExerciseFields,
} from "@/components/workout/plan-mutations";

type ProgressionEntry = { weight_kg: number; reps: number; recorded_at: string };

export interface PlanEditorProps {
  plan: WorkoutPlan;
  planId: string;
  library: Exercise[];
  reload: () => Promise<void> | void;
  onGenerate: () => void;
  isGenerating: boolean;
  onAddExercise: (dayId: string) => void;
  exerciseHistory: Record<string, ProgressionEntry[]>;
  showEvolution: boolean;
  loadingHistory: boolean;
  onToggleEvolution: () => void;
}

export function PlanEditor({ plan, planId, library, reload, onGenerate, isGenerating, onAddExercise, exerciseHistory, showEvolution, loadingHistory, onToggleEvolution }: PlanEditorProps) {
  const supabase = React.useMemo(() => createClient(), []);
  const router = useRouter();
  const confirm = useConfirm();
  const [userId, setUserId] = React.useState<string | null>(null);
  const [lastSession, setLastSession] = React.useState<string | null>(null);
  const [rirByWe, setRirByWe] = React.useState<Record<string, number>>({});
  const [expanded, setExpanded] = React.useState<string | null>(null);
  // Fase 24 · uma consulta de mídia aprovada para todos os exercícios do plano (flag desligada = sem rede).
  const motionIds = React.useMemo(() => (plan.workout_days ?? []).flatMap((d) => (d.workout_exercises ?? []).map((we) => we.exercise_id)), [plan.workout_days]);
  const motionMedia = useExerciseMediaMap(motionIds);
  const [swap, setSwap] = React.useState<{ we: WorkoutExerciseWithExercise; dayId: string } | null>(null);
  const [nameSheet, setNameSheet] = React.useState<null | { kind: "plan" } | { kind: "day"; day: WorkoutDay } | { kind: "newDay" }>(null);
  // Arrastar para reordenar (pointer events na alça ≡). `over` é a posição de inserção (0..n).
  const [drag, setDrag] = React.useState<{ dayId: string; from: number; over: number } | null>(null);
  const dragRef = React.useRef<{ dayId: string; from: number; over: number; list: HTMLElement } | null>(null);
  const [progOpen, setProgOpen] = React.useState(false);
  const [busyPlan, setBusyPlan] = React.useState(false);

  const sortedDays = React.useMemo(() => [...(plan.workout_days ?? [])].sort((a, b) => a.order_index - b.order_index), [plan.workout_days]);
  const [tab, setTab] = React.useState<string | undefined>(sortedDays[0]?.id);
  React.useEffect(() => { if (!sortedDays.some((d) => d.id === tab)) setTab(sortedDays[0]?.id); }, [sortedDays, tab]);

  React.useEffect(() => {
    let alive = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!alive || !user) return;
      setUserId(user.id);
      setLastSession(await lastSessionOfPlan(supabase, user.id, planId));
      // RIR alvo por exercício (nível 2 do editor): só leitura das linhas ativas.
      const weIds = sortedDays.flatMap((d) => (d.workout_exercises ?? []).map((w) => w.id));
      if (weIds.length) {
        const { data } = await supabase.from("workout_exercise_sets").select("workout_exercise_id, target_rir").eq("user_id", user.id).eq("is_active", true).in("workout_exercise_id", weIds);
        if (!alive) return;
        const acc: Record<string, number[]> = {};
        for (const r of (data ?? []) as { workout_exercise_id: string; target_rir: number | null }[]) {
          if (r.target_rir == null) continue;
          (acc[r.workout_exercise_id] ??= []).push(r.target_rir);
        }
        const out: Record<string, number> = {};
        for (const [k, arr] of Object.entries(acc)) {
          // valor mais frequente
          const freq = new Map<number, number>(); arr.forEach((v) => freq.set(v, (freq.get(v) ?? 0) + 1));
          out[k] = [...freq.entries()].sort((a, b) => b[1] - a[1])[0][0];
        }
        setRirByWe(out);
      } else setRirByWe({});
    })();
    return () => { alive = false; };
  }, [supabase, planId, sortedDays]);

  const archived = isArchived(plan);
  const hasAnyExercise = sortedDays.some((d) => (d.workout_exercises?.length ?? 0) > 0);

  // ── ações do plano ──────────────────────────────────────────────────────────
  async function doRenamePlan(name: string) { const { error } = await renamePlan(supabase, planId, name); if (!error) { toast.success("Plano renomeado"); await reload(); } return error; }
  async function doDuplicatePlan() {
    if (!userId || busyPlan) return; setBusyPlan(true);
    const { error, id } = await duplicatePlan(supabase, userId, plan);
    setBusyPlan(false);
    if (error) toast.error(error);
    if (id) { toast.success("Plano duplicado (inativo)"); router.push(`/app/treinos/${id}`); }
  }
  async function doArchive() {
    const wasActive = plan.is_active;
    const { error } = await archivePlan(supabase, planId, true);
    if (error) { toast.error(error); return; }
    await reload();
    toastWithUndo("Plano arquivado", {
      description: "Ele fica em “Arquivados”, em Treinos.",
      onUndo: async () => {
        await restorePlan(supabase, planId);
        if (wasActive && userId) await activatePlan(supabase, userId, planId);
        await reload();
      },
    });
  }
  async function doRestore() { const { error } = await restorePlan(supabase, planId); if (error) toast.error(error); else { toast.success("Plano restaurado"); await reload(); } }
  async function doDeletePlan() {
    const ok = await confirm({
      title: `Excluir "${plan.name}"?`,
      description: "O plano e seus dias somem. As sessões já feitas ficam no Histórico.",
      confirmLabel: "Excluir plano",
      destructive: true,
    });
    if (!ok) return;
    const { error } = await supabase.from("workout_plans").delete().eq("id", planId);
    if (error) { toast.error("Não foi possível excluir o plano. Tente de novo."); return; }
    toast.success("Plano excluído");
    router.push("/app/treinos");
  }

  // ── ações do dia ────────────────────────────────────────────────────────────
  async function doRenameDay(day: WorkoutDay, name: string) { const { error } = await renameDay(supabase, day.id, name); if (!error) { toast.success("Dia renomeado"); await reload(); } return error; }
  async function doAddDay(name: string) { const { error, id } = await addDay(supabase, planId, sortedDays, name); if (!error) { toast.success("Dia adicionado"); await reload(); if (id) setTab(id); } return error; }
  async function doDuplicateDay(day: WorkoutDay) { const { error } = await duplicateDay(supabase, day, sortedDays); if (error) toast.error(error); else { toast.success("Dia duplicado"); await reload(); } }
  async function doDeleteDay(day: WorkoutDay) {
    const n = day.workout_exercises?.length ?? 0;
    const ok = await confirm({
      title: `Excluir o dia "${day.name}"?`,
      description: `${n === 0 ? "Este dia está vazio." : `${n === 1 ? "O exercício sai" : `Os ${n} exercícios saem`} do plano.`} Seu histórico de sessões continua.`,
      confirmLabel: "Excluir dia",
      destructive: true,
    });
    if (!ok) return;
    const { error } = await deleteDay(supabase, day.id);
    if (error) toast.error(error); else { toast.success("Dia excluído"); await reload(); }
  }

  // ── ações do exercício ──────────────────────────────────────────────────────
  const saveExercise = (we: WorkoutExerciseWithExercise) => async (patch: Partial<ExerciseFields>) => {
    if (!userId) return "Sessão expirada. Entre de novo.";
    const { error } = await updatePlanExercise(supabase, userId, planId, we, patch);
    if (!error) await reload();
    return error;
  };
  const saveRir = (we: WorkoutExerciseWithExercise) => async (rir: number) => {
    if (!userId) return "Sessão expirada. Entre de novo.";
    const { error } = await updatePlannedRir(supabase, userId, planId, we.id, rir);
    if (!error) setRirByWe((m) => ({ ...m, [we.id]: rir }));
    return error;
  };
  async function doReorder(ordered: WorkoutExerciseWithExercise[], from: number, to: number) {
    const { error } = await reorderExercises(supabase, ordered, from, to);
    if (error) toast.error(error); else await reload();
  }
  function dragHandlers(ordered: WorkoutExerciseWithExercise[], dayId: string, idx: number): React.ButtonHTMLAttributes<HTMLButtonElement> {
    const insertionIndex = (list: HTMLElement, y: number) => {
      const items = Array.from(list.children) as HTMLElement[];
      for (let i = 0; i < items.length; i++) {
        const r = items[i].getBoundingClientRect();
        if (y < r.top + r.height / 2) return i;
      }
      return items.length;
    };
    const finish = (e: React.PointerEvent<HTMLButtonElement>) => {
      const d = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* já solto */ }
      if (!d) return;
      const to = d.over > d.from ? d.over - 1 : d.over;
      if (to !== d.from) void doReorder(ordered, d.from, to);
    };
    return {
      onPointerDown: (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        const list = e.currentTarget.closest("ul");
        if (!list) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = { dayId, from: idx, over: idx, list };
        setDrag({ dayId, from: idx, over: idx });
      },
      onPointerMove: (e) => {
        const d = dragRef.current;
        if (!d) return;
        e.preventDefault();
        const over = insertionIndex(d.list, e.clientY);
        if (over !== d.over) { d.over = over; setDrag({ dayId: d.dayId, from: d.from, over }); }
      },
      onPointerUp: finish,
      onPointerCancel: (e) => { dragRef.current = null; setDrag(null); try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* */ } },
      onKeyDown: (e) => {
        // Teclado: ↑/↓ movem um passo (mesma ação do menu ⋯ › Mover).
        if (e.key === "ArrowUp" && idx > 0) { e.preventDefault(); void doMove(ordered, ordered[idx], -1); }
        if (e.key === "ArrowDown" && idx < ordered.length - 1) { e.preventDefault(); void doMove(ordered, ordered[idx], 1); }
      },
    };
  }
  async function doMove(ordered: WorkoutExerciseWithExercise[], we: WorkoutExerciseWithExercise, dir: -1 | 1) {
    const { error } = await moveExercise(supabase, ordered, we.id, dir);
    if (error) toast.error(error); else await reload();
  }
  async function doDuplicate(ordered: WorkoutExerciseWithExercise[], we: WorkoutExerciseWithExercise) {
    const { error } = await duplicateExercise(supabase, ordered, we);
    if (error) toast.error(error); else { toast.success("Exercício duplicado"); await reload(); }
  }
  async function doRemove(we: WorkoutExerciseWithExercise) {
    const { error } = await supabase.from("workout_exercises").delete().eq("id", we.id);
    if (error) { toast.error("Não foi possível remover o exercício. Tente de novo."); return; }
    if (expanded === we.id) setExpanded(null);
    await reload();
    toastWithUndo(`${we.exercise?.name ?? "Exercício"} removido`, {
      onUndo: async () => {
        const r = await reinsertExercise(supabase, we);
        if (r.error) toast.error(r.error); else await reload();
      },
    });
  }

  const goalLabel = GOAL_LABELS[plan.goal as keyof typeof GOAL_LABELS] ?? plan.goal;
  const statusLine = [
    archived ? "Arquivado" : plan.is_active ? "● Ativo" : "Inativo",
    `${plan.days_per_week}×/sem`,
    goalLabel,
    lastSession ? `última: ${format(new Date(lastSession), "EEE dd/MM", { locale: ptBR })}` : null,
  ].filter(Boolean).join(" · ");

  const planMenu = [
    { label: "Renomear", icon: Pencil, onSelect: () => setNameSheet({ kind: "plan" }) },
    { label: "Duplicar", icon: Copy, onSelect: doDuplicatePlan, disabled: busyPlan },
    archived
      ? { label: "Restaurar", icon: ArchiveRestore, onSelect: doRestore }
      : { label: "Arquivar", icon: Archive, onSelect: doArchive },
    { label: "Excluir plano", icon: Trash2, onSelect: doDeletePlan, destructive: true, separator: true },
  ];

  const level2 = (
    <div className="space-y-3">
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900">
        <button type="button" onClick={() => setProgOpen((v) => !v)} aria-expanded={progOpen} className="flex min-h-[52px] w-full items-center justify-between px-4 text-left text-sm font-semibold text-zinc-100">
          <span className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-edn-primary" aria-hidden />Progressão sugerida</span>
          {progOpen ? <ChevronUp className="h-4 w-4 text-zinc-500" aria-hidden /> : <ChevronDown className="h-4 w-4 text-zinc-500" aria-hidden />}
        </button>
        {progOpen && <div className="px-4 pb-4"><AutoProgressionBanner planId={plan.id} /></div>}
      </section>
      {hasAnyExercise && (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900">
          <button type="button" onClick={onToggleEvolution} aria-expanded={showEvolution} disabled={loadingHistory} className="flex min-h-[52px] w-full items-center justify-between px-4 text-left text-sm font-semibold text-zinc-100 disabled:opacity-60">
            <span className="flex items-center gap-2"><BarChart2 className="h-4 w-4 text-edn-success" aria-hidden />Evolução deste treino</span>
            {showEvolution ? <ChevronUp className="h-4 w-4 text-zinc-500" aria-hidden /> : <ChevronDown className="h-4 w-4 text-zinc-500" aria-hidden />}
          </button>
          {showEvolution && (
            <div className="px-4 pb-4 text-sm text-zinc-400">
              {Object.keys(exerciseHistory).length === 0
                ? "Nenhuma sessão registrada ainda. Complete treinos para ver a série principal de cada exercício."
                : "A série principal das últimas sessões aparece ao abrir cada exercício."}
            </div>
          )}
        </section>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title={plan.name}
        subtitle={statusLine}
        back
        backHref="/app/treinos"
        actions={
          <div className="flex items-center gap-1">
            <Link
              href={`/app/ia?contexto=treino&ask=${encodeURIComponent(`Sobre o meu plano "${plan.name}": `)}`}
              aria-label="Perguntar ao Coach sobre este plano"
              title="Perguntar ao Coach"
              className="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
            >
              <Bot className="h-5 w-5" aria-hidden />
            </Link>
            <PlanActionsMenu label={`Ações do plano ${plan.name}`} items={planMenu} />
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)] lg:items-start">
        <div className="min-w-0 space-y-4">
          {sortedDays.length === 0 ? (
            <EmptyState
              title="Este plano ainda não tem dias"
              description="Adicione um dia para começar a montar o treino."
              actions={[{ label: "Adicionar dia", onClick: () => setNameSheet({ kind: "newDay" }) }]}
            />
          ) : (
            <Tabs value={tab} onValueChange={setTab}>
              <div className="flex items-center gap-2 overflow-x-auto pb-1 hide-scrollbar">
                <TabsList className="shrink-0 flex-nowrap">
                  {sortedDays.map((day) => (
                    <TabsTrigger key={day.id} value={day.id} className="min-h-[40px] shrink-0 text-sm">{day.name}</TabsTrigger>
                  ))}
                </TabsList>
                <button type="button" onClick={() => setNameSheet({ kind: "newDay" })} aria-label="Adicionar dia" title="Adicionar dia" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-dashed border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-100">
                  <Plus className="h-4 w-4" aria-hidden />
                </button>
              </div>

              {sortedDays.map((day) => {
                const ordered = [...(day.workout_exercises ?? [])].sort((a, b) => a.order_index - b.order_index) as WorkoutExerciseWithExercise[];
                return (
                  <TabsContent key={day.id} value={day.id} className="mt-3 space-y-3">
                    <div className="flex items-center gap-2">
                      <Link href={`/app/treinos/${planId}/executar?day=${day.id}`} className="min-w-0 flex-1">
                        <Button className="w-full min-w-0 gap-2 min-h-[52px] text-base" disabled={ordered.length === 0}>
                          <Play className="h-5 w-5 shrink-0 fill-current" aria-hidden /><span className="truncate">Iniciar {day.name}</span>
                        </Button>
                      </Link>
                      <PlanActionsMenu
                        label={`Ações do dia ${day.name}`}
                        items={[
                          { label: "Renomear dia", icon: Pencil, onSelect: () => setNameSheet({ kind: "day", day }) },
                          { label: "Duplicar dia", icon: Copy, onSelect: () => doDuplicateDay(day) },
                          { label: "Adicionar dia", icon: Plus, onSelect: () => setNameSheet({ kind: "newDay" }) },
                          { label: "Excluir dia", icon: Trash2, onSelect: () => doDeleteDay(day), destructive: true, separator: true },
                        ]}
                      />
                    </div>

                    {ordered.length === 0 ? (
                      <EmptyState
                        size="sm"
                        title="Este dia ainda não tem exercícios."
                        actions={[
                          { label: "Montar com o Coach", onClick: onGenerate },
                          { label: "Adicionar exercício", onClick: () => onAddExercise(day.id) },
                          { label: "Importar ficha", href: "/app/treinos/importar", variant: "ghost" },
                        ]}
                      />
                    ) : (
                      <ul className="space-y-2" aria-label={`Exercícios de ${day.name}`}>
                        {ordered.map((we, idx) => (
                          <PlanExerciseRow
                            key={we.id}
                            we={we}
                            index={idx}
                            total={ordered.length}
                            plannedRir={rirByWe[we.id] ?? null}
                            expanded={expanded === we.id}
                            motionMedia={motionMedia.map.get(we.exercise_id) ?? []}
                            onToggle={() => setExpanded((cur) => (cur === we.id ? null : we.id))}
                            onSave={saveExercise(we)}
                            onSaveRir={saveRir(we)}
                            onSwap={() => setSwap({ we, dayId: day.id })}
                            onDuplicate={() => doDuplicate(ordered, we)}
                            onMove={(dir) => doMove(ordered, we, dir)}
                            onRemove={() => doRemove(we)}
                            history={showEvolution ? exerciseHistory[we.exercise_id] : undefined}
                            dragHandleProps={ordered.length > 1 ? dragHandlers(ordered, day.id, idx) : undefined}
                            dragging={drag?.dayId === day.id && drag.from === idx}
                            dropBefore={drag?.dayId === day.id && drag.over === idx && drag.over !== drag.from && drag.over !== drag.from + 1}
                            dropAfter={drag?.dayId === day.id && drag.over === ordered.length && idx === ordered.length - 1 && drag.from !== ordered.length - 1}
                          />
                        ))}
                      </ul>
                    )}

                    {ordered.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" className="flex-1 gap-2 min-h-[44px]" onClick={() => onAddExercise(day.id)}>
                          <Plus className="h-4 w-4" aria-hidden />Adicionar exercício
                        </Button>
                        <Button variant="ghost" className="gap-2 min-h-[44px]" onClick={onGenerate} loading={isGenerating}>
                          <Sparkles className="h-4 w-4 text-edn-primary" aria-hidden />Montar com o Coach
                        </Button>
                      </div>
                    )}
                  </TabsContent>
                );
              })}
            </Tabs>
          )}

          {!hasAnyExercise && sortedDays.length > 0 && (
            <div className="flex flex-wrap gap-2 text-xs text-zinc-500">
              <Link href="/app/treinos/importar" className="inline-flex min-h-[44px] items-center gap-1 hover:text-zinc-300"><Upload className="h-3.5 w-3.5" aria-hidden />Importar ficha</Link>
              <span className="inline-flex min-h-[44px] items-center gap-1"><FilePlus2 className="h-3.5 w-3.5" aria-hidden />Ou monte do zero adicionando exercícios</span>
            </div>
          )}

          <div className="lg:hidden">{level2}</div>
        </div>

        <aside className={cn("hidden min-w-0 lg:block lg:sticky lg:top-6")}>{level2}</aside>
      </div>

      <SwapExerciseSheet
        open={!!swap}
        onOpenChange={(o) => { if (!o) setSwap(null); }}
        current={swap?.we ?? null}
        dayId={swap?.dayId ?? null}
        library={library}
        excludeIds={swap ? (sortedDays.find((d) => d.id === swap.dayId)?.workout_exercises ?? []).map((w) => w.exercise_id) : []}
        onSwapped={() => void reload()}
      />

      <PlanNameSheet
        open={!!nameSheet}
        onOpenChange={(o) => { if (!o) setNameSheet(null); }}
        title={nameSheet?.kind === "plan" ? "Renomear plano" : nameSheet?.kind === "day" ? "Renomear dia" : "Adicionar dia"}
        label={nameSheet?.kind === "plan" ? "Nome do plano" : "Nome do dia"}
        initial={nameSheet?.kind === "plan" ? plan.name : nameSheet?.kind === "day" ? nameSheet.day.name : `Treino ${String.fromCharCode(65 + Math.min(25, sortedDays.length))}`}
        confirmLabel={nameSheet?.kind === "newDay" ? "Adicionar" : "Salvar"}
        onConfirm={async (name) => {
          if (!nameSheet) return null;
          if (nameSheet.kind === "plan") return doRenamePlan(name);
          if (nameSheet.kind === "day") return doRenameDay(nameSheet.day, name);
          return doAddDay(name);
        }}
      />
    </div>
  );
}
