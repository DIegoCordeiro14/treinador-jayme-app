"use client";

// Barra de sessão ativa (V10, Bloco 09): com um treino em andamento, mostra nome, tempo e séries
// em qualquer tela e leva de volta à execução. Só LÊ o progresso que a tela de execução já salva.
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dumbbell, Pause, ChevronRight } from "lucide-react";
import { pickActiveSession, formatElapsed, PROGRESS_PREFIX, type ActiveSession } from "@/lib/ui/active-session";

function readSession(): ActiveSession | null {
  try {
    const entries: Array<[string, string | null]> = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PROGRESS_PREFIX)) entries.push([k, localStorage.getItem(k)]);
    }
    return pickActiveSession(entries, Date.now());
  } catch { return null; } // armazenamento bloqueado: sem barra
}

export function ActiveSessionBar() {
  const pathname = usePathname();
  const [session, setSession] = useState<ActiveSession | null>(null);
  const onExecution = pathname.includes("/executar");

  useEffect(() => {
    const refresh = () => setSession(readSession());
    refresh();
    window.addEventListener("edn-workout-progress", refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("edn-workout-progress", refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [pathname]);

  // relógio da barra: recalcula a partir do progresso salvo (não acumula tempo próprio)
  useEffect(() => {
    if (!session || session.isPaused || onExecution) return;
    const t = setInterval(() => setSession(readSession()), 1000);
    return () => clearInterval(t);
  }, [session?.key, session?.isPaused, onExecution]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!session || onExecution) return null;

  return (
    <>
      {/* espaço reservado para a barra não cobrir o fim do conteúdo */}
      <div aria-hidden="true" className="h-16" />
      {/* A-07: a live region anuncia só eventos (pausou/retomou); o tempo, que muda a cada
          segundo, fica fora dela para o TalkBack não repetir o cronômetro. */}
      <p className="sr-only" role="status" aria-live="polite">
        {session.isPaused ? "Treino pausado" : "Treino em andamento"}{session.dayName ? ` · ${session.dayName}` : ""}
      </p>
      <div
        className="fixed z-40 left-3 right-20 md:left-[calc(76px+1.5rem)] lg:left-[calc(15rem+1.5rem)] md:right-6 bottom-[calc(72px+env(safe-area-inset-bottom,0px))] md:bottom-5"
      >
        <Link
          href={session.href}
          className="flex items-center gap-3 rounded-2xl border border-edn-primary/40 bg-zinc-900/95 backdrop-blur px-4 min-h-[56px] shadow-lg hover:border-edn-primary transition-colors"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-edn-primary text-edn-on-primary">
            {session.isPaused ? <Pause size={18} aria-hidden="true" /> : <Dumbbell size={18} aria-hidden="true" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-zinc-100">
              {session.dayName ?? "Treino em andamento"}
            </span>
            <span className="block text-xs text-zinc-400 tabular-nums">
              {session.isPaused ? "Pausado" : "Em andamento"} · {formatElapsed(session.elapsedSec)}
              {session.setsTotal > 0 && ` · ${session.setsDone}/${session.setsTotal} séries`}
            </span>
          </span>
          <span className="flex items-center gap-1 text-sm font-bold text-edn-primary shrink-0">
            Continuar <ChevronRight size={16} aria-hidden="true" />
          </span>
        </Link>
      </div>
    </>
  );
}
