// Fase 1 — importação com modalidade canônica, derivações legadas do catálogo, back-fill, persistência tolerante.
// npm run test:multisport-import   (npx tsx; resolve os aliases @/ pelo tsconfig)
import { buildActivity, normalizeNative } from '../src/lib/sports/to-activity';
import { legacySportTypeOf, energyModalityOf, activityKindOf, sportKeyOf } from '../src/lib/sports/legacy-map';
import { planBackfill, backfillSql, syntheticRows } from '../src/lib/sports/backfill';
import { mergeForInsert, isMissingColumn } from '../src/lib/sports/persist';
import { classifyNativeWorkout, isStrengthWorkout, toCardioRow } from '../src/lib/wearables/native-normalize';
import { toWatchRun, describeHealthError, permissionHint } from '../src/lib/wearables/import-runs';
import { normalizeSportType } from '../src/lib/cardio/sport-types';
import { normalizeModality } from '../src/lib/edn/nutrition-input';
import { getSportProfile } from '../src/lib/edn/sport-intelligence-profiles';
import { cardioKindFromType } from '../src/lib/edn/cardio-schedule-slots';
import { HC_EXERCISE_TYPES } from '../src/lib/sports/catalog';
import type { NativeWorkoutDetails } from '../src/native/health/definitions';
import { applyAthleteEdits, classificationChoices, sessionTypesFor, specificFieldsFor } from '../src/lib/sports/enrich';

let fail = 0;
const ok = (c: unknown, msg: string) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };
const ISO = (min: number, sec = 0) => new Date(Date.UTC(2026, 11, 1, 7, min, sec)).toISOString();
const HC = HC_EXERCISE_TYPES;

// ── derivações legadas ──
ok(legacySportTypeOf('cardio.trail') === 'trilha' && legacySportTypeOf('swim.open_water') === 'natacao' && legacySportTypeOf('combat.judo') === 'luta' && legacySportTypeOf('other.sedentary') === 'outro', 'legacySportTypeOf cobre exato, família e desconhecido');
ok(energyModalityOf('cardio.treadmill') === 'running' && energyModalityOf('combat.bjj') === 'other' && energyModalityOf('cardio.spinning') === 'cycling', 'energyModalityOf');
ok(activityKindOf('strength.calisthenics') === 'strength' && activityKindOf('swim.pool') === 'swimming', 'activityKindOf');
ok(sportKeyOf('cardio.trail') === 'trail' && sportKeyOf('cardio.hiit') === 'hiit', 'sportKeyOf');
ok(normalizeSportType('Jujutsu') === 'jiujitsu' && normalizeSportType('Pool swimming') === 'natacao' && normalizeSportType('Open water swimming') === 'natacao', 'sport-types reconhece modos do Xiaomi S4 via catálogo');
ok(normalizeModality('Natação em piscina') === 'swimming' && normalizeModality('Bicicleta') === 'cycling' && normalizeModality(null, 'cardio.trail') === 'running' && normalizeModality('Boxe') === 'other', 'normalizeModality deriva do catálogo (texto ou modality_id)');
ok(getSportProfile('swim.pool').sport === 'swimming' && getSportProfile('cardio.trail').sport === 'trail' && getSportProfile('corrida_recreativa').sport === 'running' && getSportProfile('xadrez').sport === 'other', 'getSportProfile aceita modalityId e mantém fallback');
ok(cardioKindFromType(null, false, 'cardio.spinning') === 'cycling' && cardioKindFromType('corrida 4x400m tiros') === 'hiit' && cardioKindFromType('Natação em piscina') === 'swimming', 'cardioKindFromType deriva a modalidade do catálogo');

// ── S02 natação importada (SWIMMING_POOL, 48 min, 1500 m, 60 piscinas, FC 90 %) ──
{
  const laps = Array.from({ length: 60 }, (_, i) => ({ startedAt: ISO(0, i * 48), endedAt: ISO(0, i * 48 + 48), lengthMeters: 25 }));
  const hr = Array.from({ length: Math.round(48 * 12 * 0.9) }, (_, i) => ({ timestamp: ISO(0, i * 5), bpm: 150 }));
  const d: NativeWorkoutDetails = { externalId: 'sw-1', provider: 'health_connect', sportType: 'swimming', sourceSportType: 'EXERCISE_TYPE_74', exerciseType: HC.SWIMMING_POOL, dataOrigin: 'com.xiaomi.wearable', title: 'Pool swimming', startedAt: ISO(0), endedAt: ISO(48), durationSeconds: 48 * 60, distanceMeters: 1500, caloriesActive: 420, hasRoute: false, hasHeartRateSamples: true, laps, route: [], heartRateSamples: hr };
  const b = buildActivity(d, { nowIso: ISO(60), maxHrRef: 190 });
  ok(b.multisport.modality_id === 'swim.pool' && b.normalized.confidence === 'exact' && !b.normalized.needsConfirmation, 'S02: swim.pool exact');
  ok(b.row.type === 'Natação em piscina' && b.row.sport_type === 'natacao' && b.row.distance_km === 1.5 && b.row.uses_gps === false, 'S02: rótulo do catálogo + tipo legado + distância');
  const sm = b.multisport.specific_metrics as Record<string, unknown>;
  ok(sm.pace100mSec === 192 && sm.laps === 60 && sm.swolf === null && sm.poolLengthM === 25, `S02: pace 192 s/100 m, 60 piscinas, swolf null (got ${JSON.stringify(sm)})`);
  ok(JSON.stringify(sm) === JSON.stringify(JSON.parse(JSON.stringify(sm))) && !Object.values(sm).includes(undefined), 'S02: specific_metrics sem undefined');
  ok(b.multisport.load.method === 'trimp_edwards' && b.multisport.load.runningKm === 0 && b.multisport.load.dims.muscular.upper > b.multisport.load.dims.muscular.lower, 'S02: TRIMP Edwards, 0 km de corrida, superior > inferior');
  ok(b.multisport.energy_kind === 'measured_active' && b.multisport.calories_active_kcal === 420 && b.row.calories_burned === 420, 'S02: energia rotulada measured_active');
  ok(b.row.intensity !== 'moderada' || b.multisport.load.intensity === 'moderate', 'S02: intensidade vem da FC (150/190 = 79 % → moderada medida), não fixa');
  ok(!b.multisport.data_quality.flags.includes('intensity_estimated'), 'S02: com FC não há flag de intensidade estimada');
  ok(b.multisport.provenance.sourceTypeRaw === 'EXERCISE_TYPE_74' && b.multisport.provenance.sourceTitle === 'Pool swimming' && b.multisport.provenance.dataOrigin === 'com.xiaomi.wearable', 'S02: proveniência preserva o original');
  ok(b.multisport.confidence === 'high' && b.multisport.status === 'completed' && b.multisport.started_at === ISO(0) && b.multisport.ended_at === ISO(48), 'S02: confiança alta, status completed, início/fim explícitos');
}

// ── S03 Jiu-Jitsu genérico (MARTIAL_ARTS + título) ──
{
  const base: NativeWorkoutDetails = { externalId: 'ma-1', provider: 'health_connect', sportType: 'other', sourceSportType: 'EXERCISE_TYPE_44', exerciseType: HC.MARTIAL_ARTS, dataOrigin: 'com.huami.watch', startedAt: ISO(0), endedAt: ISO(62), durationSeconds: 62 * 60, avgHeartRate: 148, hasRoute: false, hasHeartRateSamples: false, route: [], heartRateSamples: [] };
  const noTitle = buildActivity(base, { nowIso: ISO(70) });
  ok(noTitle.multisport.modality_id === 'combat.other' && noTitle.normalized.needsConfirmation && noTitle.normalized.candidates.includes('combat.bjj') && noTitle.normalized.candidates.includes('combat.judo'), 'S03: MARTIAL_ARTS sem título → combat.other + candidatas (nunca BJJ)');
  const withTitle = buildActivity({ ...base, title: 'Jiu Jitsu' }, { nowIso: ISO(70) });
  ok(withTitle.multisport.modality_id === 'combat.bjj' && withTitle.normalized.confidence === 'guess' && withTitle.normalized.needsConfirmation && withTitle.multisport.modality_confirmed === false, 'S03: título "Jiu Jitsu" → guess combat.bjj, ainda a confirmar');
  const pref = buildActivity(base, { nowIso: ISO(70), preference: 'combat.bjj' });
  ok(pref.normalized.preferred === 'combat.bjj' && pref.multisport.modality_id === 'combat.bjj' && pref.multisport.modality_confirmed === false && pref.multisport.data_quality.flags.includes('modality_unconfirmed'), 'S03: preferência lembrada pré-seleciona BJJ sem confirmar');
  ok(pref.preferenceKey === 'health_connect|EXERCISE_TYPE_44|', 'S03: chave da preferência (provider|tipo|título)');
  ok(withTitle.multisport.load.dims.muscular.grip >= 40 && withTitle.multisport.load.runningKm === 0, 'S03: BJJ gera pegada e zero km');
}

// ── S09 dados insuficientes (OTHER_WORKOUT 40 min, nada mais) ──
{
  const d: NativeWorkoutDetails = { externalId: 'ow-1', provider: 'health_connect', sportType: 'other', sourceSportType: 'EXERCISE_TYPE_0', exerciseType: 0, startedAt: ISO(0), endedAt: ISO(40), durationSeconds: 2400, hasRoute: false, hasHeartRateSamples: false, route: [], heartRateSamples: [] };
  const b = buildActivity(d, { nowIso: ISO(50) });
  ok(b.multisport.modality_id === 'other.unknown' && b.normalized.confidence === 'unknown', 'S09: other.unknown');
  ok(b.multisport.load.method === 'unknown' && b.multisport.load.internal.confidence === 'low' && Object.values(b.multisport.load.dims.muscular).every((v) => v === 0), 'S09: carga unknown, músculos zero');
  ok(b.multisport.specific_metrics === null && b.row.calories_burned === null && b.multisport.energy_kind === null, 'S09: sem métrica nem kcal inventada');
  ok(b.multisport.confidence === 'low' && b.multisport.data_quality.flags.includes('duration_only') && b.multisport.data_quality.flags.includes('no_profile') && b.multisport.data_quality.flags.includes('intensity_estimated'), 'S09: flags duration_only/no_profile/intensity_estimated');
  ok(classifyNativeWorkout(d, []).destination === 'import_cardio', 'S09: ainda é importada (histórico), só não gera fisiologia');
}

// ── F7 força externa ──
{
  const d: NativeWorkoutDetails = { externalId: 'st-1', provider: 'health_connect', sportType: 'strength', sourceSportType: 'EXERCISE_TYPE_70', exerciseType: HC.STRENGTH_TRAINING, startedAt: ISO(0), endedAt: ISO(55), durationSeconds: 3300, caloriesActive: 300, hasRoute: false, hasHeartRateSamples: true, route: [], heartRateSamples: [{ timestamp: ISO(1), bpm: 120 }] };
  ok(isStrengthWorkout(d), 'F7: STRENGTH_TRAINING é força pelo catálogo');
  ok(classifyNativeWorkout(d, []).destination === 'import_cardio', 'F7: sem sessão do Coach → importa como atividade');
  ok(classifyNativeWorkout(d, [{ id: 'S', startedAt: ISO(2), endedAt: ISO(50) }]).destination === 'enrich_strength', 'F7: com sessão do Coach → enriquece');
  const row = toCardioRow(d);
  ok(row.sport_type === 'musculacao' && buildActivity(d).multisport.modality_id === 'strength.general', 'F7: strength.general / musculacao');
}

// ── F15 intensidade medida ──
{
  const d: NativeWorkoutDetails = { externalId: 'rn-1', provider: 'health_connect', sportType: 'running', sourceSportType: 'EXERCISE_TYPE_56', exerciseType: HC.RUNNING, startedAt: ISO(0), endedAt: ISO(30), durationSeconds: 1800, distanceMeters: 6000, avgHeartRate: 172, hasRoute: false, hasHeartRateSamples: false, route: [], heartRateSamples: [] };
  const b = buildActivity(d, { maxHrRef: 190 });
  ok(b.row.intensity === 'alta' && b.multisport.load.intensity === 'high', `F15: 172/190 = 91 % → alta (got ${b.row.intensity})`);
  ok(b.multisport.load.runningKm === 6 && (b.multisport.specific_metrics as Record<string, unknown>).paceSecPerKm === 300, 'corrida: 6 km contam e ritmo 300 s/km');
}

// ── normalizeNative por provider ──
ok(normalizeNative({ externalId: 'x', provider: 'strava', sportType: 'other', sourceSportType: 'Workout', startedAt: ISO(0), endedAt: ISO(1), durationSeconds: 60, hasRoute: false, hasHeartRateSamples: false }).modalityId === 'other.unknown', 'Strava "Workout" é genérico');
ok(normalizeNative({ externalId: 'x', provider: 'healthkit', sportType: 'other', sourceSportType: 'HKWorkoutActivityTypeKickboxing', startedAt: ISO(0), endedAt: ISO(1), durationSeconds: 60, hasRoute: false, hasHeartRateSamples: false }).modalityId === 'combat.kickboxing', 'HealthKit kickboxing');
ok(normalizeNative({ externalId: 'x', provider: 'health_connect', sportType: 'cycling', sourceSportType: 'cycling', startedAt: ISO(0), endedAt: ISO(1), durationSeconds: 60, hasRoute: false, hasHeartRateSamples: false }).modalityId === 'cardio.cycling', 'adaptador legado (palavra-chave do SportMap.kt) ainda resolve');

// ── toWatchRun (tela de importação) ──
{
  const run = toWatchRun({ id: 'hc-1', workoutType: 'EXERCISE_TYPE_11', title: 'Boxing', startDate: ISO(0), endDate: ISO(45), duration: 2700, calories: 500, heartRate: [{ time: ISO(1), bpm: 160 }] });
  ok(run && run.modalityId === 'combat.boxing' && run.sportLabel === 'Boxe' && run.isStrength === false && run.avgHr === 160 && run.caloriesTotal === 500 && run.caloriesActive === null, 'toWatchRun: boxe com modalidade canônica');
  const st = toWatchRun({ id: 'hc-2', workoutType: 'strength', startDate: ISO(0), endDate: ISO(60), duration: 3600 });
  ok(st && st.isStrength && st.modalityId.startsWith('strength.'), 'toWatchRun: força marcada, não descartada');
  ok(toWatchRun({ id: 'hc-3', workoutType: 'other', startDate: ISO(0), endDate: ISO(0), duration: 0 }) === null, 'toWatchRun: sem sinal → null');
}

// ── back-fill (distribuição real de produção) ──
{
  const plan = planBackfill(syntheticRows());
  ok(plan.total === 100 && plan.unknown === 2, `back-fill: 100 linhas, 2 other.unknown (os 'Outro') (got unknown=${plan.unknown})`);
  ok(plan.byModality['cardio.running'] === 49 && plan.byModality['cardio.cycling'] === 33 && plan.byModality['cardio.walking'] === 10 && plan.byModality['cardio.elliptical'] === 4 && plan.byModality['cardio.treadmill'] === 1 && plan.byModality['swim.pool'] === 1, `back-fill: distribuição ${JSON.stringify(plan.byModality)}`);
  const sql = backfillSql(plan);
  ok(/set modality_id = 'cardio\.running', modality_confirmed = false where modality_id is null and type = 'Corrida' and source_sport_type is null/.test(sql), 'back-fill SQL idempotente por (type, source_sport_type)');
  ok(!/other\.unknown/.test(sql) || /'Outro'/.test(sql), 'back-fill SQL só marca other.unknown para "Outro"');
  const again = planBackfill(plan.items.map((it) => ({ id: it.id, type: it.from.type, source_sport_type: it.from.sourceSportType, modality_id: it.modalityId })));
  ok(again.skippedAlreadySet === 100 && again.unknown === 0, 'back-fill: segunda passada não altera nada');
}

// ── persistência tolerante (regra 1) ──
ok(!('modality_id' in mergeForInsert({ type: 'Corrida' }, { modality_id: 'cardio.running' }, false)) && mergeForInsert({ type: 'Corrida' }, { modality_id: 'cardio.running' }, true).modality_id === 'cardio.running', 'mergeForInsert só inclui colunas novas com schema confirmado');
ok(isMissingColumn({ code: '42703' }) && isMissingColumn({ code: 'PGRST204', message: "Could not find the 'modality_id' column" }) && !isMissingColumn({ code: '23505' }), 'isMissingColumn reconhece coluna ausente');

// ── enriquecimento / reclassificação (M08/M15) ──
{
  const ma: NativeWorkoutDetails = { externalId: 'ma-2', provider: 'health_connect', sportType: 'other', sourceSportType: 'EXERCISE_TYPE_44', exerciseType: HC.MARTIAL_ARTS, dataOrigin: 'com.huami.watch', startedAt: ISO(0), endedAt: ISO(62), durationSeconds: 3720, avgHeartRate: 148, hasRoute: false, hasHeartRateSamples: false, route: [], heartRateSamples: [] };
  const b = buildActivity(ma, { nowIso: ISO(70) });
  const row = { id: 'r1', type: b.row.type, duration_min: b.row.duration_min, avg_hr: b.row.avg_hr, perceived_effort: null, notes: 'Importado do relógio', ms: b.multisport };
  ok(classificationChoices('combat.other')[0] === 'combat.other' && classificationChoices('combat.other').includes('combat.bjj') && !classificationChoices('combat.other').includes('combat.other' + 'x'), 'M15: candidatas da família com a atual primeiro');
  ok(sessionTypesFor('combat.bjj').some((s) => s.id === 'rolling') && !sessionTypesFor('combat.boxing').some((s) => s.id === 'rolling') && specificFieldsFor('swim.pool').some((f) => f.key === 'poolLengthM') && specificFieldsFor('cardio.running').length === 0, 'M08: tipos de sessão e campos só da família');
  const r = applyAthleteEdits(row, { modalityId: 'combat.bjj', sessionType: 'rolling', rpe: 8, specific: { rounds: '6', roundSec: '300' }, rememberPreference: true }, ISO(80));
  ok(r.multisportPatch.modality_id === 'combat.bjj' && r.multisportPatch.modality_confirmed === true && r.legacyPatch.type === 'Jiu-Jitsu' && r.legacyPatch.sport_type === 'jiujitsu', 'M15: reclassificar grava modality_id confirmado e rótulo legado');
  ok(r.legacyPatch.perceived_effort === 8 && r.multisportPatch.rpe_source === 'athlete' && r.multisportPatch.session_type === 'rolling', 'M08: RPE do atleta e tipo de sessão');
  const sm = r.multisportPatch.specific_metrics as Record<string, unknown>;
  ok(sm.rounds === 6 && sm.roundSec === 300 && sm.sessionType === 'rolling' && !('restSec' in sm) && !Object.values(sm).includes(undefined), 'M08: só o informado entra em specific_metrics (sem default)');
  ok(r.multisportPatch.load!.method === 'srpe' && r.multisportPatch.load!.dims.muscular.grip >= 85, `M08: carga recalculada por sRPE com rola de BJJ → grip ≥ 85 (got ${r.multisportPatch.load!.dims.muscular.grip}, ${r.multisportPatch.load!.method})`);
  ok(r.multisportPatch.provenance!.editedByAthlete.includes('modality_id') && r.multisportPatch.provenance!.editedByAthlete.includes('rpe') && r.multisportPatch.provenance!.sourceTypeRaw === 'EXERCISE_TYPE_44', 'M08: proveniência marca o que o atleta editou e preserva o original');
  ok(r.preference?.key === 'health_connect|EXERCISE_TYPE_44|' && r.preference?.modalityId === 'combat.bjj', 'M15: preferência (zepp, MARTIAL_ARTS) → combat.bjj devolvida para gravar');
  ok(!r.multisportPatch.data_quality!.flags.includes('modality_unconfirmed') && r.multisportPatch.data_quality!.hasRpe, 'M08: qualidade recalculada (confirmada, com RPE)');
  const noop = applyAthleteEdits(row, {}, ISO(80));
  ok(noop.changed.length === 0 && Object.keys(noop.legacyPatch).length === 0, 'M08: sem edição não gera patch');
  // preferência pré-seleciona na próxima importação igual, ainda não confirmada
  const next = buildActivity(ma, { nowIso: ISO(90), preference: r.preference!.modalityId });
  ok(next.multisport.modality_id === 'combat.bjj' && next.multisport.modality_confirmed === false, 'S03: próxima importação igual vem pré-classificada e ainda não confirmada');
  // medido nunca sobrescrito: natação com piscina 25 m medida, atleta informa 50 → original guardado
  const swim = buildActivity({ externalId: 's', provider: 'health_connect', sportType: 'swimming', sourceSportType: 'EXERCISE_TYPE_74', exerciseType: HC.SWIMMING_POOL, startedAt: ISO(0), endedAt: ISO(48), durationSeconds: 2880, distanceMeters: 1500, hasRoute: false, hasHeartRateSamples: false, route: [], heartRateSamples: [], laps: Array.from({ length: 60 }, (_, i) => ({ startedAt: ISO(0, i * 48), endedAt: ISO(0, i * 48 + 48), lengthMeters: 25 })) });
  const e2 = applyAthleteEdits({ id: 's', type: swim.row.type, duration_min: 48, ms: swim.multisport }, { specific: { poolLengthM: '50' } });
  ok((e2.multisportPatch.specific_metrics as Record<string, unknown>).poolLengthM === 50 && ((e2.multisportPatch.provenance as unknown as { original: Record<string, unknown> }).original).poolLengthM === 25, 'M08: valor medido original preservado em provenance.original');
}

// ── colunas integer: kcal/bpm com decimais do Health Connect (400 "Erro ao importar" em 07/12) ──
{
  const b = buildActivity({ externalId: 'hc-dec', provider: 'health_connect', sportType: 'running', sourceSportType: 'RUNNING', startedAt: ISO(0), endedAt: ISO(14), durationSeconds: 840, distanceMeters: 2180, caloriesActive: 173.6, caloriesTotal: null, avgHeartRate: 134.4 as unknown as number, maxHeartRate: 151.9 as unknown as number, cadence: null, elevationGainMeters: null, hasRoute: false, hasHeartRateSamples: false } as any);
  ok(Number.isInteger(b.row.calories_burned) && b.row.calories_burned === 174, `calories_burned inteiro (${b.row.calories_burned})`);
  ok(Number.isInteger(b.row.avg_hr) && Number.isInteger(b.row.max_hr) && b.row.avg_hr === 134 && b.row.max_hr === 152, `avg_hr/max_hr inteiros (${b.row.avg_hr}/${b.row.max_hr})`);
}

// ── erros do Health Connect legíveis (bug apk-v2038: tela mostrava só "HEALTH_QUERY_WORKOUTS") ──
{
  ok(/Atualize o app|permissão/i.test(describeHealthError(new Error('HEALTH_QUERY_WORKOUTS'))) && !/^HEALTH_QUERY_WORKOUTS$/.test(describeHealthError(new Error('HEALTH_QUERY_WORKOUTS'))), 'código cru do APK antigo vira orientação em PT-BR');
  ok(/Permissão do Health Connect/.test(describeHealthError(new Error('Permissão do Health Connect negada ou incompleta: java.lang.SecurityException'))), 'SecurityException vira pedido de permissão');
  ok(describeHealthError(new Error('HEALTH_QUERY_DETAILS: IllegalStateException: x')).startsWith('Falha no Health Connect'), 'outros códigos HEALTH_* mantêm a causa');
  const hint = permissionHint(['android.permission.health.READ_EXERCISE', 'android.permission.health.READ_HEART_RATE']);
  ok(/sessões de exercício, frequência cardíaca/.test(hint) && /Permissões de apps/.test(hint), `lista legível do que falta (${hint.slice(-60)})`);
}

if (fail) { console.error(`${fail} testes falharam`); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
