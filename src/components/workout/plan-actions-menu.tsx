"use client";

/**
 * Menu "⋯" padrão das telas de treino (UX Evolution · Onda 3 · §4.1/§4.4).
 * Radix DropdownMenu: foco gerenciado, Esc fecha, setas navegam; alvo ≥ 44 px;
 * ação destrutiva em `edn-danger`, nunca em Volt.
 */
import * as React from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { MoreHorizontal, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PlanMenuItem {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  /** Separador visual acima do item. */
  separator?: boolean;
}

export function PlanActionsMenu({ label, items, className, triggerClassName, icon: Icon = MoreHorizontal, align = "end" }: {
  /** Nome acessível do botão, ex.: "Ações do plano Hipertrofia". */
  label: string;
  items: PlanMenuItem[];
  className?: string;
  triggerClassName?: string;
  icon?: LucideIcon;
  align?: "start" | "end" | "center";
}) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary data-[state=open]:bg-zinc-800 data-[state=open]:text-zinc-100",
            triggerClassName,
          )}
        >
          <Icon className="h-5 w-5" aria-hidden />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align={align}
          sideOffset={6}
          collisionPadding={12}
          className={cn("z-50 min-w-[220px] rounded-xl border border-zinc-700 bg-zinc-900 p-1.5 shadow-xl outline-none", className)}
        >
          {items.map((it, i) => (
            <React.Fragment key={it.label}>
              {it.separator && i > 0 && <Menu.Separator className="my-1 h-px bg-zinc-800" />}
              <Menu.Item
                disabled={it.disabled}
                onSelect={it.onSelect}
                className={cn(
                  "flex min-h-[44px] cursor-pointer select-none items-center gap-3 rounded-lg px-3 text-sm outline-none transition-colors",
                  it.destructive ? "text-edn-danger data-[highlighted]:bg-edn-danger/10" : "text-zinc-200 data-[highlighted]:bg-zinc-800 data-[highlighted]:text-zinc-100",
                  "data-[disabled]:pointer-events-none data-[disabled]:opacity-40",
                )}
              >
                {it.icon && <it.icon className="h-4 w-4 shrink-0" aria-hidden />}
                <span className="flex-1">{it.label}</span>
              </Menu.Item>
            </React.Fragment>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
