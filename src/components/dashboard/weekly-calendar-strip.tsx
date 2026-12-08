"use client";

import { cn } from "@/lib/utils";
import { format, startOfWeek, addDays, isToday, isSameDay } from "date-fns";
import { ptBR } from "date-fns/locale";
import Link from "next/link";
import type { WorkoutSession } from "@/types";

interface WeeklyCalendarStripProps {
  sessions: WorkoutSession[];
  /** Onda 2: "3 de 4 treinos" quando o perfil tem frequência semanal. */
  weeklyGoal?: number | null;
}

export function WeeklyCalendarStrip({ sessions, weeklyGoal = null }: WeeklyCalendarStripProps) {
  const today = new Date();
  const weekStart = startOfWeek(today, { weekStartsOn: 1 }); // Monday
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  function hasWorkoutOnDay(date: Date): boolean {
    return sessions.some((s) => {
      const sessionDate = new Date(s.started_at);
      return isSameDay(sessionDate, date);
    });
  }

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-zinc-100">Semana atual</h3>
        <Link href="/app/calendario" className="inline-flex min-h-[44px] items-center text-xs font-semibold text-edn-primary hover:underline">
          {(() => { const done = days.filter(hasWorkoutOnDay).length; return weeklyGoal ? `${done} de ${weeklyGoal} treinos` : `${done} ${done === 1 ? "treino" : "treinos"}`; })()} ›
        </Link>
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {days.map((day, i) => {
          const hasWorkout = hasWorkoutOnDay(day);
          const dayIsToday = isToday(day);
          const isPast = day < today && !dayIsToday;

          return (
            <Link
              key={i}
              href={`/app/calendario?data=${format(day, "yyyy-MM-dd")}`}
              aria-label={`${format(day, "EEEE, d 'de' MMMM", { locale: ptBR })}${hasWorkout ? ", treino feito" : dayIsToday ? ", hoje" : ""}. Abrir no calendário`}
              className="flex min-h-[44px] flex-col items-center gap-1.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
            >
              <span className="text-xs font-medium text-zinc-500 uppercase">
                {format(day, "EEE", { locale: ptBR }).slice(0, 3)}
              </span>
              <div
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-lg text-xs font-semibold transition-all",
                  hasWorkout && "bg-green-600/20 border border-green-600/40 text-green-400",
                  !hasWorkout && dayIsToday && "bg-edn-primary/20 border border-edn-primary/50 text-edn-primary-soft ring-1 ring-edn-primary/50",
                  !hasWorkout && isPast && "bg-zinc-800 text-zinc-600",
                  !hasWorkout && !isPast && !dayIsToday && "bg-zinc-800/50 border border-zinc-700/50 text-zinc-500"
                )}
              >
                {format(day, "d")}
              </div>
              <div
                className={cn(
                  "h-1 w-1 rounded-full",
                  hasWorkout ? "bg-green-400" : "bg-transparent"
                )}
              />
            </Link>
          );
        })}
      </div>
      <div className="flex items-center gap-4 mt-4 pt-3 border-t border-zinc-800">
        <div className="flex items-center gap-1.5">
          <div className="h-2.5 w-2.5 rounded bg-green-600/30 border border-green-600/40" />
          <span className="text-[11px] text-zinc-500">Treino feito</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="h-2.5 w-2.5 rounded bg-edn-primary/30 border border-edn-primary/50" />
          <span className="text-[11px] text-zinc-500">Hoje</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="h-2.5 w-2.5 rounded bg-zinc-800 border border-zinc-700/50" />
          <span className="text-[11px] text-zinc-500">Pendente</span>
        </div>
      </div>
    </div>
  );
}
