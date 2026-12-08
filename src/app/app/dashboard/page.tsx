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
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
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
import { MUSCLE_GROUP_COLORS, MUSCLE_GROUP_LABELS, GOAL_LABELS } from "@/types";
import { DailyBriefingPanel } from "@/components/dashboard/daily-briefing-panel";
import { AthleteCentral } from "@/components/dashboard/athlete-central";
import { SafetyStatusCard } from "@/components/edn/safety-status-card";
import { ThreeLayerPanel } from "@/components/dashboard/three-layer-panel";
import type { WorkoutSession, WorkoutPlan, WorkoutDay } from "@/types";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [
    { data: profile },
    { data: sessions },
    { data: activePlan },
    { data: latestBio },
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase
      .from("workout_sessions")
      .select(`*, workout_day:workout_days(name, order_index)`)
      .eq("user_id", user.id)
      .order("started_at", { ascending: false })
      .limit(20),
    supabase
      .from("workout_plans")
      .select(`*, workout_days(*, workout_exercises(*, exercise:exercises(*)))`)
      .eq("user_id", user.id)
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("bioimpedance_data")
      .select("weight_kg, bmi, body_fat_pct, skeletal_muscle_mass_kg, lean_mass_kg, measured_at")
      .eq("user_id", user.id)
      .order("measured_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const typedSessions = (sessions ?? []) as WorkoutSession[];
  const typedPlan = activePlan as WorkoutPlan | null;

  const today = new Date();
  const weekStart = startOfWeek(today, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(today, { weekStartsOn: 1 });
  const monthStart = startOfMonth(today);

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

  const [{ data: latestBioWeight }, { data: latestMeasurement }, { data: latestWeightLog }] = await Promise.all([
    supabase.from("bioimpedance_data").select("weight_kg, measured_at").eq("user_id", user.id).order("measured_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("body_measurements").select("weight_kg, date").eq("user_id", user.id).order("date", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("body_weight_logs").select("weight_kg, log_date").eq("user_id", user.id).order("log_date", { ascending: false }).limit(1).maybeSingle(),
  ]);
  // Peso atual = medição mais RECENTE entre as três fontes (fonte única).
  const latestWeightKg = (() => {
    const cands: { w: number; t: number }[] = [];
    if (latestBioWeight?.weight_kg != null) cands.push({ w: latestBioWeight.weight_kg, t: new Date(latestBioWeight.measured_at).getTime() });
    if (latestMeasurement?.weight_kg != null) cands.push({ w: latestMeasurement.weight_kg, t: new Date(latestMeasurement.date).getTime() });
    if (latestWeightLog?.weight_kg != null) cands.push({ w: latestWeightLog.weight_kg, t: new Date(latestWeightLog.log_date).getTime() });
    if (cands.length === 0) return null;
    return cands.sort((a, b) => b.t - a.t)[0].w;
  })();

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
  // Contexto dos indicadores (V10 Bloco 10): zero sem contexto não diz nada
  const lastSessionAt = typedSessions[0]?.started_at ? parseISO(typedSessions[0].started_at) : null;
  const daysSinceLast = lastSessionAt ? Math.floor((today.getTime() - lastSessionAt.getTime()) / 86400000) : null;
  const lastHint = daysSinceLast == null ? "nenhum treino registrado" : daysSinceLast === 0 ? "treinou hoje" : `último treino há ${daysSinceLast} ${daysSinceLast === 1 ? "dia" : "dias"}`;
  // "Primeiro treino" = qualquer treino já registrado (antes: só os deste mês)
  const firstSteps = [
    { label: "Perfil configurado", done: !!profile?.name, href: "/app/perfil" },
    { label: "Peso registrado", done: !!latestWeightKg, href: "/app/evolucao" },
    { label: "Plano de treino criado", done: !!typedPlan, href: "/app/treinos" },
    { label: "Primeiro treino concluído", done: typedSessions.length > 0, href: todayWorkoutDay ? `/app/treinos/${typedPlan?.id}/executar?day=${todayWorkoutDay.id}` : "/app/treinos" },
  ];

  // ── Indicadores do mockup J04 (APEX V14): sono, nutrição de hoje, cardio da semana ──
  const tz = "America/Sao_Paulo";
  const todayLocal = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(today);
  const [{ data: foodToday }, { data: sleepRow }, { data: cardioWeek }] = await Promise.all([
    supabase.from("food_logs").select("calories_kcal, protein_g").eq("user_id", user.id).eq("log_date", todayLocal),
    supabase.from("wearable_metrics").select("sleep_hours, recorded_at, source").eq("user_id", user.id).not("sleep_hours", "is", null).order("recorded_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("cardio_sessions").select("distance_km, performed_at, created_at").eq("user_id", user.id).is("deleted_at", null).or(`performed_at.gte.${weekStart.toISOString()},and(performed_at.is.null,created_at.gte.${weekStart.toISOString()})`),
  ]);
  const kcalToday = Math.round((foodToday ?? []).reduce((acc, r) => acc + (r.calories_kcal ?? 0), 0));
  const protToday = Math.round((foodToday ?? []).reduce((acc, r) => acc + (r.protein_g ?? 0), 0));
  const kcalTarget = (profile as { calorie_target?: number | null } | null)?.calorie_target ?? null;
  const kmWeek = Math.round((cardioWeek ?? []).reduce((acc, r) => acc + Number(r.distance_km ?? 0), 0) * 10) / 10;
  const ago = (iso?: string | null) => { if (!iso) return ""; const d = Math.floor((today.getTime() - new Date(iso).getTime()) / 86400000); return d <= 0 ? "hoje" : d === 1 ? "ontem" : `há ${d} dias`; };
  const weightSource = (() => {
    const c: { src: string; t: number; iso: string }[] = [];
    if (latestBioWeight?.weight_kg != null) c.push({ src: "Bioimpedância", t: new Date(latestBioWeight.measured_at).getTime(), iso: latestBioWeight.measured_at });
    if (latestMeasurement?.weight_kg != null) c.push({ src: "Medidas", t: new Date(latestMeasurement.date).getTime(), iso: latestMeasurement.date });
    if (latestWeightLog?.weight_kg != null) c.push({ src: "Registro de peso", t: new Date(latestWeightLog.log_date).getTime(), iso: latestWeightLog.log_date });
    const top = c.sort((x, y) => y.t - x.t)[0];
    return top ? `${top.src} · ${ago(top.iso)}` : undefined;
  })();
  const startHref = typedPlan && todayWorkoutDay ? `/app/treinos/${typedPlan.id}/executar?day=${todayWorkoutDay.id}` : "/app/treinos";
  const fmt1 = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

  return (
    <div className="space-y-5 animate-in fade-in-0 duration-300">
      {/* Cabeçalho: o que é hoje + ação principal (J04) */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-500 first-letter:uppercase">
            {getGreeting(profile?.name?.split(" ")[0] ?? "atleta").replace("!", "")} · {today.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: tz })}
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
