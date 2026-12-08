/**
 * Regra "um loop por vez na lista" (08 §3.4). Lógica pura, testável sem DOM:
 * o controlador guarda o ativo; candidatos chegam com a razão de visibilidade; toque explícito vence visibilidade;
 * histerese de 300 ms ignora oscilação de rolagem.
 */
export interface ListControllerOptions { hysteresisMs?: number; now?: () => number }

export type ListListener = (activeId: string | null) => void;

export class MotionListControllerCore {
  private activeId: string | null = null;
  private pinnedId: string | null = null;
  private ratios = new Map<string, number>();
  private lastSwitch = -Infinity;
  private listeners = new Set<ListListener>();
  private readonly hysteresis: number;
  private readonly now: () => number;

  constructor(opts: ListControllerOptions = {}) {
    this.hysteresis = opts.hysteresisMs ?? 300;
    this.now = opts.now ?? (() => Date.now());
  }

  get active(): string | null { return this.activeId; }

  subscribe(fn: ListListener): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  /** Atualiza a razão de interseção de um item (0–1). Devolve o ativo após a decisão. */
  report(id: string, ratio: number): string | null {
    this.ratios.set(id, ratio);
    if (this.pinnedId) return this.activeId;
    const best = this.mostVisible();
    if (!best || best.ratio < 0.5) return this.activeId;
    if (best.id === this.activeId) return this.activeId;
    const t = this.now();
    if (this.activeId !== null && t - this.lastSwitch < this.hysteresis) return this.activeId;
    this.set(best.id, t);
    return this.activeId;
  }

  /** Toque explícito: vence a visibilidade e fixa até o próximo toque ou `unpin`. */
  activate(id: string): void {
    this.pinnedId = id;
    this.set(id, this.now());
  }

  unpin(): void { this.pinnedId = null; }

  /** Item desmontou. */
  remove(id: string): void {
    this.ratios.delete(id);
    if (this.pinnedId === id) this.pinnedId = null;
    if (this.activeId === id) {
      const best = this.mostVisible();
      this.set(best && best.ratio >= 0.5 ? best.id : null, this.now());
    }
  }

  private mostVisible(): { id: string; ratio: number } | null {
    let best: { id: string; ratio: number } | null = null;
    for (const [id, ratio] of this.ratios) if (!best || ratio > best.ratio) best = { id, ratio };
    return best;
  }

  private set(id: string | null, t: number): void {
    if (id === this.activeId) return;
    this.activeId = id;
    this.lastSwitch = t;
    for (const fn of this.listeners) fn(id);
  }
}
