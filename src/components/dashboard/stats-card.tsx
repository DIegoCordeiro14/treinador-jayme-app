import { cn } from "@/lib/utils";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import type { ReactNode } from "react";

interface StatsCardProps {
  label: string;
  value: string | number;
  icon: ReactNode;
  trend?: { value: number; label: string; positive: boolean; };
  color?: "blue" | "green" | "orange" | "purple" | "red" | "cardio" | "nutrition";
  className?: string;
  progress?: number; // 0-100 for progress bar
  hint?: string;
  /** proveniência (APEX V14): fonte · quando */
  source?: string;
}

const accentMap = {
  blue:   { bar: "bg-edn-primary",     text: "text-edn-primary",   border: "border-l-edn-primary" },
  orange: { bar: "bg-edn-primary",     text: "text-edn-primary",   border: "border-l-edn-primary" },
  green:  { bar: "bg-edn-success",     text: "text-edn-success",   border: "border-l-edn-success" },
  purple: { bar: "bg-purple-500/70", text: "text-purple-400",   border: "border-l-purple-500/70" },
  red:    { bar: "bg-edn-danger",     text: "text-edn-danger",   border: "border-l-edn-danger" },
  cardio: { bar: "bg-edn-cardio",     text: "text-edn-cardio",   border: "border-l-edn-cardio" },
  nutrition: { bar: "bg-teal-500",    text: "text-teal-400",     border: "border-l-teal-500" },
};

export function StatsCard({ label, value, icon, trend, color = "blue", className, progress, hint, source }: StatsCardProps) {
  const accent = accentMap[color];
  return (
    <div className={cn(
      "rounded-xl card-gradient border-l-[3px] p-5 flex flex-col gap-3 hover:brightness-110 transition-all duration-200 overflow-hidden",
      accent.border,
      className
    )}>
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">{label}</span>
        <div className={cn("opacity-60", accent.text)}>{icon}</div>
      </div>

      <div>
        <p className="text-3xl font-black italic tracking-tight leading-none text-zinc-100">{value}</p>
        {hint && <p className="text-xs text-zinc-400 mt-1.5">{hint}</p>}
        {source && <p className="mt-2 border-t border-zinc-800 pt-2 text-[11px] text-zinc-500">{source}</p>}
        {trend && (
          <div className="flex items-center gap-1 mt-1.5">
            {trend.value > 0 ? <TrendingUp className="h-3 w-3 text-edn-success" /> :
             trend.value < 0 ? <TrendingDown className="h-3 w-3 text-edn-danger" /> :
             <Minus className="h-3 w-3 text-zinc-500" />}
            <span className={cn("text-xs font-medium", trend.positive ? "text-edn-success" : trend.value === 0 ? "text-zinc-500" : "text-edn-danger")}>
              {trend.label}
            </span>
          </div>
        )}
      </div>

      {progress !== undefined && (
        <div className="h-[3px] rounded-full bg-white/[0.06] overflow-hidden mt-1">
          <div className={cn("h-full rounded-full transition-all duration-500", accent.bar)} style={{ width: `${Math.min(100, progress)}%` }} />
        </div>
      )}
    </div>
  );
}
