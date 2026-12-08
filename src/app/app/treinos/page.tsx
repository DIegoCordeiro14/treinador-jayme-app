"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Dumbbell,
  ChevronRight,
  Target,
  Calendar,
  CheckCircle2,
  Sparkles,
  Activity,
  AlertCircle,
  UserCog,
  Bot,
  Upload,
  FilePlus2,
  ArchiveRestore,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { uxWave } from "@/lib/ux-flags";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { PageHeader } from "@/components/ui/page-header";
import { isArchived, restorePlan } from "@/components/workout/plan-mutations";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { createClient } from "@/lib/supabase/client";
import type { WorkoutPlan } from "@/types";
import { GOAL_LABELS, MAIN_GOAL_LABELS } from "@/types";

const createPlanSchema = z.object({
  name: z.string().min(2, "Nome deve ter no mínimo 2 caracteres"),
  description: z.string().optional(),
});

type CreatePlanForm = z.infer<typeof createPlanSchema>;

const DEFAULT_DAYS = {
  2: [{ name: "Treino A" }, { name: "Treino B" }],
  3: [{ name: "Treino A" }, { name: "Treino B" }, { name: "Treino C" }],
  4: [
    { name: "Treino A" },
    { name: "Treino B" },
    { name: "Treino C" },
    { name: "Treino D" },
  ],
  5: [
    { name: "Treino A" },
    { name: "Treino B" },
    { name: "Treino C" },
    { name: "Treino D" },
    { name: "Treino E" },
  ],
  6: [
    { name: "Treino A" },
    { name: "Treino B" },
    { name: "Treino C" },
    { name: "Treino D" },
    { name: "Treino E" },
    { name: "Treino F" },
  ],
};

// ── Módulo 0: dados de prescrição vêm SEMPRE do perfil (anamnese) ─────────────
type ProfilePrescription = {
  daysPerWeek: 2 | 3 | 4 | 5 | 6;
  goal: string;
  goalLabel: string;
  completionPct: number;
};

function mapMainGoalToPlanGoal(mainGoal: string | null, fallback: string | null): string {
  if (mainGoal === "fat_loss") return "weight_loss";
  if (mainGoal) return mainGoal;
  return fallback ?? "hypertrophy";
}

// ── Bioimpedance info helper ─────────────────────────────────────────────────
type BioInfo = {
  reason: string;
  metrics: string;
};

function buildBioInfo(bio: Record<string, any>): BioInfo {
  const bf = bio.body_fat_pct as number | null;
  const visceral = bio.visceral_fat_level as number | null;
  const bmi = bio.bmi as number | null;
  const muscle = bio.skeletal_muscle_mass_kg as number | null;

  const metrics: string[] = [];
  if (bio.weight_kg) metrics.push(`${bio.weight_kg}kg`);
  if (bmi)           metrics.push(`IMC ${bmi}`);
  if (bf)            metrics.push(`Gordura ${bf}%`);
  if (muscle)        metrics.push(`Músculo ${muscle}kg`);
  if (visceral)      metrics.push(`Visceral nível ${visceral}`);

  let reason: string;
  if ((bf && bf >= 28) || (visceral && visceral >= 10)) {
    reason = "Gordura corporal elevada e/ou gordura visceral alta. A EDN recomenda foco em emagrecimento com exercícios compostos e déficit calórico.";
  } else if (bf && bf >= 20) {
    reason = "Gordura acima do ideal para hipertrofia pura. A EDN recomenda definição para melhorar composição corporal antes de focar em massa.";
  } else {
    reason = "Composição corporal favorável. A EDN recomenda foco em hipertrofia com progressão de carga e superávit calórico controlado.";
  }
  return { reason, metrics: metrics.join(" · ") };
}

export default function TreinosPage() {
  const supabase = createClient();
  const router = useRouter();
  // UX Evolution · Onda 3 · T-07: "+ Novo treino" em fluxo único; arquivados separados.
  const wave3 = uxWave(3);
  const [newSheet, setNewSheet] = useState(false);
  const [newOrigin, setNewOrigin] = useState<"coach" | "scratch" | null>(null);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [plans, setPlans] = useState<WorkoutPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [bioInfo, setBioInfo] = useState<BioInfo | null>(null);
  const [prescription, setPrescription] = useState<ProfilePrescription | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreatePlanForm>({
    resolver: zodResolver(createPlanSchema),
  });

  useEffect(() => {
    loadPlans();
    loadProfileAndBio();
  }, []);

  async function loadProfileAndBio() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const [{ data: prof }, { data: bio }] = await Promise.all([
      supabase
        .from("profiles")
        .select("weekly_frequency, main_goal, goal, profile_completion_pct")
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("bioimpedance_data")
        .select("weight_kg,bmi,body_fat_pct,skeletal_muscle_mass_kg,visceral_fat_level")
        .eq("user_id", user.id)
        .order("measured_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (prof) {
      const days = Math.min(6, Math.max(2, prof.weekly_frequency ?? 3)) as 2 | 3 | 4 | 5 | 6;
      const goal = mapMainGoalToPlanGoal((prof as any).main_goal, prof.goal);
      const goalLabel =
        MAIN_GOAL_LABELS[(prof as any).main_goal as keyof typeof MAIN_GOAL_LABELS] ??
        GOAL_LABELS[goal as keyof typeof GOAL_LABELS] ??
        goal;
      setPrescription({
        daysPerWeek: days,
        goal,
        goalLabel,
        completionPct: (prof as any).profile_completion_pct ?? 0,
      });
    }
    if (bio) setBioInfo(buildBioInfo(bio));
  }

  const profileReady = (prescription?.completionPct ?? 0) >= 80;

  function openDialog() {
    if (wave3) { setNewSheet(true); setNewOrigin(null); setNewName(""); return; }
    setDialogOpen(true);
  }

  /** T-07 · cria o plano com os dias do perfil e segue para a tela do treino (com geração se for pelo Coach). */
  async function createFromSheet() {
    if (!newOrigin || creating) return;
    if (!prescription || prescription.completionPct < 80) { toast.error("Complete seu perfil (mínimo 80%) para criar um plano de treino"); return; }
    setCreating(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const name = newName.trim() || (newOrigin === "coach" ? "Treino do Coach" : "Meu treino");
      const { data: plan, error } = await supabase.from("workout_plans").insert({
        user_id: user.id, name, description: "", days_per_week: prescription.daysPerWeek, goal: prescription.goal,
        is_active: plans.filter((p) => !isArchived(p)).length === 0,
      }).select().single();
      if (error || !plan) { toast.error("Não foi possível criar o plano. Tente de novo."); return; }
      const days = DEFAULT_DAYS[prescription.daysPerWeek as keyof typeof DEFAULT_DAYS] ?? [];
      if (days.length) await supabase.from("workout_days").insert(days.map((d, i) => ({ plan_id: plan.id, name: d.name, order_index: i })));
      setNewSheet(false);
      router.push(newOrigin === "coach" ? `/app/treinos/${plan.id}?gerar=1` : `/app/treinos/${plan.id}`);
    } finally { setCreating(false); }
  }

  async function restoreArchived(planId: string) {
    const { error } = await restorePlan(supabase, planId);
    if (error) toast.error(error); else { toast.success("Plano restaurado"); loadPlans(); }
  }

  async function loadPlans() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    const { data } = await supabase
      .from("workout_plans")
      .select(
        `*, workout_days(*, workout_exercises(id))`
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    setPlans((data as WorkoutPlan[]) ?? []);
    setLoading(false);
  }

  async function onSubmit(data: CreatePlanForm) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    // Módulo 0: perfil obrigatório — sem anamnese ≥80% não há prescrição
    if (!prescription || prescription.completionPct < 80) {
      toast.error("Complete seu perfil (mínimo 80%) para criar um plano de treino");
      return;
    }

    // Create plan — dias e objetivo vêm do perfil (anamnese), não do formulário
    const { data: plan, error } = await supabase
      .from("workout_plans")
      .insert({
        user_id: user.id,
        name: data.name,
        description: data.description ?? "",
        days_per_week: prescription.daysPerWeek,
        goal: prescription.goal,
        is_active: plans.length === 0, // First plan becomes active
      })
      .select()
      .single();

    if (error) {
      toast.error("Erro ao criar plano");
      return;
    }

    // Create default workout days
    const days =
      DEFAULT_DAYS[prescription.daysPerWeek as keyof typeof DEFAULT_DAYS] ?? [];
    if (days.length > 0) {
      await supabase.from("workout_days").insert(
        days.map((d, i) => ({
          plan_id: plan.id,
          name: d.name,
          order_index: i,
        }))
      );
    }

    toast.success("Plano criado com sucesso!");
    setDialogOpen(false);
    reset();
    loadPlans();
  }

  async function setActivePlan(planId: string) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    // Deactivate all
    await supabase
      .from("workout_plans")
      .update({ is_active: false })
      .eq("user_id", user.id);

    // Activate selected
    await supabase
      .from("workout_plans")
      .update({ is_active: true })
      .eq("id", planId);

    toast.success("Plano ativado!");
    loadPlans();
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-9 w-28" />
        </div>
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-32 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in-0 duration-300">
      {/* Header */}
      {wave3 ? (
        <PageHeader title="Treinos" subtitle="Seu plano, sua progressão." actions={
          <Button onClick={openDialog} className="gap-2 min-h-[44px]"><Plus className="h-4 w-4" aria-hidden />Novo treino</Button>
        } />
      ) : (
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold italic tracking-tight text-zinc-100">Treinos</h1>
          <p className="text-sm text-zinc-400 mt-0.5">Seu plano, sua progressão.</p>
        </div>
        <Button onClick={openDialog} className="gap-2">
          <Plus className="h-4 w-4" />
          Novo Plano
        </Button>
      </div>
      )}

      {/* Módulo 0: banner de perfil incompleto */}
      {prescription && !profileReady && (
        <div className="rounded-xl border border-amber-600/30 bg-amber-600/10 p-4 flex items-center gap-3">
          <AlertCircle className="h-5 w-5 text-amber-400 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-amber-300">
              Perfil {prescription.completionPct}% completo
            </p>
            <p className="text-xs text-zinc-400">
              Complete sua anamnese (mínimo 80%) para liberar treinos e nutrição personalizados.
            </p>
          </div>
          <Link href="/app/perfil">
            <Button size="sm" variant="outline" className="gap-1.5 border-amber-700/50 text-amber-300 hover:bg-amber-600/10">
              <UserCog className="h-3.5 w-3.5" />
              Completar
            </Button>
          </Link>
        </div>
      )}

      {/* Plano ativo em primeiro plano (APEX V14 · J07) */}
      {plans.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-700 bg-zinc-900/50 p-10 text-center">
          <Dumbbell className="h-12 w-12 text-zinc-600 mx-auto mb-4" aria-hidden="true" />
          <h2 className="font-semibold text-zinc-200 mb-2">Você ainda não tem um plano</h2>
          <p className="text-sm text-zinc-500 mb-5">Crie um plano a partir da sua anamnese ou importe a ficha que você já usa (foto, PDF ou texto).</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={openDialog} className="gap-2"><Plus className="h-4 w-4" aria-hidden="true" />Criar plano</Button>
            <Link href="/app/treinos/importar"><Button variant="outline" className="gap-2">Importar ficha</Button></Link>
          </div>
          {bioInfo && (
            <p className="text-xs text-edn-primary mt-3 flex items-center justify-center gap-1"><Sparkles className="h-3 w-3" aria-hidden="true" />O gerador usa seu perfil e a bioimpedância</p>
          )}
        </div>
      ) : (() => {
        const visiblePlans = wave3 ? plans.filter((p) => !isArchived(p)) : plans;
        const archivedPlans = wave3 ? plans.filter((p) => isArchived(p)) : [];
        const active = visiblePlans.find((p) => p.is_active) ?? null;
        const days = active?.workout_days ? [...active.workout_days].sort((x, y) => x.order_index - y.order_index) : [];
        const sched = (active as unknown as { schedule_config?: { pattern?: number[]; day_assignments?: Record<string, string> } | null } | null)?.schedule_config;
        const wd = new Date().getDay(); const ednDay = wd === 0 ? 7 : wd;
        const norm = (x: string) => x.toLowerCase().trim();
        let today: (typeof days)[number] | null = null;
        if (active && days.length) {
          if (sched?.pattern?.length) {
            if (sched.pattern.includes(ednDay)) {
              const label = sched.day_assignments?.[String(ednDay)] ?? null;
              today = (label ? days.find((d) => norm(d.name) === norm(label) || norm(d.name).includes(norm(label)) || norm(label).includes(norm(d.name))) : null) ?? days[[...sched.pattern].sort((p, q) => p - q).indexOf(ednDay) % days.length] ?? null;
            }
          } else today = days.find((d) => d.day_of_week === wd) ?? null;
        }
        return (
          <div className="grid lg:grid-cols-[minmax(0,1.5fr)_minmax(300px,1fr)] gap-4 items-start">
            <div className="space-y-4 min-w-0">
              {active ? (
                <div className="rounded-2xl border border-edn-primary/30 bg-gradient-to-br from-edn-primary/10 to-transparent p-5">
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-edn-primary">Plano ativo · {GOAL_LABELS[active.goal as keyof typeof GOAL_LABELS] ?? active.goal} · {active.days_per_week}× por semana</p>
                  <h2 className="mt-1 text-xl font-extrabold italic text-zinc-100">{active.name}</h2>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-black/25 p-4">
                    <div className="min-w-0">
                      <p className="text-xs text-zinc-400">Hoje</p>
                      <p className="text-lg font-bold text-zinc-100">{today ? today.name : "Descanso"}</p>
                      <p className="text-xs text-zinc-500">{today ? `${today.workout_exercises?.length ?? 0} exercícios` : "Sem treino de força programado para hoje"}</p>
                    </div>
                    {today && (
                      <Link href={`/app/treinos/${active.id}/executar?day=${today.id}`}>
                        <Button size="lg" className="gap-2 min-h-[52px]"><Dumbbell className="h-4 w-4" aria-hidden="true" />Iniciar</Button>
                      </Link>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-edn-warning/30 bg-edn-warning/5 p-4 text-sm text-zinc-200" role="note">Nenhum plano está ativo. Escolha um em “Meus planos”.</div>
              )}

              {active && days.length > 0 && (
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                  <div className="flex items-center justify-between mb-2">
                    <h2 className="text-sm font-bold text-zinc-100">Dias do plano</h2>
                    <Link href={`/app/treinos/${active.id}`} className="text-xs text-edn-primary min-h-[32px] inline-flex items-center gap-1">Abrir plano <ChevronRight className="h-3 w-3" aria-hidden="true" /></Link>
                  </div>
                  <ul className="divide-y divide-zinc-800">
                    {days.map((d) => (
                      <li key={d.id} className="flex items-center gap-3 py-2.5 min-h-[52px]">
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-black ${today?.id === d.id ? "bg-edn-primary text-edn-on-primary" : "bg-zinc-800 text-zinc-300"}`}>{d.name.trim().charAt(0).toUpperCase()}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-zinc-100">{d.name}</p>
                          <p className="text-xs text-zinc-500">{d.workout_exercises?.length ?? 0} exercícios{today?.id === d.id ? " · hoje" : ""}</p>
                        </div>
                        <Link href={`/app/treinos/${active.id}/executar?day=${d.id}`} aria-label={`Treinar ${d.name}`} className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 min-h-[36px] inline-flex items-center">Treinar</Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="space-y-4 min-w-0">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                <h2 className="text-sm font-bold text-zinc-100 mb-2">Meus planos</h2>
                <ul className="divide-y divide-zinc-800">
                  {visiblePlans.map((plan) => {
                    const total = plan.workout_days?.reduce((sum, day) => sum + (day.workout_exercises?.length ?? 0), 0) ?? 0;
                    return (
                      <li key={plan.id} className="flex items-center gap-3 py-2.5 min-h-[52px]">
                        <div className="min-w-0 flex-1">
                          <Link href={`/app/treinos/${plan.id}`} className="block truncate text-sm font-semibold text-zinc-100 hover:underline">{plan.name}</Link>
                          <p className="text-xs text-zinc-500">{plan.days_per_week} dias · {total} exercícios</p>
                        </div>
                        {plan.is_active ? (
                          <Badge variant="default" className="text-[11px] gap-1 py-0.5"><CheckCircle2 className="h-3 w-3" aria-hidden="true" />Ativo</Badge>
                        ) : (
                          <Button variant="outline" size="sm" onClick={() => setActivePlan(plan.id)} className="min-h-[36px]">Ativar</Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {wave3 && archivedPlans.length > 0 && (
                  <div className="mt-3 border-t border-zinc-800 pt-2">
                    <button type="button" onClick={() => setShowArchived((v) => !v)} aria-expanded={showArchived} className="flex min-h-[44px] w-full items-center justify-between text-sm text-zinc-400 hover:text-zinc-200">
                      <span>Arquivados ({archivedPlans.length})</span>
                      {showArchived ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
                    </button>
                    {showArchived && (
                      <ul className="divide-y divide-zinc-800">
                        {archivedPlans.map((plan) => (
                          <li key={plan.id} className="flex items-center gap-3 py-2 min-h-[52px]">
                            <div className="min-w-0 flex-1">
                              <Link href={`/app/treinos/${plan.id}`} className="block truncate text-sm text-zinc-300 hover:underline">{plan.name}</Link>
                              <p className="text-xs text-zinc-500">{plan.days_per_week} dias</p>
                            </div>
                            <Button variant="ghost" size="sm" onClick={() => restoreArchived(plan.id)} className="min-h-[44px] gap-1.5"><ArchiveRestore className="h-4 w-4" aria-hidden />Restaurar</Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                <h2 className="text-sm font-bold text-zinc-100 mb-1">Mais</h2>
                {[
                  { href: "/app/treinos/importar", t: "Importar ficha de treino", s: "Foto, PDF ou texto, com revisão" },
                  { href: "/app/evolucao", t: "Volume e progressão", s: "Séries por músculo e recordes" },
                  { href: "/app/historico", t: "Histórico de sessões", s: "Treinos concluídos" },
                  { href: "/app/exercicios", t: "Biblioteca de exercícios", s: "Técnica e demonstrações" },
                ].map((x) => (
                  <Link key={x.href} href={x.href} className="flex items-center gap-3 border-b border-zinc-800 py-2.5 last:border-0 min-h-[52px] group">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-zinc-100 group-hover:underline">{x.t}</p>
                      <p className="text-xs text-zinc-500">{x.s}</p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-zinc-500" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Onda 3 · T-07: novo treino em fluxo único */}
      <BottomSheet
        open={newSheet}
        onOpenChange={setNewSheet}
        title="Novo treino"
        description={profileReady ? "Como você quer começar?" : undefined}
        size="sm"
        footer={newOrigin && profileReady ? (
          <>
            <Button variant="outline" onClick={() => setNewOrigin(null)} disabled={creating} className="min-h-[44px]">Voltar</Button>
            <Button onClick={createFromSheet} loading={creating} className="min-h-[44px] gap-2">
              {newOrigin === "coach" ? <><Sparkles className="h-4 w-4" aria-hidden />Montar com o Coach</> : <>Criar e abrir</>}
            </Button>
          </>
        ) : undefined}
      >
        {!profileReady ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-edn-warning/40 bg-edn-warning/10 p-3 text-sm text-zinc-100">
              <p className="font-semibold">Perfil {prescription?.completionPct ?? 0}% completo</p>
              <p className="mt-1 text-zinc-300">Abaixo de 80 %, o app ainda não gera plano de treino. No Perfil você vê exatamente o que falta.</p>
            </div>
            <Link href="/app/perfil" className="block"><Button className="w-full min-h-[44px] gap-2"><UserCog className="h-4 w-4" aria-hidden />Ver o que falta no perfil</Button></Link>
            <Link href="/app/treinos/importar" className="block"><Button variant="outline" className="w-full min-h-[44px] gap-2"><Upload className="h-4 w-4" aria-hidden />Importar a ficha que já uso</Button></Link>
          </div>
        ) : !newOrigin ? (
          <ul className="space-y-2">
            {[
              { k: "coach" as const, icon: Bot, t: "Montar com o Coach", s: `Divisão ${prescription?.daysPerWeek}×/semana a partir da sua anamnese, com prévia para ajustar.` },
              { k: "import" as const, icon: Upload, t: "Importar ficha", s: "Foto, PDF ou texto. Você revisa antes de salvar." },
              { k: "scratch" as const, icon: FilePlus2, t: "Do zero", s: "Dias vazios para você adicionar os exercícios." },
            ].map((o) => (
              <li key={o.k}>
                <button type="button" onClick={() => { if (o.k === "import") { setNewSheet(false); router.push("/app/treinos/importar"); } else setNewOrigin(o.k); }}
                  className="flex min-h-[64px] w-full items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/40 p-3 text-left hover:border-zinc-600">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-edn-primary/15 text-edn-primary"><o.icon className="h-5 w-5" aria-hidden /></span>
                  <span className="min-w-0"><span className="block text-sm font-semibold text-zinc-100">{o.t}</span><span className="block text-xs text-zinc-400">{o.s}</span></span>
                  <ChevronRight className="ml-auto h-4 w-4 shrink-0 text-zinc-500" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void createFromSheet(); }} className="space-y-3">
            <label className="block text-sm text-zinc-300">Nome do plano
              <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} placeholder={newOrigin === "coach" ? "Treino do Coach" : "Meu treino"}
                className="mt-1 h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-base text-zinc-100 placeholder:text-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary" />
            </label>
            <p className="text-xs text-zinc-500">Do seu perfil: {prescription?.goalLabel} · {prescription?.daysPerWeek}×/semana. <Link href="/app/perfil" className="underline">Ajustar</Link></p>
            {bioInfo && <p className="text-xs text-zinc-500">{bioInfo.metrics}</p>}
          </form>
        )}
      </BottomSheet>

      {/* Create plan dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo Plano de Treino</DialogTitle>
          </DialogHeader>

          {/* ── Módulo 0: gate — perfil obrigatório ≥80% ── */}
          {!profileReady ? (
            <div className="space-y-4 mt-2">
              <div className="rounded-xl border border-amber-600/30 bg-amber-600/10 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
                  <p className="text-sm font-semibold text-amber-300">
                    Perfil {prescription?.completionPct ?? 0}% completo
                  </p>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  O Coach EDN não prescreve treino sem conhecer o atleta. Complete sua
                  anamnese (mínimo 80%) — objetivos, experiência, disponibilidade,
                  recuperação e limitações — para liberar a criação de planos
                  personalizados.
                </p>
                <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-all"
                    style={{ width: `${prescription?.completionPct ?? 0}%` }}
                  />
                </div>
              </div>
              <div className="flex gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => setDialogOpen(false)}
                >
                  Cancelar
                </Button>
                <Link href="/app/perfil" className="flex-1">
                  <Button type="button" className="w-full gap-2">
                    <UserCog className="h-4 w-4" />
                    Completar Perfil
                  </Button>
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Prescrição vinda do perfil — sem campos manuais de dias/objetivo */}
              <div className="rounded-xl border border-edn-primary/30 bg-edn-primary/10 p-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-edn-primary shrink-0" />
                  <p className="text-xs font-semibold text-edn-primary-soft">
                    Prescrição automática — baseada na sua anamnese
                  </p>
                </div>
                {bioInfo && (
                  <>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Activity className="h-3 w-3 text-zinc-500" />
                      <p className="text-[11px] text-zinc-400">{bioInfo.metrics}</p>
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">{bioInfo.reason}</p>
                  </>
                )}
                <div className="flex items-center gap-2 pt-0.5 flex-wrap">
                  <span className="text-[11px] text-zinc-500">Do seu perfil:</span>
                  <span className="text-[11px] font-semibold text-edn-primary-soft bg-edn-primary/20 px-2 py-0.5 rounded-full">
                    {prescription?.goalLabel}
                  </span>
                  <span className="text-[11px] text-edn-primary-soft bg-edn-primary/20 px-2 py-0.5 rounded-full">
                    {prescription?.daysPerWeek}x/semana
                  </span>
                  <Link
                    href="/app/perfil"
                    className="text-[11px] text-zinc-500 underline hover:text-zinc-300"
                  >
                    ajustar no perfil
                  </Link>
                </div>
              </div>

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 mt-2">
                <div className="space-y-1.5">
                  <Label htmlFor="plan-name">Nome do plano</Label>
                  <Input
                    {...register("name")}
                    id="plan-name"
                    placeholder="Ex: Meu Treino ABC"
                    error={errors.name?.message}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="plan-desc">Descrição (opcional)</Label>
                  <Input
                    {...register("description")}
                    id="plan-desc"
                    placeholder="Descreva o objetivo deste plano..."
                  />
                </div>

                <div className="flex gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => setDialogOpen(false)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" className="flex-1" loading={isSubmitting}>
                    Criar Plano
                  </Button>
                </div>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
