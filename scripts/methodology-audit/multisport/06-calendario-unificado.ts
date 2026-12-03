// Auditoria MULTISPORT — CALENDÁRIO UNIFICADO (Fase 3: cenários 01, 06, 07, 08 do 19 na camada do calendário; invariantes 1, 9, 10).
// npx tsx scripts/methodology-audit/multisport/06-calendario-unificado.ts
import { buildCalendarWindow, scheduleConfigToOccurrences, type PlannedRow, type RealizedRow, type RecurrenceRow } from '../../../src/lib/sports/calendar';
import { check, summary } from './_harness';

const TZ = 'America/Sao_Paulo';
const iso = (d: string, h: string) => new Date(`${d}T${h}:00-03:00`).toISOString();
const from = iso('2026-12-07', '00:00'), to = iso('2027-01-31', '23:59');
const rec: RecurrenceRow = { id: 'rec1', modality_id: 'functional.general', custom_name: 'Funcional', rrule: 'FREQ=WEEKLY;BYDAY=TU,TH', dtstart: iso('2026-12-08', '19:00'), tz: TZ, until: null, count: null, planned_duration_min: 60, planned_intensity: 'high', priority: 'priority', flexibility: 'fixed', paused_from: null, paused_until: null, active: true };

// MS-80 · S08: 8 semanas ter/qui, cancelar qui 18/12 → 15; semana seguinte intacta
{
  const w = buildCalendarWindow({ from, to: iso('2027-01-31', '23:59'), nowIso: iso('2026-12-07', '08:00'), tz: TZ, realized: [], planned: [], recurrences: [rec], overrides: [{ recurrence_id: 'rec1', original_date: '2026-12-17', action: 'cancel', new_start_at: null, patch: null }] });
  const virt = w.activities.filter((a) => a.kind === 'virtual');
  check('MS-80', 'S08 recorrência com exceção', '8 semanas de ter/qui = 16 → 15 com um cancel; 22/12 e 24/12 intactos; zero inserts (invariante 9)',
    virt.length === 15 && !virt.some((a) => a.day === '2026-12-17') && virt.some((a) => a.day === '2026-12-22') && virt.some((a) => a.day === '2026-12-24') && !w.truncated,
    `${virt.length} ocorrências virtuais`);
}
// MS-81 · invariante 10: ocorrência concluída (materializada) não é reexpandida nem alterada por edição da série
{
  const done: PlannedRow = { id: 'm1', modality_id: 'functional.general', custom_name: 'Funcional', start_at: iso('2026-12-10', '19:00'), tz: TZ, planned_duration_min: 60, planned_intensity: 'high', priority: 'priority', flexibility: 'fixed', recurrence_id: 'rec1', occurrence_date: '2026-12-10', status: 'completed', completed_activity_id: 'r1', completed_activity_table: 'cardio_sessions' };
  const edited: RecurrenceRow = { ...rec, planned_duration_min: 45, custom_name: 'Funcional (novo)' };
  const w = buildCalendarWindow({ from, to, nowIso: iso('2026-12-20', '08:00'), tz: TZ, realized: [{ id: 'r1', table: 'cardio_sessions', modalityId: 'functional.general', label: 'Funcional', startAt: iso('2026-12-10', '19:02'), durationMin: 58, plannedActivityId: 'm1' }], planned: [done], recurrences: [edited], overrides: [] });
  const m = w.activities.find((a) => a.key === 'planned:m1')!;
  check('MS-81', 'invariante 10 histórico intocável', 'série editada (45 min, nome novo) não muda a ocorrência já concluída (60 min, nome antigo, completed) e não a reexpande',
    m.status === 'completed' && m.durationMin === 60 && m.label === 'Funcional' && !w.activities.some((a) => a.kind === 'virtual' && a.day === '2026-12-10') && w.activities.filter((a) => a.kind === 'virtual').every((a) => a.durationMin === 45),
    `${m.label} ${m.durationMin} min ${m.status}`);
}
// MS-82 · S06 reconciliação auto + invariante 1
{
  const p: PlannedRow = { id: 'p1', modality_id: 'functional.general', custom_name: 'Funcional', start_at: iso('2026-12-10', '19:00'), tz: TZ, planned_duration_min: 60, planned_intensity: null, priority: 'priority', flexibility: 'fixed', recurrence_id: null, occurrence_date: null, status: 'planned', completed_activity_id: null, completed_activity_table: null };
  const r: RealizedRow = { id: 'r1', table: 'cardio_sessions', modalityId: 'functional.general', label: 'Funcional', startAt: iso('2026-12-10', '19:05'), durationMin: 54, sourceTitle: 'Exercise class', provider: 'health_connect', load: { version: 'msl-1', method: 'srpe', internal: { value: 300, unit: 'au', confidence: 'medium' }, dims: { cardiovascular: 50, metabolic: 40, neuromuscular: 40, systemic: 45, jointImpact: 20, muscular: { lower: 40, upper: 40, core: 40, grip: 20 } }, recoveryHintH: { min: 24, max: 48 }, intensity: 'moderate', alternatives: [], limits: [], runningKm: 0, profileVersion: 'sp-1' } };
  const w = buildCalendarWindow({ from, to, nowIso: iso('2026-12-11', '08:00'), tz: TZ, realized: [r], planned: [p], recurrences: [], overrides: [] });
  const a = w.activities.find((x) => x.key === 'planned:p1')!;
  const wk = w.weeks.find((x) => x.weekStart.slice(0, 10) === '2026-12-07')!;
  check('MS-82', 'S06 reconciliação', 'auto-link ≥ 0,80 → UMA atividade lógica (Previsto 60 · Feito 54), realizada não duplicada, carga contada 1× (invariante 1)',
    w.autoLinks.length === 1 && a.status === 'completed' && a.realized?.durationMin === 54 && w.activities.filter((x) => x.realized?.id === 'r1').length === 1 && Math.round(wk.load.internalAu) === 300 && wk.load.counted === 1,
    `score ${w.autoLinks[0]?.score} · au ${Math.round(wk.load.internalAu)} · contadas ${wk.load.counted}`);
}
// MS-83 · S07/ambiguidade: duas planejadas → nunca auto
{
  const p1: PlannedRow = { id: 'p1', modality_id: 'functional.general', custom_name: 'Funcional', start_at: iso('2026-12-10', '19:00'), tz: TZ, planned_duration_min: 60, planned_intensity: null, priority: 'priority', flexibility: 'fixed', recurrence_id: null, occurrence_date: null, status: 'planned', completed_activity_id: null, completed_activity_table: null };
  const p2: PlannedRow = { ...p1, id: 'p2', modality_id: 'functional.crossfit', start_at: iso('2026-12-10', '19:30') };
  const w = buildCalendarWindow({ from, to, nowIso: iso('2026-12-11', '08:00'), tz: TZ, realized: [{ id: 'r1', table: 'cardio_sessions', modalityId: 'functional.general', label: 'Funcional', startAt: iso('2026-12-10', '19:05'), durationMin: 55 }], planned: [p1, p2], recurrences: [], overrides: [] });
  check('MS-83', 'BLOCO 25 ambiguidade', 'duas planejadas disputando a mesma realizada → nenhum auto-link; sugestão com confirmação',
    w.autoLinks.length === 0 && w.suggestions.length >= 1 && w.activities.find((x) => x.key === 'planned:p1')!.status === 'awaiting_confirmation', `auto ${w.autoLinks.length} · sugestões ${w.suggestions.length}`);
}
// MS-84 · planejada sem par após a data → not_completed (nunca completed/cancelled); planejadas não geram carga (invariante 2)
{
  const p: PlannedRow = { id: 'p1', modality_id: 'combat.bjj', custom_name: 'BJJ', start_at: iso('2026-12-08', '20:00'), tz: TZ, planned_duration_min: 60, planned_intensity: null, priority: 'priority', flexibility: 'fixed', recurrence_id: null, occurrence_date: null, status: 'planned', completed_activity_id: null, completed_activity_table: null };
  const w = buildCalendarWindow({ from, to, nowIso: iso('2026-12-10', '08:00'), tz: TZ, realized: [], planned: [p], recurrences: [], overrides: [] });
  check('MS-84', '16 §5 fechamento do dia', 'planejada passada sem par → not_completed; carga semanal zero (planejada nunca conta)',
    w.closeDay.some((c) => c.id === 'p1') && w.activities.find((x) => x.key === 'planned:p1')!.status === 'not_completed' && w.weeks.every((x) => x.load.internalAu === 0), JSON.stringify(w.closeDay));
}
// MS-85 · legado continua funcionando (schedule_config)
{
  const legacy = scheduleConfigToOccurrences({ start_date: '2026-12-01', pattern: [1, 3, 5], day_assignments: { '1': 'A', '3': 'B', '5': 'C' }, cardio: null }, from, iso('2026-12-27', '23:59'), TZ);
  check('MS-85', '14 §4 compat', 'schedule_config vira ocorrências virtuais de musculação (Dashboard "Treino de hoje" continua)', legacy.length === 9 && legacy.every((l) => l.family === 'strength' && l.kind === 'legacy'), `${legacy.length} dias`);
}

summary('CALENDÁRIO UNIFICADO (Fase 3)');
