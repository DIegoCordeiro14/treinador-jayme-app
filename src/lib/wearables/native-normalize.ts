/**
 * Normalização determinística da camada nativa (transporte -> motores existentes).
 * Funções puras e testáveis: janela incremental, dedup, matching força↔wearable,
 * classificação de destino (enriquecer força / importar atividade), linha de atividade.
 *
 * Fase 1 (docs/multisport-intelligence/07): a modalidade vem do catálogo único (`buildActivity`), força
 * externa sem sessão do Coach deixa de ser descartada (F7) e vira atividade `strength.*` em cardio_sessions —
 * participa de fadiga/recuperação/energia, sem gerar séries nem volume por músculo.
 */
import type { NativeWorkout, NativeWorkoutDetails, SyncState } from '../../native/health/definitions';
import { familyOf } from '../sports/catalog';
import { buildActivity, normalizeNative, type ActivityBuild, type BuildOptions } from '../sports/to-activity';

/** Janela incremental com overlap para não perder registros que sincronizam tarde. */
export function incrementalWindow(lastSyncIso: string | null, nowIso: string, overlapMinutes = 10, maxDaysBack = 30): { startTime: string; endTime: string } {
  const now = new Date(nowIso).getTime();
  let start: number;
  if (lastSyncIso) start = new Date(lastSyncIso).getTime() - overlapMinutes * 60000;
  else start = now - maxDaysBack * 86400000;
  const floor = now - maxDaysBack * 86400000;
  if (start < floor) start = floor;
  return { startTime: new Date(start).toISOString(), endTime: new Date(now).toISOString() };
}

/** Chave de dedup estável. */
export function dedupKey(w: { provider: string; externalId: string }): string { return `${w.provider}::${w.externalId}`; }

/** Remove atividades já importadas (por provider+externalId). */
export function dedupWorkouts<T extends { provider: string; externalId: string }>(workouts: T[], seenKeys: Set<string>): T[] {
  const out: T[] = []; const local = new Set<string>();
  for (const w of workouts) { const k = dedupKey(w); if (seenKeys.has(k) || local.has(k)) continue; local.add(k); out.push(w); }
  return out;
}

/** Força (família `strength` do catálogo) — decide o matching com workout_sessions do Coach. */
export function isStrengthWorkout(w: NativeWorkout | { sportType: string; sourceSportType?: string | null; provider?: string; title?: string | null }): boolean {
  const n = normalizeNative({ externalId: '', provider: w.provider ?? 'health_connect', startedAt: '', endedAt: '', durationSeconds: 0, hasRoute: false, hasHeartRateSamples: false, ...w } as NativeWorkout);
  return familyOf(n.preferred ?? n.modalityId) === 'strength';
}

export interface StrengthSessionRef { id: string; startedAt: string; endedAt: string | null }

/**
 * Casa uma atividade de força do wearable com uma workout_session do Coach na mesma
 * janela (mesmo usuário assumido pelo chamador). Retorna o id da sessão ou null.
 * Critério: início próximo (<= toleranceMin) OU sobreposição temporal.
 */
export function matchStrengthWorkout(nativeW: { startedAt: string; endedAt: string }, sessions: StrengthSessionRef[], toleranceMin = 20): string | null {
  const nS = new Date(nativeW.startedAt).getTime();
  const nE = new Date(nativeW.endedAt).getTime();
  let best: { id: string; delta: number } | null = null;
  for (const s of sessions) {
    const sS = new Date(s.startedAt).getTime();
    const sE = s.endedAt ? new Date(s.endedAt).getTime() : sS + 90 * 60000;
    const startClose = Math.abs(sS - nS) <= toleranceMin * 60000;
    const overlap = nS <= sE && sS <= nE;
    if (startClose || overlap) { const delta = Math.abs(sS - nS); if (!best || delta < best.delta) best = { id: s.id, delta }; }
  }
  return best?.id ?? null;
}

export type ImportDestination = 'enrich_strength' | 'import_cardio' | 'skip';

/**
 * Decide o destino de uma atividade nativa.
 * - força COM sessão do Coach na janela → enriquecer a sessão (FC por série);
 * - força SEM sessão → importar como atividade `strength.*` (F7: antes era `skip`);
 * - sem nenhum sinal (duração < 60 s, sem FC/distância/calorias/rota) → skip.
 */
export function classifyNativeWorkout(w: NativeWorkout, strengthSessions: StrengthSessionRef[]): { destination: ImportDestination; strengthSessionId?: string; reason: string } {
  const hasSignal = w.hasRoute || (w.distanceMeters ?? 0) > 0 || (w.caloriesActive ?? w.caloriesTotal ?? 0) > 0 || w.hasHeartRateSamples || w.durationSeconds >= 60;
  if (isStrengthWorkout(w)) {
    const sid = matchStrengthWorkout(w, strengthSessions);
    if (sid) return { destination: 'enrich_strength', strengthSessionId: sid, reason: 'Força correspondente encontrada — enriquecer sessão existente.' };
    if (!hasSignal) return { destination: 'skip', reason: 'Sem sinal de atividade.' };
    return { destination: 'import_cardio', reason: 'Musculação fora do app — importada como atividade (sem séries, só carga/fadiga/energia).' };
  }
  if (!hasSignal) return { destination: 'skip', reason: 'Sem sinal de atividade.' };
  return { destination: 'import_cardio', reason: 'Atividade de cardio/esporte importável.' };
}

/**
 * Linha de cardio a partir do detalhe nativo (o chamador injeta user_id/session_id).
 * Compatibilidade: devolve só as colunas legadas. Use `toActivity` para ter também as colunas da Fase 1.
 */
export function toCardioRow(d: NativeWorkoutDetails, opts: BuildOptions = {}) {
  return buildActivity(d, opts).row;
}

/** Linha legada + colunas novas + normalização (Fase 1). */
export function toActivity(d: NativeWorkoutDetails, opts: BuildOptions = {}): ActivityBuild {
  return buildActivity(d, opts);
}

export function computeSyncState(o: { available: boolean; granted: boolean; syncing: boolean; found: number; withErrors: boolean; partial: boolean }): SyncState {
  if (!o.available) return 'not_connected';
  if (!o.granted) return 'permission_required';
  if (o.syncing) return 'syncing';
  if (o.withErrors) return 'error';
  if (o.partial) return 'partial';
  if (o.found >= 0) return 'synced';
  return 'connected';
}
