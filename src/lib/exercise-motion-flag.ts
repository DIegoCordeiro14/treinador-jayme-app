/**
 * Fase 24 — Exercise Motion Engine. `NEXT_PUBLIC_EXERCISE_MOTION=0|1`.
 * Nasce DESLIGADA: variável ausente ou vazia = false (diferente das ondas UX já aprovadas em ux-flags.ts).
 * Desligar = definir `0` (ou remover) na Vercel e redeployar, sem voltar código (docs/exercise-motion/18).
 * O nome é escrito literalmente porque o Next.js só substitui `process.env.X` por extenso.
 * Lista branca de valores "ligado": qualquer outra coisa (inclusive erro de digitação) = desligado.
 */
const RAW = process.env.NEXT_PUBLIC_EXERCISE_MOTION;

export function parseMotionFlag(raw: string | undefined): boolean {
  if (raw === undefined || raw === "") return false;
  const s = raw.trim().toLowerCase();
  return s === "1" || s === "true" || s === "on";
}

export function exerciseMotionEnabled(): boolean {
  return parseMotionFlag(RAW);
}

export const EXERCISE_MOTION = exerciseMotionEnabled();
