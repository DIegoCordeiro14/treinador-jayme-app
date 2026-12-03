// Multisport Fase 0 — recorrência (RRULE), reconciliação planejado×realizado e dedup (docs 08, 15, 16; cenários 06, 07, 08; invariantes 1, 9, 10).
const { execSync } = require('child_process');
execSync('node node_modules/typescript/bin/tsc src/lib/sports/catalog.ts src/lib/sports/recurrence.ts src/lib/sports/reconcile.ts src/lib/sports/dedup.ts --outDir scripts/.tmp/sports --module commonjs --target es2019 --skipLibCheck', { stdio: 'inherit' });
const R = require('./.tmp/sports/recurrence.js');
const K = require('./.tmp/sports/reconcile.js');
const D = require('./.tmp/sports/dedup.js');

let fail = 0;
const ok = (c, msg) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };

console.log('== RRULE: parse ==');
{
  const r = R.parseRRule('FREQ=WEEKLY;INTERVAL=2;BYDAY=SA;UNTIL=20270301');
  ok(r.freq === 'WEEKLY' && r.interval === 2 && r.byDay[0].day === 'SA' && r.until === '2027-03-01', 'quinzenal sábado até 01/03');
  ok(R.parseRRule('FREQ=MONTHLY;BYDAY=1MO').byDay[0].ordinal === 1 && R.parseRRule('FREQ=MONTHLY;BYMONTHDAY=15').byMonthDay[0] === 15, 'mensal por ordinal e por dia');
  let threw = false; try { R.parseRRule('FREQ=HOURLY'); } catch { threw = true; }
  ok(threw, 'FREQ fora do subconjunto é recusado');
  ok(/toda semana \(ter, qui\) às 19:00/.test(R.describeRRule('FREQ=WEEKLY;BYDAY=TU,TH', '2026-12-08T19:00')), 'descrição PT-BR: ' + R.describeRRule('FREQ=WEEKLY;BYDAY=TU,TH', '2026-12-08T19:00'));
}

console.log('== cenário 08: ter/qui 19h por 8 semanas ==');
{
  const serie = { id: 's1', rrule: 'FREQ=WEEKLY;BYDAY=TU,TH', dtstart: '2026-12-08T19:00', tz: 'America/Sao_Paulo' };
  const from = '2026-12-08T00:00:00Z', to = '2027-02-02T00:00:00Z'; // 8 semanas
  const e = R.expand(serie, from, to);
  ok(e.occurrences.length === 16 && e.inserts === 0 && !e.truncated, `8 semanas ter/qui = ${e.occurrences.length} ocorrências, 0 inserts (invariante 9)`);
  ok(e.occurrences[0].occurrenceDate === '2026-12-08' && e.occurrences[0].startAtUtc === '2026-12-08T22:00:00.000Z', `1ª: ${e.occurrences[0].startLocal} SP = ${e.occurrences[0].startAtUtc}`);
  ok(e.occurrences.every((o) => o.startLocal.endsWith('T19:00')), 'hora local preservada em todas');
  const cancel = R.makeOverride(serie, '2026-12-17', 'cancel');
  const e2 = R.expand(serie, from, to, [cancel]);
  ok(e2.occurrences.length === 15 && e2.cancelled === 1 && !e2.occurrences.some((o) => o.occurrenceDate === '2026-12-17'), 'cancelar a quinta 17/12 → 15; semana seguinte intacta: ' + e2.occurrences.filter((o) => o.occurrenceDate.startsWith('2026-12-2')).map((o) => o.occurrenceDate).join(','));
  const e3 = R.expand({ ...serie, pausedFrom: '2026-12-21', pausedUntil: '2026-12-27' }, from, to, [cancel]);
  ok(e3.occurrences.length === 13 && e3.paused === 2, `pausa de uma semana + cancel → ${e3.occurrences.length} (2 pausadas)`);
  const e4 = R.expand({ ...serie, until: '2026-12-31' }, from, to);
  ok(e4.occurrences.length === 8 && e4.occurrences.at(-1).occurrenceDate === '2026-12-31', `until 31/12 (quinta, inclusive) fecha em ${e4.occurrences.length}`);
  const e5 = R.expand({ ...serie, count: 10 }, from, to);
  ok(e5.occurrences.length === 10, 'count=10 fecha em 10');
  const resched = R.makeOverride(serie, '2026-12-10', 'reschedule', { newStartAt: '2026-12-11T07:00' });
  const e6 = R.expand(serie, from, to, [resched]);
  const moved = e6.occurrences.find((o) => o.occurrenceDate === '2026-12-10');
  ok(moved && moved.startLocal === '2026-12-11T07:00' && moved.status === 'rescheduled' && e6.occurrences.length === 16, 'remarcar só uma ocorrência mantém a chave original');
  // "esta e as próximas" em 2027-01-12 (terça): série antiga fecha em 11/01, nova começa em 12/01 com 20h
  const { closed, opened } = R.splitSeries(serie, '2027-01-12', { dtstart: '2027-01-12T20:00' }, 's2');
  ok(closed.until === '2027-01-11' && opened.dtstart === '2027-01-12T20:00' && opened.id === 's2', 'split: fecha com until e abre nova');
  const before = R.expand(closed, from, to).occurrences, after = R.expand(opened, from, to).occurrences;
  ok(before.length === 10 && after.length === 6 && after.every((o) => o.startLocal.endsWith('T20:00')) && before.every((o) => o.startLocal.endsWith('T19:00')), `antes ${before.length} às 19h, depois ${after.length} às 20h`);
  // invariante 10: ocorrência concluída (11/12, já em planned_activities) não está na expansão da série editada → não muda
  ok(!before.some((o) => o.occurrenceDate === '2026-12-11') && !after.some((o) => o.occurrenceDate === '2026-12-11'), 'invariante 10: 11/12 (sexta, concluída fora da série) não é reexpandida');
  const concluded = { occurrenceDate: '2026-12-10', completedActivityId: 'c1', startLocal: '2026-12-10T19:00' };
  const stillSame = R.expand(opened, from, to).occurrences.find((o) => o.occurrenceDate === concluded.occurrenceDate);
  ok(stillSame === undefined, 'série nova não gera a data já concluída da série antiga');
}

console.log('== janela finita e fuso ==');
{
  const daily = { id: 'd', rrule: 'FREQ=DAILY', dtstart: '2026-01-01T06:00', tz: 'America/Sao_Paulo' };
  const e = R.expand(daily, '2026-01-01T00:00:00Z', '2027-01-01T00:00:00Z');
  ok(e.truncated && e.occurrences.length <= R.MAX_WINDOW_DAYS + 1, `janela de 1 ano é truncada a ${R.MAX_WINDOW_DAYS} dias (${e.occurrences.length} ocorrências)`);
  const ny = { id: 'ny', rrule: 'FREQ=WEEKLY;BYDAY=SU', dtstart: '2027-03-07T19:00', tz: 'America/New_York' };
  const o = R.expand(ny, '2027-03-07T00:00:00Z', '2027-03-22T00:00:00Z').occurrences;
  ok(o.length === 3 && o[0].startAtUtc === '2027-03-08T00:00:00.000Z' && o[1].startAtUtc === '2027-03-14T23:00:00.000Z' && o.every((x) => x.startLocal.endsWith('T19:00')), 'horário de verão (NY 14/03/2027): hora local 19:00 fixa, UTC muda 00:00→23:00');
  ok(R.expand({ ...daily, active: false }, '2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z').occurrences.length === 0, 'série inativa não expande');
  const monthly = R.expand({ id: 'm', rrule: 'FREQ=MONTHLY;BYDAY=1MO', dtstart: '2026-12-07T07:00', tz: 'America/Sao_Paulo' }, '2026-12-01T00:00:00Z', '2027-02-28T00:00:00Z').occurrences;
  ok(monthly.map((x) => x.occurrenceDate).join(',') === '2026-12-07,2027-01-04,2027-02-01', 'primeira segunda de cada mês: ' + monthly.map((x) => x.occurrenceDate).join(','));
  const q = R.expand({ id: 'q', rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=SA', dtstart: '2026-12-12T08:00', tz: 'America/Sao_Paulo' }, '2026-12-01T00:00:00Z', '2027-01-31T00:00:00Z').occurrences;
  ok(q.map((x) => x.occurrenceDate).join(',') === '2026-12-12,2026-12-26,2027-01-09,2027-01-23', 'quinzenal: ' + q.map((x) => x.occurrenceDate).join(','));
}

console.log('== reconciliação planejado × realizado (16) ==');
{
  const planned = { id: 'p1', modalityId: 'functional.general', startAt: '2026-12-10T22:00:00Z', plannedDurationMin: 60, customName: 'Funcional da Cris', status: 'planned' };
  const r1 = { id: 'r1', table: 'cardio_sessions', modalityId: 'functional.general', startAt: '2026-12-10T22:05:00Z', durationMin: 54 };
  const s = K.scorePair(planned, r1);
  ok(s.score >= 0.8 && K.decide(s.score) === 'auto_link', `cenário 06: funcional 19:05 54 min × planejada 19h 60 min → ${s.score} auto_link (${s.reasons.join('; ')})`);
  const rUnk = { ...r1, id: 'r2', modalityId: 'other.unknown' };
  const s2 = K.scorePair(planned, rUnk);
  ok(s2.score >= 0.55 && s2.score < 0.8 && K.decide(s2.score) === 'suggest', `realizada other.unknown → ${s2.score} suggest`);
  const rRun = { ...r1, id: 'r3', modalityId: 'cardio.running' };
  ok(K.scorePair(planned, rRun).score === 0, 'invariante: famílias diferentes = 0');
  ok(K.scorePair(planned, { ...r1, startAt: '2026-12-11T06:00:00Z' }).score === 0, 'fora da janela de 6 h = 0');
  const withTitle = K.scorePair(planned, { ...r1, sourceTitle: 'Funcional da Cris — quinta' });
  ok(withTitle.score > s.score, 'título com o nome da planejada soma');
  ok(K.plannedStatusAfterLink(planned, r1) === 'completed' && K.plannedStatusAfterLink(planned, { ...r1, durationMin: 30 }) === 'partially_completed', '54/60 completed; 30/60 partially_completed');
  // ambiguidade: funcional 19h e corrida 19h30 planejadas, chega um EXERCISE_CLASS 19:05 → funcional casa, corrida não (família) → auto ok
  const p2 = { id: 'p2', modalityId: 'cardio.running', startAt: '2026-12-10T22:30:00Z', plannedDurationMin: 40, status: 'planned' };
  let c = K.reconcileCandidates([planned, p2], [r1]);
  ok(c.length === 1 && c[0].decision === 'auto_link', 'família diferente não concorre → auto_link único');
  // duas planejadas da MESMA família disputam → nunca auto
  const p3 = { id: 'p3', modalityId: 'functional.crossfit', startAt: '2026-12-10T22:30:00Z', plannedDurationMin: 60, status: 'planned' };
  c = K.reconcileCandidates([planned, p3], [r1]);
  ok(c.length === 2 && c.every((x) => x.decision === 'suggest') && c[0].reasons.some((r) => /ambiguidade/.test(r)), 'BLOCO 25: duas planejadas candidatas → confirmação, nunca auto');
  // uma planejada, duas realizadas → só uma pode ligar (invariante: nunca duas realizadas para a mesma planejada)
  const r4 = { ...r1, id: 'r4', startAt: '2026-12-10T22:10:00Z' };
  c = K.reconcileCandidates([planned], [r1, r4]);
  ok(c.length === 2 && K.pickAutoLinks(c).length === 0, 'duas realizadas disputando → nenhuma auto; pickAutoLinks respeita 1:1');
  const auto = K.pickAutoLinks([{ plannedId: 'a', realizedId: 'x', score: 0.9, decision: 'auto_link', reasons: [] }, { plannedId: 'a', realizedId: 'y', score: 0.85, decision: 'auto_link', reasons: [] }, { plannedId: 'b', realizedId: 'y', score: 0.82, decision: 'auto_link', reasons: [] }]);
  ok(auto.length === 2 && auto[0].realizedId === 'x' && auto[1].plannedId === 'b', 'pickAutoLinks: maior score primeiro, 1 por planejada e por realizada');
  ok(K.reconcileCandidates([{ ...planned, completedActivityId: 'c9' }], [r1]).length === 0 && K.reconcileCandidates([planned], [{ ...r1, plannedActivityId: 'p9' }]).length === 0, 'já ligados não concorrem');
  const closed = K.closeDay([planned, { ...planned, id: 'p5', startAt: '2026-12-10T23:30:00Z' }, { ...planned, id: 'p6', status: 'cancelled' }], '2026-12-11T05:00:00Z');
  ok(closed.length === 1 && closed[0].id === 'p1' && closed[0].status === 'not_completed', 'fechamento do dia: só a passada há > 6 h vira not_completed; cancelada não é tocada; nunca completed');
}

console.log('== dedup em camadas (08) ==');
{
  const base = { userId: 'u1', provider: 'health_connect', externalId: 'hc-1', modalityId: 'combat.boxing', startAt: '2026-12-01T22:00:00Z', durationMin: 90 };
  ok(D.matchActivities(base, { ...base, durationMin: 95 }).layer === 'L0', 'L0: mesma origem e id → mesma, mesmo com duração diferente (upsert)');
  const manual = { userId: 'u1', provider: 'manual', externalId: null, modalityId: 'combat.boxing', startAt: '2026-12-01T22:04:00Z', durationMin: 84 };
  const m = D.matchActivities(base, manual);
  ok(m.decision === 'same' && m.score >= 0.85, `boxe HC × boxe manual +4 min, 90→84 min → ${m.score} mesma (${m.reasons.join('; ')})`);
  const run10 = { userId: 'u1', provider: 'health_connect', externalId: 'hc-2', modalityId: 'cardio.running', startAt: '2026-12-01T10:00:00Z', durationMin: 55, distanceKm: 10 };
  const run5 = { userId: 'u1', provider: 'manual', externalId: null, modalityId: 'cardio.running', startAt: '2026-12-01T10:00:00Z', durationMin: 55, distanceKm: 5 };
  ok(D.matchActivities(run10, run5).decision === 'distinct', 'corrida 10 km × 5 km no mesmo horário → distintas (distância)');
  const warm = { userId: 'u1', provider: 'manual', externalId: null, modalityId: 'cardio.running', startAt: '2026-12-01T21:45:00Z', durationMin: 15 };
  ok(D.matchActivities(warm, base).decision === 'distinct' && D.matchActivities(warm, base).reasons[0] === 'famílias diferentes', 'aquecimento 15 min + luta 60 min contíguos → distintas');
  const strava = { userId: 'u1', provider: 'strava', externalId: 'st-1', modalityId: 'other.unknown', startAt: '2026-12-01T22:02:00Z', durationMin: 90 };
  const s = D.matchActivities(base, strava);
  ok(s.decision === 'suggest' && s.score === 0.74, `cenário 07: BOXING × Strava "Workout" a 2 min → ${s.score} sugerir, nunca auto`);
  const far = { ...manual, startAt: '2026-12-01T22:15:00Z' };
  ok(D.matchActivities(base, far).decision === 'distinct', 'início a 15 min → distinta (proximidade sozinha nunca mescla)');
  ok(D.matchActivities(base, { ...manual, userId: 'u2' }).decision === 'distinct', 'usuários diferentes nunca');
  ok(D.canonicalFingerprint(base) === D.canonicalFingerprint({ ...base, provider: 'manual', externalId: null, startAt: '2026-12-01T22:01:00Z' }), 'L1: fingerprint por família ignora rótulo/origem; bucket de 2 min');
  ok(D.canonicalFingerprint(base).split('|')[1] === 'combat' && D.canonicalFingerprint(base).endsWith('|x|x'), 'L1 sem distância/geo usa x');
  ok(D.overlapRatio(base, manual) === 1 && Math.abs(D.overlapRatio(base, { ...manual, startAt: '2026-12-01T22:30:00Z' }) - (60 / 84)) < 0.01, 'L3: sobreposição sobre a menor duração (22:04–23:28 dentro de 22:00–23:30 = 100 %; deslocada 30 min = 60/84)');
  const merged = D.mergeByPriority([
    { source: 'wearable', values: { hr: 150, duration: 90, calories: 620, distance: null } },
    { source: 'strava', values: { duration: 88, calories: 700, distance: 0.2 } },
    { source: 'manual', values: { rpe: 9, sessionType: 'sparring', duration: 85, hr: 999 } },
  ]);
  ok(merged.merged.hr === 150 && merged.merged.duration === 90 && merged.merged.calories === 620 && merged.merged.rpe === 9 && merged.merged.sessionType === 'sparring' && merged.merged.distance === 0.2, 'prioridade por campo: FC/duração/calorias do relógio, RPE/tipo do atleta, distância do Strava quando o relógio não tem');
  ok(merged.provenance.hr === 'wearable' && merged.provenance.rpe === 'manual', 'proveniência por campo');
  const edited = D.mergeByPriority([{ source: 'wearable', values: { duration: 90 } }, { source: 'manual', values: { duration: 75 }, editedByAthlete: ['duration'] }]);
  ok(edited.merged.duration === 75 && edited.provenance.duration === 'manual', 'campo editado pelo atleta prevalece sobre o relógio');
  ok(D.pickDailyEnergySource(2400, 500).source === 'wearable_total' && D.pickDailyEnergySource(null, 500).kcal === 500, 'BLOCO 16: total do relógio OU sessões, nunca os dois');
}

console.log(`\n== RESULTADO: ${fail ? fail + ' FALHA(S)' : 'tudo OK'} ==`);
process.exit(fail ? 1 : 0);
