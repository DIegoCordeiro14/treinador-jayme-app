// src/lib/ui/active-session.ts — sessão de treino em andamento (V10, Bloco 09). PURO.
// A tela de execução salva o progresso em localStorage (`edn_workout_progress_<planId>_<dayId>`).
// Aqui só LEMOS esse estado para a barra persistente; nada é gravado nem recalculado.

export const PROGRESS_PREFIX = 'edn_workout_progress_';
const MAX_AGE_MS = 24 * 60 * 60 * 1000; // sessão abandonada há mais de 24 h não vira barra

export interface ActiveSession {
  key: string;
  planId: string;
  dayId: string;
  href: string;
  dayName: string | null;
  setsDone: number;
  setsTotal: number;
  elapsedSec: number;
  isPaused: boolean;
}

interface SavedProgress {
  elapsed?: number;
  isPaused?: boolean;
  startedAt?: string;
  savedAt?: number;
  dayName?: string;
  exStates?: Array<{ sets?: Array<{ completed?: boolean }> }>;
}

/** Interpreta UMA entrada salva; null se inválida, vazia ou velha demais. */
export function parseSession(key: string, raw: string | null, nowMs: number): ActiveSession | null {
  if (!raw || !key.startsWith(PROGRESS_PREFIX)) return null;
  const rest = key.slice(PROGRESS_PREFIX.length);
  const sep = rest.lastIndexOf('_');
  if (sep <= 0 || sep === rest.length - 1) return null; // ids são uuid (sem "_")
  const planId = rest.slice(0, sep), dayId = rest.slice(sep + 1);
  let s: SavedProgress;
  try { s = JSON.parse(raw); } catch { return null; }
  if (!s || !Array.isArray(s.exStates)) return null;

  const startedMs = s.startedAt ? Date.parse(s.startedAt) : NaN;
  const refMs = typeof s.savedAt === 'number' ? s.savedAt : startedMs;
  if (!Number.isFinite(refMs) || nowMs - refMs > MAX_AGE_MS) return null;

  const sets = s.exStates.flatMap(e => e?.sets ?? []);
  const base = Math.max(0, Math.floor(s.elapsed ?? 0));
  // Sair da tela não pausa o treino (a página só salva): o relógio segue correndo desde o último salvamento.
  const elapsedSec = s.isPaused || typeof s.savedAt !== 'number' ? base : base + Math.max(0, Math.floor((nowMs - s.savedAt) / 1000));
  return {
    key, planId, dayId,
    href: `/app/treinos/${planId}/executar?day=${dayId}`,
    dayName: typeof s.dayName === 'string' && s.dayName ? s.dayName : null,
    setsDone: sets.filter(x => x?.completed).length,
    setsTotal: sets.length,
    elapsedSec,
    isPaused: !!s.isPaused,
  };
}

/** Entre todas as entradas salvas, a sessão válida mais recente. */
export function pickActiveSession(entries: Array<[string, string | null]>, nowMs: number): ActiveSession | null {
  let best: { s: ActiveSession; ref: number } | null = null;
  for (const [k, v] of entries) {
    const s = parseSession(k, v, nowMs);
    if (!s) continue;
    let ref = 0;
    try { const j = JSON.parse(v as string); ref = j.savedAt ?? Date.parse(j.startedAt) ?? 0; } catch { /* */ }
    if (!best || ref > best.ref) best = { s, ref };
  }
  return best?.s ?? null;
}

export function formatElapsed(sec: number): string {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
