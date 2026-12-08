import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getModality } from '@/lib/sports/catalog';
import { parseRRule, splitSeries, describeRRule } from '@/lib/sports/recurrence';
import { seriesFromRow } from '@/lib/sports/calendar';
import { completePlannedManually, linkPlannedToRealized, materializeOccurrence, unlinkPlanned, T_PLANNED, T_RECURRENCES, T_OVERRIDES } from '@/lib/sports/calendar-io';

export const runtime = 'nodejs';
export const maxDuration = 15;

const PRIORITIES = new Set(['mandatory', 'priority', 'flexible', 'optional', 'competitive', 'recreational']);
const FLEX = new Set(['fixed', 'movable_same_day', 'movable_week']);
const MISSING = /relation .* does not exist|could not find the table|42P01/i;
/** CD-11 / CW-09: o detalhe técnico vai para o log; a tela recebe uma frase. */
function friendly(detail: string): string {
  console.error('[planned-activities]', detail);
  return 'Não foi possível salvar a alteração agora. Tente de novo em instantes.';
}
/** 'YYYY-MM-DD' + 'HH:mm' no fuso da série → ISO UTC (dtstart é timestamptz). */
function localToUtcIso(ymd: string, hhmm: string, tz: string): string {
  const guess = new Date(`${ymd}T${hhmm}:00Z`).getTime();
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(guess));
  const get = (t: string) => Number(parts.find((x) => x.type === t)?.value ?? '0');
  const asLocal = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'));
  return new Date(guess - (asLocal - guess)).toISOString();
}
const unavailable = () => Response.json({ error: 'Agendar ainda não está disponível nesta versão. Registrar a atividade já funciona.', code: 'MIGRATION_PENDING' }, { status: 503 });

async function auth() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return { supabase, user };
}

/** GET ?from&to — planejadas avulsas/materializadas e séries ativas (as ocorrências virtuais vêm por /api/activities). */
export async function GET(req: NextRequest) {
  const { supabase, user } = await auth();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const from = sp.get('from') ?? new Date(Date.now() - 30 * 86400000).toISOString();
  const to = sp.get('to') ?? new Date(Date.now() + 60 * 86400000).toISOString();
  const [p, r] = await Promise.all([
    supabase.from(T_PLANNED).select('*').eq('user_id', user.id).gte('start_at', from).lte('start_at', to).order('start_at'),
    supabase.from(T_RECURRENCES).select('*').eq('user_id', user.id).order('created_at'),
  ]);
  if (p.error && MISSING.test(String(p.error.message ?? p.error.code))) return unavailable();
  return Response.json({ planned: p.data ?? [], recurrences: (r.data ?? []).map((x: any) => ({ ...x, description: describeRRule(x.rrule, seriesFromRow(x).dtstart) })) });
}

/**
 * POST — cria planejada avulsa ou série (docs 14 §3, 15). Body:
 * { modalityId, customName?, startAt, tz?, plannedDurationMin?, plannedIntensity?, plannedRpe?, location?, goal?, notes?, priority?, flexibility?,
 *   recurrence?: { rrule, until?, count?, pausedFrom?, pausedUntil? } }
 */
/** `location`/`goal` ainda não existem em activity_recurrences (CD-5) → PostgREST responde "column … does not exist" / "Could not find the 'goal' column". */
function isMissingSeriesColumn(msg: string | null | undefined): boolean {
  return /(location|goal)['"]? column|column .*(location|goal).* does not exist/i.test(String(msg ?? ''));
}

export async function POST(req: NextRequest) {
  const { supabase, user } = await auth();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  if (!getModality(b.modalityId)) return Response.json({ error: 'modalidade inválida' }, { status: 400 });
  if (!b.startAt || Number.isNaN(new Date(b.startAt).getTime())) return Response.json({ error: 'startAt inválido' }, { status: 400 });
  const priority = PRIORITIES.has(b.priority) ? b.priority : 'flexible';
  const flexibility = FLEX.has(b.flexibility) ? b.flexibility : (b.recurrence ? 'fixed' : 'movable_same_day');
  const common = {
    user_id: user.id, modality_id: b.modalityId, custom_name: b.customName ?? null, tz: b.tz ?? 'America/Sao_Paulo',
    planned_duration_min: b.plannedDurationMin ?? null, planned_intensity: ['low', 'moderate', 'high'].includes(b.plannedIntensity) ? b.plannedIntensity : null,
    priority, flexibility,
  };
  if (b.recurrence?.rrule) {
    try { parseRRule(b.recurrence.rrule); } catch (e) { return Response.json({ error: 'Recorrência inválida. Confira os dias e a hora.' }, { status: 400 }); }
    // CD-5: local e objetivo também na série. Até PROPOSAL_ux_pendencias_series.sql ser aplicada, as colunas podem não
    // existir — nesse caso grava de novo sem elas e avisa no log (nada é perdido além desses dois campos).
    const recRow = { ...common, rrule: b.recurrence.rrule, dtstart: b.startAt, until: b.recurrence.until ?? null, count: b.recurrence.count ?? null, paused_from: b.recurrence.pausedFrom ?? null, paused_until: b.recurrence.pausedUntil ?? null, active: true };
    const withExtras = { ...recRow, location: b.location ?? null, goal: b.goal ?? null };
    let { data, error } = await supabase.from(T_RECURRENCES).insert(withExtras).select('*').single();
    if (error && isMissingSeriesColumn(error.message)) {
      console.warn('[planned-activities] activity_recurrences sem location/goal (aplicar PROPOSAL_ux_pendencias_series.sql); série gravada sem local/objetivo');
      ({ data, error } = await supabase.from(T_RECURRENCES).insert(recRow).select('*').single());
    }
    if (error) return MISSING.test(error.message) ? unavailable() : Response.json({ error: friendly(error.message) }, { status: 500 });
    return Response.json({ recurrence: data, description: describeRRule(data.rrule, seriesFromRow(data).dtstart), inserts: 1, note: 'As ocorrências são expandidas na janela consultada; nada foi criado em massa.' });
  }
  const { data, error } = await supabase.from(T_PLANNED).insert({ ...common, start_at: b.startAt, planned_rpe: b.plannedRpe ?? null, location: b.location ?? null, goal: b.goal ?? null, notes: b.notes ?? null, status: 'planned', created_by: b.createdBy === 'coach_action' ? 'coach_action' : 'athlete' }).select('*').single();
  if (error) return MISSING.test(error.message) ? unavailable() : Response.json({ error: friendly(error.message) }, { status: 500 });
  return Response.json({ planned: data });
}

/**
 * PATCH — edita (docs 15 §4). Body:
 * { plannedId?, recurrenceId?, occurrenceDate?, scope: 'this'|'following'|'all', patch: {...}, action?: 'cancel'|'reschedule'|'complete'|'link'|'unlink'|'confirm'|'reject' }
 */
export async function PATCH(req: NextRequest) {
  const { supabase, user } = await auth();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const nowIso = new Date().toISOString();
  const action = String(b.action ?? 'edit');
  const patch = (b.patch ?? {}) as Record<string, unknown>;
  const allowed: Record<string, string> = { customName: 'custom_name', startAt: 'start_at', plannedDurationMin: 'planned_duration_min', plannedIntensity: 'planned_intensity', plannedRpe: 'planned_rpe', location: 'location', goal: 'goal', notes: 'notes', priority: 'priority', flexibility: 'flexibility', modalityId: 'modality_id' };
  const dbPatch: Record<string, unknown> = {};
  for (const [k, col] of Object.entries(allowed)) if (patch[k] !== undefined) dbPatch[col] = patch[k];
  if (dbPatch.modality_id && !getModality(String(dbPatch.modality_id))) return Response.json({ error: 'modalidade inválida' }, { status: 400 });

  try {
    // ── reconciliação manual (M13) ──
    if (action === 'confirm' || action === 'link') {
      const ok = await linkPlannedToRealized(supabase, user.id, String(b.plannedId), String(b.realizedId), b.realizedTable === 'workout_sessions' ? 'workout_sessions' : 'cardio_sessions', { status: 'completed' });
      return Response.json({ ok });
    }
    if (action === 'reject' || action === 'unlink') return Response.json({ ok: await unlinkPlanned(supabase, user.id, String(b.plannedId)) });
    if (action === 'complete') {
      let id = b.plannedId as string | undefined;
      if (!id && b.recurrenceId && b.occurrenceDate) id = (await materializeOccurrence(supabase, user.id, b.recurrenceId, b.occurrenceDate))?.id;
      if (!id) return Response.json({ error: 'planejada não encontrada' }, { status: 404 });
      // C-07: devolve também o plannedId (a ocorrência virtual acaba de ser materializada) para o "Desfazer" do toast
      return Response.json({ ...(await completePlannedManually(supabase, user.id, id, { durationMin: b.durationMin ?? null, rpe: b.rpe ?? null, notes: b.notes ?? null })), plannedId: id });
    }

    // ── avulsa / ocorrência já materializada ──
    if (b.plannedId) {
      const { data: p } = await supabase.from(T_PLANNED).select('id, recurrence_id, occurrence_date, completed_activity_id, start_at').eq('id', b.plannedId).eq('user_id', user.id).maybeSingle();
      if (!p) return Response.json({ error: 'planejada não encontrada' }, { status: 404 });
      if (p.completed_activity_id && (action === 'cancel' || dbPatch.start_at)) return Response.json({ error: 'Ocorrência já realizada não muda (histórico intocável).' }, { status: 409 });
      if (p.recurrence_id && (b.scope === 'following' || b.scope === 'all')) { b.recurrenceId = p.recurrence_id; b.occurrenceDate = p.occurrence_date; }
      else {
        const upd = action === 'cancel' ? { status: 'cancelled' } : { ...dbPatch, ...(action === 'reschedule' && b.newStartAt ? { start_at: b.newStartAt } : {}) };
        const { error } = await supabase.from(T_PLANNED).update({ ...upd, updated_at: nowIso }).eq('id', p.id);
        if (error) throw error;
        return Response.json({ ok: true, scope: 'this' });
      }
    }

    // ── série ──
    if (b.recurrenceId) {
      const { data: rec } = await supabase.from(T_RECURRENCES).select('*').eq('id', b.recurrenceId).eq('user_id', user.id).maybeSingle();
      if (!rec) return Response.json({ error: 'série não encontrada' }, { status: 404 });
      const scope = String(b.scope ?? 'this');
      if (scope === 'this') {
        if (!b.occurrenceDate) return Response.json({ error: 'occurrenceDate obrigatório' }, { status: 400 });
        const ovAction = action === 'cancel' ? 'cancel' : action === 'reschedule' ? 'reschedule' : 'edit';
        if (ovAction === 'edit') {
          // CD-2 (13 §6): editar uma ocorrência virtual materializa a linha em planned_activities e devolve o id,
          // para que "É a mesma"/"São diferentes" e a edição inline tenham onde ligar. A série não muda.
          const row = await materializeOccurrence(supabase, user.id, rec.id, String(b.occurrenceDate));
          if (!row) return Response.json({ error: 'Essa ocorrência não existe mais na série.' }, { status: 404 });
          if (Object.keys(dbPatch).length) {
            const { error } = await supabase.from(T_PLANNED).update({ ...dbPatch, updated_at: nowIso }).eq('id', row.id).eq('user_id', user.id);
            if (error) throw error;
          }
          return Response.json({ ok: true, scope, plannedId: row.id, planned: { ...row, ...dbPatch } });
        }
        const { error } = await supabase.from(T_OVERRIDES).upsert({ recurrence_id: rec.id, user_id: user.id, original_date: b.occurrenceDate, action: ovAction, new_start_at: b.newStartAt ?? null, patch: Object.keys(dbPatch).length ? dbPatch : null }, { onConflict: 'recurrence_id,original_date' });
        if (error) throw error;
        return Response.json({ ok: true, scope });
      }
      if (scope === 'following') {
        if (!b.occurrenceDate) return Response.json({ error: 'occurrenceDate obrigatório' }, { status: 400 });
        if (action === 'cancel') {
          // fecha a série no dia anterior: ocorrências seguintes deixam de existir; realizadas ficam
          const prev = new Date(new Date(b.occurrenceDate + 'T12:00:00Z').getTime() - 86400000).toISOString().slice(0, 10);
          const { error } = await supabase.from(T_RECURRENCES).update({ until: `${prev}T23:59:59Z`, updated_at: nowIso }).eq('id', rec.id);
          if (error) throw error;
          return Response.json({ ok: true, scope, closedAt: prev });
        }
        // C-05 (estratégia de corte): a série atual fecha na véspera e uma nova nasce em occurrenceDate com a
        // nova regra (patch.rrule), hora (patch.time 'HH:mm' ou newStartAt), término (patch.until 'YYYY-MM-DD' | null)
        // e campos editáveis. Ocorrências já realizadas/materializadas ficam onde estão (planned_activities).
        if (b.patch?.rrule) { try { parseRRule(String(b.patch.rrule)); } catch { return Response.json({ error: 'Recorrência inválida. Confira os dias e a hora.' }, { status: 400 }); } }
        const curSeries = seriesFromRow(rec);
        const timePart: string = b.newStartAt ? new Date(b.newStartAt).toISOString().slice(11, 16) : typeof b.patch?.time === 'string' && /^\d{2}:\d{2}$/.test(b.patch.time) ? b.patch.time : curSeries.dtstart.slice(11, 16);
        const { closed, opened } = splitSeries(curSeries, b.occurrenceDate, { dtstart: `${b.occurrenceDate}T${timePart}`, rrule: b.patch?.rrule ?? curSeries.rrule, until: b.patch?.until !== undefined ? (b.patch.until ?? null) : (curSeries.until ?? null) }, 'new');
        const { error: e1 } = await supabase.from(T_RECURRENCES).update({ until: `${closed.until}T23:59:59Z`, updated_at: nowIso }).eq('id', rec.id);
        if (e1) throw e1;
        const newStart = b.newStartAt ? new Date(b.newStartAt).toISOString() : localToUtcIso(String(b.occurrenceDate), timePart, rec.tz);
        const { data: nrec, error: e2 } = await supabase.from(T_RECURRENCES).insert({
          user_id: user.id, modality_id: dbPatch.modality_id ?? rec.modality_id, custom_name: dbPatch.custom_name ?? rec.custom_name, rrule: opened.rrule,
          dtstart: newStart, tz: rec.tz, until: opened.until ? `${opened.until}T23:59:59Z` : null, count: null,
          planned_duration_min: dbPatch.planned_duration_min ?? rec.planned_duration_min, planned_intensity: dbPatch.planned_intensity ?? rec.planned_intensity,
          priority: dbPatch.priority ?? rec.priority, flexibility: dbPatch.flexibility ?? rec.flexibility, active: true,
        }).select('*').single();
        if (e2) throw e2;
        return Response.json({ ok: true, scope, closedSeries: rec.id, closedUntil: closed.until, newSeries: nrec, openedFrom: opened.dtstart });
      }
      // all
      if (action === 'cancel') {
        const { error } = await supabase.from(T_RECURRENCES).update({ active: false, updated_at: nowIso }).eq('id', rec.id);
        if (error) throw error;
        return Response.json({ ok: true, scope, note: 'Ocorrências já realizadas/reconciliadas não mudam (estão em planned_activities).' });
      }
      const recPatch: Record<string, unknown> = { ...dbPatch, updated_at: nowIso };
      delete recPatch.start_at;
      // QW-06: "Reagendar → toda a série" movia nada (newStartAt era ignorado e a UI dizia "Reagendada.").
      // Agora a série inteira passa a começar na nova data/hora; ocorrências já realizadas ficam em planned_activities.
      if (action === 'reschedule') {
        if (!b.newStartAt) return Response.json({ error: 'newStartAt obrigatório' }, { status: 400 });
        const d = new Date(b.newStartAt);
        if (Number.isNaN(d.getTime())) return Response.json({ error: 'data inválida' }, { status: 400 });
        recPatch.dtstart = d.toISOString();
      }
      if (b.patch?.rrule) { try { parseRRule(b.patch.rrule); recPatch.rrule = b.patch.rrule; } catch { return Response.json({ error: 'Recorrência inválida. Confira os dias e a hora.' }, { status: 400 }); } }
      if (b.patch?.until !== undefined) recPatch.until = b.patch.until ? `${String(b.patch.until).slice(0, 10)}T23:59:59Z` : null;
      if (typeof b.patch?.time === 'string' && /^\d{2}:\d{2}$/.test(b.patch.time) && action !== 'reschedule') recPatch.dtstart = localToUtcIso(seriesFromRow(rec).dtstart.slice(0, 10), b.patch.time, rec.tz);
      if (b.patch?.pausedFrom !== undefined) recPatch.paused_from = b.patch.pausedFrom; if (b.patch?.pausedUntil !== undefined) recPatch.paused_until = b.patch.pausedUntil;
      // CD-5: local/objetivo da série (tolerante à coluna ausente)
      const seriesExtras: Record<string, unknown> = {};
      if (patch.location !== undefined) seriesExtras.location = patch.location; if (patch.goal !== undefined) seriesExtras.goal = patch.goal;
      let { error } = await supabase.from(T_RECURRENCES).update({ ...recPatch, ...seriesExtras }).eq('id', rec.id);
      if (error && Object.keys(seriesExtras).length && isMissingSeriesColumn(error.message)) {
        console.warn('[planned-activities] activity_recurrences sem location/goal (aplicar PROPOSAL_ux_pendencias_series.sql); série atualizada sem local/objetivo');
        ({ error } = await supabase.from(T_RECURRENCES).update(recPatch).eq('id', rec.id));
      }
      if (error) throw error;
      return Response.json({ ok: true, scope, note: 'Ocorrências já realizadas/reconciliadas não mudam.' });
    }
    return Response.json({ error: 'plannedId ou recurrenceId obrigatório' }, { status: 400 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return MISSING.test(msg) ? unavailable() : Response.json({ error: friendly(msg) }, { status: 500 });
  }
}

/** DELETE ?plannedId= | ?recurrenceId= — cancelar (nunca apaga histórico). */
export async function DELETE(req: NextRequest) {
  const { supabase, user } = await auth();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const nowIso = new Date().toISOString();
  try {
    if (sp.get('plannedId')) {
      const { error } = await supabase.from(T_PLANNED).update({ status: 'cancelled', updated_at: nowIso }).eq('id', sp.get('plannedId')).eq('user_id', user.id).is('completed_activity_id', null);
      if (error) throw error; return Response.json({ ok: true });
    }
    if (sp.get('recurrenceId')) {
      const { error } = await supabase.from(T_RECURRENCES).update({ active: false, updated_at: nowIso }).eq('id', sp.get('recurrenceId')).eq('user_id', user.id);
      if (error) throw error; return Response.json({ ok: true });
    }
    return Response.json({ error: 'plannedId ou recurrenceId obrigatório' }, { status: 400 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return MISSING.test(msg) ? unavailable() : Response.json({ error: friendly(msg) }, { status: 500 });
  }
}
