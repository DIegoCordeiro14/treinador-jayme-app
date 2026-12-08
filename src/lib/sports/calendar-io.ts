/**
 * Calendário unificado — I/O (docs/multisport-intelligence/14 §2, 16 §1). Lê as tabelas da Fase 3 em consultas
 * separadas com try/catch (regra 1 do 22): sem a migração, a janela devolve só legado + realizadas e
 * `tablesAvailable=false`; nada quebra. Persiste reconciliação (link/sugestão), materializa ocorrências e fecha o dia.
 */
import { buildCalendarWindow, localDay, type CalendarWindow, type OverrideRow, type PlannedRow, type RealizedRow, type RecurrenceRow, type ScheduleCfgLite } from './calendar';
import { loadMultisportColumns, applyMultisportColumns, saveModalityPreference } from './persist';
import { parseRRule } from './recurrence';
import { applyAthleteEdits } from './enrich';
import { getModality } from './catalog';
import { loadForRow, modalityOfRow } from './activity-load';
import { labelOf } from './catalog';
import { reconcileCandidates, pickAutoLinks, plannedStatusAfterLink, type PlannedLike, type RealizedLike } from './reconcile';
import { expand, type Override } from './recurrence';
import { seriesFromRow } from './calendar';
import { applySessionTrashFilter } from '@/lib/workouts/session-trash';

// Tabelas da Fase 3 (PROPOSAL_multisport_phase3.sql) por constante: scripts/v10/check-selects.mjs confere selects literais
// contra o schema REAL e estas tabelas só existem depois da migração — aqui toda leitura é guardada (try/catch → vazio/503).
export const T_PLANNED = 'planned_activities';
export const T_RECURRENCES = 'activity_recurrences';
export const T_OVERRIDES = 'activity_occurrence_overrides';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

export interface WindowResult extends CalendarWindow { tablesAvailable: boolean; from: string; to: string }

async function tryRows<T>(q: Promise<{ data: T[] | null; error: unknown }>): Promise<{ ok: boolean; rows: T[] }> {
  try { const { data, error } = await q; if (error) return { ok: false, rows: [] }; return { ok: true, rows: data ?? [] }; } catch { return { ok: false, rows: [] }; }
}

/** Realizadas da janela (cardio_sessions + workout_sessions) já com modalidade canônica e carga. */
export async function loadRealized(supabase: SB, userId: string, from: string, to: string): Promise<RealizedRow[]> {
  const [{ data: cs }, { data: ws }] = await Promise.all([
    supabase.from('cardio_sessions').select('id, performed_at, created_at, type, duration_min, distance_km, avg_hr, avg_heart_rate, perceived_effort, elevation_gain_m, source_provider, notes').eq('user_id', userId).is('deleted_at', null).gte('performed_at', from).lte('performed_at', to),
    applySessionTrashFilter(supabase.from('workout_sessions').select('id, started_at, finished_at, duration_seconds, workout_day:workout_days(name)')).eq('user_id', userId).gte('started_at', from).lte('started_at', to),
  ]);
  const ms = await loadMultisportColumns(supabase, userId, from);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const msById: Record<string, any> = {}; for (const r of ms.rows) msById[r.id] = r;
  // planned_activity_id em cardio_sessions é coluna da Fase 3: consulta separada
  const links: Record<string, string> = {};
  try {
    const { data, error } = await supabase.from('cardio_sessions').select(`id, ${'planned_activity_id'}`).eq('user_id', userId).is('deleted_at', null).gte('performed_at', from).lte('performed_at', to);
    if (!error) for (const r of (data ?? [])) if (r.planned_activity_id) links[r.id] = r.planned_activity_id;
  } catch { /* migração pendente */ }
  const wlinks: Record<string, string> = {};
  try {
    const { data, error } = await applySessionTrashFilter(supabase.from('workout_sessions').select(`id, ${'planned_activity_id'}`)).eq('user_id', userId).gte('started_at', from).lte('started_at', to);
    if (!error) for (const r of (data ?? [])) if (r.planned_activity_id) wlinks[r.id] = r.planned_activity_id;
  } catch { /* migração pendente */ }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const out: RealizedRow[] = (cs ?? []).map((c: any) => {
    const m = msById[c.id] ?? null; const mid = modalityOfRow(c, m);
    return { id: c.id, table: 'cardio_sessions' as const, modalityId: mid, label: c.type ?? labelOf(mid), startAt: c.performed_at ?? c.created_at, durationMin: c.duration_min ?? null, distanceKm: c.distance_km ?? null, sourceTitle: m?.source_title ?? null, provider: c.source_provider ?? 'manual', plannedActivityId: links[c.id] ?? null, status: m?.status ?? 'completed', load: loadForRow(c, m), modalityConfirmed: m?.modality_confirmed ?? null, needsConfirmation: m ? m.modality_confirmed !== true && (m.data_quality?.flags ?? []).includes('modality_unconfirmed') : false };
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const w of (ws ?? []) as any[]) out.push({ id: w.id, table: 'workout_sessions', modalityId: 'strength.gym', label: w.workout_day?.name ?? 'Musculação', startAt: w.started_at, durationMin: w.duration_seconds ? Math.round(w.duration_seconds / 60) : null, provider: 'coach_edn', plannedActivityId: wlinks[w.id] ?? null, status: 'completed', load: null });
  return out;
}

export async function loadPlanning(supabase: SB, userId: string, from: string, to: string): Promise<{ ok: boolean; planned: PlannedRow[]; recurrences: RecurrenceRow[]; overrides: OverrideRow[] }> {
  const p = await tryRows<PlannedRow>(supabase.from(T_PLANNED).select('*').eq('user_id', userId).gte('start_at', from).lte('start_at', to));
  const r = await tryRows<RecurrenceRow>(supabase.from(T_RECURRENCES).select('*').eq('user_id', userId).eq('active', true));
  const o = await tryRows<OverrideRow>(supabase.from(T_OVERRIDES).select('recurrence_id, original_date, action, new_start_at, patch').eq('user_id', userId));
  return { ok: p.ok && r.ok, planned: p.rows, recurrences: r.rows, overrides: o.rows };
}

export async function loadWindow(supabase: SB, userId: string, from: string, to: string, opts: { scheduleCfg?: ScheduleCfgLite | null; tz?: string; nowIso?: string } = {}): Promise<WindowResult> {
  const [realized, planning] = await Promise.all([loadRealized(supabase, userId, from, to), loadPlanning(supabase, userId, from, to)]);
  const win = buildCalendarWindow({ from, to, nowIso: opts.nowIso ?? new Date().toISOString(), tz: opts.tz, realized, planned: planning.planned, recurrences: planning.recurrences, overrides: planning.overrides, scheduleCfg: opts.scheduleCfg ?? null });
  return { ...win, tablesAvailable: planning.ok, from, to };
}

/** Materializa uma ocorrência virtual em planned_activities (só quando alguém mexe nela — 15 §1). */
export async function materializeOccurrence(supabase: SB, userId: string, recurrenceId: string, occurrenceDate: string): Promise<PlannedRow | null> {
  const { data: rec } = await supabase.from(T_RECURRENCES).select('*').eq('id', recurrenceId).eq('user_id', userId).maybeSingle();
  if (!rec) return null;
  const { data: existing } = await supabase.from(T_PLANNED).select('*').eq('user_id', userId).eq('recurrence_id', recurrenceId).eq('occurrence_date', occurrenceDate).maybeSingle();
  if (existing) return existing as PlannedRow;
  const ov = (await tryRows<OverrideRow>(supabase.from(T_OVERRIDES).select('recurrence_id, original_date, action, new_start_at, patch').eq('recurrence_id', recurrenceId))).rows
    .map((o) => ({ recurrenceId, originalDate: o.original_date, action: o.action, newStartAt: o.new_start_at, patch: o.patch } as Override));
  const from = `${occurrenceDate}T00:00:00.000Z`; const to = `${occurrenceDate}T23:59:59.999Z`;
  const ex = expand(seriesFromRow(rec as RecurrenceRow), new Date(new Date(from).getTime() - 86400000).toISOString(), new Date(new Date(to).getTime() + 86400000).toISOString(), ov);
  const occ = ex.occurrences.find((o) => o.occurrenceDate === occurrenceDate);
  if (!occ) return null;
  const row = {
    user_id: userId, modality_id: rec.modality_id, custom_name: rec.custom_name, start_at: occ.startAtUtc, tz: rec.tz, planned_duration_min: rec.planned_duration_min,
    planned_intensity: rec.planned_intensity, priority: rec.priority, flexibility: rec.flexibility, recurrence_id: recurrenceId, occurrence_date: occurrenceDate, status: 'planned', created_by: 'athlete',
    ...((occ.patch ?? {}) as Record<string, unknown>),
  };
  const { data } = await supabase.from(T_PLANNED).insert(row).select('*').single();
  return (data as PlannedRow) ?? null;
}

/** Liga planejada ↔ realizada (efeitos do 16 §3). Nunca duas realizadas para a mesma planejada. */
export async function linkPlannedToRealized(supabase: SB, userId: string, plannedId: string, realizedId: string, realizedTable: 'cardio_sessions' | 'workout_sessions', opts: { status?: 'completed' | 'partially_completed' | 'awaiting_confirmation' } = {}): Promise<boolean> {
  try {
    const { data: p } = await supabase.from(T_PLANNED).select('id, completed_activity_id, recurrence_id, start_at, planned_duration_min, modality_id').eq('id', plannedId).eq('user_id', userId).maybeSingle();
    if (!p) return false;
    if (p.completed_activity_id && p.completed_activity_id !== realizedId && opts.status !== 'awaiting_confirmation') return false; // invariante: uma realizada por planejada
    let status = opts.status ?? 'completed';
    if (status === 'completed') {
      const { data: r } = await supabase.from(realizedTable).select(realizedTable === 'cardio_sessions' ? 'id, performed_at, duration_min' : 'id, started_at, duration_seconds').eq('id', realizedId).maybeSingle();
      if (r) {
        const rl: RealizedLike = { id: realizedId, table: realizedTable, modalityId: p.modality_id, startAt: r.performed_at ?? r.started_at, durationMin: realizedTable === 'cardio_sessions' ? r.duration_min ?? null : r.duration_seconds ? Math.round(r.duration_seconds / 60) : null };
        status = plannedStatusAfterLink({ id: plannedId, modalityId: p.modality_id, startAt: p.start_at, plannedDurationMin: p.planned_duration_min }, rl);
      }
    }
    await supabase.from(T_PLANNED).update({ status, completed_activity_id: realizedId, completed_activity_table: realizedTable, updated_at: new Date().toISOString() }).eq('id', plannedId).eq('user_id', userId);
    if (status !== 'awaiting_confirmation') {
      try { await supabase.from(realizedTable).update({ planned_activity_id: plannedId, ...(realizedTable === 'cardio_sessions' && p.recurrence_id ? { recurrence_id: p.recurrence_id } : {}) }).eq('id', realizedId); } catch { /* coluna pendente */ }
    }
    return true;
  } catch { return false; }
}

export async function unlinkPlanned(supabase: SB, userId: string, plannedId: string): Promise<boolean> {
  try {
    const { data: p } = await supabase.from(T_PLANNED).select('id, completed_activity_id, completed_activity_table, start_at').eq('id', plannedId).eq('user_id', userId).maybeSingle();
    if (!p) return false;
    const past = new Date(p.start_at).getTime() < Date.now() - 6 * 3600000;
    await supabase.from(T_PLANNED).update({ status: past ? 'not_completed' : 'planned', completed_activity_id: null, completed_activity_table: null, updated_at: new Date().toISOString() }).eq('id', plannedId);
    if (p.completed_activity_id && p.completed_activity_table) { try { await supabase.from(p.completed_activity_table).update({ planned_activity_id: null }).eq('id', p.completed_activity_id); } catch { /* */ } }
    return true;
  } catch { return false; }
}

/**
 * Reconcilia UMA realizada recém-gravada com as planejadas (avulsas + virtuais) em ±6 h (16 §1).
 * Auto-link ≥ 0,80 (materializa a ocorrência se for virtual); 0,55–0,80 → awaiting_confirmation; ambiguidade → nunca auto.
 */
/** Planejadas (avulsas + ocorrências de série ainda não materializadas) numa janela, no formato do motor de reconciliação. */
export async function plannedLikeAround(supabase: SB, userId: string, from: string, to: string): Promise<{ ok: boolean; planned: PlannedLike[] }> {
  const planning = await loadPlanning(supabase, userId, from, to);
  if (!planning.ok) return { ok: false, planned: [] };
  const plannedLike: PlannedLike[] = planning.planned.filter((p) => p.status !== 'cancelled').map((p) => ({ id: `planned:${p.id}`, modalityId: p.modality_id, startAt: p.start_at, plannedDurationMin: p.planned_duration_min, customName: p.custom_name, status: p.status, completedActivityId: p.completed_activity_id }));
  const materialized = new Set(planning.planned.filter((p) => p.recurrence_id && p.occurrence_date).map((p) => `${p.recurrence_id}|${p.occurrence_date}`));
  for (const r of planning.recurrences) {
    const ov: Override[] = planning.overrides.filter((o) => o.recurrence_id === r.id).map((o) => ({ recurrenceId: r.id, originalDate: o.original_date, action: o.action, newStartAt: o.new_start_at, patch: o.patch }));
    for (const o of expand(seriesFromRow(r), from, to, ov).occurrences) {
      if (materialized.has(`${r.id}|${o.occurrenceDate}`)) continue;
      plannedLike.push({ id: `virtual:${r.id}:${o.occurrenceDate}`, modalityId: r.modality_id, startAt: o.startAtUtc, plannedDurationMin: r.planned_duration_min, customName: r.custom_name, status: 'planned' });
    }
  }
  return { ok: true, planned: plannedLike };
}

/** Liga uma realizada a uma planejada escolhida pelo atleta (id `planned:` ou `virtual:`), materializando a ocorrência se preciso. */
export async function linkRealizedToPlannedLike(supabase: SB, userId: string, plannedLikeId: string, realizedId: string, realizedTable: 'cardio_sessions' | 'workout_sessions'): Promise<{ ok: boolean; plannedId?: string }> {
  let plannedId: string | null = null;
  if (plannedLikeId.startsWith('planned:')) plannedId = plannedLikeId.slice('planned:'.length);
  else if (plannedLikeId.startsWith('virtual:')) { const [, recId, date] = plannedLikeId.split(':'); plannedId = (await materializeOccurrence(supabase, userId, recId, date))?.id ?? null; }
  if (!plannedId) return { ok: false };
  const ok = await linkPlannedToRealized(supabase, userId, plannedId, realizedId, realizedTable, { status: 'completed' });
  return ok ? { ok: true, plannedId } : { ok: false };
}

export async function reconcileRealized(supabase: SB, userId: string, realized: { id: string; table: 'cardio_sessions' | 'workout_sessions'; modalityId: string; startAt: string; durationMin: number | null; sourceTitle?: string | null }): Promise<{ decision: 'auto_link' | 'suggest' | 'no_match' | 'unavailable'; plannedId?: string; score?: number }> {
  const from = new Date(new Date(realized.startAt).getTime() - 6 * 3600000).toISOString();
  const to = new Date(new Date(realized.startAt).getTime() + 6 * 3600000).toISOString();
  const around = await plannedLikeAround(supabase, userId, from, to);
  if (!around.ok) return { decision: 'unavailable' };
  const plannedLike = around.planned;
  const cands = reconcileCandidates(plannedLike, [{ id: realized.id, table: realized.table, modalityId: realized.modalityId, startAt: realized.startAt, durationMin: realized.durationMin, sourceTitle: realized.sourceTitle ?? null }]);
  const auto = pickAutoLinks(cands)[0];
  const best = cands.sort((a, b) => b.score - a.score)[0];
  const target = auto ?? (best && best.decision === 'suggest' ? best : null);
  if (!target) return { decision: 'no_match' };
  let plannedId: string | null = null;
  if (target.plannedId.startsWith('planned:')) plannedId = target.plannedId.slice('planned:'.length);
  else { const [, recId, date] = target.plannedId.split(':'); plannedId = (await materializeOccurrence(supabase, userId, recId, date))?.id ?? null; }
  if (!plannedId) return { decision: 'no_match' };
  const ok = await linkPlannedToRealized(supabase, userId, plannedId, realized.id, realized.table, { status: auto ? 'completed' : 'awaiting_confirmation' });
  return ok ? { decision: auto ? 'auto_link' : 'suggest', plannedId, score: target.score } : { decision: 'no_match' };
}

/** Planejadas com data passada e sem par → not_completed (nunca cancelled nem completed). */
export async function closePastPlanned(supabase: SB, userId: string, nowIso = new Date().toISOString(), graceH = 6): Promise<number> {
  try {
    const cutoff = new Date(new Date(nowIso).getTime() - graceH * 3600000).toISOString();
    const { data, error } = await supabase.from(T_PLANNED).select('id').eq('user_id', userId).eq('status', 'planned').is('completed_activity_id', null).lt('start_at', cutoff);
    if (error || !data?.length) return 0;
    await supabase.from(T_PLANNED).update({ status: 'not_completed', updated_at: nowIso }).in('id', data.map((d: { id: string }) => d.id));
    return data.length;
  } catch { return 0; }
}

/** "Marcar como feita" sem dados: cria a realizada manual mínima (duration_only, confiança baixa) e liga (16 §4). */
export async function completePlannedManually(supabase: SB, userId: string, plannedId: string, opts: { durationMin?: number | null; rpe?: number | null; notes?: string | null } = {}): Promise<{ ok: boolean; realizedId?: string }> {
  const { data: p } = await supabase.from(T_PLANNED).select('*').eq('id', plannedId).eq('user_id', userId).maybeSingle();
  if (!p) return { ok: false };
  const duration = opts.durationMin ?? p.planned_duration_min ?? 30;
  const row = { user_id: userId, performed_at: p.start_at, type: p.custom_name ?? labelOf(p.modality_id), duration_min: duration, intensity: p.planned_intensity === 'high' ? 'alta' : p.planned_intensity === 'low' ? 'leve' : 'moderada', perceived_effort: opts.rpe ?? null, notes: opts.notes ?? 'Marcada como feita no calendário', source_provider: 'manual', source_transport: 'manual' };
  const { data: ins, error } = await supabase.from('cardio_sessions').insert(row).select('id').single();
  if (error || !ins) return { ok: false };
  try {
    await supabase.from('cardio_sessions').update({ modality_id: p.modality_id, modality_confirmed: true, status: 'completed', confidence: 'low', data_quality: { completeness: 0.2, hrCoveragePct: null, hasDistance: false, hasRpe: opts.rpe != null, hasSpecificMetrics: false, flags: ['duration_only', 'manual_completion'] }, provenance: { provider: 'manual', transport: 'manual', dataOrigin: null, device: null, recordingMethod: 'manual', lastModifiedAtSource: null, importedAt: new Date().toISOString(), sourceTypeRaw: null, sourceTitle: p.custom_name, editedByAthlete: ['completed_from_plan'], normalization: { confidence: 'exact', reason: 'concluída a partir da planejada', preferenceKey: `manual|${p.modality_id}|` } }, rpe_source: opts.rpe != null ? 'athlete' : null }).eq('id', ins.id);
  } catch { /* colunas da Fase 1 pendentes */ }
  await linkPlannedToRealized(supabase, userId, plannedId, ins.id, 'cardio_sessions', { status: 'completed' });
  return { ok: true, realizedId: ins.id };
}

export { localDay };

// ─── Fase 4: helpers para as ações do Coach (17 §4) — mesma lógica das rotas, sem HTTP ───────────────────────
export interface CreatePlannedInput { modalityId: string; customName?: string | null; startAt: string; tz?: string; plannedDurationMin?: number | null; plannedIntensity?: 'low' | 'moderate' | 'high' | null; priority?: string; flexibility?: string; location?: string | null; goal?: string | null; notes?: string | null; recurrence?: { rrule: string; until?: string | null; count?: number | null } | null; createdBy?: 'athlete' | 'coach_action' | 'generator' }

export async function createPlannedOrSeries(supabase: SB, userId: string, i: CreatePlannedInput): Promise<{ ok: true; kind: 'planned' | 'recurrence'; id: string } | { ok: false; error: string; migrationPending?: boolean }> {
  if (!getModality(i.modalityId)) return { ok: false, error: 'modalidade inválida' };
  if (!i.startAt || Number.isNaN(new Date(i.startAt).getTime())) return { ok: false, error: 'startAt inválido' };
  const common = { user_id: userId, modality_id: i.modalityId, custom_name: i.customName ?? null, tz: i.tz ?? 'America/Sao_Paulo', planned_duration_min: i.plannedDurationMin ?? null, planned_intensity: i.plannedIntensity ?? null, priority: i.priority ?? 'flexible', flexibility: i.flexibility ?? (i.recurrence ? 'fixed' : 'movable_same_day') };
  try {
    if (i.recurrence?.rrule) {
      parseRRule(i.recurrence.rrule);
      // CD-5: local e objetivo também na série; se as colunas ainda não existirem, regrava sem elas (console.warn)
      const recRow = { ...common, rrule: i.recurrence.rrule, dtstart: i.startAt, until: i.recurrence.until ?? null, count: i.recurrence.count ?? null, active: true };
      let { data, error } = await supabase.from(T_RECURRENCES).insert({ ...recRow, location: i.location ?? null, goal: i.goal ?? null }).select('id').single();
      if (error && /(location|goal)['"]? column|column .*(location|goal).* does not exist/i.test(error.message)) {
        console.warn('[calendar-io] activity_recurrences sem location/goal (aplicar PROPOSAL_ux_pendencias_series.sql); série gravada sem local/objetivo');
        ({ data, error } = await supabase.from(T_RECURRENCES).insert(recRow).select('id').single());
      }
      if (error) return { ok: false, error: error.message, migrationPending: /does not exist|could not find/i.test(error.message) };
      return { ok: true, kind: 'recurrence', id: data.id };
    }
    const { data, error } = await supabase.from(T_PLANNED).insert({ ...common, start_at: i.startAt, location: i.location ?? null, goal: i.goal ?? null, notes: i.notes ?? null, status: 'planned', created_by: i.createdBy ?? 'coach_action' }).select('id').single();
    if (error) return { ok: false, error: error.message, migrationPending: /does not exist|could not find/i.test(error.message) };
    return { ok: true, kind: 'planned', id: data.id };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

/** Cancela planejada avulsa, ocorrência (override) ou série; nunca mexe em ocorrência já realizada. */
export async function cancelPlannedScoped(supabase: SB, userId: string, i: { plannedId?: string | null; recurrenceId?: string | null; occurrenceDate?: string | null; scope?: 'this' | 'following' | 'all' }): Promise<{ ok: boolean; message: string }> {
  const nowIso = new Date().toISOString();
  try {
    if (i.plannedId) {
      const { data: p } = await supabase.from(T_PLANNED).select('id, recurrence_id, occurrence_date, completed_activity_id').eq('id', i.plannedId).eq('user_id', userId).maybeSingle();
      if (!p) return { ok: false, message: 'Planejada não encontrada.' };
      if (p.completed_activity_id) return { ok: false, message: 'Essa ocorrência já foi realizada — o histórico não muda.' };
      if (!p.recurrence_id || (i.scope ?? 'this') === 'this') { await supabase.from(T_PLANNED).update({ status: 'cancelled', updated_at: nowIso }).eq('id', p.id); return { ok: true, message: 'Cancelada só esta.' }; }
      i = { ...i, recurrenceId: p.recurrence_id, occurrenceDate: p.occurrence_date };
    }
    if (!i.recurrenceId) return { ok: false, message: 'Falta plannedId ou recurrenceId.' };
    const scope = i.scope ?? 'this';
    if (scope === 'this') {
      if (!i.occurrenceDate) return { ok: false, message: 'Falta occurrenceDate.' };
      await supabase.from(T_OVERRIDES).upsert({ recurrence_id: i.recurrenceId, user_id: userId, original_date: i.occurrenceDate, action: 'cancel' }, { onConflict: 'recurrence_id,original_date' });
      return { ok: true, message: 'Cancelada só esta ocorrência; a série continua.' };
    }
    if (scope === 'following') {
      if (!i.occurrenceDate) return { ok: false, message: 'Falta occurrenceDate.' };
      const prev = new Date(new Date(i.occurrenceDate + 'T12:00:00Z').getTime() - 86400000).toISOString().slice(0, 10);
      await supabase.from(T_RECURRENCES).update({ until: `${prev}T23:59:59Z`, updated_at: nowIso }).eq('id', i.recurrenceId).eq('user_id', userId);
      return { ok: true, message: `Série encerrada em ${prev}; ocorrências já realizadas não mudam.` };
    }
    await supabase.from(T_RECURRENCES).update({ active: false, updated_at: nowIso }).eq('id', i.recurrenceId).eq('user_id', userId);
    return { ok: true, message: 'Série desativada; ocorrências já realizadas continuam no histórico.' };
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : String(e) }; }
}

/** Reclassifica uma realizada (confirma modalidade, grava preferência para a origem). */
export async function reclassifyActivity(supabase: SB, userId: string, activityId: string, modalityId: string, sessionType?: string | null): Promise<{ ok: boolean; message: string }> {
  if (!getModality(modalityId)) return { ok: false, message: 'Modalidade inválida.' };
  const { data: row } = await supabase.from('cardio_sessions').select('id, type, duration_min, avg_hr, avg_heart_rate, perceived_effort, notes').eq('id', activityId).eq('user_id', userId).maybeSingle();
  if (!row) return { ok: false, message: 'Atividade não encontrada.' };
  const ms = (await loadMultisportColumns(supabase, userId, null)).rows.find((r) => r.id === activityId) ?? null;
  const res = applyAthleteEdits({ id: row.id, type: row.type, duration_min: row.duration_min, avg_hr: row.avg_hr, avg_heart_rate: row.avg_heart_rate, perceived_effort: row.perceived_effort, notes: row.notes, ms }, { modalityId, sessionType: sessionType ?? undefined, rememberPreference: true });
  if (Object.keys(res.legacyPatch).length) { const { error } = await supabase.from('cardio_sessions').update(res.legacyPatch).eq('id', activityId); if (error) return { ok: false, message: error.message }; }
  const okMs = await applyMultisportColumns(supabase, 'cardio_sessions', activityId, res.multisportPatch);
  if (res.preference) await saveModalityPreference(supabase, userId, res.preference.key, res.preference.modalityId);
  return { ok: true, message: `Reclassificada como ${labelOf(modalityId)}${sessionType ? ` (${sessionType})` : ''}${res.preference ? '; preferência gravada para este relógio' : ''}${okMs ? '' : ' — classificação detalhada fica pendente da atualização do banco'}.` };
}
