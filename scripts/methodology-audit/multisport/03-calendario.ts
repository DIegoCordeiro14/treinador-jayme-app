// Auditoria MULTISPORT — RECORRÊNCIA, RECONCILIAÇÃO E DEDUP (15, 16, 08; cenários 06, 07, 08; invariantes 1, 9, 10).
// Rodar: npx tsx scripts/methodology-audit/multisport/03-calendario.ts
import { expand, makeOverride, splitSeries, MAX_WINDOW_DAYS } from '../../../src/lib/sports/recurrence';
import { closeDay, pickAutoLinks, reconcileCandidates, scorePair } from '../../../src/lib/sports/reconcile';
import { matchActivities, mergeByPriority, pickDailyEnergySource } from '../../../src/lib/sports/dedup';
import { check, summary } from './_harness';

// ─── Cenário 08 · recorrência com exceção ───
{
  const serie = { id: 's1', rrule: 'FREQ=WEEKLY;BYDAY=TU,TH', dtstart: '2026-12-08T19:00', tz: 'America/Sao_Paulo' };
  const from = '2026-12-08T00:00:00Z', to = '2027-02-02T00:00:00Z';
  const e = expand(serie, from, to);
  check('MS-40', 'S08 recorrência', '8 semanas ter/qui = 16 ocorrências virtuais; 0 inserts (invariante 9)',
    e.occurrences.length === 16 && e.inserts === 0, `${e.occurrences.length} ocorrências`);
  const e2 = expand(serie, from, to, [makeOverride(serie, '2026-12-17', 'cancel')]);
  check('MS-41', 'S08 recorrência', 'cancelar a quinta 17/12 → 15; a semana seguinte segue intacta',
    e2.occurrences.length === 15 && e2.occurrences.some((o) => o.occurrenceDate === '2026-12-22') && e2.occurrences.some((o) => o.occurrenceDate === '2026-12-24'), `${e2.occurrences.length}; cancel ${e2.cancelled}`);
  const { closed, opened } = splitSeries(serie, '2027-01-12', { dtstart: '2027-01-12T20:00' }, 's2');
  const before = expand(closed, from, to).occurrences, after = expand(opened, from, to).occurrences;
  check('MS-42', 'S08 recorrência', '"esta e próximas" fecha a série com until e abre nova; ocorrências anteriores não mudam de hora',
    closed.until === '2027-01-11' && before.every((o) => o.startLocal.endsWith('T19:00')) && after.every((o) => o.startLocal.endsWith('T20:00')) && before.length + after.length === 16,
    `${before.length} antes às 19h · ${after.length} depois às 20h`);
  check('MS-43', 'S08 recorrência', 'ocorrência concluída (linha própria) não é reexpandida pela série editada (invariante 10)',
    !after.some((o) => o.occurrenceDate < '2027-01-12'), 'nenhuma data antiga na série nova');
  const big = expand({ id: 'd', rrule: 'FREQ=DAILY', dtstart: '2026-01-01T06:00', tz: 'America/Sao_Paulo' }, '2026-01-01T00:00:00Z', '2028-01-01T00:00:00Z');
  check('MS-44', 'S08 recorrência', 'janela de expansão é finita (truncada a 93 dias) — nunca materialização infinita',
    big.truncated && big.occurrences.length <= MAX_WINDOW_DAYS + 1, `${big.occurrences.length} ocorrências, truncated=${big.truncated}`);
  const ny = expand({ id: 'ny', rrule: 'FREQ=WEEKLY;BYDAY=SU', dtstart: '2027-03-07T19:00', tz: 'America/New_York' }, '2027-03-07T00:00:00Z', '2027-03-22T00:00:00Z').occurrences;
  check('MS-45', 'S08 recorrência', 'horário de verão não desloca a hora local (UTC muda, local fica 19:00)',
    ny.length === 3 && ny.every((o) => o.startLocal.endsWith('T19:00')) && ny[0].startAtUtc !== ny[1].startAtUtc.replace('14', '08'), ny.map((o) => `${o.startLocal}=${o.startAtUtc}`).join(' · '));
}

// ─── Cenário 06 · reconciliação ───
{
  const planned = { id: 'p1', modalityId: 'functional.general', startAt: '2026-12-10T22:00:00Z', plannedDurationMin: 60, status: 'planned' };
  const watch = { id: 'r1', table: 'cardio_sessions' as const, modalityId: 'functional.general', startAt: '2026-12-10T22:05:00Z', durationMin: 54 };
  const s = scorePair(planned, watch);
  check('MS-46', 'S06 reconciliação', 'EXERCISE_CLASS 19:05 54 min casa com a planejada 19h 60 min (≥ 0,80 → auto)',
    s.score >= 0.8, `score ${s.score}: ${s.reasons.join('; ')}`);
  const run = { ...watch, id: 'r2', modalityId: 'cardio.running' };
  check('MS-47', 'S06 reconciliação', 'famílias diferentes nunca se reconciliam (invariante 16 §6)',
    scorePair(planned, run).score === 0, scorePair(planned, run).reasons.join('; '));
  const p3 = { id: 'p3', modalityId: 'functional.crossfit', startAt: '2026-12-10T22:30:00Z', plannedDurationMin: 60, status: 'planned' };
  const c = reconcileCandidates([planned, p3], [watch]);
  check('MS-48', 'S06 reconciliação', 'duas planejadas disputando a mesma realizada → nunca auto (BLOCO 25)',
    c.length === 2 && c.every((x) => x.decision === 'suggest'), c.map((x) => `${x.plannedId}:${x.score}:${x.decision}`).join(' · '));
  const two = reconcileCandidates([planned], [watch, { ...watch, id: 'r9', startAt: '2026-12-10T22:08:00Z' }]);
  check('MS-49', 'S06 reconciliação', 'nunca duas realizadas para a mesma planejada (invariante 1 — uma atividade lógica)',
    pickAutoLinks(two).length <= 1 && two.every((x) => x.decision !== 'auto_link'), `${two.length} candidatas, ${pickAutoLinks(two).length} auto`);
  const closed = closeDay([planned], '2026-12-11T06:00:00Z');
  check('MS-50', 'S06 reconciliação', 'planejada sem par após a data → not_completed, nunca completed',
    closed.length === 1 && closed[0].status === 'not_completed', JSON.stringify(closed));
}

// ─── Cenário 07 · duplicidade entre fontes ───
{
  const hc = { userId: 'u1', provider: 'health_connect', externalId: 'hc-1', modalityId: 'combat.boxing', startAt: '2026-12-01T22:00:00Z', durationMin: 90 };
  const strava = { userId: 'u1', provider: 'strava', externalId: 'st-1', modalityId: 'other.unknown', startAt: '2026-12-01T22:02:00Z', durationMin: 90 };
  const m = matchActivities(hc, strava);
  check('MS-51', 'S07 duplicidade', 'BOXING (HC) × "Workout" (Strava) a 2 min → sugerir (0,6–0,85), nunca mesclar sozinho',
    m.decision === 'suggest' && m.score < 0.85 && m.score >= 0.6, `score ${m.score}: ${m.reasons.join('; ')}`);
  const manual = { userId: 'u1', provider: 'manual', externalId: null, modalityId: 'combat.boxing', startAt: '2026-12-01T22:04:00Z', durationMin: 84 };
  check('MS-52', 'S07 duplicidade', 'mesma família, +4 min, 90→84 min → mesma atividade (≥ 0,85)',
    matchActivities(hc, manual).decision === 'same', `score ${matchActivities(hc, manual).score}`);
  const warm = { userId: 'u1', provider: 'manual', externalId: null, modalityId: 'cardio.running', startAt: '2026-12-01T21:45:00Z', durationMin: 15 };
  check('MS-53', 'S07 duplicidade', 'aquecimento de corrida contíguo à luta não mescla (proximidade sozinha nunca mescla)',
    matchActivities(warm, hc).decision === 'distinct', matchActivities(warm, hc).reasons.join('; '));
  const merged = mergeByPriority([{ source: 'wearable', values: { hr: 150, calories: 620, duration: 90 } }, { source: 'manual', values: { rpe: 9, sessionType: 'sparring' } }]);
  check('MS-54', 'S07 duplicidade', 'após mesclar: calorias/FC do relógio, RPE/tipo do atleta — uma linha, um gasto',
    merged.merged.calories === 620 && merged.merged.rpe === 9 && merged.provenance.rpe === 'manual' && merged.provenance.calories === 'wearable', JSON.stringify(merged.provenance));
  check('MS-55', 'BLOCO 16', 'energia do dia: total do relógio OU sessões, nunca os dois',
    pickDailyEnergySource(2400, 500).source === 'wearable_total' && pickDailyEnergySource(null, 500).source === 'sessions', 'ok');
}

summary('MULTISPORT · 03-calendário');
