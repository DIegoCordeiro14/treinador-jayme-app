/**
 * Serviço de sincronização de saúde (orquestração).
 * Usa CoachEdnHealth (bridge nativo) + funções puras de native-normalize + Supabase.
 * Cursor incremental (profiles.last_health_sync_at), dedup por provider+externalId,
 * dedup vs força (enriquece workout_session correspondente), estados de sync.
 *
 * Fase 1 (docs/multisport-intelligence/07, 08): grava modalidade canônica, métricas específicas, carga,
 * qualidade e proveniência (colunas novas em update separado enquanto a migração não existir — regra 1 do 22),
 * registra a fonte em cardio_session_sources com fingerprint, respeita a preferência lembrada do atleta e
 * deixa de inventar `intensity: 'moderada'` (F15): a intensidade vem da FC quando há FC.
 */
import { CoachEdnHealth } from '@/native/health';
import type { NativeWorkout, SyncState } from '@/native/health/definitions';
import { incrementalWindow, dedupWorkouts, dedupKey, classifyNativeWorkout, toActivity, computeSyncState, type StrengthSessionRef } from './native-normalize';
import { mapSetPhysiology, resolveMaxHr } from './strength-physiology';
import { applyMultisportColumns, loadModalityPreferences, mergeForInsert, probeMultisportSchema } from '@/lib/sports/persist';
import { canonicalFingerprint } from '@/lib/sports/dedup';
import { reconcileRealized } from '@/lib/sports/calendar-io';
import { applySessionTrashFilter } from '@/lib/workouts/session-trash';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

export interface SyncResult { state: SyncState; imported: number; enriched: number; skipped: number; lastSyncAt: string; error?: string; needsClassification?: number; removedAtSource?: number; usedChangesApi?: boolean }

// tabela da Fase 1 (health_sync_cursors) por constante: o check-selects confere o schema real e ela só existe após a migração
const T_CURSORS = 'health_sync_cursors';

async function saveCursor(supabase: SB, userId: string, deviceId: string, token: string, nowIso: string): Promise<void> {
  try { await supabase.from(T_CURSORS).upsert({ user_id: userId, device_id: deviceId, provider: 'health_connect', changes_token: token, last_sync_at: nowIso }, { onConflict: 'user_id,device_id,provider' }); } catch { /* tabela da Fase 1 pendente */ }
}

export async function runHealthSync(supabase: SB, userId: string): Promise<SyncResult> {
  const now = new Date().toISOString();
  const avail = await CoachEdnHealth.isAvailable();
  if (!avail.available) return { state: 'not_connected', imported: 0, enriched: 0, skipped: 0, lastSyncAt: now };
  let perms = await CoachEdnHealth.getHealthPermissionsStatus();
  // Sem permissão -> abre a tela do Health Connect para conceder (inclui READ_EXERCISE) e reavalia.
  if (!perms.granted) {
    try { perms = await CoachEdnHealth.requestHealthPermissions(); } catch { /* usuário pode recusar */ }
  }
  // Só a permissão das sessões (READ_EXERCISE) é bloqueante; as demais (FC, rota, segundo plano…) apenas reduzem
  // o detalhe. Antes, qualquer uma faltando travava o sync inteiro em permission_required.
  const exerciseMissing = !perms.granted && (perms.missing ?? []).some((m) => /READ_EXERCISE$/.test(m));
  if (exerciseMissing || (!perms.granted && !Array.isArray(perms.missing))) return { state: 'permission_required', imported: 0, enriched: 0, skipped: 0, lastSyncAt: now };

  // cursor
  const prof = (await supabase.from('profiles').select('last_health_sync_at, age, gender').eq('id', userId).maybeSingle()).data ?? {};
  const win = incrementalWindow(prof.last_health_sync_at ?? null, now);
  const preferences = await loadModalityPreferences(supabase, userId);
  const schemaReady = await probeMultisportSchema(supabase);
  const maxHrRef = resolveMaxHr(null, prof.age ?? null);

  let workouts: NativeWorkout[] = [];
  let withErrors = false;
  // Fase 4 (D4): Changes API quando o plugin nativo a oferece — exclusões na origem propagam; o cursor fica em
  // health_sync_cursors (tabela da Fase 1; leitura/gravação guardadas). Sem suporte ou token expirado: janela completa.
  const deletedIds = new Set<string>();
  let usedChanges = false;
  const deviceId = 'health_connect';
  if (typeof CoachEdnHealth.getChanges === 'function' && typeof CoachEdnHealth.getChangesToken === 'function') {
    try {
      let token: string | null = null;
      try { const { data } = await supabase.from(T_CURSORS).select('changes_token').eq('user_id', userId).eq('device_id', deviceId).eq('provider', 'health_connect').maybeSingle(); token = data?.changes_token ?? null; } catch { token = null; }
      if (token) {
        const page = await CoachEdnHealth.getChanges({ token });
        if (!page.tokenExpired) {
          workouts = page.upserted; for (const id of page.deletedIds) deletedIds.add(id); usedChanges = true;
          await saveCursor(supabase, userId, deviceId, page.nextToken, now);
        }
      }
      if (!usedChanges) { const t = await CoachEdnHealth.getChangesToken(); await saveCursor(supabase, userId, deviceId, t.token, now); }
    } catch { /* cai na janela */ }
  }
  // lotes capturados pelo worker em background (Fase 4): entram na mesma dedup
  if (typeof CoachEdnHealth.drainPendingBatches === 'function') {
    try { const { batches } = await CoachEdnHealth.drainPendingBatches(); for (const b of batches ?? []) { workouts.push(...(b.workouts ?? [])); for (const id of b.deletedIds ?? []) deletedIds.add(id); } } catch { /* */ }
  }
  if (!usedChanges) {
    try { workouts.push(...(await CoachEdnHealth.queryWorkouts({ startTime: win.startTime, endTime: win.endTime })).workouts); }
    catch { withErrors = true; }
  }
  // exclusões na origem (D4): a sessão apagada no relógio sai do app (lixeira, restaurável) e vira tombstone
  let removed = 0;
  if (deletedIds.size) {
    try {
      const { data: gone } = await supabase.from('cardio_sessions').select('id, external_id').eq('user_id', userId).in('external_id', [...deletedIds]).is('deleted_at', null);
      for (const g of (gone ?? [])) {
        await supabase.from('cardio_sessions').update({ deleted_at: now, deleted_by: userId, deletion_reason: 'removida na origem (Health Connect)' }).eq('id', g.id);
        try { await supabase.from('cardio_import_tombstones').insert({ user_id: userId, external_id: g.external_id, activity_fingerprint: `hc-deleted|${g.external_id}`, reason: 'deleted_at_source' }); } catch { /* */ }
        removed++;
      }
    } catch { /* */ }
  }

  // dedup por já-importados
  const seen = new Set<string>();
  const { data: existing } = await supabase.from('cardio_sessions').select('source_provider, external_id').eq('user_id', userId).not('external_id', 'is', null);
  for (const e of (existing ?? [])) if (e.external_id) seen.add(dedupKey({ provider: e.source_provider ?? 'health_connect', externalId: e.external_id }));
  const tomb = (await supabase.from('cardio_import_tombstones').select('external_id').eq('user_id', userId)).data ?? [];
  for (const t of tomb) if (t.external_id) seen.add(dedupKey({ provider: 'health_connect', externalId: t.external_id }));
  const fresh = dedupWorkouts(workouts, seen);

  // sessões de força na janela para matching
  const { data: strengthRows } = await applySessionTrashFilter(supabase.from('workout_sessions').select('id, started_at, finished_at')).eq('user_id', userId).gte('started_at', win.startTime);
  const strengthSessions: StrengthSessionRef[] = (strengthRows ?? []).map((s: { id: string; started_at: string; finished_at: string | null }) => ({ id: s.id, startedAt: s.started_at, endedAt: s.finished_at }));

  let imported = 0, enriched = 0, skipped = 0, needsClassification = 0;
  for (const w of fresh) {
    const decision = classifyNativeWorkout(w, strengthSessions);
    if (decision.destination === 'skip') { skipped++; continue; }
    let details;
    try { details = await CoachEdnHealth.queryWorkoutDetails({ externalId: w.externalId, startTime: w.startedAt, endTime: w.endedAt }); }
    catch { withErrors = true; continue; }

    if (decision.destination === 'enrich_strength' && decision.strengthSessionId) {
      await enrichStrengthSession(supabase, userId, decision.strengthSessionId, details.heartRateSamples, details.caloriesActive ?? details.caloriesTotal, prof.age ?? null);
      enriched++; continue;
    }
    // atividade (cardio, esporte ou força externa)
    const built = toActivity({ ...w, ...details }, { nowIso: now, preference: preferences[preferenceKeyOf(w)] ?? null, maxHrRef, sex: prof.gender === 'female' ? 'female' : prof.gender === 'male' ? 'male' : null });
    const insertRow = mergeForInsert({ user_id: userId, notes: 'Importado do relógio', ...built.row }, built.multisport, schemaReady);
    const { data: inserted, error } = await supabase.from('cardio_sessions').insert(insertRow).select('id').single();
    if (error || !inserted) { withErrors = true; continue; }
    const sid = inserted.id as string;
    if (!schemaReady) await applyMultisportColumns(supabase, 'cardio_sessions', sid, built.multisport);
    await recordSource(supabase, userId, sid, built.row.source_provider, built.row.source_transport, w.externalId, canonicalFingerprint({ userId, provider: w.provider, externalId: w.externalId, modalityId: built.multisport.modality_id, startAt: w.startedAt, durationMin: built.row.duration_min, distanceKm: built.row.distance_km, geoStart: details.route?.[0] ? { lat: details.route[0].latitude, lon: details.route[0].longitude } : null }));
    if (built.normalized.needsConfirmation) needsClassification++;
    // Fase 3 (16 §1): reconcilia com a planejada do horário (auto ≥ 0,80; sugestão 0,55–0,80); sem a migração, no-op
    try { await reconcileRealized(supabase, userId, { id: sid, table: 'cardio_sessions', modalityId: built.multisport.modality_id, startAt: w.startedAt, durationMin: built.row.duration_min, sourceTitle: built.multisport.source_title }); } catch { /* */ }
    imported++;
  }

  await supabase.from('profiles').update({ last_health_sync_at: now }).eq('id', userId);
  const partial = fresh.some(w => w.hasRoute === false && (w.distanceMeters ?? 0) > 0);
  const state = computeSyncState({ available: true, granted: true, syncing: false, found: fresh.length, withErrors, partial });
  return { state, imported, enriched, skipped, lastSyncAt: now, error: withErrors ? 'Alguns registros falharam ao ler' : undefined, needsClassification, removedAtSource: removed, usedChangesApi: usedChanges };
}

function preferenceKeyOf(w: NativeWorkout): string {
  return `${w.provider}|${w.sourceSportType ?? w.sportType}|${(w.title ?? w.notes ?? '').trim().toLowerCase()}`;
}

/** Registra a fonte da atividade (cardio_session_sources); fingerprint em update separado (coluna da Fase 1). */
async function recordSource(supabase: SB, userId: string, sessionId: string, provider: string, transport: string, externalId: string, fingerprint: string): Promise<void> {
  try {
    const { data } = await supabase.from('cardio_session_sources').insert({ user_id: userId, session_id: sessionId, provider, transport, external_id: externalId }).select('id').single();
    if (data?.id) { try { await supabase.from('cardio_session_sources').update({ fingerprint, match_status: 'auto', match_confidence: 1 }).eq('id', data.id); } catch { /* migração pendente */ } }
  } catch { /* não-fatal */ }
}

/** Enriquece uma sessão de força com FC por série (usa timestamps das séries). */
export async function enrichStrengthSession(supabase: SB, userId: string, sessionId: string, hrSamples: { timestamp: string; bpm: number }[], calories: number | null | undefined, age: number | null): Promise<boolean> {
  if (!hrSamples?.length) return false;
  const { data: sets } = await supabase.from('session_sets').select('id, set_number, started_at, ended_at, max_hr').eq('session_id', sessionId).order('set_number', { ascending: true });
  if (!sets?.length) return false;
  const samples = hrSamples.map(h => ({ t: new Date(h.timestamp).getTime(), bpm: h.bpm })).filter(s => Number.isFinite(s.t));
  const windows = (sets as { id: string; started_at: string | null; ended_at: string | null }[])
    .filter(s => s.started_at && s.ended_at)
    .map((s, i) => ({ setNumber: i, startMs: new Date(s.started_at as string).getTime(), endMs: new Date(s.ended_at as string).getTime(), id: s.id }));
  if (!windows.length) return false;
  const phys = mapSetPhysiology({ sets: windows.map(w => ({ setNumber: w.setNumber, startMs: w.startMs, endMs: w.endMs })), hrSamples: samples, age });
  for (let i = 0; i < windows.length; i++) {
    const p = phys[i]; if (p.avgHr == null) continue;
    await supabase.from('session_sets').update({ avg_hr: p.avgHr, max_hr: p.maxHr, pct_hr_max: p.pctHrMax, hr_zone: p.zone, calories: p.calories }).eq('id', windows[i].id);
  }
  // atualiza resumo na sessão
  const allBpm = samples.map(s => s.bpm);
  if (allBpm.length) {
    const avg = Math.round(allBpm.reduce((a, b) => a + b, 0) / allBpm.length);
    await supabase.from('workout_sessions').update({ avg_hr: avg, max_hr: Math.max(...allBpm), ...(calories != null ? { calories_burned: Math.round(calories) } : {}) }).eq('id', sessionId);
  }
  return true;
}
