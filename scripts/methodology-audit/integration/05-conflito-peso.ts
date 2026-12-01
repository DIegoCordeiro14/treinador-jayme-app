// Cenário 5 — conflito entre fontes de peso (perfil, bioimpedância antiga, pesagem manual, balança conectada).
// Pergunta: todos os consumidores enxergam o MESMO peso?
// Rodar: npx tsx scripts/methodology-audit/integration/05-conflito-peso.ts
import { resolveMeasurement } from '../../../src/lib/athlete-data/measurement-resolver';
import { resolveMetric } from '../../../src/lib/athlete-data/data-resolution-engine';
import { getCanonicalBodyState } from '../../../src/lib/edn/canonical-body-state';
import { record, summary } from './_lib';

const S = '05-conflito-peso';
const nowMs = Date.parse('2026-12-01T12:00:00Z');
const iso = (daysAgo: number) => new Date(nowMs - daysAgo * 86400000).toISOString();

// Fontes: perfil 90 kg (sem data), bioimpedância 85 kg há 60 dias, pesagem manual 82 kg há 20 dias, balança (health_connect) 81,4 kg ontem.
const profile = { metric: 'weight', value: 90, source: 'profile', measuredAt: null };
const bio = { metric: 'weight', value: 85, source: 'bioimpedance', measuredAt: iso(60) };
const manual = { metric: 'weight', value: 82, source: 'evolution', measuredAt: iso(20) };
const scale = { metric: 'weight', value: 81.4, source: 'health_connect', measuredAt: iso(1) };
const all = [profile, bio, manual, scale] as any[];

const mr = resolveMeasurement('weight', all, nowMs)?.value;          // athlete-360 → metas de nutrição
const dr = resolveMetric('weight', all, nowMs)?.value;               // CurrentAthleteSnapshot (exibição)
const cb = getCanonicalBodyState({ facts: all.map((m) => ({ metric: 'weight', value: m.value, source: m.source === 'evolution' ? 'weight_log' : m.source, measuredAtISO: m.measuredAt })), weightSeries: [], profile: { heightCm: 180, age: 35, gender: 'male' }, nowMs }).currentWeightKg?.value; // /api/body-state
// Réplicas literais das regras inline (não exportadas):
const athleteContext = (() => { const logs14 = [manual, scale].filter((m) => (nowMs - Date.parse(m.measuredAt!)) / 86400000 <= 14 && m.source === 'evolution'); return logs14.at(-1)?.value ?? bio.value; })(); // athlete-context.ts:~350 (body_weight_logs 14d → bio)
const athlete360State = bio.value ?? profile.value;      // athlete-360/route.ts:139 (bio ?? profile) → EDN360/AthleteState/snapshot diário
const generateWorkout = bio.value ?? profile.value;      // generate-workout/route.ts:148 (bio > perfil)
const autopilotConfidence = bio.value;                   // autopilot/route.ts:274 (bio ?? profile)

const view = { measurementResolver_nutricao360: mr, dataResolution_snapshot: dr, canonicalBodyState_bodyState: cb,
  athleteContext_CoachIA: athleteContext, athlete360_AthleteState_e_snapshotDiario: athlete360State, generateWorkout: generateWorkout, autopilot_confianca: autopilotConfidence };
console.log(view);
const distinct = new Set(Object.values(view));
record({ id: 'IN-05a', scenario: S, check: 'Quantos pesos diferentes o mesmo atleta tem ao mesmo tempo?',
  observed: { distintos: [...distinct], porConsumidor: view }, expected: '1 peso canônico com fonte e data, usado por todos', coordinated: distinct.size === 1 });

// Perfil como única fonte: idade desconhecida não é marcada como velha.
const onlyProfile = resolveMetric('weight', [profile] as any, nowMs);
record({ id: 'PR-05b', scenario: S, check: 'Peso só do perfil (sem data) — marcado como desatualizado/estimado?',
  observed: { ageDays: onlyProfile?.ageDays, isStale: onlyProfile?.isStale, confidence: onlyProfile?.confidence }, expected: "isStale=true ou 'idade desconhecida' explícita", coordinated: onlyProfile?.isStale === true });

// Conflito recente entre balança e manual no mesmo dia: só sinaliza, decide pela fonte preferida.
const sameDay = resolveMetric('weight', [{ metric: 'weight', value: 81.4, source: 'health_connect', measuredAt: iso(0.1) }, { metric: 'weight', value: 84.0, source: 'manual', measuredAt: iso(0.2) }] as any, nowMs);
record({ id: 'PR-05c', scenario: S, check: 'Conflito no mesmo dia (81,4 balança × 84,0 manual) — o que acontece?',
  observed: { escolhido: sameDay?.value, fonte: sameDay?.source, conflito: sameDay?.conflict?.severity }, expected: 'conflito exibido e confirmado pelo usuário antes de alimentar metas', coordinated: false });

summary(S);
