// Auditoria MULTISPORT — NORMALIZAÇÃO (cenários 02, 03, 09 do 19; invariantes 3 e 4). Motores reais, sem banco.
// Rodar: npx tsx scripts/methodology-audit/multisport/01-normalizacao.ts
import { HC_EXERCISE_TYPES, MODALITIES, XIAOMI_S4_MODES, candidatesInFamily, getModality, matchKeyword } from '../../../src/lib/sports/catalog';
import { fromHealthConnect, fromHealthKit, fromLegacyType, fromProviderString } from '../../../src/lib/sports/normalize';
import { assessDataQuality, deriveSwim, deriveCombatRounds, hrCoveragePct } from '../../../src/lib/sports/derive-metrics';
import { check, summary } from './_harness';

const HC = HC_EXERCISE_TYPES;

// ─── MS-01 · Um vocabulário ───
check('MS-01', 'catálogo', 'todo id do catálogo é único e tem família conhecida',
  new Set(MODALITIES.map((m) => m.id)).size === MODALITIES.length && MODALITIES.every((m) => m.category),
  `${MODALITIES.length} modalidades`);
check('MS-02', 'catálogo', '100 % das constantes EXERCISE_TYPE_* do Health Connect têm destino (aceitação Fase 0)',
  Object.keys(HC).every((n) => getModality(fromHealthConnect(HC[n]).modalityId)),
  `${Object.keys(HC).length} tipos; nenhum sem destino`);
check('MS-03', 'catálogo', 'os 159 modos do Xiaomi Watch S4 apontam para modalidade existente; 17 do núcleo',
  Object.values(XIAOMI_S4_MODES).every((m) => getModality(m.modalityId)) && Object.values(XIAOMI_S4_MODES).filter((m) => m.core).length === 17,
  `${Object.keys(XIAOMI_S4_MODES).length} modos`);

// ─── Cenário 02 · Natação importada ───
{
  const n = fromHealthConnect(HC.SWIMMING_POOL);
  check('MS-04', 'S02 natação importada', 'SWIMMING_POOL → swim.pool com confiança exact, sem confirmação',
    n.modalityId === 'swim.pool' && n.confidence === 'exact' && !n.needsConfirmation, JSON.stringify(n));
  const laps = Array.from({ length: 60 }, (_, i) => ({ startedAt: new Date(Date.UTC(2026, 11, 1, 7, 0, i * 48)).toISOString(), endedAt: new Date(Date.UTC(2026, 11, 1, 7, 0, i * 48 + 48)).toISOString(), lengthMeters: 25 }));
  const s = deriveSwim({ durationSec: 48 * 60, distanceM: 1500, laps });
  check('MS-05', 'S02 natação importada', 'ritmo/100 m e piscinas derivados dos dados; SWOLF nulo sem braçadas (invariante 4)',
    s.pace100mSec === 192 && s.laps === 60 && s.swolf === null && !Object.values(s).includes(undefined),
    `pace ${s.pace100mSec} s/100 m · ${s.laps} piscinas · swolf ${s.swolf}`);
  const samples = Array.from({ length: 48 * 12 * 0.9 }, (_, i) => ({ timestamp: new Date(Date.UTC(2026, 11, 1, 7, 0, i * 5)).toISOString(), bpm: 150 }));
  const cov = hrCoveragePct(samples, new Date(Date.UTC(2026, 11, 1, 7)).toISOString(), new Date(Date.UTC(2026, 11, 1, 7, 48)).toISOString());
  check('MS-06', 'S02 natação importada', 'cobertura de FC é medida por minuto coberto, não assumida',
    cov !== null && cov >= 85 && cov <= 92, `cobertura ${cov} %`);
}

// ─── Cenário 03 · Jiu-Jitsu genérico ───
{
  const a = fromHealthConnect(HC.MARTIAL_ARTS, null);
  check('MS-07', 'S03 BJJ genérico', 'MARTIAL_ARTS sem título NUNCA vira combat.bjj (invariante 3): fica combat.other + candidatas',
    a.modalityId === 'combat.other' && a.confidence === 'category' && a.needsConfirmation && a.candidates.includes('combat.bjj'),
    `${a.modalityId} (${a.confidence}); candidatas ${a.candidates.length}`);
  const b = fromHealthConnect(HC.MARTIAL_ARTS, 'Jiu Jitsu');
  check('MS-08', 'S03 BJJ genérico', 'título "Jiu Jitsu" vira candidata preferida (guess), ainda a confirmar',
    b.modalityId === 'combat.bjj' && b.confidence === 'guess' && b.needsConfirmation, JSON.stringify({ m: b.modalityId, c: b.confidence, n: b.needsConfirmation }));
  const c = fromHealthConnect(HC.MARTIAL_ARTS, null, { preference: 'combat.bjj' });
  check('MS-09', 'S03 BJJ genérico', 'preferência lembrada (zepp, MARTIAL_ARTS) pré-seleciona bjj mas não confirma',
    c.preferred === 'combat.bjj' && c.needsConfirmation && c.modalityId === 'combat.other', JSON.stringify({ pref: c.preferred, n: c.needsConfirmation }));
  const r = deriveCombatRounds(null, 'rolling');
  check('MS-10', 'S03 BJJ genérico', 'sem segmentos não se inventam rounds',
    !('rounds' in r) && r.sessionType === 'rolling', JSON.stringify(r));
}

// ─── Cenário 09 · Dados insuficientes ───
{
  const n = fromHealthConnect(HC.OTHER_WORKOUT, null);
  const q = assessDataQuality({ modalityId: n.modalityId, durationMin: 40, hasHr: false, hrCoveragePct: null, hasDistance: false, hasRpe: false, specificMetrics: null, needsConfirmation: n.needsConfirmation, energyKind: null });
  check('MS-11', 'S09 dados insuficientes', 'OTHER_WORKOUT 40 min sem nada → other.unknown, flags duration_only + modality_unconfirmed + no_profile',
    n.modalityId === 'other.unknown' && q.flags.includes('duration_only') && q.flags.includes('modality_unconfirmed') && q.flags.includes('no_profile'), q.flags.join(','));
  check('MS-12', 'S09 dados insuficientes', 'exerciseType desconhecido (999) → other.unknown, original preservado',
    fromHealthConnect(999).modalityId === 'other.unknown' && fromHealthConnect(999).sourceTypeRaw === 'EXERCISE_TYPE_999', fromHealthConnect(999).reason);
}

// ─── Regex ancorado (07 §2.6) com títulos reais/plausíveis ───
{
  const cases: Array<[string, string]> = [['box jump e burpee', 'functional.general'], ['Boxe técnico', 'combat.boxing'], ['Corrida leve', 'cardio.running'], ['Beach tennis', 'racket.beach_tennis'], ['trail run 12k', 'cardio.trail'], ['MTB serra', 'cardio.mtb'], ['Natação piscina', 'swim.pool'], ['Jiu-jitsu no-gi', 'combat.bjj']];
  const bad = cases.filter(([t, id]) => matchKeyword(t) !== id);
  check('MS-13', 'normalização textual', 'regex ordenado e ancorado classifica títulos reais sem falso positivo',
    bad.length === 0, bad.length ? bad.map(([t, id]) => `${t} → ${matchKeyword(t)} (esperado ${id})`).join('; ') : `${cases.length} títulos OK`);
}

// ─── Back-fill dos 100 registros ───
{
  const prod: Array<[string, string]> = [['Corrida', 'cardio.running'], ['Bicicleta', 'cardio.cycling'], ['Caminhada', 'cardio.walking'], ['Eliptico', 'cardio.elliptical'], ['Esteira', 'cardio.treadmill'], ['Natação', 'swim.pool'], ['Outro', 'other.unknown']];
  check('MS-14', 'back-fill', 'os 7 rótulos reais de produção têm destino; "Outro" vai para a fila de classificação',
    prod.every(([t, id]) => fromLegacyType(t).modalityId === id) && fromLegacyType('Outro').needsConfirmation, prod.map(([t]) => `${t}→${fromLegacyType(t).modalityId}`).join(', '));
  check('MS-15', 'back-fill', 'HK e Strava passam pelo mesmo vocabulário',
    fromHealthKit('HKWorkoutActivityTypeKickboxing').modalityId === 'combat.kickboxing' && fromProviderString('TrailRun', 'strava').modalityId === 'cardio.trail' && fromProviderString('Workout', 'strava').modalityId === 'other.unknown',
    'kickboxing, TrailRun, Workout');
  check('MS-16', 'back-fill', 'candidatas de família nunca incluem genéricos (*.other/*.general)',
    (['combat', 'functional', 'cardio', 'team'] as const).every((f) => candidatesInFamily(f).every((id) => !/\.(other|general|unknown|custom)$/.test(id))), 'ok');
}

summary('MULTISPORT · 01-normalização');
