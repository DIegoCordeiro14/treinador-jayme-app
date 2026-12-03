/**
 * Calendário esportivo unificado — camada PURA (docs/multisport-intelligence/14, 15, 16).
 * Uma grade: musculação/cardio do `schedule_config` (ocorrências virtuais, compat), atividades realizadas
 * (`cardio_sessions`, `workout_sessions`), planejadas avulsas (`planned_activities`), séries expandidas na
 * janela (`activity_recurrences` + overrides). Reconciliação planejado × realizado por `reconcile.ts`:
 * UMA atividade lógica por par. Nada aqui lê banco: `calendar-io.ts` alimenta e persiste.
 */
import { familyOf, getModality, labelOf, type ModalityId } from './catalog';
import { expand, type Override, type Series } from './recurrence';
import { pickAutoLinks, reconcileCandidates, closeDay, plannedStatusAfterLink, type Candidate, type PlannedLike, type RealizedLike } from './reconcile';
import { modalityFromText } from './legacy-map';
import { weeklyLoad, type LoadedActivity, type MultisportLoad, type WeeklyLoad } from './load-engine';

export type Priority = 'mandatory' | 'priority' | 'flexible' | 'optional' | 'competitive' | 'recreational';
export type Flexibility = 'fixed' | 'movable_same_day' | 'movable_week';
export type PlannedStatus = 'planned' | 'in_progress' | 'completed' | 'partially_completed' | 'awaiting_confirmation' | 'not_completed' | 'cancelled';

export interface PlannedRow {
  id: string; user_id?: string; modality_id: string; custom_name: string | null; start_at: string; tz: string;
  planned_duration_min: number | null; planned_intensity: string | null; planned_rpe?: number | null;
  location?: string | null; goal?: string | null; notes?: string | null;
  priority: Priority; flexibility: Flexibility;
  recurrence_id: string | null; occurrence_date: string | null;
  status: PlannedStatus; completed_activity_id: string | null; completed_activity_table: string | null;
  created_by?: string;
}
export interface RecurrenceRow {
  id: string; modality_id: string; custom_name: string | null; rrule: string; dtstart: string; tz: string;
  until: string | null; count: number | null; planned_duration_min: number | null; planned_intensity: string | null;
  priority: Priority; flexibility: Flexibility; paused_from: string | null; paused_until: string | null; active: boolean;
}
export interface OverrideRow { recurrence_id: string; original_date: string; action: 'cancel' | 'reschedule' | 'edit'; new_start_at: string | null; patch: Record<string, unknown> | null }

export interface RealizedRow {
  id: string; table: 'cardio_sessions' | 'workout_sessions'; modalityId: ModalityId; label: string;
  startAt: string; durationMin: number | null; distanceKm?: number | null; sourceTitle?: string | null;
  provider?: string | null; plannedActivityId?: string | null; status?: string | null; load?: MultisportLoad | null;
  modalityConfirmed?: boolean | null; needsConfirmation?: boolean;
}

export interface ScheduleCfgLite {
  start_date?: string | null; pattern?: number[] | null; day_assignments?: Record<string, string> | null;
  cardio?: { training_days?: { type?: string; duration_min?: number } | null; rest_days?: { type?: string; duration_min?: number } | null } | null;
}

export type LogicalKind = 'realized' | 'planned' | 'virtual' | 'legacy';
export interface LogicalActivity {
  key: string;
  kind: LogicalKind;
  modalityId: ModalityId; family: string; label: string;
  startAt: string; day: string; durationMin: number | null;
  status: PlannedStatus | 'completed' | 'awaiting_confirmation';
  planned: { id: string | null; recurrenceId: string | null; occurrenceDate: string | null; durationMin: number | null; intensity: string | null; priority: Priority | null; flexibility: Flexibility | null; customName: string | null } | null;
  realized: { id: string; table: RealizedRow['table']; durationMin: number | null; distanceKm: number | null; provider: string | null; load: MultisportLoad | null } | null;
  suggestion: { realizedId: string; realizedTable: RealizedRow['table']; score: number; reasons: string[] } | null;
  source: 'planned_activities' | 'activity_recurrences' | 'schedule_config' | 'cardio_sessions' | 'workout_sessions';
}

export interface CalendarWindowInput {
  from: string; to: string; nowIso: string; tz?: string;
  realized: RealizedRow[]; planned: PlannedRow[]; recurrences: RecurrenceRow[]; overrides: OverrideRow[];
  scheduleCfg?: ScheduleCfgLite | null;
}
export interface CalendarWindow {
  activities: LogicalActivity[];
  autoLinks: Candidate[];
  suggestions: Candidate[];
  closeDay: { id: string; status: 'not_completed' }[];
  weeks: { weekStart: string; load: WeeklyLoad }[];
  truncated: boolean;
}

export const localDay = (iso: string, tz = 'America/Sao_Paulo'): string => {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)); }
  catch { return iso.slice(0, 10); }
};

export function seriesFromRow(r: RecurrenceRow): Series {
  // dtstart é timestamptz; a hora LOCAL da série é a hora no fuso `tz`
  const d = new Date(r.dtstart);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: r.tz || 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  const local = `${get('year')}-${get('month')}-${get('day')}T${get('hour') === '24' ? '00' : get('hour')}:${get('minute')}`;
  return { id: r.id, rrule: r.rrule, dtstart: local, tz: r.tz || 'America/Sao_Paulo', until: r.until ? localDay(r.until, r.tz) : null, count: r.count, pausedFrom: r.paused_from, pausedUntil: r.paused_until, active: r.active };
}

/** Musculação/cardio do plano ativo como ocorrências virtuais (compat com o Dashboard "Treino de hoje"). */
export function scheduleConfigToOccurrences(cfg: ScheduleCfgLite | null | undefined, from: string, to: string, tz = 'America/Sao_Paulo'): LogicalActivity[] {
  if (!cfg?.pattern?.length) return [];
  const out: LogicalActivity[] = [];
  const start = new Date(from); const end = new Date(to);
  const startDate = cfg.start_date ? new Date(cfg.start_date + 'T00:00:00') : null;
  for (let t = start.getTime(); t <= end.getTime(); t += 86400000) {
    const d = new Date(t); const day = localDay(d.toISOString(), tz);
    if (startDate && d < startDate) continue;
    const js = new Date(day + 'T12:00:00Z').getUTCDay(); const edn = js === 0 ? 7 : js;
    const isTraining = cfg.pattern.includes(edn);
    if (isTraining) {
      const name = cfg.day_assignments?.[String(edn)] ?? 'Treino';
      out.push({ key: `legacy:str:${day}`, kind: 'legacy', modalityId: 'strength.gym', family: 'strength', label: name, startAt: `${day}T00:00:00.000Z`, day, durationMin: null, status: 'planned', planned: { id: null, recurrenceId: null, occurrenceDate: day, durationMin: null, intensity: null, priority: 'priority', flexibility: 'movable_same_day', customName: name }, realized: null, suggestion: null, source: 'schedule_config' });
    }
    const c = isTraining ? cfg.cardio?.training_days : cfg.cardio?.rest_days;
    const ct = String(c?.type ?? '').trim();
    if (c && ct && !/nenhum|none|sem\s|descanso|repouso|off/i.test(ct) && (c.duration_min ?? 0) > 0) {
      const mid = modalityFromText(ct);
      out.push({ key: `legacy:car:${day}`, kind: 'legacy', modalityId: mid === 'other.unknown' ? 'cardio.other' : mid, family: familyOf(mid), label: ct, startAt: `${day}T00:00:00.000Z`, day, durationMin: c.duration_min ?? null, status: 'planned', planned: { id: null, recurrenceId: null, occurrenceDate: day, durationMin: c.duration_min ?? null, intensity: null, priority: 'flexible', flexibility: 'movable_same_day', customName: ct }, realized: null, suggestion: null, source: 'schedule_config' });
    }
  }
  return out;
}

function plannedToLogical(p: PlannedRow, tz: string, kind: LogicalKind = 'planned'): LogicalActivity {
  return {
    key: `planned:${p.id}`, kind, modalityId: p.modality_id, family: familyOf(p.modality_id), label: p.custom_name ?? labelOf(p.modality_id),
    startAt: p.start_at, day: localDay(p.start_at, p.tz || tz), durationMin: p.planned_duration_min, status: p.status,
    planned: { id: p.id, recurrenceId: p.recurrence_id, occurrenceDate: p.occurrence_date, durationMin: p.planned_duration_min, intensity: p.planned_intensity, priority: p.priority, flexibility: p.flexibility, customName: p.custom_name },
    realized: null, suggestion: null, source: 'planned_activities',
  };
}

function realizedToLogical(r: RealizedRow, tz: string): LogicalActivity {
  const unconfirmed = r.needsConfirmation || (r.modalityConfirmed === false && !!getModality(r.modalityId)?.needsConfirmation);
  return {
    key: `realized:${r.table}:${r.id}`, kind: 'realized', modalityId: r.modalityId, family: familyOf(r.modalityId), label: r.label,
    startAt: r.startAt, day: localDay(r.startAt, tz), durationMin: r.durationMin, status: unconfirmed ? 'awaiting_confirmation' : 'completed',
    planned: null, realized: { id: r.id, table: r.table, durationMin: r.durationMin, distanceKm: r.distanceKm ?? null, provider: r.provider ?? null, load: r.load ?? null },
    suggestion: null, source: r.table,
  };
}

const weekStartOf = (iso: string): string => { const d = new Date(iso); const day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day); d.setUTCHours(0, 0, 0, 0); return d.toISOString(); };

/** Monta a janela: expande séries, reconcilia, agrega carga por semana. Determinístico. `inserts` = 0 por construção. */
export function buildCalendarWindow(i: CalendarWindowInput): CalendarWindow {
  const tz = i.tz ?? 'America/Sao_Paulo';
  const acts: LogicalActivity[] = [];
  let truncated = false;

  // 1. planejadas (avulsas e ocorrências materializadas)
  const materialized = new Set<string>();
  for (const p of i.planned) {
    if (p.status === 'cancelled') continue;
    if (p.recurrence_id && p.occurrence_date) materialized.add(`${p.recurrence_id}|${p.occurrence_date}`);
    acts.push(plannedToLogical(p, tz));
  }
  // 2. séries → ocorrências virtuais (sem as já materializadas)
  for (const r of i.recurrences) {
    if (!r.active) continue;
    const ov: Override[] = i.overrides.filter((o) => o.recurrence_id === r.id).map((o) => ({ recurrenceId: r.id, originalDate: o.original_date, action: o.action, newStartAt: o.new_start_at, patch: o.patch }));
    const ex = expand(seriesFromRow(r), i.from, i.to, ov);
    truncated = truncated || ex.truncated;
    for (const o of ex.occurrences) {
      if (materialized.has(`${r.id}|${o.occurrenceDate}`)) continue;
      const patch = (o.patch ?? {}) as Partial<PlannedRow>;
      acts.push({
        key: `virtual:${r.id}:${o.occurrenceDate}`, kind: 'virtual', modalityId: r.modality_id, family: familyOf(r.modality_id), label: r.custom_name ?? labelOf(r.modality_id),
        startAt: o.startAtUtc, day: localDay(o.startAtUtc, r.tz), durationMin: patch.planned_duration_min ?? r.planned_duration_min, status: 'planned',
        planned: { id: null, recurrenceId: r.id, occurrenceDate: o.occurrenceDate, durationMin: patch.planned_duration_min ?? r.planned_duration_min, intensity: r.planned_intensity, priority: r.priority, flexibility: r.flexibility, customName: r.custom_name },
        realized: null, suggestion: null, source: 'activity_recurrences',
      });
    }
  }
  // 3. legado (schedule_config) — só em dias sem planejada/virtual da mesma família
  const legacy = scheduleConfigToOccurrences(i.scheduleCfg, i.from, i.to, tz);
  for (const l of legacy) if (!acts.some((a) => a.day === l.day && a.family === l.family && a.kind !== 'realized')) acts.push(l);

  // 4. realizadas
  const realizedLogical = i.realized.map((r) => realizedToLogical(r, tz));

  // 5. reconciliação: realizadas já ligadas + candidatas
  const plannedLike: PlannedLike[] = acts.filter((a) => a.planned && (a.kind === 'planned' || a.kind === 'virtual')).map((a) => ({ id: a.key, modalityId: a.modalityId, startAt: a.startAt, plannedDurationMin: a.durationMin, customName: a.planned?.customName ?? null, status: a.status, completedActivityId: i.planned.find((p) => `planned:${p.id}` === a.key)?.completed_activity_id ?? null }));
  const realizedLike: RealizedLike[] = i.realized.map((r) => ({ id: r.id, table: r.table, modalityId: r.modalityId, startAt: r.startAt, durationMin: r.durationMin, sourceTitle: r.sourceTitle ?? null, plannedActivityId: r.plannedActivityId ?? null }));
  const cands = reconcileCandidates(plannedLike, realizedLike);
  const auto = pickAutoLinks(cands);
  const suggestions = cands.filter((c) => c.decision === 'suggest');

  const linkedRealized = new Set<string>();
  // já ligadas pelo banco
  for (const r of i.realized) if (r.plannedActivityId) {
    const a = acts.find((x) => x.planned?.id === r.plannedActivityId);
    if (a) { a.realized = { id: r.id, table: r.table, durationMin: r.durationMin, distanceKm: r.distanceKm ?? null, provider: r.provider ?? null, load: r.load ?? null }; a.status = a.status === 'planned' || a.status === 'awaiting_confirmation' ? 'completed' : a.status; linkedRealized.add(`${r.table}:${r.id}`); }
  }
  for (const c of auto) {
    const a = acts.find((x) => x.key === c.plannedId); const r = i.realized.find((x) => x.id === c.realizedId && x.table === c.realizedTable);
    if (!a || !r || linkedRealized.has(`${r.table}:${r.id}`)) continue;
    a.realized = { id: r.id, table: r.table, durationMin: r.durationMin, distanceKm: r.distanceKm ?? null, provider: r.provider ?? null, load: r.load ?? null };
    a.status = plannedStatusAfterLink({ id: c.plannedId, modalityId: a.modalityId, startAt: a.startAt, plannedDurationMin: a.durationMin }, { id: r.id, table: r.table, modalityId: r.modalityId, startAt: r.startAt, durationMin: r.durationMin });
    linkedRealized.add(`${r.table}:${r.id}`);
  }
  for (const c of suggestions) {
    const a = acts.find((x) => x.key === c.plannedId); const r = i.realized.find((x) => x.id === c.realizedId && x.table === c.realizedTable);
    if (!a || !r || a.realized || linkedRealized.has(`${r.table}:${r.id}`)) continue;
    a.suggestion = { realizedId: r.id, realizedTable: r.table, score: c.score, reasons: c.reasons }; a.status = 'awaiting_confirmation';
  }
  // legado: musculação do plano casa com workout_session do dia; cardio do plano com qualquer cardio do dia (mesma família)
  for (const a of acts.filter((x) => x.kind === 'legacy')) {
    const r = i.realized.find((x) => !linkedRealized.has(`${x.table}:${x.id}`) && localDay(x.startAt, tz) === a.day && (a.family === 'strength' ? x.table === 'workout_sessions' : x.table === 'cardio_sessions'));
    if (r) { a.realized = { id: r.id, table: r.table, durationMin: r.durationMin, distanceKm: r.distanceKm ?? null, provider: r.provider ?? null, load: r.load ?? null }; a.status = 'completed'; linkedRealized.add(`${r.table}:${r.id}`); }
  }
  // realizadas sem par entram como atividade própria
  for (const rl of realizedLogical) if (!linkedRealized.has(`${rl.realized!.table}:${rl.realized!.id}`)) acts.push(rl);

  // 6. fechamento do dia (não cancela: constata)
  const toClose = closeDay(plannedLike.filter((p) => !acts.find((a) => a.key === p.id)?.realized && !acts.find((a) => a.key === p.id)?.suggestion), i.nowIso)
    .map((c) => ({ id: c.id, status: c.status }));
  for (const c of toClose) { const a = acts.find((x) => x.key === c.id); if (a && a.status === 'planned') a.status = 'not_completed'; }
  // legado (dia inteiro): dia já passou sem par → not_completed
  const todayLocal = localDay(i.nowIso, tz);
  for (const a of acts) if (a.kind === 'legacy' && !a.realized && a.status === 'planned' && a.day < todayLocal) a.status = 'not_completed';

  // 7. carga por semana: só realizadas (invariante 2)
  const loaded: LoadedActivity[] = i.realized.map((r) => ({ modalityId: r.modalityId, startAt: r.startAt, status: 'completed', load: r.load ?? null, distanceKm: r.distanceKm ?? null }));
  const weeks: CalendarWindow['weeks'] = [];
  for (let t = new Date(weekStartOf(i.from)).getTime(); t <= new Date(i.to).getTime(); t += 7 * 86400000) {
    const ws = new Date(t).toISOString(); const we = new Date(t + 7 * 86400000 - 1).toISOString();
    weeks.push({ weekStart: ws, load: weeklyLoad(loaded.filter((a) => a.startAt >= ws && a.startAt <= we), we) });
  }

  acts.sort((a, b) => a.startAt.localeCompare(b.startAt));
  return { activities: acts, autoLinks: auto, suggestions, closeDay: toClose.filter((c) => c.id.startsWith('planned:')).map((c) => ({ id: c.id.replace('planned:', ''), status: c.status })), weeks, truncated };
}

/** Cor/família para a UI (14 §1). Estado nunca só por cor. */
export const FAMILY_COLOR: Record<string, string> = {
  strength: 'var(--brand, #C8FA75)', cardio: 'rgb(var(--edn-cardio, 255 138 91))', aquatic: '#5FB8FF', combat: '#FF8A5B', functional: '#F5D04C', team: '#36C98F', racket: '#36C98F', mobility: '#63D9C5', other: '#9CA3AF',
};
export const STATUS_LABEL: Record<string, string> = {
  planned: 'planejada', in_progress: 'em andamento', completed: 'realizada', partially_completed: 'realizada em parte', awaiting_confirmation: 'a confirmar', not_completed: 'não realizada', cancelled: 'cancelada',
};
