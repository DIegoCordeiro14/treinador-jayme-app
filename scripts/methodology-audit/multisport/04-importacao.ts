// Auditoria MULTISPORT — IMPORTAÇÃO (Fase 1: cenários 02, 03, 09 ponta a ponta; F7, F15; regra 1 e 3 do 22). Motores reais, sem banco.
// npx tsx scripts/methodology-audit/multisport/04-importacao.ts
import { buildActivity } from '../../../src/lib/sports/to-activity';
import { planBackfill, syntheticRows } from '../../../src/lib/sports/backfill';
import { mergeForInsert } from '../../../src/lib/sports/persist';
import { classifyNativeWorkout } from '../../../src/lib/wearables/native-normalize';
import { normalizeSportType } from '../../../src/lib/cardio/sport-types';
import { normalizeModality } from '../../../src/lib/edn/nutrition-input';
import { getSportProfile } from '../../../src/lib/edn/sport-intelligence-profiles';
import { cardioKindFromType } from '../../../src/lib/edn/cardio-schedule-slots';
import { legacySportTypeOf } from '../../../src/lib/sports/legacy-map';
import { HC_EXERCISE_TYPES } from '../../../src/lib/sports/catalog';
import type { NativeWorkoutDetails } from '../../../src/native/health/definitions';
import { check, summary } from './_harness';

const HC = HC_EXERCISE_TYPES;
const ISO = (min: number, sec = 0) => new Date(Date.UTC(2026, 11, 1, 7, min, sec)).toISOString();
const base = (p: Partial<NativeWorkoutDetails>): NativeWorkoutDetails => ({ externalId: 'x', provider: 'health_connect', sportType: 'other', startedAt: ISO(0), endedAt: ISO(60), durationSeconds: 3600, hasRoute: false, hasHeartRateSamples: false, route: [], heartRateSamples: [], ...p });

// ─── S02 ponta a ponta ───
{
  const laps = Array.from({ length: 60 }, (_, i) => ({ startedAt: ISO(0, i * 48), endedAt: ISO(0, i * 48 + 48), lengthMeters: 25 }));
  const hr = Array.from({ length: 518 }, (_, i) => ({ timestamp: ISO(0, i * 5), bpm: 150 }));
  const b = buildActivity(base({ sourceSportType: 'EXERCISE_TYPE_74', exerciseType: HC.SWIMMING_POOL, endedAt: ISO(48), durationSeconds: 2880, distanceMeters: 1500, caloriesActive: 420, hasHeartRateSamples: true, laps, heartRateSamples: hr }), { maxHrRef: 190 });
  const sm = b.multisport.specific_metrics as Record<string, unknown>;
  check('MS-60', 'S02 natação importada (ponta a ponta)', 'linha gravada tem swim.pool exact, rótulo do catálogo, ritmo 192 s/100 m, swolf nulo e 0 km de corrida',
    b.multisport.modality_id === 'swim.pool' && b.row.type === 'Natação em piscina' && sm.pace100mSec === 192 && sm.swolf === null && b.multisport.load.runningKm === 0 && b.multisport.load.method === 'trimp_edwards',
    `${b.multisport.modality_id} · ${b.row.type} · pace ${sm.pace100mSec} · método ${b.multisport.load.method}`);
  check('MS-61', 'S02 natação importada', 'energia rotulada (measured_active) e calories_burned legado = ativas; nunca soma ativa + total',
    b.multisport.energy_kind === 'measured_active' && b.row.calories_burned === 420 && b.multisport.calories_total_kcal === null, `energy_kind ${b.multisport.energy_kind}`);
}

// ─── S03 ponta a ponta ───
{
  const ma = base({ sourceSportType: 'EXERCISE_TYPE_44', exerciseType: HC.MARTIAL_ARTS, endedAt: ISO(62), durationSeconds: 3720, avgHeartRate: 148, dataOrigin: 'com.huami.watch' });
  const a = buildActivity(ma);
  const t = buildActivity({ ...ma, title: 'Jiu Jitsu' });
  const p = buildActivity(ma, { preference: 'combat.bjj' });
  check('MS-62', 'S03 BJJ genérico (ponta a ponta)', 'MARTIAL_ARTS sem título grava combat.other a confirmar; com título grava BJJ como guess; preferência pré-seleciona sem confirmar (invariante 3)',
    a.multisport.modality_id === 'combat.other' && a.multisport.modality_confirmed === false && t.multisport.modality_id === 'combat.bjj' && t.normalized.confidence === 'guess' && p.multisport.modality_id === 'combat.bjj' && p.multisport.modality_confirmed === false && p.multisport.data_quality.flags.includes('modality_unconfirmed'),
    `${a.multisport.modality_id} / ${t.multisport.modality_id} (${t.normalized.confidence}) / pref ${p.multisport.modality_id} confirmado=${p.multisport.modality_confirmed}`);
  check('MS-63', 'S03 BJJ genérico', 'proveniência preserva tipo original, título e app de origem',
    t.multisport.provenance.sourceTypeRaw === 'EXERCISE_TYPE_44' && t.multisport.provenance.sourceTitle === 'Jiu Jitsu' && t.multisport.provenance.dataOrigin === 'com.huami.watch' && t.multisport.provenance.normalization.preferenceKey === 'health_connect|EXERCISE_TYPE_44|jiu jitsu',
    JSON.stringify(t.multisport.provenance.normalization));
}

// ─── S09 ponta a ponta ───
{
  const d = base({ sourceSportType: 'EXERCISE_TYPE_0', exerciseType: 0, endedAt: ISO(40), durationSeconds: 2400 });
  const b = buildActivity(d);
  check('MS-64', 'S09 dados insuficientes (ponta a ponta)', 'other.unknown, carga unknown/low, specific_metrics nulo, kcal não estimada, flags duration_only/no_profile; ainda assim importada para o histórico',
    b.multisport.modality_id === 'other.unknown' && b.multisport.load.method === 'unknown' && b.multisport.specific_metrics === null && b.row.calories_burned === null && b.multisport.energy_kind === null && b.multisport.data_quality.flags.includes('duration_only') && b.multisport.data_quality.flags.includes('no_profile') && classifyNativeWorkout(d, []).destination === 'import_cardio',
    `flags ${b.multisport.data_quality.flags.join(',')} · método ${b.multisport.load.method}`);
}

// ─── F7 ───
{
  const st = base({ sourceSportType: 'EXERCISE_TYPE_70', exerciseType: HC.STRENGTH_TRAINING, caloriesActive: 300, hasHeartRateSamples: true, heartRateSamples: [{ timestamp: ISO(1), bpm: 120 }] });
  const alone = classifyNativeWorkout(st, []);
  const matched = classifyNativeWorkout(st, [{ id: 'S', startedAt: ISO(2), endedAt: ISO(50) }]);
  const b = buildActivity(st);
  check('MS-65', 'F7 força externa', 'força sem sessão do Coach vira atividade strength.* (não é descartada); com sessão enriquece; nunca gera séries (sem campo de séries na linha)',
    alone.destination === 'import_cardio' && matched.destination === 'enrich_strength' && b.multisport.modality_id === 'strength.general' && !('session_sets' in b.row) && !('weekly_sets' in b.multisport),
    `${alone.destination} / ${matched.destination} · ${b.multisport.modality_id}`);
}

// ─── F15 ───
{
  const hi = buildActivity(base({ sourceSportType: 'EXERCISE_TYPE_56', exerciseType: HC.RUNNING, endedAt: ISO(30), durationSeconds: 1800, distanceMeters: 6000, avgHeartRate: 172 }), { maxHrRef: 190 });
  const none = buildActivity(base({ sourceSportType: 'EXERCISE_TYPE_56', exerciseType: HC.RUNNING, endedAt: ISO(30), durationSeconds: 1800, distanceMeters: 6000 }));
  check('MS-66', 'F15 intensidade', 'intensidade vem da FC quando há FC (91 % → alta); sem FC fica rotulada como estimada (flag), nunca "moderada" silenciosa',
    hi.row.intensity === 'alta' && !hi.multisport.data_quality.flags.includes('intensity_estimated') && none.multisport.data_quality.flags.includes('intensity_estimated'),
    `com FC: ${hi.row.intensity} · sem FC: ${none.row.intensity} + ${none.multisport.data_quality.flags.join(',')}`);
}

// ─── Regra 3 · um vocabulário ───
check('MS-67', 'regra 3 um vocabulário', 'sport-types, nutrition-input, sport-intelligence-profiles e cardio-schedule-slots derivam do catálogo (modo S4 "Jujutsu" e rótulo novo "Natação em piscina" reconhecidos em todos)',
  normalizeSportType('Jujutsu') === 'jiujitsu' && normalizeModality('Natação em piscina') === 'swimming' && getSportProfile('swim.pool').sport === 'swimming' && cardioKindFromType('Natação em piscina') === 'swimming' && legacySportTypeOf('cardio.mtb') === 'mtb',
  'cinco derivações coerentes');

// ─── Back-fill ───
{
  const plan = planBackfill(syntheticRows());
  check('MS-68', 'back-fill', 'distribuição real de produção (100 linhas): 0 other.unknown entre os 98 reconhecíveis; só os 2 "Outro" ficam a classificar (aceitação Fase 1)',
    plan.total === 100 && plan.unknown === 2 && plan.byModality['cardio.running'] === 49 && plan.byModality['cardio.cycling'] === 33,
    JSON.stringify(plan.byModality));
}

// ─── Regra 1 · migração pendente ───
check('MS-69', 'regra 1 migração', 'sem a migração aplicada o insert não carrega colunas novas (vão em update separado com try/catch)',
  !('modality_id' in mergeForInsert({ type: 'Corrida' }, { modality_id: 'cardio.running' }, false)) && 'modality_id' in mergeForInsert({ type: 'Corrida' }, { modality_id: 'cardio.running' }, true),
  'mergeForInsert respeita a sondagem do schema');

summary('IMPORTAÇÃO (Fase 1)');
