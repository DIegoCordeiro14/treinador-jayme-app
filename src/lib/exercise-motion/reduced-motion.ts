/**
 * Estado inicial do player (08 §7, 15 reduced-motion.test):
 * `prefers-reduced-motion: reduce`, preferência interna "Reduzir animações" ou economia de dados → sem autoplay.
 */
export const LS_REDUCE_MOTION_KEY = 'edn.reduceMotion';

export interface MotionEnv {
  prefersReducedMotion?: boolean;
  appReduceMotion?: boolean;
  saveData?: boolean;
  autoplayProp?: boolean;
}

export function shouldAutoplay(env: MotionEnv): boolean {
  if (env.autoplayProp === false) return false;
  if (env.prefersReducedMotion) return false;
  if (env.appReduceMotion) return false;
  if (env.saveData) return false;
  return true;
}

/** Lê o ambiente do navegador sem lançar (SSR e testes devolvem tudo false). */
export function readMotionEnv(): MotionEnv {
  if (typeof window === 'undefined') return {};
  let prefersReducedMotion = false;
  try { prefersReducedMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { /* ignore */ }
  let appReduceMotion = false;
  try { appReduceMotion = window.localStorage.getItem(LS_REDUCE_MOTION_KEY) === '1'; } catch { /* ignore */ }
  let saveData = false;
  try {
    const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    saveData = !!conn?.saveData;
  } catch { /* ignore */ }
  return { prefersReducedMotion, appReduceMotion, saveData };
}
