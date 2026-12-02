// Cenário 5 — conflito entre fontes de peso (perfil, bioimpedância antiga, pesagem manual, balança conectada).
// Pergunta: todos os consumidores enxergam o MESMO peso?
// Rodar: npx tsx scripts/methodology-audit/integration/05-conflito-peso.ts
import { resolveMeasurement } from '../../../src/lib/athlete-data/measurement-resolver';
import { resolveMetric } from '../../../src/lib/athlete-data/data-resolution-engine';
import { canonicalWeight } from '../../../src/lib/athlete-data/canonical-weight';
import { getCanonicalBodyState } from '../../../src/lib/edn/canonical-body-state';
import { proposeTarget } from '../../../src/lib/edn/nutrition-target-stability';
import { record, summary } from './_lib';

const S = '05-conflito-peso';
const nowMs = Date.parse('2026-12-01T12:00:00Z');
const iso = (daysAgo: number) => new Date(nowMs - daysAgo * 86400000).toISOString();

// Fontes: perfil 90 kg (sem data), bioimpedância 85 kg há 60 dias, pesagem manual 82 kg há 20 dias, balança (health_connect) 81,4 kg ontem.
const profile = { metric: 'weight', value: 90, source: 'profile', measuredAt: null };
const bio = { metric: 'weight', value: 85, source: 'bioimpedance', measuredAt: iso(60) };
const manual = { metric: 'weight', value: 82, source: 'evolution', measuredAt: iso(20) };
const scale = { metric: 'weight', value: 81.4, source: 'health_connect', measuredAt: iso(1) };
const all = [bio, manual, scale] as any[];

// Os três motores de resolução, sobre o mesmo conjunto de fatos:
const mr = resolveMeasurement('weight', [...all, profile], nowMs)?.value;
const dr = resolveMetric('weight', [...all, profile] as any, nowMs)?.value;
const cb = getCanonicalBodyState({ facts: [...all, profile].map((m) => ({ metric: 'weight', value: m.value, source: m.source === 'evolution' ? 'weight_log' : m.source, measuredAtISO: m.measuredAt })), weightSeries: [], profile: { heightCm: 180, age: 35, gender: 'male' }, nowMs }).currentWeightKg?.value; // /api/body-state

// IN-05a: os quatro consumidores que escolhiam o seu próprio peso agora chamam
// a MESMA função (canonical-weight.ts) com as suas próprias coletas:
//   autopilot/route.ts, athlete-360/route.ts, generate-workout/route.ts e
//   athlete-context.ts (Coach IA). Aqui a função é chamada como cada um chama.
const consumidor = () => canonicalWeight(all, 90, nowMs).kg;
const view = {
  measurementResolver_nutricao360: mr, dataResolution_snapshot: dr, canonicalBodyState_bodyState: cb,
  athleteContext_CoachIA: consumidor(), athlete360_AthleteState_e_snapshotDiario: consumidor(),
  generateWorkout: consumidor(), autopilot_confianca: consumidor(),
};
console.log(view);
const distinct = new Set(Object.values(view));
record({ id: 'IN-05a', scenario: S, check: 'Quantos pesos diferentes o mesmo atleta tem ao mesmo tempo?',
  observed: { distintos: [...distinct], porConsumidor: view }, expected: '1 peso canônico com fonte e data, usado por todos', coordinated: distinct.size === 1 });

// Perfil como única fonte: idade desconhecida não é marcada como velha.
const onlyProfile = resolveMetric('weight', [profile] as any, nowMs);
record({ id: 'PR-05b', scenario: S, check: 'Peso só do perfil (sem data) — marcado como desatualizado/estimado?',
  observed: { ageDays: onlyProfile?.ageDays, isStale: onlyProfile?.isStale, confidence: onlyProfile?.confidence }, expected: "isStale=true ou 'idade desconhecida' explícita", coordinated: onlyProfile?.isStale === true });

// Conflito recente entre balança e manual no mesmo dia.
const sameDayFacts = [
  { metric: 'weight', value: 81.4, source: 'health_connect', measuredAt: iso(0.1) },
  { metric: 'weight', value: 84.0, source: 'manual', measuredAt: iso(0.2) },
] as any[];
const conf = canonicalWeight(sameDayFacts, null, nowMs);
// E o efeito disso onde importa: a meta de calorias não se move com peso em disputa.
const prop = proposeTarget({
  standingKcal: 2200, standingSinceMs: nowMs - 40 * 86400000, computedKcal: 2500,
  action: 'recalculate_targets', adjustmentAllowed: true, predictedTdee: 2600,
  floorKcal: 1500, weightUnconfirmed: conf.needsConfirmation, nowMs,
});
record({ id: 'PR-05c', scenario: S, check: 'Conflito no mesmo dia (81,4 balança × 84,0 manual) — o que acontece?',
  observed: { escolhido: conf.kg, fonte: conf.source, conflito: conf.conflict?.severity, pedeConfirmacao: conf.needsConfirmation, metaMudou: prop.propose, travadaPor: prop.blockedBy },
  expected: 'conflito exibido e confirmado pelo usuário antes de alimentar metas',
  coordinated: conf.needsConfirmation && conf.note != null && !prop.propose && prop.blockedBy === 'weight_unconfirmed' });

summary(S);
