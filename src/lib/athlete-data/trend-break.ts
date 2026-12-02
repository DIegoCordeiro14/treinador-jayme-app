// src/lib/athlete-data/trend-break.ts
// ─────────────────────────────────────────────────────────────────────────────
// Quebra de tendência (SF-03c/SF-03d). PURO.
//
// O resolvedor já detectava salto de PESO entre pesagens separadas por minutos
// (erro de aparelho). Faltava o caso mais comum e mais danoso: a leitura que é
// plausível em si, mas impossível dado o histórico — %G 25 → 8 em sete dias,
// massa magra +6 kg em duas semanas. Aparelho doméstico trocado, OCR que leu
// "8" onde havia "28", medição em jejum vs pós-treino: tudo aparece assim.
//
// O modelo é simples e conservador: um PISO absoluto (erro do aparelho e
// variação de condição no mesmo dia) mais uma TAXA DIÁRIA do que o corpo
// consegue de fato mudar. Fora dessa conta, o valor não é descartado — é
// marcado para o atleta confirmar. Nenhuma medição é apagada em lugar nenhum.
// ─────────────────────────────────────────────────────────────────────────────

export interface TrendBreakLimit {
  /** Variação tolerada de graça, independente do tempo (erro do aparelho + condição). */
  floor: number;
  /** Variação tolerada por dia além do piso. */
  perDay: number;
}

/**
 * Limites por métrica. Generosos de propósito: a ideia é pegar o impossível,
 * não discutir com quem está realmente emagrecendo rápido.
 *   peso:      3 kg + 300 g/dia  → 9 kg em 20 dias ainda passa
 *   %gordura:  3 pp + 0,3 pp/dia → 7 dias tolera 5,1 pp (25→8 = 17 pp: quebra)
 *   massa magra/músculo: ganho/perda real é muito mais lento que o peso
 */
export const TREND_BREAK_LIMITS: Record<string, TrendBreakLimit> = {
  weight: { floor: 3, perDay: 0.3 },
  bodyFat: { floor: 3, perDay: 0.3 },
  leanMass: { floor: 2.5, perDay: 0.2 },
  muscleMass: { floor: 2, perDay: 0.2 },
  bodyWater: { floor: 6, perDay: 0.4 },
  bmr: { floor: 250, perDay: 10 },
};

/** Abaixo disso o intervalo é "mesmo dia": quem cuida dele é a regra de kg/hora. */
export const MIN_DAYS_APART = 0.5;
/** Acima disso não há tendência a quebrar — são dois momentos de vida diferentes. */
export const MAX_DAYS_APART = 120;

/**
 * A medição mais nova contradiz a anterior além do fisiologicamente possível?
 * `daysApart` é sempre positivo (prev é a mais antiga).
 */
export function isTrendBreak(metric: string, prevValue: number, curValue: number, daysApart: number): boolean {
  const lim = TREND_BREAK_LIMITS[metric];
  if (!lim) return false;
  if (!Number.isFinite(daysApart) || daysApart < MIN_DAYS_APART || daysApart > MAX_DAYS_APART) return false;
  const allowed = lim.floor + lim.perDay * daysApart;
  return Math.abs(curValue - prevValue) > allowed;
}

/** Texto curto para a tela/Coach explicarem por que o valor pede confirmação. */
export function trendBreakNote(metric: string, prevValue: number, curValue: number, daysApart: number): string {
  const d = Math.round(daysApart);
  return `Variação de ${prevValue} para ${curValue} em ${d} dia(s) é maior do que o corpo muda nesse tempo — confirme a medição (aparelho, horário, jejum) antes de usá-la como referência.`;
}
