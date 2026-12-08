'use client';

// Fase 24 · "um loop por vez na lista" (08 §3.4). Contexto por página; `mini` em lista se registra aqui.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MotionListControllerCore } from '@/lib/exercise-motion/list-controller';

interface Ctx { core: MotionListControllerCore; activeId: string | null }
const MotionListContext = createContext<Ctx | null>(null);

export function MotionListController({ children }: { children: ReactNode }) {
  const core = useMemo(() => new MotionListControllerCore(), []);
  const [activeId, setActiveId] = useState<string | null>(null);
  useEffect(() => core.subscribe(setActiveId), [core]);
  return <MotionListContext.Provider value={{ core, activeId }}>{children}</MotionListContext.Provider>;
}

/**
 * Registra um item da lista. Devolve `active` e um `ref` para observar visibilidade.
 * Fora de um controlador, o item é sempre ativo (comportamento de página com um player só).
 */
export function useMotionListItem(id: string): { active: boolean; ref: (el: HTMLElement | null) => void; activate: () => void } {
  const ctx = useContext(MotionListContext);
  const elRef = useRef<HTMLElement | null>(null);
  const obsRef = useRef<IntersectionObserver | null>(null);
  const core = ctx?.core;

  useEffect(() => {
    if (!core) return;
    return () => { core.remove(id); obsRef.current?.disconnect(); };
  }, [core, id]);

  const ref = (el: HTMLElement | null) => {
    if (!core) return;
    obsRef.current?.disconnect();
    elRef.current = el;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver((entries) => {
      for (const e of entries) core.report(id, e.isIntersecting ? e.intersectionRatio : 0);
    }, { threshold: [0, 0.25, 0.5, 0.75, 1] });
    obs.observe(el);
    obsRef.current = obs;
  };

  return {
    active: ctx ? ctx.activeId === id : true,
    ref,
    activate: () => core?.activate(id),
  };
}
