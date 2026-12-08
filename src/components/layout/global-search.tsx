"use client";

/**
 * Busca global (UX Evolution Onda 2, 09 §2.3 — aprovada no §0 do 29).
 * Índice local: telas do menu e ações do "+". Não busca em dados nem substitui a busca de
 * alimentos ou de exercícios; só aponta para elas. Enter abre o primeiro resultado.
 * Desktop: Ctrl/⌘+K (registrado na sidebar). Android: em "Mais".
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Search, CornerDownLeft, type LucideIcon } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { allNavItems, useNavPlatform, navGroupsFor } from "@/components/layout/nav-config";
import { cn } from "@/lib/utils";

interface Entry { key: string; label: string; group: string; icon: LucideIcon; href?: string; run?: () => void; keywords?: string }

function normalize(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export interface GlobalSearchProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Abre a central de ações ("+") a partir de um resultado. */
  onOpenQuickActions?: () => void;
}

export function GlobalSearch({ open, onOpenChange, onOpenQuickActions }: GlobalSearchProps) {
  const router = useRouter();
  const platform = useNavPlatform();
  const [q, setQ] = React.useState("");
  const [cursor, setCursor] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => { if (open) { setQ(""); setCursor(0); setTimeout(() => inputRef.current?.focus(), 50); } }, [open]);

  const entries = React.useMemo<Entry[]>(() => {
    const nav = navGroupsFor(platform).flatMap((g) => g.items.map((i) => ({
      key: i.href, label: i.title ?? i.label, group: g.label, icon: i.icon, href: i.href, keywords: i.label,
    })));
    const actions: Entry[] = [
      { key: "act:peso", label: "Registrar peso", group: "Ações", icon: Search, run: onOpenQuickActions, keywords: "balança kg" },
      { key: "act:refeicao", label: "Registrar refeição", group: "Ações", icon: Search, run: onOpenQuickActions, keywords: "comida alimento calorias" },
      { key: "act:atividade", label: "Registrar atividade", group: "Ações", icon: Search, run: onOpenQuickActions, keywords: "corrida cardio bike" },
      { key: "act:agendar", label: "Agendar atividade", group: "Ações", icon: Search, run: onOpenQuickActions, keywords: "calendário série" },
      { key: "act:exercicios", label: "Buscar exercício na biblioteca", group: "Ações", icon: Search, href: "/app/exercicios", keywords: "músculo" },
      { key: "act:alimentos", label: "Buscar alimento", group: "Ações", icon: Search, href: "/app/nutricao", keywords: "comida tabela TBCA TACO" },
    ];
    // allNavItems garante que nenhuma rota do menu fique de fora mesmo se o grupo sumir por plataforma
    const extra = allNavItems().filter((i) => !nav.some((n) => n.href === i.href)).map((i) => ({ key: i.href, label: i.title ?? i.label, group: "Telas", icon: i.icon, href: i.href }));
    return [...nav, ...extra, ...actions];
  }, [platform, onOpenQuickActions]);

  const results = React.useMemo(() => {
    const n = normalize(q.trim());
    if (!n) return entries.slice(0, 12);
    return entries.filter((e) => normalize(`${e.label} ${e.group} ${e.keywords ?? ""}`).includes(n)).slice(0, 12);
  }, [entries, q]);

  React.useEffect(() => { setCursor(0); }, [q]);

  function pick(e: Entry) {
    onOpenChange(false);
    if (e.href) router.push(e.href);
    else e.run?.();
  }

  function onKey(ev: React.KeyboardEvent) {
    if (ev.key === "ArrowDown") { ev.preventDefault(); setCursor((c) => Math.min(c + 1, results.length - 1)); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
    else if (ev.key === "Enter" && results[cursor]) { ev.preventDefault(); pick(results[cursor]); }
  }

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Buscar" description="Telas e ações do app. Alimentos e exercícios têm busca própria nas suas telas." size="md" hideClose={false}>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden />
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKey}
          placeholder="Digite uma tela ou ação…"
          aria-label="Buscar telas e ações"
          role="combobox"
          aria-expanded="true"
          aria-controls="edn-global-search-results"
          aria-activedescendant={results[cursor] ? `gs-${results[cursor].key}` : undefined}
          autoComplete="off"
          className="h-11 w-full rounded-xl border border-zinc-700 bg-zinc-950 pl-9 pr-3 text-base text-zinc-100 outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"
        />
      </div>
      <ul id="edn-global-search-results" role="listbox" aria-label="Resultados" className="max-h-[50dvh] space-y-1 overflow-y-auto">
        {results.length === 0 && <li className="px-3 py-6 text-center text-sm text-zinc-400">Nada encontrado. Tente outro nome.</li>}
        {results.map((e, i) => {
          const Icon = e.icon;
          const active = i === cursor;
          return (
            <li key={e.key} id={`gs-${e.key}`} role="option" aria-selected={active}>
              <button
                type="button"
                onClick={() => pick(e)}
                onMouseEnter={() => setCursor(i)}
                className={cn(
                  "flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm transition-colors",
                  active ? "bg-edn-primary/10 text-zinc-100" : "text-zinc-300 hover:bg-zinc-800"
                )}
              >
                <Icon className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                <span className="flex-1 truncate">{e.label}</span>
                <span className="text-xs text-zinc-500">{e.group}</span>
                {active && <CornerDownLeft className="h-3.5 w-3.5 text-zinc-500" aria-hidden />}
              </button>
            </li>
          );
        })}
      </ul>
    </BottomSheet>
  );
}
