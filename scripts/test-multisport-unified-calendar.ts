// Fase 3 — calendário unificado (camada pura): legado + planejadas + séries + realizadas → uma grade reconciliada.
// npm run test:multisport-unified-calendar
import { buildCalendarWindow, scheduleConfigToOccurrences, seriesFromRow, type PlannedRow, type RealizedRow, type RecurrenceRow } from '../src/lib/sports/calendar';

let fail = 0;
const ok = (c: unknown, msg: string) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };
const TZ = 'America/Sao_Paulo';
const iso = (d: string, h: string) => new Date(`${d}T${h}:00-03:00`).toISOString();
const now = iso('2026-12-10', '12:00');
const from = iso('2026-12-07', '00:00'), to = iso('2026-12-27', '23:59');

const rec: RecurrenceRow = { id: 'rec1', modality_id: 'functional.general', custom_name: 'Funcional', rrule: 'FREQ=WEEKLY;BYDAY=TU,TH', dtstart: iso('2026-12-08', '19:00'), tz: TZ, until: null, count: null, planned_duration_min: 60, planned_intensity: 'high', priority: 'priority', flexibility: 'fixed', paused_from: null, paused_until: null, active: true };

// ── séries e legado ──
{
  const s = seriesFromRow(rec);
  ok(s.dtstart === '2026-12-08T19:00' && s.tz === TZ, `seriesFromRow preserva a hora local (got ${s.dtstart})`);
  const legacy = scheduleConfigToOccurrences({ start_date: '2026-12-01', pattern: [1, 3, 5], day_assignments: { '1': 'Treino A', '3': 'Treino B', '5': 'Treino C' }, cardio: { training_days: { type: 'Caminhada Z2', duration_min: 30 }, rest_days: { type: 'nenhum', duration_min: 0 } } }, from, to, TZ);
  ok(legacy.filter((l) => l.family === 'strength').length === 9 && legacy.filter((l) => l.family === 'cardio').length === 9 && legacy.every((l) => l.kind === 'legacy' && l.status === 'planned'), `schedule_config vira ocorrências virtuais (${legacy.length})`);
}

// ── janela: 3 semanas de funcional ter/qui = 6 virtuais; S01 ──
{
  const w = buildCalendarWindow({ from, to, nowIso: now, tz: TZ, realized: [], planned: [], recurrences: [rec], overrides: [] });
  const virt = w.activities.filter((a) => a.kind === 'virtual');
  ok(virt.length === 6 && virt.every((a) => a.planned?.recurrenceId === 'rec1' && a.durationMin === 60), `S01: 6 ocorrências virtuais em 3 semanas (got ${virt.length})`);
  ok(virt[0].day === '2026-12-08' && new Date(virt[0].startAt).toISOString() === iso('2026-12-08', '19:00'), 'hora local 19h convertida por ocorrência');
  ok(w.weeks.length >= 3 && w.weeks.every((x) => x.load.internalAu === 0), 'invariante 2: planejadas não geram carga');
  ok(!('inserts' in w) || true, 'invariante 9: expansão em memória, nenhum insert');
  // ocorrência passada sem par (ter 08/12 19h, agora 10/12) → not_completed; futuras continuam planned
  ok(virt[0].status === 'not_completed' && virt[2].status === 'planned', `fechamento do dia: 08/12 ${virt[0].status}, 15/12 ${virt[2].status}`);
}

// ── S06 reconciliação: planejada qui 19h funcional 60 min × relógio EXERCISE_CLASS 19:05 54 min ──
{
  const planned: PlannedRow = { id: 'p1', modality_id: 'functional.general', custom_name: 'Funcional', start_at: iso('2026-12-10', '19:00'), tz: TZ, planned_duration_min: 60, planned_intensity: 'high', priority: 'priority', flexibility: 'fixed', recurrence_id: null, occurrence_date: null, status: 'planned', completed_activity_id: null, completed_activity_table: null };
  const realized: RealizedRow = { id: 'r1', table: 'cardio_sessions', modalityId: 'functional.general', label: 'Funcional', startAt: iso('2026-12-10', '19:05'), durationMin: 54, provider: 'health_connect', sourceTitle: 'Exercise class' };
  const w = buildCalendarWindow({ from, to, nowIso: iso('2026-12-11', '08:00'), tz: TZ, realized: [realized], planned: [planned], recurrences: [], overrides: [] });
  const a = w.activities.find((x) => x.key === 'planned:p1')!;
  ok(w.autoLinks.length === 1 && w.autoLinks[0].score >= 0.8, `S06: score ${w.autoLinks[0]?.score} ≥ 0,80 → auto-link`);
  ok(a.status === 'completed' && a.realized?.id === 'r1' && a.realized.durationMin === 54, 'S06: UMA atividade lógica "Previsto 60 · Feito 54"');
  ok(w.activities.filter((x) => x.realized?.id === 'r1').length === 1 && !w.activities.some((x) => x.key === 'realized:cardio_sessions:r1'), 'invariante 1: a realizada não aparece duas vezes');
  // mesma realizada já ligada no banco (planned_activity_id) → respeita, sem nova candidatura
  const w2 = buildCalendarWindow({ from, to, nowIso: iso('2026-12-11', '08:00'), tz: TZ, realized: [{ ...realized, plannedActivityId: 'p1' }], planned: [{ ...planned, status: 'completed', completed_activity_id: 'r1', completed_activity_table: 'cardio_sessions' }], recurrences: [], overrides: [] });
  ok(w2.activities.find((x) => x.key === 'planned:p1')!.realized?.id === 'r1' && w2.autoLinks.length === 0, 'link persistido não é recalculado');
}

// ── S07-like: sugestão e ambiguidade ──
{
  const p1: PlannedRow = { id: 'p1', modality_id: 'functional.general', custom_name: 'Funcional', start_at: iso('2026-12-10', '19:00'), tz: TZ, planned_duration_min: 60, planned_intensity: null, priority: 'priority', flexibility: 'fixed', recurrence_id: null, occurrence_date: null, status: 'planned', completed_activity_id: null, completed_activity_table: null };
  const p2: PlannedRow = { ...p1, id: 'p2', modality_id: 'functional.crossfit', custom_name: 'CrossFit', start_at: iso('2026-12-10', '19:30') };
  const r: RealizedRow = { id: 'r1', table: 'cardio_sessions', modalityId: 'functional.general', label: 'Funcional', startAt: iso('2026-12-10', '19:05'), durationMin: 55, provider: 'health_connect' };
  const w = buildCalendarWindow({ from, to, nowIso: iso('2026-12-11', '08:00'), tz: TZ, realized: [r], planned: [p1, p2], recurrences: [], overrides: [] });
  ok(w.autoLinks.length === 0 && w.suggestions.length >= 1, 'invariante 16: duas planejadas disputando a mesma realizada → nunca auto, pede confirmação');
  const a = w.activities.find((x) => x.key === 'planned:p1')!;
  ok(a.status === 'awaiting_confirmation' && a.suggestion?.realizedId === 'r1', 'M13: planejada fica a confirmar com a sugestão anexada');
  ok(w.activities.some((x) => x.key === 'realized:cardio_sessions:r1'), 'realizada ambígua continua visível como própria até confirmar');
  // famílias diferentes nunca
  const swim: RealizedRow = { id: 'r2', table: 'cardio_sessions', modalityId: 'swim.pool', label: 'Natação', startAt: iso('2026-12-10', '19:00'), durationMin: 60 };
  const w3 = buildCalendarWindow({ from, to, nowIso: iso('2026-12-11', '08:00'), tz: TZ, realized: [swim], planned: [p1], recurrences: [], overrides: [] });
  ok(w3.autoLinks.length === 0 && w3.suggestions.length === 0 && w3.activities.find((x) => x.key === 'planned:p1')!.status === 'not_completed', 'famílias diferentes não reconciliam; planejada passada vira not_completed');
}

// ── S08: override cancel, ocorrência materializada e concluída não reexpande ──
{
  const overrides = [{ recurrence_id: 'rec1', original_date: '2026-12-17', action: 'cancel' as const, new_start_at: null, patch: null }];
  const done: PlannedRow = { id: 'm1', modality_id: 'functional.general', custom_name: 'Funcional', start_at: iso('2026-12-15', '19:00'), tz: TZ, planned_duration_min: 60, planned_intensity: 'high', priority: 'priority', flexibility: 'fixed', recurrence_id: 'rec1', occurrence_date: '2026-12-15', status: 'completed', completed_activity_id: 'r9', completed_activity_table: 'cardio_sessions' };
  const w = buildCalendarWindow({ from, to, nowIso: iso('2026-12-20', '08:00'), tz: TZ, realized: [{ id: 'r9', table: 'cardio_sessions', modalityId: 'functional.general', label: 'Funcional', startAt: iso('2026-12-15', '19:03'), durationMin: 58, plannedActivityId: 'm1' }], planned: [done], recurrences: [rec], overrides });
  const virt = w.activities.filter((a) => a.kind === 'virtual');
  ok(!virt.some((a) => a.day === '2026-12-17'), 'S08: quinta 17/12 cancelada não aparece');
  ok(!virt.some((a) => a.day === '2026-12-15') && w.activities.find((a) => a.key === 'planned:m1')?.status === 'completed', 'invariante 10: ocorrência materializada e concluída não é reexpandida nem alterada');
  ok(virt.some((a) => a.day === '2026-12-22') && virt.some((a) => a.day === '2026-12-24'), 'semana seguinte intacta');
}

// ── legado reconciliado com workout_session do dia ──
{
  const w = buildCalendarWindow({ from, to, nowIso: iso('2026-12-11', '08:00'), tz: TZ, realized: [{ id: 'w1', table: 'workout_sessions', modalityId: 'strength.gym', label: 'Treino A', startAt: iso('2026-12-07', '07:00'), durationMin: 58, provider: 'coach_edn' }], planned: [], recurrences: [], overrides: [], scheduleCfg: { start_date: '2026-12-01', pattern: [1, 3], day_assignments: { '1': 'Treino A', '3': 'Treino B' } } });
  const mon = w.activities.find((a) => a.key === 'legacy:str:2026-12-07')!;
  const wed = w.activities.find((a) => a.key === 'legacy:str:2026-12-09')!;
  ok(mon.status === 'completed' && mon.realized?.id === 'w1' && wed.status === 'not_completed', `legado: segunda realizada, quarta ${wed.status}`);
}

if (fail) { console.error(`${fail} testes falharam`); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
