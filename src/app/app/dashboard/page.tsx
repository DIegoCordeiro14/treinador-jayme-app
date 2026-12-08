import { redirect } from "next/navigation";
import Link from "next/link";
import {
  Flame,
  BarChart2,
  Calendar,
  Scale,
  Plus,
  Clock,
  Dumbbell,
  ChevronRight,
  Bot,
  CheckCircle2,
  Circle,
  TrendingUp,
  Moon,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { essentialComplete } from "@/lib/profile/completion";
import { StatsCard } from "@/components/dashboard/stats-card";
import { WorkoutTodayClient } from "@/components/dashboard/workout-today-client";
import { WeeklyCalendarStrip } from "@/components/dashboard/weekly-calendar-strip";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  getGreeting,
  formatDuration,
  formatWeight,
  formatVolume,
} from "@/lib/utils";
import {
  startOfWeek,
  endOfWeek,
  startOfMonth,
  subDays,
  isWithinInterval,
  isSameDay,
  parseISO,
  format,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { GOAL_LABELS } from "@/types";
import { DailyBriefingPanel } from "@/components/dashboard/daily-briefing-panel";
import { AthleteCentral } from "@/components/dashboard/athlete-central";
import { SafetyStatusCard } from "@/components/edn/safety-status-card";
import { ThreeLayerPanel } from "@/components/dashboard/three-layer-panel";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import {
  HomeGreeting,
  NextActionWithWeight,
  ActionStatCard,
  WeightStatCard,
  RetryBlock,
  Disclosure,
} from "@/components/dashboard/home-blocks";
import { uxWave } from "@/lib/ux-flags";
import { familyOfRow, originLabel } from "@/components/calendar/activity-ui";
import { labelOf } from "@/lib/sports/catalog";
import { goalFamilyOf, GOAL_FAMILY_LABEL } from "@/lib/sports/metrics";
import type { WorkoutSession, WorkoutPlan, WorkoutDay } from "@/types";

export const dynamic = "force-dynamic";

/** Resultado de consulta com erro preservado por bloco (DD-4): o bloco mostra "tentar de novo" em vez de sumir. */
type Q<T> = { data: T | null; error: boolean };
// `data: T` (não `T | null`) para a inferência funcionar com a união de respostas do PostgREST.
async function q<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<Q<NonNullable<T>>> {
  try {
    const r = await p;
    if (r.error) console.error("[dashboard]", r.error);
    return { data: (r.data ?? null) as NonNullable<T> | null, error: !!r.error };
  } catch (e) {
    console.error("[dashboard]", e);
    return { data: null, error: true };
  }
}

export default async function DashboardPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const today = new Date();
  const weekStart = startOfWeek(today, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(today, { weekStartsOn: 1 });
  const monthStart = startOfMonth(today);
  const tz = "America/Sao_Paulo";
  const todayLocal = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(today);

  // Uma rodada só (DD-5): a bioimpedância é consultada uma vez; sessões suficientes para a sequência (DD-6).
  const [profileQ, sessionsQ, planQ, bioQ, measQ, logQ, foodQ, sleepQ, cardioQ, cardioLastQ] = await Promise.all([
    q(supabase.from("profiles").select("*").eq("id", user.id).single()),
    q(supabase
      .from("workout_sessions")
      .select(`*, workout_day:workout_days(name, order_index)`)
      .eq("user_id", user.id)
      .order("started_at", { ascending: false })
      .limit(60)),
    q(supabase
      .from("workout_plans")
      .select(`*, workout_days(*, workout_exercises(*, exercise:exercises(*)))`)
      .eq("user_id", user.id)
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()),
    q(supabase
      .from("bioimpedance_data")
      .select("weight_kg, bmi, body_fat_pct, skeletal_muscle_mass_kg, lean_mass_kg, measured_at")
      .eq("user_id", user.id)
      .order("measured_at", { ascending: false })
      .limit(1)
      .maybeSingle()),
    q(supabase.from("body_measurements").select("weight_kg, date").eq("user_id", user.id).order("date", { ascending: false }).limit(1).maybeSingle()),
    q(supabase.from("body_weight_logs").select("weight_kg, log_date").eq("user_id", user.id).order("log_date", { ascending: false }).limit(1).maybeSingle()),
    q(supabase.from("food_logs").select("calories_kcal, protein_g").eq("user_id", user.id).eq("log_date", todayLocal)),
    q(supabase.from("wearable_metrics").select("sleep_hours, recorded_at, source").eq("user_id", user.id).not("sleep_hours", "is", null).order("recorded_at", { ascending: false }).limit(1).maybeSingle()),
    // CW-10: tipo e modalidade para o card "Atividades" agrupar por família (modality_id vem da migração multiesporte)
    q(supabase.from("cardio_sessions").select("distance_km, duration_min, performed_at, created_at, type, modality_id").eq("user_id", user.id).is("deleted_at", null).or(`performed_at.gte.${weekStart.toISOString()},and(performed_at.is.null,created_at.gte.${weekStart.toISOString()})`)),
    // CW-10: última atividade (pode ser de semanas atrás) com origem
    q(supabase.from("cardio_sessions").select("type, modality_id, performed_at, created_at, source_provider, source_transport").eq("user_id", user.id).is("deleted_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle()),
  ]);

  const profile = profileQ.data as (Record<string, unknown> & { name?: string | null; weekly_frequency?: number | null; calorie_target?: number | null; profile_completion_pct?: number | null }) | null;

  // Onda 7 (18 O-01): sem o Nível 1 da anamnese, o Início mandaria para um gate de 80 % sem explicar.
  // Quem acabou de entrar vai para os 4 passos; "Fazer depois" (cookie de 7 dias) libera o Início.
  if (uxWave(7) && profile && !profileQ.error && !essentialComplete(profile as Parameters<typeof essentialComplete>[0])) {
    const later = cookies().get("edn_onb_later")?.value === "1";
    if (!later) redirect("/app/onboarding");
  }
  const typedSessions = (sessionsQ.data ?? []) as WorkoutSession[];
  const typedPlan = planQ.data as WorkoutPlan | null;
  const latestBio = bioQ.data;
  const latestMeasurement = measQ.data;
  const latestWeightLog = logQ.data;

  const weeklySessions = typedSessions.filter((s) => {
    const d = parseISO(s.started_at);
    return isWithinInterval(d, { start: weekStart, end: weekEnd });
  });
  const monthlySessions = typedSessions.filter((s) => parseISO(s.started_at) >= monthStart);
  const weeklyVolume = weeklySessions.reduce((sum, s) => sum + (s.total_volume_kg ?? 0), 0);

  let streak = 0;
  let checkDate = new Date(today);
  // Se ainda não treinou hoje, conta a partir de ontem — o dia de hoje ainda não acabou.
  const trainedToday = typedSessions.some((s) => isSameDay(parseISO(s.started_at), today));
  if (!trainedToday) checkDate = subDays(checkDate, 1);
  while (true) {
    const hasWorkout = typedSessions.some((s) => isSameDay(parseISO(s.started_at), checkDate));
    if (!hasWorkout) break;
    streak++;
    checkDate = subDays(checkDate, 1);
  }

  // Peso atual = medição mais RECENTE entre as três fontes, com fonte e data (QW-02).
  const weightCands: { w: number; t: number; iso: string; src: string }[] = [];
  if (latestBio?.weight_kg != null) weightCands.push({ w: Number(latestBio.weight_kg), t: new Date(latestBio.measured_at).getTime(), iso: latestBio.measured_at, src: "bioimpedância" });
  if (latestMeasurement?.weight_kg != null) weightCands.push({ w: Number(latestMeasurement.weight_kg), t: new Date(latestMeasurement.date).getTime(), iso: latestMeasurement.date, src: "medidas" });
  if (latestWeightLog?.weight_kg != null) weightCands.push({ w: Number(latestWeightLog.weight_kg), t: new Date(latestWeightLog.log_date).getTime(), iso: latestWeightLog.log_date, src: "registro manual" });
  weightCands.sort((a, b) => b.t - a.t);
  const latestWeight = weightCands[0] ?? null;
  const latestWeightKg = latestWeight?.w ?? null;
  const ago = (iso?: string | null) => { if (!iso) return ""; const d = Math.floor((today.getTime() - new Date(iso).getTime()) / 86400000); return d <= 0 ? "hoje" : d === 1 ? "ontem" : `há ${d} dias`; };
  const weightStaleDays = latestWeight ? Math.floor((today.getTime() - latestWeight.t) / 86400000) : null;
  const weightSource = latestWeight ? `${latestWeight.src.charAt(0).toUpperCase() + latestWeight.src.slice(1)} · ${ago(latestWeight.iso)}` : undefined;

  const todayDayOfWeek = today.getDay();
  let todayWorkoutDay: WorkoutDay | null = null;
  if (typedPlan && typedPlan.workout_days) {
    const sortedDays = [...typedPlan.workout_days].sort((a, b) => a.order_index - b.order_index);
    const schedule = (typedPlan as unknown as { schedule_config?: { pattern?: number[]; day_assignments?: Record<string, string> } | null }).schedule_config;
    const ednDay = todayDayOfWeek === 0 ? 7 : todayDayOfWeek;
    if (schedule?.pattern?.length) {
      if (schedule.pattern.includes(ednDay)) {
        const label = schedule.day_assignments?.[String(ednDay)] ?? null;
        const norm = (x: string) => x.toLowerCase().trim();
        let matchedDay = label ? sortedDays.find((d) => norm(d.name) === norm(label) || norm(d.name).includes(norm(label)) || norm(label).includes(norm(d.name))) ?? null : null;
        if (!matchedDay) {
          const idx = [...schedule.pattern].sort((a, b) => a - b).indexOf(ednDay);
          matchedDay = sortedDays[idx % sortedDays.length] ?? null;
        }
        todayWorkoutDay = matchedDay;
      }
    } else {
      todayWorkoutDay = sortedDays.find((d) => d.day_of_week === todayDayOfWeek) ?? null;
    }
  }

  const recentSessions = typedSessions.slice(0, 3);
  const lastSessionAt = typedSessions[0]?.started_at ? parseISO(typedSessions[0].started_at) : null;
  const daysSinceLast = lastSessionAt ? Math.floor((today.getTime() - lastSessionAt.getTime()) / 86400000) : null;
  const lastHint = daysSinceLast == null ? "nenhum treino registrado" : daysSinceLast === 0 ? "treinou hoje" : `último treino há ${daysSinceLast} ${daysSinceLast === 1 ? "dia" : "dias"}`;
  const firstSteps = [
    { label: "Perfil configurado", done: !!profile?.name, href: "/app/perfil" },
    { label: "Peso registrado", done: !!latestWeightKg, href: "/app/evolucao?tab=peso" },
    { label: "Plano de treino criado", done: !!typedPlan, href: "/app/treinos" },
    { label: "Primeiro treino concluído", done: typedSessions.length > 0, href: todayWorkoutDay ? `/app/treinos/${typedPlan?.id}/executar?day=${todayWorkoutDay.id}` : "/app/treinos" },
  ];

  const foodToday = foodQ.data ?? [];
  const sleepRow = sleepQ.data;
  const cardioWeek = cardioQ.data ?? [];
  const kcalToday = Math.round(foodToday.reduce((acc, r) => acc + (r.calories_kcal ?? 0), 0));
  const protToday = Math.round(foodToday.reduce((acc, r) => acc + (r.protein_g ?? 0), 0));
  const kcalTarget = profile?.calorie_target ?? null;
  const kmWeek = Math.round(cardioWeek.reduce((acc, r) => acc + Number(r.distance_km ?? 0), 0) * 10) / 10;
  // CW-10: resumo da semana por família (corrida em km, bike em km, natação em m, outras em min) + última atividade
  const famWeek: Record<string, { km: number; min: number; n: number }> = {};
  for (const r of cardioWeek as Array<{ distance_km: number | null; duration_min: number | null; type: string | null; modality_id?: string | null }>) {
    const f = goalFamilyOf(familyOfRow(r).modalityId);
    const acc = (famWeek[f] ??= { km: 0, min: 0, n: 0 });
    acc.km += Number(r.distance_km ?? 0); acc.min += Number(r.duration_min ?? 0); acc.n += 1;
  }
  const famLine = (["running", "cycling", "swim", "other"] as const)
    .filter((f) => famWeek[f])
    .map((f) => f === "swim" ? `${GOAL_FAMILY_LABEL[f]} ${Math.round(famWeek[f].km * 1000).toLocaleString("pt-BR")} m` : f === "other" ? `${famWeek[f].n} ${famWeek[f].n === 1 ? "outra" : "outras"}` : `${GOAL_FAMILY_LABEL[f]} ${famWeek[f].km.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`)
    .join(" · ");
  const lastAct = cardioLastQ.data as { type: string | null; modality_id?: string | null; performed_at: string | null; created_at: string; source_provider?: string | null; source_transport?: string | null } | null;
  const lastLine = lastAct
    ? `Última: ${lastAct.modality_id ? labelOf(lastAct.modality_id) : (lastAct.type ?? "atividade")} · ${format(new Date(lastAct.performed_at ?? lastAct.created_at), "EEE dd/MM", { locale: ptBR })} · ${originLabel(lastAct.source_provider, lastAct.source_transport)}`
    : null;
  const runKmWeek = famWeek.running?.km ?? 0;
  const startHref = typedPlan && todayWorkoutDay ? `/app/treinos/${typedPlan.id}/executar?day=${todayWorkoutDay.id}` : "/app/treinos";
  const fmt1 = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const firstName = profile?.name?.split(" ")[0] ?? "atleta";

  /* ═══════════════════════ Início V2 (Onda 2, atrás de NEXT_PUBLIC_UX_WAVE_2) ═══════════════════════ */
  if (uxWave(2)) {
    const bioLine = latestBio?.weight_kg != null && latestBio.measured_at
      ? `Composição corporal: bioimpedância de ${format(parseISO(String(latestBio.measured_at)), "dd/MM")} (${fmt1(Number(latestBio.weight_kg))} kg na época)`
      : undefined;
    const sleepH = sleepRow?.sleep_hours != null ? Number(sleepRow.sleep_hours) : null;
    const recoveryLabel = sleepH == null ? "—" : sleepH >= 7 ? "boa" : sleepH >= 6 ? "atenção" : "baixa";

    return (
      <div className="space-y-5">
        <PageHeader title="Início" visuallyHidden />

        {/* Nível 1 · HOJE: saudação (data no aparelho) + um só card com um só "Iniciar treino" */}
        <section aria-label="Hoje" className="space-y-3">
          <HomeGreeting firstName={firstName} />
          {planQ.error ? (
            <RetryBlock title="O treino de hoje não carregou" size="md" />
          ) : typedPlan ? (
            <WorkoutTodayClient plan={typedPlan} />
          ) : (
            <EmptyState
              icon={Dumbbell}
              title="Vamos montar seu plano"
              description="Crie ou importe um plano para o Início mostrar o treino de cada dia."
              actions={[{ label: "Montar plano", href: "/app/treinos" }, { label: "Importar", href: "/app/treinos/importar", variant: "outline" }]}
            />
          )}
        </section>

        {/* Nível 1 · UMA próxima ação */}
        <NextActionWithWeight
          plan={typedPlan as unknown as { workout_days?: unknown[] | null; schedule_config?: unknown } | null}
          trainedToday={trainedToday}
          proteinTodayG={protToday}
          proteinTargetG={null}
          mealsToday={foodToday.length}
          weightStaleDays={weightStaleDays}
          profileIncomplete={(profile?.profile_completion_pct ?? 100) < 80}
        />

        {/* Nível 1 · 4 cards que fazem alguma coisa */}
        <section aria-label="Resumo de hoje" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {logQ.error && bioQ.error && measQ.error ? (
            <RetryBlock title="Peso não carregou" />
          ) : (
            <WeightStatCard value={latestWeightKg ? formatWeight(latestWeightKg) : "—"} source={weightSource} bioLine={bioLine} />
          )}
          {foodQ.error ? (
            <RetryBlock title="Nutrição não carregou" />
          ) : (
            <ActionStatCard
              href="/app/nutricao"
              action="Registrar"
              label="Nutrição"
              value={kcalTarget ? `${kcalToday.toLocaleString("pt-BR")} / ${kcalTarget.toLocaleString("pt-BR")}` : kcalToday ? `${kcalToday.toLocaleString("pt-BR")} kcal` : "—"}
              hint={kcalTarget ? `kcal · faltam ${Math.max(0, kcalTarget - kcalToday).toLocaleString("pt-BR")} · ${protToday} g proteína` : kcalToday ? `${protToday} g proteína` : "nada registrado hoje"}
              progress={kcalTarget && kcalToday ? Math.min(100, Math.round((kcalToday / kcalTarget) * 100)) : undefined}
              icon={<TrendingUp className="h-4 w-4" />}
              color="nutrition"
            />
          )}
          {sleepQ.error ? (
            <RetryBlock title="Recuperação não carregou" />
          ) : (
            <ActionStatCard
              href="/app/evolucao"
              action="Ver"
              label="Recuperação"
              value={recoveryLabel}
              hint={sleepH != null ? `${fmt1(sleepH)} h de sono na última noite` : "sem relógio conectado"}
              source={sleepRow?.recorded_at ? `Relógio · ${ago(sleepRow.recorded_at)}` : undefined}
              icon={<Moon className="h-4 w-4" />}
              color="purple"
            />
          )}
          {cardioQ.error ? (
            <RetryBlock title="Cardio não carregou" />
          ) : (
            <ActionStatCard
              href="/app/cardio"
              action="Ver"
              label="Atividades"
              value={runKmWeek ? `${fmt1(runKmWeek)} km` : cardioWeek.length ? `${cardioWeek.length}` : "—"}
              hint={cardioWeek.length ? `${runKmWeek ? "de corrida · " : `${cardioWeek.length === 1 ? "atividade" : "atividades"} · `}${famLine}` : lastLine ?? "nenhuma atividade na semana"}
              source={cardioWeek.length ? lastLine ?? undefined : undefined}
              icon={<Flame className="h-4 w-4" />}
              color="cardio"
            />
          )}
        </section>

        {/* Semana (dias clicáveis → Calendário) */}
        {sessionsQ.error ? <RetryBlock title="A semana não carregou" /> : <WeeklyCalendarStrip sessions={typedSessions} weeklyGoal={profile?.weekly_frequency ?? null} />}

        {firstSteps.some((s) => !s.done) && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-200">
              <TrendingUp className="h-4 w-4 text-edn-primary" aria-hidden="true" /> Primeiros passos
            </p>
            <div className="space-y-1">
              {firstSteps.map((step) => (
                <Link key={step.label} href={step.href} className="group flex min-h-[44px] items-center gap-3">
                  {step.done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-edn-success" aria-label="Feito" /> : <Circle className="h-4 w-4 shrink-0 text-zinc-500 transition-colors group-hover:text-zinc-300" aria-label="Pendente" />}
                  <span className={step.done ? "text-sm text-zinc-500 line-through" : "text-sm text-zinc-200 transition-colors group-hover:text-zinc-100"}>{step.label}</span>
                </Link>
              ))}
            </div>
          </div>
        )}

        <SafetyStatusCard />

        {/* Nível 2 · plano e sessões */}
        <Disclosure title="Plano ativo e últimas sessões" icon={<Dumbbell className="h-4 w-4 text-edn-primary" aria-hidden="true" />}>
          <div className="flex flex-wrap gap-2" aria-label="Resumo de treino">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-edn-primary/10 px-3 py-1 text-xs font-semibold text-edn-primary"><Flame className="h-3.5 w-3.5" aria-hidden="true" />Sequência: {streak} {streak === 1 ? "dia" : "dias"}</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 px-3 py-1 text-xs font-semibold text-zinc-300"><BarChart2 className="h-3.5 w-3.5" aria-hidden="true" />Volume semanal: {formatVolume(weeklyVolume)}</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 px-3 py-1 text-xs font-semibold text-zinc-300"><Calendar className="h-3.5 w-3.5" aria-hidden="true" />Treinos no mês: {monthlySessions.length}{profile?.weekly_frequency ? ` · plano ${profile.weekly_frequency}×/sem` : ""}</span>
          </div>
          {typedPlan ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-zinc-200">{typedPlan.name}</p>
                <Link href={`/app/treinos/${typedPlan.id}`} className="flex min-h-[44px] items-center gap-1 text-xs text-edn-primary hover:text-edn-primary-soft">Ver treino <ChevronRight className="h-3 w-3" aria-hidden="true" /></Link>
              </div>
              {typedPlan.description && <p className="text-sm text-zinc-400">{typedPlan.description}</p>}
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary">{typedPlan.days_per_week}× por semana</Badge>
                <Badge variant="outline">{GOAL_LABELS[typedPlan.goal as keyof typeof GOAL_LABELS] ?? typedPlan.goal}</Badge>
                <Badge variant="outline">{typedPlan.workout_days?.length ?? 0} divisões</Badge>
              </div>
              <Link href="/app/treinos" className="inline-flex min-h-[44px] items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200">Todos os planos <ChevronRight className="h-3 w-3" aria-hidden="true" /></Link>
            </div>
          ) : (
            <p className="text-sm text-zinc-500">Nenhum plano ativo. <Link href="/app/treinos" className="text-edn-primary underline">Criar plano</Link></p>
          )}
          {recentSessions.length > 0 ? (
            <div className="space-y-2">
              {recentSessions.map((session) => (
                <div key={session.id} className="flex items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
                  <Dumbbell className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-zinc-100">{session.workout_day?.name ?? "Treino livre"}</p>
                    <p className="text-xs text-zinc-500">{new Date(session.started_at).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short", timeZone: tz })}</p>
                  </div>
                  <div className="shrink-0 text-right text-xs text-zinc-400">
                    {session.duration_seconds ? <p>{formatDuration(session.duration_seconds)}</p> : null}
                    {session.total_volume_kg > 0 && <p className="text-zinc-500">{formatVolume(session.total_volume_kg)}</p>}
                  </div>
                </div>
              ))}
              <Link href="/app/historico" className="inline-flex min-h-[44px] items-center gap-1 text-xs text-edn-primary">Ver todas <ChevronRight className="h-3 w-3" aria-hidden="true" /></Link>
            </div>
          ) : (
            <p className="text-sm text-zinc-500">Nenhum treino registrado ainda.</p>
          )}
          {latestBio && (
            <div className="rounded-xl card-gradient p-4">
              <p className="mb-1 text-xs font-bold uppercase tracking-widest text-zinc-500">Composição corporal</p>
              <p className="mb-3 text-xs text-zinc-500">Bioimpedância de {latestBio.measured_at ? format(parseISO(String(latestBio.measured_at)), "dd/MM/yyyy") : "data desconhecida"} · não é o peso atual</p>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg bg-white/[0.03] px-2 py-2.5 text-center">
                  <p className="text-lg font-extrabold italic text-zinc-100">{latestBio.weight_kg != null ? fmt1(Number(latestBio.weight_kg)) : "—"}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">Peso na época (kg)</p>
                </div>
                <div className="rounded-lg bg-white/[0.03] px-2 py-2.5 text-center">
                  <p className="text-lg font-extrabold italic text-zinc-100">{latestBio.body_fat_pct != null ? `${fmt1(Number(latestBio.body_fat_pct))}%` : "—"}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">Gordura</p>
                </div>
                <div className="rounded-lg bg-white/[0.03] px-2 py-2.5 text-center">
                  <p className="text-lg font-extrabold italic text-edn-success">{latestBio.skeletal_muscle_mass_kg != null ? fmt1(Number(latestBio.skeletal_muscle_mass_kg)) : "—"}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">Músculo esquelético (kg)</p>
                </div>
              </div>
              {latestBio.bmi != null && (
                <div className="mt-3">
                  <div className="mb-1.5 flex justify-between text-xs">
                    <span className="text-zinc-400">IMC</span>
                    <span className={latestBio.bmi >= 25 ? "font-semibold text-edn-warning" : "font-semibold text-edn-success"}>
                      {fmt1(Number(latestBio.bmi))} — {latestBio.bmi >= 30 ? "Alto" : latestBio.bmi >= 25 ? "Acima" : "Normal"}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
                    <div className={`h-full rounded-full ${latestBio.bmi >= 25 ? "bg-edn-warning" : "bg-edn-success"}`} style={{ width: `${Math.min(100, (latestBio.bmi / 40) * 100)}%` }} />
                  </div>
                </div>
              )}
            </div>
          )}
        </Disclosure>

        {/* Nível 3 · análise completa (EDN 360, briefing, camadas) — jargão só aqui, com glossário */}
        <Disclosure title="Ver análise completa (estado geral, briefing e tendência)" icon={<Bot className="h-4 w-4 text-edn-primary" aria-hidden="true" />}>
          <AthleteCentral />
          <DailyBriefingPanel />
          <ThreeLayerPanel />
        </Disclosure>
      </div>
    );
  }

  /* ═══════════════════════ Início atual (flag desligada) ═══════════════════════ */
  return (
    <div className="space-y-5 animate-in fade-in-0 duration-300">
      {/* Cabeçalho: o que é hoje + ação principal (J04) */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-500 first-letter:uppercase">
            {getGreeting(firstName).replace("!", "")} · {today.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: tz })}
          </p>
          <h1 className="mt-1 text-2xl md:text-3xl font-extrabold italic tracking-tight text-zinc-100">
            {typedPlan ? (todayWorkoutDay ? `Hoje: ${todayWorkoutDay.name}` : "Hoje: descanso") : "Vamos montar seu plano"}
          </h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            {typedPlan ? (todayWorkoutDay ? `${typedPlan.name} · ${lastHint}` : `Sem treino de força programado · ${lastHint}`) : "Crie ou importe um plano para começar a registrar."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {typedPlan && todayWorkoutDay && (
            <Link href={startHref}><Button size="lg" className="gap-2 min-h-[52px]"><Dumbbell className="h-4 w-4" aria-hidden="true" />Iniciar treino</Button></Link>
          )}
          <Link href="/app/treinos"><Button variant="outline" className="gap-1.5 min-h-[44px]"><Plus className="h-3.5 w-3.5" aria-hidden="true" />{typedPlan ? "Ver plano" : "Criar plano"}</Button></Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" aria-label="Resumo de treino">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-edn-primary/10 px-3 py-1 text-xs font-semibold text-edn-primary"><Flame className="h-3.5 w-3.5" aria-hidden="true" />Sequência: {streak} {streak === 1 ? "dia" : "dias"}</span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 px-3 py-1 text-xs font-semibold text-zinc-300"><BarChart2 className="h-3.5 w-3.5" aria-hidden="true" />Volume semanal: {formatVolume(weeklyVolume)}</span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 px-3 py-1 text-xs font-semibold text-zinc-300"><Calendar className="h-3.5 w-3.5" aria-hidden="true" />Treinos no mês: {monthlySessions.length}{profile?.weekly_frequency ? ` · plano ${profile.weekly_frequency}×/sem` : ""}</span>
      </div>

      {firstSteps.some(s => !s.done) && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
          <p className="text-sm font-semibold text-zinc-200 mb-3 flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-edn-primary" aria-hidden="true" /> Primeiros passos
          </p>
          <div className="space-y-1">
            {firstSteps.map((step) => (
              <Link key={step.label} href={step.href} className="flex items-center gap-3 min-h-[40px] group">
                {step.done ? <CheckCircle2 className="h-4 w-4 text-edn-success shrink-0" aria-label="Feito" /> : <Circle className="h-4 w-4 text-zinc-500 group-hover:text-zinc-300 shrink-0 transition-colors" aria-label="Pendente" />}
                <span className={step.done ? "text-sm text-zinc-500 line-through" : "text-sm text-zinc-200 group-hover:text-zinc-100 transition-colors"}>{step.label}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Indicadores com proveniência (J04) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatsCard label="Peso" value={latestWeightKg ? formatWeight(latestWeightKg) : "—"} hint={latestWeightKg ? "medição mais recente" : "sem pesagem"} source={weightSource} icon={<Scale className="h-4 w-4" />} color="purple" />
        <StatsCard label="Sono" value={sleepRow?.sleep_hours != null ? `${fmt1(Number(sleepRow.sleep_hours))} h` : "—"} hint={sleepRow?.sleep_hours != null ? "última noite registrada" : "sem relógio conectado"} source={sleepRow?.recorded_at ? `Relógio · ${ago(sleepRow.recorded_at)}` : undefined} icon={<Clock className="h-4 w-4" />} color="purple" />
        <StatsCard label="Nutrição hoje" value={kcalToday ? `${kcalToday.toLocaleString("pt-BR")} kcal` : "—"} hint={kcalTarget ? `meta ${kcalTarget.toLocaleString("pt-BR")} kcal · ${protToday} g proteína` : kcalToday ? `${protToday} g proteína` : "nada registrado hoje"} progress={kcalTarget && kcalToday ? Math.min(100, Math.round((kcalToday / kcalTarget) * 100)) : undefined} icon={<TrendingUp className="h-4 w-4" />} color="nutrition" />
        <StatsCard label="Cardio da semana" value={kmWeek ? `${fmt1(kmWeek)} km` : "—"} hint={kmWeek ? "desde segunda-feira" : "nenhuma atividade na semana"} icon={<Flame className="h-4 w-4" />} color="cardio" />
      </div>

      {/* Duas colunas: hoje e semana | estado do atleta (J04) */}
      <div className="grid lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)] gap-4 items-start">
        <div className="space-y-4 min-w-0">
          <WorkoutTodayClient plan={typedPlan} />
          <WeeklyCalendarStrip sessions={typedSessions} />
        </div>
        <div className="space-y-4 min-w-0">
          <AthleteCentral />
          <DailyBriefingPanel />
        </div>
      </div>

      <div className={latestBio ? "grid md:grid-cols-2 gap-4 items-start" : ""}>
        <SafetyStatusCard />
        {latestBio && (
          <div className="rounded-xl card-gradient p-5">
            <p className="text-[11px] font-bold text-zinc-500 uppercase tracking-widest mb-1">Composição corporal</p>
            {/* QW-02: este card é a última BIOIMPEDÂNCIA, com data. Não é o peso mais recente do atleta. */}
            <p className="text-[11px] text-zinc-500 mb-3">Última bioimpedância{latestBio.measured_at ? ` · ${format(parseISO(String(latestBio.measured_at)), "dd/MM")}` : ""}</p>
            <div className="grid grid-cols-3 gap-3 mb-3.5">
              <div className="text-center py-2.5 px-2 rounded-lg bg-white/[0.03]">
                <p className="text-lg font-extrabold italic text-zinc-100">{latestBio.weight_kg != null ? fmt1(Number(latestBio.weight_kg)) : "—"}</p>
                <p className="text-[11px] text-zinc-500 mt-0.5">Peso na bioimpedância (kg)</p>
              </div>
              <div className="text-center py-2.5 px-2 rounded-lg bg-white/[0.03]">
                <p className="text-lg font-extrabold italic text-zinc-100">{latestBio.body_fat_pct != null ? `${fmt1(Number(latestBio.body_fat_pct))}%` : "—"}</p>
                <p className="text-[11px] text-zinc-500 mt-0.5">Gordura</p>
              </div>
              <div className="text-center py-2.5 px-2 rounded-lg bg-white/[0.03]">
                <p className="text-lg font-extrabold italic text-edn-success">{latestBio.skeletal_muscle_mass_kg != null ? fmt1(Number(latestBio.skeletal_muscle_mass_kg)) : "—"}</p>
                <p className="text-[11px] text-zinc-500 mt-0.5">Músculo esquelético (kg)</p>
              </div>
            </div>
            {latestBio.bmi != null && (
              <div>
                <div className="flex justify-between text-[11px] mb-1.5">
                  <span className="text-zinc-400">IMC</span>
                  <span className={latestBio.bmi >= 25 ? "text-edn-warning font-semibold" : "text-edn-success font-semibold"}>
                    {fmt1(Number(latestBio.bmi))} — {latestBio.bmi >= 30 ? "Alto" : latestBio.bmi >= 25 ? "Acima" : "Normal"}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                  <div className={`h-full rounded-full ${latestBio.bmi >= 25 ? "bg-edn-warning" : "bg-edn-success"}`} style={{ width: `${Math.min(100, (latestBio.bmi / 40) * 100)}%` }} />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Detalhe recolhido: plano, sessões e análise completa */}
      <details className="group rounded-xl border border-zinc-800 bg-zinc-900">
        <summary className="flex items-center gap-2 px-4 min-h-[52px] cursor-pointer list-none text-sm font-semibold text-zinc-200">
          <Dumbbell className="h-4 w-4 text-edn-primary" aria-hidden="true" />
          Plano ativo e sessões recentes
          <ChevronRight className="h-4 w-4 ml-auto text-zinc-500 transition-transform group-open:rotate-90" aria-hidden="true" />
        </summary>
        <div className="px-4 pb-4 space-y-4">
          {typedPlan ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-zinc-200">{typedPlan.name}</p>
                <Link href={`/app/treinos/${typedPlan.id}`} className="text-xs text-edn-primary hover:text-edn-primary-soft flex items-center gap-1 min-h-[32px]">Ver plano <ChevronRight className="h-3 w-3" aria-hidden="true" /></Link>
              </div>
              {typedPlan.description && <p className="text-sm text-zinc-400">{typedPlan.description}</p>}
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary">{typedPlan.days_per_week}× por semana</Badge>
                <Badge variant="outline">{GOAL_LABELS[typedPlan.goal as keyof typeof GOAL_LABELS] ?? typedPlan.goal}</Badge>
                <Badge variant="outline">{typedPlan.workout_days?.length ?? 0} divisões</Badge>
              </div>
            </div>
          ) : (
            <p className="text-sm text-zinc-500">Nenhum plano ativo. <Link href="/app/treinos" className="text-edn-primary underline">Criar plano</Link></p>
          )}
          {recentSessions.length > 0 && (
            <div className="space-y-2">
              {recentSessions.map((session) => (
                <div key={session.id} className="flex items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-950/40 p-3">
                  <Dumbbell className="h-4 w-4 text-zinc-500 shrink-0" aria-hidden="true" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-zinc-100 text-sm truncate">{session.workout_day?.name ?? "Treino livre"}</p>
                    <p className="text-xs text-zinc-500">{new Date(session.started_at).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short", timeZone: tz })}</p>
                  </div>
                  <div className="text-right text-xs text-zinc-400 shrink-0">
                    {session.duration_seconds ? <p>{formatDuration(session.duration_seconds)}</p> : null}
                    {session.total_volume_kg > 0 && <p className="text-zinc-500">{formatVolume(session.total_volume_kg)}</p>}
                  </div>
                </div>
              ))}
              <Link href="/app/historico" className="inline-flex items-center gap-1 text-xs text-edn-primary min-h-[32px]">Ver todas <ChevronRight className="h-3 w-3" aria-hidden="true" /></Link>
            </div>
          )}
        </div>
      </details>

      <details className="group rounded-xl border border-zinc-800 bg-zinc-900">
        <summary className="flex items-center gap-2 px-4 min-h-[52px] cursor-pointer list-none text-sm font-semibold text-zinc-200">
          <Bot className="h-4 w-4 text-edn-primary" aria-hidden="true" />
          Análise detalhada · estado, hoje e tendência
          <ChevronRight className="h-4 w-4 ml-auto text-zinc-500 transition-transform group-open:rotate-90" aria-hidden="true" />
        </summary>
        <div className="px-3 pb-3"><ThreeLayerPanel /></div>
      </details>
    </div>
  );
}
