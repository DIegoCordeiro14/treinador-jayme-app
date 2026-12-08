"use client";
import { GenerationExplanationCard } from '@/components/workout/generation-explanation-card';
import { ExercisePreferenceToggle } from "@/components/workout/exercise-preference-toggle";

import { useState, useEffect } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Play, Plus, Trash2, Clock, ChevronLeft, Dumbbell, Sparkles,
  AlertCircle, ChevronDown, ChevronUp, TrendingUp, BarChart2, Loader2, PlayCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { evaluateExerciseSafety } from "@/lib/edn/physical-condition-engine";
import { normalizeRegion } from "@/lib/edn/condition-mapping";
import { MUSCLE_GROUP_LABELS, MUSCLE_GROUP_COLORS, GOAL_LABELS } from "@/types";
import type { WorkoutPlan, Exercise, WorkoutExerciseWithExercise, MuscleGroup } from "@/types";
import { cn } from "@/lib/utils";
import { AutoProgressionBanner } from "@/components/workout/auto-progression-banner";
import { generateFallbackPlan } from "@/lib/edn/fallback-plan-generator";
import { defaultSets, type Experience } from "@/lib/edn/set-types";
import { uxWave } from "@/lib/ux-flags";
import { PlanEditor } from "@/components/workout/plan-editor";
import { ExerciseDemo } from "@/components/exercise-motion/exercise-demo";
import { MotionListController, useMotionListItem } from "@/components/exercise-motion/motion-list-controller";
import { useExerciseMediaMap } from "@/components/exercise-motion/use-exercise-media";
import type { ExerciseMotionMedia } from "@/types";
import { activatePlan, PLAN_LIMITS } from "@/components/workout/plan-mutations";
import { Trash2 as RemoveIcon } from "lucide-react";

// ─── Split Templates (fallback) ───────────────────────────────────────────────
// ─── Rótulos de dia (fallback) ───────────────────────────────────────────────
const DAY_LABELS: Record<string,string> = {
  "chest,triceps,abs":"Peito + Tríceps + Abs","chest,triceps":"Peito + Tríceps",
  "chest,triceps,shoulders":"Push (Empurra)","back,biceps":"Costas + Bíceps",
  "shoulders,abs":"Ombros + Abs","legs,calves":"Pernas","legs,calves,abs":"Pernas + Abs",
};
function getDayLabel(g: string[]){ const k=g.join(","); return DAY_LABELS[k]??g.map(x=>MUSCLE_GROUP_LABELS[x as MuscleGroup]??x).join(" + "); }

// ─── Types ────────────────────────────────────────────────────────────────────
type AutoExercise = {
  exerciseId:string; exerciseName:string; muscleGroup:MuscleGroup;
  sets:number; repsMin:number; repsMax:number; restSeconds:number;
  orderIndex:number; notes?:string;
};
type DayPlan = { dayId:string; dayName:string; focusLabel:string; muscleGroups:MuscleGroup[]; exercises:AutoExercise[] };

// ─── Gerador reserva ─────────────────────────────────────────────────────────
// TR-02/TR-24: saiu desta tela para src/lib/edn/fallback-plan-generator.ts —
// divisão do split-engine (mesma do gerador principal) e os mesmos filtros de
// segurança. Aqui fica só a adaptação de tipos da tela.
function generateFallback(sortedDays:{id:string;name:string}[], daysPerWeek:number, goal:string, pool:Exercise[], level:string, highBMI:boolean, excluded:Set<string>=new Set(), availableEquipment?:string[]|null): DayPlan[] {
  return generateFallbackPlan(
    sortedDays,
    pool.map(e => ({ id:e.id, name:e.name, muscle_group:e.muscle_group, equipment:e.equipment ?? null, difficulty:(e as { difficulty?:string|null }).difficulty ?? null })),
    { daysPerWeek, goal, level, highBMI, excludedNames:excluded, availableEquipment, muscleLabels:MUSCLE_GROUP_LABELS as Record<string,string> },
  ).map(d => ({
    dayId:d.dayId, dayName:d.dayName, focusLabel:d.focusLabel || getDayLabel(d.muscleGroups),
    muscleGroups:d.muscleGroups as MuscleGroup[],
    exercises:d.exercises.map(e => ({ ...e, muscleGroup:e.muscleGroup as MuscleGroup })),
  }));
}

// ─── Progression history type ─────────────────────────────────────────────────
type ProgressionEntry = { weight_kg:number; reps:number; recorded_at:string };
type ExerciseHistory = Record<string, ProgressionEntry[]>; // exerciseId → entries

// ─── Component ────────────────────────────────────────────────────────────────
export default function PlanDetailPage() {
  const params = useParams();
  const router = useRouter();
  const planId = params.id as string;
  const supabase = createClient();
  const searchParams = useSearchParams();
  // UX Evolution · Onda 3: tela do treino com edição inline (atrás da flag).
  const wave3 = uxWave(3);
  const autoGenRequested = wave3 && searchParams.get("gerar") === "1";
  const [autoGenDone, setAutoGenDone] = useState(false);

  const [plan, setPlan] = useState<WorkoutPlan|null>(null);
  const [loading, setLoading] = useState(true);

  // manual add
  const [addExerciseDialog, setAddExerciseDialog] = useState<string|null>(null);
  const [allExercises, setAllExercises] = useState<Exercise[]>([]);
  // Fase 24 · uma consulta de mídia aprovada por tela (todos os dias do plano). Flag desligada = sem rede.
  const motionIds = (plan?.workout_days ?? []).flatMap(d => (d.workout_exercises ?? []).map(we => we.exercise_id));
  const motionMedia = useExerciseMediaMap(motionIds);
  const [selectedExerciseId, setSelectedExerciseId] = useState("");
  const [exSearch, setExSearch] = useState("");
  const [sets, setSets] = useState(3);
  const [repsMin, setRepsMin] = useState(8);
  const [repsMax, setRepsMax] = useState(12);
  const [restSeconds, setRestSeconds] = useState(90);

  // auto-populate (AI)
  const [showAutoDialog, setShowAutoDialog] = useState(false);
  const [autoPreview, setAutoPreview] = useState<DayPlan[]>([]);
  const [expandedDay, setExpandedDay] = useState<string|null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  // TR-03/TR-05: nível do atleta — define o RIR prescrito e se há Top Set.
  const [athleteLevel, setAthleteLevel] = useState<Experience>("intermediate");
  // QW-04: substituir é destrutivo — nunca vem marcado por padrão.
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [biometricNote, setBiometricNote] = useState("");
  const [aiError, setAiError] = useState<string|null>(null);
  const [whyText, setWhyText] = useState<string|null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [genExplanation, setGenExplanation] = useState<any|null>(null);

  // evolution
  const [exerciseHistory, setExerciseHistory] = useState<ExerciseHistory>({});
  const [showEvolution, setShowEvolution] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // delete plan
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => { loadPlan(); loadExercises(); }, [planId]);
  useEffect(() => {
    if (!autoGenRequested || autoGenDone || !plan || isGenerating) return;
    setAutoGenDone(true);
    router.replace(`/app/treinos/${planId}`);
    void handleAutoPopulate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoGenRequested, autoGenDone, plan]);

  async function loadPlan() {
    // Encerra deload vencido (data local) antes de exibir as séries — V9 P1-02
    try {
      const n = new Date();
      const localDate = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
      await fetch("/api/plan-maintenance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId, localDate }) });
    } catch { /* offline */ }
    const { data } = await supabase.from("workout_plans")
      .select("*, workout_days(*, workout_exercises(*, exercise:exercises(*)))")
      .eq("id", planId).single();
    setPlan(data as WorkoutPlan);
    setLoading(false);
  }

  async function loadExercises() {
    const { data } = await supabase.from("exercises").select("*").eq("is_public",true).order("name");
    setAllExercises((data as Exercise[]) ?? []);
  }

  async function loadEvolution() {
    if (!plan) return;
    setLoadingHistory(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoadingHistory(false); return; }

    // Gather all exercise IDs from this plan
    const exIds = plan.workout_days?.flatMap(d =>
      (d.workout_exercises??[]).map(we => we.exercise_id)
    ) ?? [];
    const uniqueIds = [...new Set(exIds)];
    if (!uniqueIds.length) { setLoadingHistory(false); return; }

    const { data: sess } = await supabase
      .from("workout_sessions")
      .select("id, started_at")
      .eq("user_id", user.id)
      .order("started_at", { ascending: false })
      .limit(200);
    const sessions = (sess ?? []) as { id: string; started_at: string }[];
    const sessIds = sessions.map((s) => s.id);
    const dateById = new Map(sessions.map((s) => [s.id, s.started_at]));
    if (!sessIds.length) { setExerciseHistory({}); setLoadingHistory(false); setShowEvolution(true); return; }

    const { data } = await supabase
      .from("session_sets")
      .select("exercise_id, weight_kg, reps_done, session_id")
      .in("exercise_id", uniqueIds)
      .in("session_id", sessIds);

    if (data) {
      const bestPerSession = new Map<string, { weight_kg: number; reps: number; recorded_at: string }>();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const row of data as any[]) {
        const key = row.exercise_id + "|" + row.session_id;
        const w = Number(row.weight_kg) || 0;
        const cur = bestPerSession.get(key);
        if (!cur || w > cur.weight_kg) {
          bestPerSession.set(key, { weight_kg: w, reps: Number(row.reps_done) || 0, recorded_at: dateById.get(row.session_id) ?? "" });
        }
      }
      const grouped: ExerciseHistory = {};
      for (const [key, val] of bestPerSession) {
        const exId = key.split("|")[0];
        (grouped[exId] ??= []).push(val);
      }
      for (const exId of Object.keys(grouped)) {
        grouped[exId].sort((a, b) => (b.recorded_at > a.recorded_at ? 1 : -1));
        grouped[exId] = grouped[exId].slice(0, 8);
      }
      setExerciseHistory(grouped);
    }
    setLoadingHistory(false);
    setShowEvolution(true);
  }

  async function addExercise(dayId: string) {
    if (!selectedExerciseId) { toast.error("Selecione um exercício"); return; }
    if (sets < 1 || sets > 10) { toast.error("Séries entre 1 e 10."); return; }
    if (repsMin < 1 || repsMax > 30 || repsMin > repsMax) { toast.error("Repetições entre 1 e 30, com mínimo ≤ máximo."); return; }
    if (restSeconds < 15 || restSeconds > 600) { toast.error("Descanso entre 15 s e 600 s."); return; }
    const existing = plan?.workout_days?.find(d=>d.id===dayId)?.workout_exercises?.length??0;
    const { error } = await supabase.from("workout_exercises").insert({
      workout_day_id:dayId, exercise_id:selectedExerciseId, sets, reps_min:repsMin, reps_max:repsMax, rest_seconds:restSeconds, order_index:existing,
    });
    if (error) { toast.error("Erro ao adicionar exercício"); return; }
    toast.success("Exercício adicionado!");
    setAddExerciseDialog(null); setSelectedExerciseId(""); setSets(3); setRepsMin(8); setRepsMax(12); setRestSeconds(90);
    loadPlan();
  }

  async function removeExercise(weId: string) {
    const { error } = await supabase.from("workout_exercises").delete().eq("id",weId);
    if (error) { toast.error("Não foi possível remover o exercício. Tente de novo."); return; }
    toast.success("Exercício removido"); loadPlan();
  }

  async function deletePlan() {
    setIsDeleting(true);
    const { error } = await supabase.from("workout_plans").delete().eq("id",planId);
    if (error) { toast.error("Erro ao excluir plano"); setIsDeleting(false); return; }
    toast.success("Plano excluído!");
    router.push("/app/treinos");
  }

  // ─── AI Workout Generation ────────────────────────────────────────────────
  async function handleAutoPopulate() {
    if (!plan) return;
    setIsGenerating(true); setAiError(null);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setIsGenerating(false); return; }

    const { data: rawProfile } = await supabase.from("profiles").select("experience_level,weight_kg,height_cm").eq("id",user.id).single();
    const profile = rawProfile as { experience_level:string; weight_kg:number|null; height_cm:number|null }|null;

    const { data: rawMeasurement } = await supabase.from("body_measurements").select("body_fat_pct,weight_kg").eq("user_id",user.id).order("date",{ascending:false}).limit(1).maybeSingle();
    const measurement = rawMeasurement as { body_fat_pct:number|null; weight_kg:number|null }|null;

    const weightKg = measurement?.weight_kg??profile?.weight_kg??null;
    const heightCm = profile?.height_cm??null;
    const bmi = weightKg&&heightCm ? weightKg/Math.pow(heightCm/100,2) : null;
    const bodyFatPct = measurement?.body_fat_pct??null;
    const highBMI = !!bmi&&bmi>28;
    const experienceLevel = profile?.experience_level??"beginner";
    setAthleteLevel(experienceLevel as "beginner"|"intermediate"|"advanced");

    // Build biometric note
    const notes: string[] = [];
    if (experienceLevel==="beginner") notes.push("Iniciante: exercícios avançados adaptados");
    if (highBMI) notes.push(`IMC ${bmi!.toFixed(1)}: ajuste para articulações`);
    if (bodyFatPct&&bodyFatPct>25) notes.push(`Gordura ${bodyFatPct}%: foco em definição`);
    if (weightKg&&heightCm) notes.push(`${weightKg}kg · ${heightCm}cm`);
    if (!weightKg&&!heightCm) notes.push("Sem dados biométricos — atualize seu perfil");
    setBiometricNote(notes.join(" · "));

    let exercises = allExercises;
    if (!exercises.length) {
      const { data } = await supabase.from("exercises").select("*").eq("is_public",true);
      exercises = (data as Exercise[])??[];
      setAllExercises(exercises);
    }

    const sortedDays = [...(plan.workout_days??[])].sort((a,b)=>a.order_index-b.order_index);

    try {
      // ── TR-02: exercícios restritos por condição física confirmada (p/ o fallback) ──
      const excludedEx = new Set<string>();
      try {
        const { data: { user: u2 } } = await supabase.auth.getUser();
        if (u2) {
          const { data: pc } = await supabase.from("physical_conditions").select("body_region,status,restricted_movements,user_confirmed,active").eq("user_id", u2.id);
          const conds = (pc ?? []).filter((c:any)=>c.user_confirmed===true && c.active!==false).map((c:any)=>{
            const s = String(c.status ?? "").toLowerCase();
            const status = /reabil|rehab/.test(s) ? "rehab" : /recover|recupera|injur|lesa|acute|agud|fratura|entorse/.test(s) ? "recovering" : /partial|parcial/.test(s) ? "partial" : /cleared|liberad/.test(s) ? "cleared" : "unknown";
            return { conditionType:"other" as const, bodyRegion: normalizeRegion(c.body_region), side:"na" as const, status: status as any, restrictedMovements: c.restricted_movements ?? [], userConfirmed: true };
          });
          if (conds.length) for (const ex of exercises) {
            if (evaluateExerciseSafety({ name: ex.name, muscle_group: ex.muscle_group }, conds).status === "restricted") excludedEx.add(ex.name.toLowerCase());
          }
        }
      } catch { /* sem condições — segue sem exclusão */ }

      // ── Try AI generation ──────────────────────────────────────────────────
      // Read V3 config stored in schedule_config
      const v3cfg = (plan as any).schedule_config ?? {};

      const res = await fetch("/api/generate-workout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal: plan.goal, daysPerWeek: plan.days_per_week,
          experienceLevel, weightKg, heightCm, bodyFatPct,
          exercises, dayCount: sortedDays.length,
          // V3 Motor fields
          minutesPerSession: v3cfg.minutes_per_session ?? 60,
          sleepHours:        v3cfg.sleep_hours ?? null,
          focusMuscle:       v3cfg.focus_muscle ?? null,
        }),
      });

      let preview: DayPlan[] = [];

      if (res.ok) {
        const json = await res.json();
        const exMap = Object.fromEntries(exercises.map(e=>[e.id,e]));

        preview = sortedDays.map((day,i) => {
          const aiDay = json.days?.[i];
          const mgs = (aiDay?.focusLabel ? [] : []) as MuscleGroup[];
          const dayExercises: AutoExercise[] = (aiDay?.exercises??[]).map((e:any,idx:number) => {
            const ex = exMap[e.exerciseId];
            if (!ex) return null;
            return { exerciseId:e.exerciseId, exerciseName:ex.name, muscleGroup:ex.muscle_group,
              sets:e.sets??3, repsMin:e.repsMin??8, repsMax:e.repsMax??12,
              restSeconds:e.restSeconds??90, orderIndex:idx, notes:e.notes };
          }).filter(Boolean) as AutoExercise[];
          return { dayId:day.id, dayName:day.name, focusLabel:aiDay?.focusLabel??`Treino ${day.name}`, muscleGroups:mgs, exercises:dayExercises };
        });
        if (json.whyText) setWhyText(json.whyText);
        if (json.generationExplanation) setGenExplanation(json.generationExplanation);
        if (json.aiError) {
          setAiError("IA indisponível — usando algoritmo EDN padrão");
          preview = generateFallback(sortedDays, plan.days_per_week, plan.goal, exercises, experienceLevel, highBMI, excludedEx);
        } else {
          setAiError(null);
        }
      } else {
        // ── Fallback (res.ok is false — json not available) ──────────────────
        // Try to parse body for whyText if server sent partial JSON (e.g. 200 with aiError)
        try {
          const errJson = await res.json().catch(() => null);
          if (errJson?.whyText) setWhyText(errJson.whyText);
        } catch {}
        setAiError("IA indisponível — usando algoritmo EDN padrão");
        preview = generateFallback(sortedDays, plan.days_per_week, plan.goal, exercises, experienceLevel, highBMI, excludedEx);
      }

      setAutoPreview(preview);
      setExpandedDay(preview[0]?.dayId??null);
      setShowAutoDialog(true);
    } catch (err) {
      const fallback = generateFallback(sortedDays, plan.days_per_week, plan.goal, exercises, experienceLevel, highBMI, new Set<string>());
      setAiError("Erro na IA — usando algoritmo EDN padrão");
      setWhyText(null);
      setAutoPreview(fallback);
      setExpandedDay(fallback[0]?.dayId??null);
      setShowAutoDialog(true);
    } finally {
      setIsGenerating(false);
    }
  }

  // Onda 3 · T-07: prévia editável (remover e ajustar linhas antes de salvar).
  function updatePreview(dayId: string, idx: number, patch: Partial<Pick<AutoExercise, "sets" | "repsMin" | "repsMax" | "restSeconds">>) {
    setAutoPreview((prev) => prev.map((d) => d.dayId !== dayId ? d : { ...d, exercises: d.exercises.map((e, i) => i === idx ? { ...e, ...patch } : e) }));
  }
  function removeFromPreview(dayId: string, idx: number) {
    setAutoPreview((prev) => prev.map((d) => d.dayId !== dayId ? d : { ...d, exercises: d.exercises.filter((_, i) => i !== idx).map((e, i) => ({ ...e, orderIndex: i })) }));
  }
  const previewInvalid = autoPreview.some((d) => d.exercises.some((e) =>
    e.sets < PLAN_LIMITS.sets.min || e.sets > PLAN_LIMITS.sets.max || e.repsMin < PLAN_LIMITS.reps.min || e.repsMax > PLAN_LIMITS.reps.max || e.repsMin > e.repsMax || e.restSeconds < PLAN_LIMITS.rest.min || e.restSeconds > PLAN_LIMITS.rest.max));
  const previewCount = autoPreview.reduce((n, d) => n + d.exercises.length, 0);

  async function confirmAutoPopulate(activate = false) {
    if (!autoPreview.length || previewCount === 0 || previewInvalid) return;
    setIsConfirming(true);
    try {
      for (const dayPlan of autoPreview) {
        if (replaceExisting) {
          await supabase.from("workout_exercises").delete().eq("workout_day_id",dayPlan.dayId);
        }
        let startIdx = replaceExisting ? 0 : (plan?.workout_days?.find(d=>d.id===dayPlan.dayId)?.workout_exercises?.length??0);
        const inserts = dayPlan.exercises.map((ex,idx)=>({
          workout_day_id:dayPlan.dayId, exercise_id:ex.exerciseId, sets:ex.sets,
          reps_min:ex.repsMin, reps_max:ex.repsMax, rest_seconds:ex.restSeconds,
          // TR-03: as notes do gerador (Top Set, RIR, observações) eram
          // descartadas com notes:"" — a prescrição de intensidade sumia.
          order_index:startIdx+idx, notes:ex.notes??"",
        }));
        if (inserts.length) {
          const { data: inseridos, error } = await supabase.from("workout_exercises").insert(inserts).select("id, exercise_id, sets, reps_min, reps_max");
          if (error) throw error;
          // TR-03/TR-05/TR-19: a ESTRUTURA de séries é persistida junto do plano
          // (workout_exercise_sets). Sem isto, a execução caía no padrão e o RIR
          // prescrito pelo gerador nunca chegava ao atleta.
          const { data:{ user } } = await supabase.auth.getUser();
          if (user && inseridos?.length) {
            const setRows: Record<string, unknown>[] = [];
            for (const we of inseridos as { id:string; exercise_id:string; sets:number; reps_min:number|null; reps_max:number|null }[]) {
              const meta = allExercises.find((e: Exercise) => e.id === we.exercise_id) as (Exercise & { is_compound?:boolean|null })|undefined;
              defaultSets(we.sets ?? 3, { isCompound: meta?.is_compound ?? null, experience: athleteLevel }).forEach((d, i) => {
                setRows.push({
                  user_id:user.id, workout_exercise_id:we.id, position:i+1, set_type:d.setType,
                  reps_min:we.reps_min ?? null, reps_max:we.reps_max ?? null,
                  target_rir:Number(d.plannedRir), is_active:true, updated_at:new Date().toISOString(),
                });
              });
            }
            if (setRows.length) await supabase.from("workout_exercise_sets").insert(setRows);
          }
        }
      }
      if (activate) {
        const { data:{ user: u3 } } = await supabase.auth.getUser();
        if (u3) { const r = await activatePlan(supabase, u3.id, planId); if (r.error) toast.error(r.error); }
      }
      toast.success(activate ? "Treino montado e plano ativado!" : "Treino montado pelo Coach EDN!");
      setShowAutoDialog(false); loadPlan();
    } catch (err) {
      toast.error("Erro ao salvar treino");
    } finally {
      setIsConfirming(false);
    }
  }

  // ─── Render ───────────────────────────────────────────────────────────────
  if (loading) return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-48" /><Skeleton className="h-10 w-full" /><Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
  if (!plan) return (
    <div className="text-center py-20">
      <p className="text-zinc-400">Plano não encontrado</p>
      <Link href="/app/treinos"><Button variant="outline" className="mt-4">Voltar</Button></Link>
    </div>
  );

  const sortedDays = [...(plan.workout_days??[])].sort((a,b)=>a.order_index-b.order_index);
  const hasAnyExercise = sortedDays.some(d=>(d.workout_exercises?.length??0)>0);
  const existingExerciseCount = sortedDays.reduce((n,d)=>n+(d.workout_exercises?.length??0),0);

  // All exercises in the plan for the evolution view
  const allPlanExercises = sortedDays.flatMap(d=>
    ([...(d.workout_exercises??[])].sort((a,b)=>a.order_index-b.order_index) as WorkoutExerciseWithExercise[])
      .map(we=>we.exercise)
  );
  const uniquePlanExercises = allPlanExercises.filter((e,i,arr)=>arr.findIndex(x=>x.id===e.id)===i);

  return (
    <div className="space-y-6 animate-in fade-in-0 duration-300">
      {wave3 ? (
        <PlanEditor
          plan={plan}
          planId={planId}
          library={allExercises}
          reload={loadPlan}
          onGenerate={handleAutoPopulate}
          isGenerating={isGenerating}
          onAddExercise={(dayId) => setAddExerciseDialog(dayId)}
          exerciseHistory={exerciseHistory}
          showEvolution={showEvolution}
          loadingHistory={loadingHistory}
          onToggleEvolution={showEvolution ? () => setShowEvolution(false) : loadEvolution}
        />
      ) : (<>
      {/* ── Auto Progression Banner — Coach EDN V4 */}
      {plan?.id && <AutoProgressionBanner planId={plan.id} />}

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div>
        <Link href="/app/treinos" className="flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-300 transition-colors mb-3">
          <ChevronLeft className="h-4 w-4" />Treinos
        </Link>
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-zinc-100 break-words">{plan.name}</h1>
            {plan.description && <p className="text-sm text-zinc-400 mt-1">{plan.description}</p>}
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <Badge variant="secondary" className="whitespace-nowrap">{plan.days_per_week}x por semana</Badge>
              <Badge variant="outline">{GOAL_LABELS[plan.goal as keyof typeof GOAL_LABELS] ?? plan.goal}</Badge>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button onClick={handleAutoPopulate} loading={isGenerating} className="gap-2" variant="outline">
              <Sparkles className="h-4 w-4 text-edn-primary" />Montar com Coach EDN
            </Button>
            <Button onClick={()=>setShowDeleteDialog(true)} variant="outline" size="icon" aria-label="Excluir plano" title="Excluir plano" className="text-zinc-500 hover:text-red-400 hover:border-red-500/30">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* ── Tabs per day ───────────────────────────────────────────────────── */}
      {sortedDays.length === 0 ? (
        <div className="text-center py-12 rounded-xl border border-dashed border-zinc-700 bg-zinc-900/50">
          <p className="text-zinc-500">Nenhuma divisão encontrada</p>
        </div>
      ) : (
        <Tabs defaultValue={sortedDays[0]?.id}>
          <TabsList className="flex gap-1 flex-wrap h-auto">
            {sortedDays.map(day=>(
              <TabsTrigger key={day.id} value={day.id} className="text-xs">{day.name}</TabsTrigger>
            ))}
          </TabsList>

          {sortedDays.map(day => {
            const dayExs = ([...(day.workout_exercises??[])].sort((a,b)=>a.order_index-b.order_index)) as WorkoutExerciseWithExercise[];
            return (
              <TabsContent key={day.id} value={day.id} className="space-y-3">
                <Link href={`/app/treinos/${planId}/executar?day=${day.id}`}>
                  <Button className="w-full gap-2"><Play className="h-4 w-4" />Iniciar {day.name}</Button>
                </Link>

                {dayExs.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-700 bg-zinc-900/50 p-8 text-center">
                    <Dumbbell className="h-8 w-8 text-zinc-600 mx-auto mb-3" />
                    <p className="text-sm text-zinc-400 mb-3">Nenhum exercício neste treino ainda</p>
                    <Button variant="outline" size="sm" className="gap-2" onClick={handleAutoPopulate} loading={isGenerating}>
                      <Sparkles className="h-3.5 w-3.5 text-edn-primary" />Montar com Coach EDN
                    </Button>
                  </div>
                ) : (
                  <MotionListController>
                  <div className="space-y-2">
                    {dayExs.map((we,idx) => {
                      const hist = exerciseHistory[we.exercise_id];
                      return (
                        <div key={we.id} className="rounded-lg border border-zinc-800 bg-zinc-900 hover:border-zinc-700 transition-colors">
                          <DayExerciseMotion exercise={we.exercise} media={motionMedia.map.get(we.exercise_id) ?? []} first={idx===0} />
                          <div className="flex items-center gap-3 p-4">
                            <span className="text-xs font-bold text-zinc-600 w-5 text-center shrink-0">{idx+1}</span>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-medium text-zinc-100 text-sm min-w-0 basis-full sm:basis-0 sm:flex-1">{we.exercise.name}</p>
                              <ExercisePreferenceToggle exerciseId={we.exercise.id} exerciseName={we.exercise.name} />
                            </div>
                              <span className={cn("inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold border mt-1",
                                MUSCLE_GROUP_COLORS[we.exercise.muscle_group])}>
                                {MUSCLE_GROUP_LABELS[we.exercise.muscle_group]}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <div className="text-right">
                                <p className="text-sm font-semibold text-zinc-100">{we.sets} × {we.reps_min}–{we.reps_max}</p>
                                <div className="flex items-center gap-1 text-[11px] text-zinc-500 justify-end">
                                  <Clock className="h-2.5 w-2.5" />{we.rest_seconds}s
                                </div>
                              </div>
                              <button onClick={()=>removeExercise(we.id)} aria-label="Remover exercício" title="Remover exercício" className="min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-600 hover:text-red-400 transition-colors">
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                          {/* Progression mini-history */}
                          {hist && hist.length > 0 && showEvolution && (
                            <div className="border-t border-zinc-800 px-4 pb-3 pt-2">
                              <div className="flex items-center gap-1.5 mb-1.5">
                                <TrendingUp className="h-3 w-3 text-green-400" />
                                <span className="text-xs text-zinc-500 font-medium">Série principal · últimas sessões</span>
                              </div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {[...hist].reverse().map((entry,i)=>(
                                  <span key={i} className="text-[10px] bg-zinc-800 text-zinc-300 rounded px-1.5 py-0.5 font-mono">
                                    {entry.weight_kg}kg×{entry.reps}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  </MotionListController>
                )}

                <Button variant="outline" className="w-full gap-2" onClick={()=>setAddExerciseDialog(day.id)}>
                  <Plus className="h-4 w-4" />Adicionar Exercício
                </Button>
              </TabsContent>
            );
          })}
        </Tabs>
      )}

      {/* ── Evolution toggle button ────────────────────────────────────────── */}
      {hasAnyExercise && (
        <Button
          variant="outline"
          className="w-full gap-2"
          onClick={showEvolution ? ()=>setShowEvolution(false) : loadEvolution}
          loading={loadingHistory}
        >
          {showEvolution
            ? <><ChevronUp className="h-4 w-4" />Ocultar Evolução</>
            : <><BarChart2 className="h-4 w-4 text-green-400" />Ver Evolução do Treino</>
          }
        </Button>
      )}

      {/* ── Evolution panel (no history yet) ─────────────────────────────── */}
      {showEvolution && hasAnyExercise && Object.keys(exerciseHistory).length === 0 && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 text-center">
          <BarChart2 className="h-8 w-8 text-zinc-600 mx-auto mb-3" />
          <p className="text-sm text-zinc-400">Nenhuma sessão registrada ainda.</p>
          <p className="text-xs text-zinc-600 mt-1">Complete treinos para ver a evolução da série principal.</p>
        </div>
      )}
      </>)}

      {/* ── Manual Add Dialog ──────────────────────────────────────────────── */}
      <Dialog open={!!addExerciseDialog} onOpenChange={open=>!open&&setAddExerciseDialog(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Adicionar Exercício</DialogTitle></DialogHeader>
          <div className="space-y-4 mt-2">
            <div className="space-y-1.5">
              <Label htmlFor="ex-search">Exercício</Label>
              <Input id="ex-search" placeholder="Buscar por nome..." value={exSearch} onChange={e=>setExSearch(e.target.value)} />
              <div className="max-h-52 overflow-y-auto rounded-lg border border-zinc-800 divide-y divide-zinc-800/60">
                {allExercises.filter(ex=>ex.name.toLowerCase().includes(exSearch.trim().toLowerCase())).slice(0,120).map(ex=>(
                  <button key={ex.id} type="button" onClick={()=>setSelectedExerciseId(ex.id)}
                    className={cn("w-full text-left px-3 py-2 text-sm flex items-center justify-between gap-2 transition-colors",
                      selectedExerciseId===ex.id ? "bg-edn-primary/15 text-edn-primary-soft" : "text-zinc-300 hover:bg-zinc-800")}>
                    <span className="truncate">{ex.name} <span className="text-zinc-500">· {MUSCLE_GROUP_LABELS[ex.muscle_group]}</span></span>
                    {ex.youtube_url && <PlayCircle className="h-3.5 w-3.5 text-zinc-500 shrink-0" />}
                  </button>
                ))}
                {allExercises.filter(ex=>ex.name.toLowerCase().includes(exSearch.trim().toLowerCase())).length===0 && (
                  <p className="px-3 py-3 text-xs text-zinc-500 text-center">Nenhum exercício encontrado.</p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label htmlFor="ex-sets">Séries</Label><Input id="ex-sets" type="number" value={sets} onChange={e=>setSets(Number(e.target.value))} min={1} max={10}/></div>
              <div className="space-y-1.5"><Label htmlFor="ex-rest">Descanso (seg)</Label><Input id="ex-rest" type="number" value={restSeconds} onChange={e=>setRestSeconds(Number(e.target.value))} min={30} max={300} step={15}/></div>
              <div className="space-y-1.5"><Label htmlFor="ex-reps-min">Reps mín</Label><Input id="ex-reps-min" type="number" value={repsMin} onChange={e=>setRepsMin(Number(e.target.value))} min={1} max={30}/></div>
              <div className="space-y-1.5"><Label htmlFor="ex-reps-max">Reps máx</Label><Input id="ex-reps-max" type="number" value={repsMax} onChange={e=>setRepsMax(Number(e.target.value))} min={1} max={30}/></div>
            </div>
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={()=>setAddExerciseDialog(null)}>Cancelar</Button>
              <Button className="flex-1" disabled={!selectedExerciseId} onClick={()=>addExerciseDialog&&addExercise(addExerciseDialog)}>Adicionar</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Delete Confirmation Dialog ─────────────────────────────────────── */}
      <Dialog open={showDeleteDialog} onOpenChange={open=>!open&&setShowDeleteDialog(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir plano de treino</DialogTitle>
            <DialogDescription>
              O plano <strong className="text-zinc-100">&ldquo;{plan.name}&rdquo;</strong> e seus dias serão excluídos. Os treinos já realizados continuam no seu histórico. Essa ação não pode ser desfeita.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-3 mt-4">
            <Button variant="outline" className="flex-1" onClick={()=>setShowDeleteDialog(false)} disabled={isDeleting}>Cancelar</Button>
            <Button variant="destructive" className="flex-1 gap-2" onClick={deletePlan} loading={isDeleting}>
              <Trash2 className="h-4 w-4" />Excluir plano
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── AI Auto-populate Preview Dialog ───────────────────────────────── */}
      <Dialog open={showAutoDialog} onOpenChange={open=>{ if(!open){ setShowAutoDialog(false); } }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-edn-primary" />Treino Coach EDN
            </DialogTitle>
            <DialogDescription>
              Divisão {plan.days_per_week}x/semana · <span>{GOAL_LABELS[plan.goal as keyof typeof GOAL_LABELS] ?? plan.goal}</span>
            </DialogDescription>
          </DialogHeader>

          {biometricNote && (
            <div className="flex items-start gap-2 rounded-lg bg-edn-primary/10 border border-edn-primary/20 p-3 text-xs text-edn-primary-soft">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" /><span>{biometricNote}</span>
            </div>
          )}

          {aiError && (
            <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-500/20 p-3 text-xs text-amber-300">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" /><span>{aiError}</span>
            </div>
          )}

          {/* ── V3.2 Por que este treino? ──────────────────────────────────── */}
          {(whyText || genExplanation) && (
            <details className="group rounded-xl border border-emerald-500/25 bg-emerald-600/5 overflow-hidden">
              <summary className="flex items-center gap-2 px-4 py-3 cursor-pointer select-none text-xs font-semibold text-emerald-400 hover:bg-emerald-600/10 transition-colors list-none">
                <span className="text-base" aria-hidden="true">🧠</span>
                <span>Por que este treino foi criado?</span>
                <span className="ml-auto text-zinc-500 group-open:rotate-180 transition-transform">▾</span>
              </summary>
              <div className="px-4 pb-4 pt-1 space-y-2">
                {genExplanation ? (
                  <GenerationExplanationCard exp={genExplanation} />
                ) : (
                  (whyText ?? '').split('\n\n').map((line, i) => (
                    <p key={i} className="text-[11px] text-zinc-300 leading-relaxed"
                      dangerouslySetInnerHTML={{ __html: line.replace(/\*\*(.*?)\*\*/g, '<strong class="text-zinc-100">$1</strong>') }}
                    />
                  ))
                )}
              </div>
            </details>
          )}

          {hasAnyExercise && (
            <div className={cn("rounded-lg border p-3 space-y-2", replaceExisting ? "bg-red-500/5 border-red-500/30" : "bg-zinc-800/50 border-zinc-700")}>
              <div className="flex items-center gap-3">
                <input type="checkbox" id="replace" checked={replaceExisting} onChange={e=>setReplaceExisting(e.target.checked)} className="h-4 w-4 accent-edn-primary"/>
                <label htmlFor="replace" className="text-xs text-zinc-400 cursor-pointer">
                  Substituir exercícios existentes
                </label>
              </div>
              {replaceExisting && (
                <p role="alert" className="text-xs text-red-300 pl-7">
                  Isso remove os {existingExerciseCount} exercícios atuais de todos os dias. Essa ação não pode ser desfeita.
                </p>
              )}
            </div>
          )}

          <div className="space-y-2">
            {autoPreview.map(dayPlan=>(
              <div key={dayPlan.dayId} className="rounded-lg border border-zinc-800 overflow-hidden">
                <button className="w-full flex items-center justify-between p-3 bg-zinc-900 hover:bg-zinc-800 transition-colors text-left"
                  onClick={()=>setExpandedDay(expandedDay===dayPlan.dayId?null:dayPlan.dayId)}>
                  <div>
                    <span className="text-sm font-semibold text-zinc-100">{dayPlan.dayName}</span>
                    <span className="text-xs text-zinc-500 ml-2">{dayPlan.focusLabel}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-zinc-500">{dayPlan.exercises.length} exercícios</span>
                    {expandedDay===dayPlan.dayId ? <ChevronUp className="h-4 w-4 text-zinc-500"/> : <ChevronDown className="h-4 w-4 text-zinc-500"/>}
                  </div>
                </button>
                {expandedDay===dayPlan.dayId && (
                  <div className="divide-y divide-zinc-800/50">
                    {dayPlan.exercises.map((ex,idx)=>(
                      <div key={`${ex.exerciseId}-${idx}`} className="px-3 py-2.5 bg-zinc-950/50">
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-zinc-600 w-4 text-center">{idx+1}</span>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-zinc-200">{ex.exerciseName}</p>
                            <span className={cn("inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold border mt-0.5",
                              MUSCLE_GROUP_COLORS[ex.muscleGroup])}>
                              {MUSCLE_GROUP_LABELS[ex.muscleGroup]}
                            </span>
                          </div>
                          {wave3 ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <label className="sr-only" htmlFor={`pv-${dayPlan.dayId}-${idx}-s`}>Séries</label>
                              <input id={`pv-${dayPlan.dayId}-${idx}-s`} inputMode="numeric" value={ex.sets} onChange={e=>updatePreview(dayPlan.dayId, idx, { sets: Number(e.target.value.replace(/\D/g,""))||0 })} className="h-10 w-10 rounded-lg border border-zinc-700 bg-zinc-900 text-center text-sm text-zinc-100" />
                              <span className="text-xs text-zinc-500">×</span>
                              <label className="sr-only" htmlFor={`pv-${dayPlan.dayId}-${idx}-a`}>Repetições mínimas</label>
                              <input id={`pv-${dayPlan.dayId}-${idx}-a`} inputMode="numeric" value={ex.repsMin} onChange={e=>updatePreview(dayPlan.dayId, idx, { repsMin: Number(e.target.value.replace(/\D/g,""))||0 })} className={cn("h-10 w-10 rounded-lg border bg-zinc-900 text-center text-sm text-zinc-100", ex.repsMin>ex.repsMax?"border-edn-danger":"border-zinc-700")} />
                              <span className="text-xs text-zinc-500">–</span>
                              <label className="sr-only" htmlFor={`pv-${dayPlan.dayId}-${idx}-b`}>Repetições máximas</label>
                              <input id={`pv-${dayPlan.dayId}-${idx}-b`} inputMode="numeric" value={ex.repsMax} onChange={e=>updatePreview(dayPlan.dayId, idx, { repsMax: Number(e.target.value.replace(/\D/g,""))||0 })} className={cn("h-10 w-10 rounded-lg border bg-zinc-900 text-center text-sm text-zinc-100", ex.repsMin>ex.repsMax?"border-edn-danger":"border-zinc-700")} />
                              <button type="button" onClick={()=>removeFromPreview(dayPlan.dayId, idx)} aria-label={`Remover ${ex.exerciseName} da prévia`} className="ml-1 flex h-10 w-10 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-800 hover:text-edn-danger"><RemoveIcon className="h-4 w-4" aria-hidden /></button>
                            </div>
                          ) : (
                          <div className="text-right shrink-0">
                            <p className="text-xs font-semibold text-zinc-300">{ex.sets} × {ex.repsMin}–{ex.repsMax}</p>
                            <p className="text-[10px] text-zinc-600">{ex.restSeconds}s</p>
                          </div>
                          )}
                        </div>
                        {ex.notes && (
                          <p className="text-[10px] text-zinc-600 mt-1 ml-7 italic">{ex.notes}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {wave3 ? (
            <div className="space-y-2 pt-2">
              {previewInvalid && <p role="alert" className="text-xs text-edn-danger-soft">Confira séries (1–10) e repetições (1–30, mínimo ≤ máximo) antes de salvar.</p>}
              {previewCount === 0 && <p className="text-xs text-zinc-500">A prévia ficou vazia. Cancele ou monte de novo.</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button variant="outline" className="flex-1 min-h-[44px]" onClick={()=>setShowAutoDialog(false)} disabled={isConfirming}>Cancelar</Button>
                {!plan.is_active && (
                  <Button variant="secondary" className="flex-1 min-h-[44px]" onClick={()=>confirmAutoPopulate(false)} disabled={isConfirming || previewInvalid || previewCount===0}>Salvar sem ativar</Button>
                )}
                <Button className="flex-1 gap-2 min-h-[44px]" onClick={()=>confirmAutoPopulate(!plan.is_active)} loading={isConfirming} disabled={previewInvalid || previewCount===0}>
                  <Sparkles className="h-4 w-4" aria-hidden />{plan.is_active ? (replaceExisting && hasAnyExercise ? "Substituir e salvar" : "Salvar no plano") : "Salvar e ativar"}
                </Button>
              </div>
            </div>
          ) : (
          <div className="flex gap-3 pt-2">
            <Button variant="outline" className="flex-1" onClick={()=>setShowAutoDialog(false)} disabled={isConfirming}>Cancelar</Button>
            <Button className="flex-1 gap-2" onClick={()=>confirmAutoPopulate()} loading={isConfirming}>
              <Sparkles className="h-4 w-4" />{replaceExisting && hasAnyExercise ? "Substituir e adicionar" : "Confirmar e adicionar"}
            </Button>
          </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Fase 24 · `mini` por exercício do dia, um loop por vez; o primeiro começa ativo (08 §5).
// Sem mídia aprovada (ou flag desligada) não renderiza nada: a lista fica igual a hoje.
function DayExerciseMotion({ exercise, media, first }: { exercise: Exercise; media: ExerciseMotionMedia[]; first: boolean }) {
  const item = useMotionListItem(exercise.id);
  const hasMedia = media.length > 0;
  useEffect(() => {
    if (first && hasMedia) item.activate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, hasMedia]);
  if (!hasMedia) return null;
  return (
    <div ref={item.ref} className="px-4 pt-3" onPointerEnter={item.activate}>
      <ExerciseDemo exercise={exercise} media={media} variant="mini" active={item.active} />
    </div>
  );
}
