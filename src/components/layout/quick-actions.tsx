"use client";

/**
 * Central de ações rápidas — o botão "+" global (UX Evolution Onda 2, 09 §1.2).
 * Sete ações, cada uma reaproveitando a folha/tela que já existe. Ordem adaptativa: as 3 mais
 * usadas (contagem local no aparelho) sobem; o resto mantém a ordem fixa.
 * Fecha com voltar do Android, Esc e toque fora (herdado do BottomSheet).
 */

import * as React from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import {
  Scale, Utensils, Flame, CalendarPlus, Activity, HeartPulse, Bot, Plus, type LucideIcon,
} from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { MealLogger } from "@/components/edn/meal-logger";
import { LogActivitySheet, ScheduleActivitySheet } from "@/components/calendar/activity-sheets";
import { createClient } from "@/lib/supabase/client";
import { titleFor } from "@/components/layout/nav-config";
import { cn } from "@/lib/utils";

// Contrato com a frente do Início: { open, onOpenChange, onSaved? }. Carregado sob demanda.
const WeightSheet = dynamic(
  () => import("@/components/edn/weight-sheet").then((m) => m.WeightSheet),
  { ssr: false }
);

export type QuickActionId = "peso" | "refeicao" | "atividade" | "agendar" | "bio" | "condicao" | "coach";

interface QuickAction { id: QuickActionId; label: string; hint: string; icon: LucideIcon }

const ACTIONS: QuickAction[] = [
  { id: "peso", label: "Registrar peso", hint: "1 campo, salva em 3 toques", icon: Scale },
  { id: "refeicao", label: "Registrar refeição", hint: "Foto, voz, texto ou código", icon: Utensils },
  { id: "atividade", label: "Registrar atividade", hint: "Corrida, bike, natação…", icon: Flame },
  { id: "agendar", label: "Agendar atividade", hint: "Para um dia ou uma série", icon: CalendarPlus },
  { id: "bio", label: "Bioimpedância", hint: "Nova avaliação corporal", icon: Activity },
  { id: "condicao", label: "Condição ou exame", hint: "Lesão, limitação, documento", icon: HeartPulse },
  { id: "coach", label: "Perguntar ao Coach", hint: "Sobre a tela em que você está", icon: Bot },
];

const USAGE_KEY = "edn_quick_actions_usage";

function readUsage(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(USAGE_KEY) ?? "{}") as Record<string, number>; } catch { return {}; }
}
function bumpUsage(id: QuickActionId) {
  try {
    const u = readUsage(); u[id] = (u[id] ?? 0) + 1;
    localStorage.setItem(USAGE_KEY, JSON.stringify(u));
  } catch { /* sem armazenamento local: ordem fixa */ }
}
/** 3 mais usadas primeiro (só com uso real), depois a ordem fixa. */
function orderActions(usage: Record<string, number>): QuickAction[] {
  const top = [...ACTIONS]
    .filter((a) => (usage[a.id] ?? 0) > 0)
    .sort((a, b) => (usage[b.id] ?? 0) - (usage[a.id] ?? 0))
    .slice(0, 3);
  const rest = ACTIONS.filter((a) => !top.includes(a));
  return [...top, ...rest];
}

export interface QuickActionsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function QuickActionsSheet({ open, onOpenChange }: QuickActionsSheetProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [usage, setUsage] = React.useState<Record<string, number>>({});
  const [weightOpen, setWeightOpen] = React.useState(false);
  const [mealOpen, setMealOpen] = React.useState(false);
  const [activity, setActivity] = React.useState<null | "log" | "schedule">(null);
  const [userId, setUserId] = React.useState<string | null>(null);
  const supabase = React.useMemo(() => createClient(), []);

  React.useEffect(() => { if (open) setUsage(readUsage()); }, [open]);

  async function ensureUser(): Promise<string | null> {
    if (userId) return userId;
    const { data: { user } } = await supabase.auth.getUser();
    setUserId(user?.id ?? null);
    return user?.id ?? null;
  }

  async function run(id: QuickActionId) {
    bumpUsage(id);
    onOpenChange(false);
    switch (id) {
      case "peso": setWeightOpen(true); break;
      case "refeicao": setMealOpen(true); break;
      case "atividade": if (await ensureUser()) setActivity("log"); else router.push("/app/cardio"); break;
      case "agendar": if (await ensureUser()) setActivity("schedule"); else router.push("/app/calendario"); break;
      case "bio": router.push("/app/evolucao?tab=bioimpedancia"); break;
      case "condicao": router.push("/app/condicoes"); break;
      case "coach": {
        const ctx = titleFor(pathname);
        router.push(`/app/ia?contexto=${encodeURIComponent(ctx)}`);
        break;
      }
    }
  }

  const ordered = orderActions(usage);

  return (
    <>
      <BottomSheet open={open} onOpenChange={onOpenChange} title="O que você quer registrar?" description="Cada ação abre a mesma folha que você já usa nas telas." size="md">
        <ul className="grid grid-cols-2 gap-2 pb-1 sm:grid-cols-3" aria-label="Ações rápidas">
          {ordered.map((a) => {
            const Icon = a.icon;
            return (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => void run(a.id)}
                  className="flex min-h-[72px] w-full flex-col items-start gap-1 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3 text-left transition-colors hover:border-zinc-600 hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-edn-primary/15 text-edn-primary" aria-hidden>
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="text-sm font-bold leading-tight text-zinc-100">{a.label}</span>
                  <span className="text-xs leading-tight text-zinc-400">{a.hint}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </BottomSheet>

      {/* Folhas reaproveitadas */}
      {weightOpen && <WeightSheet open={weightOpen} onOpenChange={setWeightOpen} onSaved={() => router.refresh()} />}
      {mealOpen && (
        <MealLogger controlledOpen={mealOpen} onClose={() => setMealOpen(false)} onLogged={() => router.refresh()} />
      )}
      {activity === "log" && userId && (
        <LogActivitySheet supabase={supabase} userId={userId} defaultDate={new Date()} onClose={() => setActivity(null)} onSaved={() => router.refresh()} />
      )}
      {activity === "schedule" && userId && (
        <ScheduleActivitySheet supabase={supabase} userId={userId} defaultDate={new Date()} onClose={() => setActivity(null)} onSaved={() => router.refresh()} />
      )}
    </>
  );
}

/** Botão flutuante "+" (56 px) que fica acima da barra inferior do celular. */
export function QuickActionsFab({ onClick, open, className }: { onClick: () => void; open: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Registrar: peso, refeição, atividade e mais"
      aria-haspopup="dialog"
      aria-expanded={open}
      className={cn(
        "fixed right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-edn-primary text-edn-on-primary shadow-lg shadow-edn-primary/25 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 md:hidden",
        "bottom-[calc(76px+env(safe-area-inset-bottom,0px))]",
        className
      )}
    >
      <Plus className="h-7 w-7" aria-hidden />
    </button>
  );
}
