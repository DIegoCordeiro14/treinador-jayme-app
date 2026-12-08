'use client';

// Fase 24 · músculos primários/secundários vindos da tabela (mídia ou exercício). Nunca inventa (17 §3).
import { cn } from '@/lib/utils';

export function ExerciseMuscles({ primary, secondary, className }: { primary: string[]; secondary?: string[]; className?: string }) {
  const sec = secondary ?? [];
  if (!primary.length && !sec.length) return null;
  return (
    <div className={cn('flex flex-wrap items-center gap-1.5 text-[11px]', className)} aria-label="Músculos trabalhados">
      {primary.map((m) => (
        <span key={`p-${m}`} className="rounded-md border border-edn-primary/40 bg-edn-primary/10 px-2 py-0.5 font-semibold text-edn-primary-soft">{m}</span>
      ))}
      {sec.map((m) => (
        <span key={`s-${m}`} className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-zinc-300">{m}</span>
      ))}
    </div>
  );
}
