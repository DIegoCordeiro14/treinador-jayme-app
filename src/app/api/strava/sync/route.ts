import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { listActivities, refreshTokens, stravaConfigured, stravaToActivity } from '@/lib/strava/strava';
import { applyMultisportColumns, loadModalityPreferences, mergeForInsert, probeMultisportSchema } from '@/lib/sports/persist';
import { reconcileRealized } from '@/lib/sports/calendar-io';
import { resolveMaxHr } from '@/lib/wearables/strength-physiology';
import { canonicalFingerprint, matchActivities } from '@/lib/sports/dedup';
import { modalityOfRow } from '@/lib/sports/activity-load';
import { loadMultisportColumns } from '@/lib/sports/persist';

export const runtime = 'nodejs';
export const maxDuration = 30;
const T_STRAVA = 'strava_connections';

/**
 * POST /api/strava/sync — importa atividades novas do Strava (Fase 5). Dedup: identidade (provider+externalId),
 * depois L2 (docs 08) contra as atividades já existentes em ±2 h (mesma família) → auto-merge NÃO: só marca
 * sugestão (nunca mescla sozinho quando há dúvida). Reconcilia com a agenda. GET devolve o estado da conexão.
 */
export async function GET() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!stravaConfigured()) return Response.json({ configured: false, connected: false });
  try {
    const { data, error } = await supabase.from(T_STRAVA).select('athlete_id, expires_at, last_sync_at, updated_at').eq('user_id', user.id).maybeSingle();
    if (error) return Response.json({ configured: true, connected: false, migrationPending: /does not exist|could not find/i.test(error.message) });
    return Response.json({ configured: true, connected: !!data, athleteId: data?.athlete_id ?? null, lastSyncAt: data?.last_sync_at ?? null });
  } catch { return Response.json({ configured: true, connected: false }); }
}

export async function POST(_req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!stravaConfigured()) return Response.json({ error: 'A conexão com o Strava ainda não está disponível neste app.', code: 'NOT_CONFIGURED' }, { status: 503 });
  const { data: conn, error: cErr } = await supabase.from(T_STRAVA).select('*').eq('user_id', user.id).maybeSingle();
  if (cErr) { console.error('[strava/sync] strava_connections:', cErr.message); return Response.json({ error: 'A sincronização com o Strava ainda não está disponível nesta versão.', code: 'MIGRATION_PENDING' }, { status: 503 }); }
  if (!conn) return Response.json({ error: 'Strava não conectado.', code: 'NOT_CONNECTED' }, { status: 409 });
  try {
    let access = conn.access_token as string;
    if (new Date(conn.expires_at).getTime() < Date.now() + 60_000) {
      const t = await refreshTokens(process.env.STRAVA_CLIENT_ID!, process.env.STRAVA_CLIENT_SECRET!, conn.refresh_token);
      access = t.access_token;
      await supabase.from(T_STRAVA).update({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: new Date(t.expires_at * 1000).toISOString(), updated_at: new Date().toISOString() }).eq('user_id', user.id);
    }
    const after = conn.last_sync_at ? Math.floor(new Date(conn.last_sync_at).getTime() / 1000) - 3600 : Math.floor((Date.now() - 30 * 86400000) / 1000);
    const acts = await listActivities(access, after, 1, 100);
    const now = new Date().toISOString();
    const [{ data: prof }, prefs, schemaReady] = await Promise.all([
      supabase.from('profiles').select('age, gender').eq('id', user.id).maybeSingle(), loadModalityPreferences(supabase, user.id), probeMultisportSchema(supabase),
    ]);
    const { data: existing } = await supabase.from('cardio_sessions').select('id, external_id, source_provider, performed_at, duration_min, distance_km, type').eq('user_id', user.id).is('deleted_at', null).gte('performed_at', new Date((after - 7200) * 1000).toISOString());
    const ms = await loadMultisportColumns(supabase, user.id, new Date((after - 7200) * 1000).toISOString());
    const msById: Record<string, any> = {}; for (const r of ms.rows) msById[r.id] = r;
    const seen = new Set((existing ?? []).filter((e: any) => e.source_provider === 'strava' && e.external_id).map((e: any) => e.external_id));
    let imported = 0, suggested = 0, skipped = 0;
    for (const a of acts) {
      const ext = `strava:${a.id}`;
      if (seen.has(ext)) { skipped++; continue; }
      const built = stravaToActivity(a, { nowIso: now, maxHrRef: resolveMaxHr(null, (prof as any)?.age ?? null), preference: prefs[`strava|${a.sport_type ?? a.type ?? 'Workout'}|${(a.name ?? '').trim().toLowerCase()}`] ?? null });
      // L2 (08): mesma família a ±2 h → não mescla sozinho; marca sugestão na proveniência e NÃO duplica se for 'same' (≥ 0,85)
      const key = { userId: user.id, provider: 'strava', externalId: ext, modalityId: built.multisport.modality_id, startAt: built.row.performed_at, durationMin: built.row.duration_min, distanceKm: built.row.distance_km };
      let dup: { id: string; decision: string; score: number } | null = null;
      for (const e of (existing ?? []) as any[]) {
        if (Math.abs(new Date(e.performed_at).getTime() - new Date(built.row.performed_at).getTime()) > 2 * 3600000) continue;
        const m = matchActivities(key, { userId: user.id, provider: e.source_provider ?? 'manual', externalId: e.external_id, modalityId: modalityOfRow(e, msById[e.id]), startAt: e.performed_at, durationMin: e.duration_min, distanceKm: e.distance_km });
        if (m.decision !== 'distinct' && (!dup || m.score > dup.score)) dup = { id: e.id, decision: m.decision, score: m.score };
      }
      if (dup?.decision === 'same') {
        // identidade quase certa: registra a fonte na linha existente em vez de criar outra (um gasto, uma carga)
        try { await supabase.from('cardio_session_sources').insert({ user_id: user.id, session_id: dup.id, provider: 'strava', transport: 'strava', external_id: ext }); } catch { /* */ }
        try { await supabase.from('cardio_session_sources').update({ fingerprint: canonicalFingerprint(key), match_status: 'auto', match_confidence: dup.score }).eq('session_id', dup.id).eq('external_id', ext); } catch { /* */ }
        skipped++; continue;
      }
      const prov = { ...built.multisport.provenance, ...(dup ? { duplicateSuggestion: { sessionId: dup.id, score: dup.score } } : {}) };
      const insertRow = mergeForInsert({ user_id: user.id, notes: `Importado do Strava: ${a.name ?? ''}`.trim(), ...built.row }, { ...built.multisport, provenance: prov }, schemaReady);
      const { data: ins, error } = await supabase.from('cardio_sessions').insert(insertRow).select('id').single();
      if (error || !ins) continue;
      if (!schemaReady) await applyMultisportColumns(supabase, 'cardio_sessions', ins.id, { ...built.multisport, provenance: prov });
      try { await supabase.from('cardio_session_sources').insert({ user_id: user.id, session_id: ins.id, provider: 'strava', transport: 'strava', external_id: ext }); } catch { /* */ }
      try { await reconcileRealized(supabase, user.id, { id: ins.id, table: 'cardio_sessions', modalityId: built.multisport.modality_id, startAt: built.row.performed_at, durationMin: built.row.duration_min, sourceTitle: a.name ?? null }); } catch { /* */ }
      if (dup) suggested++;
      imported++;
    }
    await supabase.from(T_STRAVA).update({ last_sync_at: now, updated_at: now }).eq('user_id', user.id);
    return Response.json({ imported, suggestedDuplicates: suggested, skipped, fetched: acts.length });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Erro' }, { status: 500 });
  }
}
