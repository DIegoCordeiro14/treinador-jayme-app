// Auditoria MULTISPORT — INTEGRAÇÃO (Fase 2: cenários 04 e 10 do 19; invariantes 2, 5, 6, 7, 8). Motores reais, sem banco.
// npx tsx scripts/methodology-audit/multisport/05-integracao.ts
import { computeFatigueState } from '../../../src/lib/edn/fatigue-state-engine';
import { prescribeLoads } from '../../../src/lib/edn/load-intelligence';
import { planMuscleVolume } from '../../../src/lib/edn/muscle-volume-intelligence';
import { planActivitySafety } from '../../../src/lib/edn/cardio-safety-planner';
import { pickWeeklyEnergySources } from '../../../src/lib/edn/nutrition-input';
import { weeklyLoadFromRows } from '../../../src/lib/sports/activity-load';
import { regionFatigueFor, type FatigueSignal } from '../../../src/lib/sports/fatigue-signal';
import { check, summary } from './_harness';

const NOW = Date.UTC(2026, 11, 2, 12);
const h = (x: number) => NOW - x * 3600000;

// ─── Cenário 04 · Boxe e musculação ───
{
  const boxe = computeFatigueState([{ dateMs: h(10), modalityId: 'combat.boxing', label: 'Boxe', durationMin: 60, rpe: 9, sessionType: 'sparring' }], NOW);
  const sig: FatigueSignal = { asOfDate: '2026-12-02', lower: boxe.lowerBodyFatigue, upper: boxe.upperBodyFatigue, central: boxe.centralFatigue, core: boxe.coreFatigue, grip: boxe.gripFatigue, dominantRegion: boxe.dominantRegion, topContributors: boxe.topContributors, confidence: boxe.confidence, engineVersion: 'sp-1/msl-1' };
  const rf = regionFatigueFor(sig, 'shoulders', 'Desenvolvimento com halteres');
  const hist = [{ weightKg: 30, reps: 10, rir: 2, dateMs: h(100) }];
  const base = prescribeLoads({ history: hist, repsMin: 8, repsMax: 12, isCompound: true, workingSetsCount: 3, recoveryCategory: 'good', experience: 'intermediate' })!;
  const adj = prescribeLoads({ history: hist, repsMin: 8, repsMax: 12, isCompound: true, workingSetsCount: 3, recoveryCategory: 'good', experience: 'intermediate', regionFatigue: rf.value, regionFatigueSource: rf.source })!;
  check('MS-70', 'S04 boxe RPE 9 → superiores 10 h depois', 'fatigueByRegion.upper ≥ 55 → RIR +1 em desenvolvimento; carga e séries mantidas; nunca increase_load',
    boxe.upperBodyFatigue >= 55 && adj.topSet.targetRir === (base.topSet.targetRir ?? 0) + 1 && adj.topSet.weightKg === base.topSet.weightKg && adj.sets.length === base.sets.length && !/Sobe a carga/.test(adj.topSet.reason ?? ''),
    `upper ${boxe.upperBodyFatigue} · RIR ${base.topSet.targetRir} → ${adj.topSet.targetRir}`);
  const semInt = computeFatigueState([{ dateMs: h(10), modalityId: 'combat.boxing', label: 'Boxe', durationMin: 60 }], NOW);
  check('MS-71', 'S04 variante sem FC/RPE', 'nenhuma redução automática; nota "sem intensidade"; confiança baixa (BLOCO 15)',
    !semInt.reduceUpperVolume && semInt.confidence === 'low' && /sem intensidade/.test(semInt.note), semInt.note);
}

// ─── Cenário 10 · Restrição física (joelho rehab) ───
{
  const r = planActivitySafety([{ bodyRegion: 'knee', status: 'rehab', active: true, userConfirmed: true }], ['team.soccer', 'functional.general', 'swim.pool']);
  const lvl = (m: string) => r.find((x) => x.modalityId === m)!.level;
  check('MS-72', 'S10 joelho rehab confirmado', 'futebol restricted, funcional caution (impacto), natação compatible; motor classifica e explica, não diagnostica',
    lvl('team.soccer') === 'restricted' && lvl('functional.general') === 'caution' && lvl('swim.pool') === 'compatible' && r.every((x) => !/diagn/i.test(x.reason)),
    r.map((x) => `${x.modalityId}=${x.level}`).join(' · '));
  const unconfirmed = planActivitySafety([{ bodyRegion: 'knee', status: 'rehab', active: true, userConfirmed: false }], ['team.soccer']);
  check('MS-73', 'S10 condição NÃO confirmada', 'não restringe nada (SF-04)', unconfirmed[0].level === 'compatible', unconfirmed[0].reason);
}

// ─── Invariante 2 · planejada nunca realizada ───
{
  const rows = [{ id: 'a', performed_at: new Date(h(20)).toISOString(), type: 'Boxe', duration_min: 60, perceived_effort: 8 }, { id: 'p', performed_at: new Date(h(-20)).toISOString(), type: 'Boxe', duration_min: 60 }];
  const w = weeklyLoadFromRows(rows, { p: { status: 'planned' } }, new Date(NOW).toISOString());
  check('MS-74', 'invariante 2', 'weeklyLoad ignora status planned', w.counted === 1 && w.ignoredPlanned === 1, `contadas ${w.counted} · ignoradas ${w.ignoredPlanned}`);
}
// ─── Invariante 5 · cardio não vira km ───
{
  const rows = [{ id: 'a', performed_at: new Date(h(20)).toISOString(), type: 'Boxe', duration_min: 60, perceived_effort: 8 }, { id: 'b', performed_at: new Date(h(40)).toISOString(), type: 'Natação em piscina', duration_min: 45, distance_km: 1.5 }, { id: 'c', performed_at: new Date(h(60)).toISOString(), type: 'Funcional', duration_min: 50, perceived_effort: 7 }];
  const w = weeklyLoadFromRows(rows, {}, new Date(NOW).toISOString());
  check('MS-75', 'invariante 5', 'boxe/natação/funcional → km = 0, cardiovascular > 0', w.acwr.legacyKm == null && w.byDim.cardiovascular > 0, `km ${w.acwr.legacyKm} · cardio ${w.byDim.cardiovascular}`);
}
// ─── Invariante 6 · externa não vira séries ───
{
  const m = [{ muscle_group: 'back', weekly_sets: 14 }];
  const p = planMuscleVolume({ muscles: m as any, experience: 'intermediate', externalDemand: { back: 1 } });
  check('MS-76', 'invariante 6', 'externalDemand só modera o alvo (≤ 20 %) e current_weekly_sets não muda', p[0].current_weekly_sets === 14 && p[0].target_weekly_sets >= Math.floor(planMuscleVolume({ muscles: m as any, experience: 'intermediate' })[0].target_weekly_sets * 0.8), `alvo ${p[0].target_weekly_sets} · atuais ${p[0].current_weekly_sets}`);
}
// ─── Invariante 7 · gasto não duplicado ───
{
  const d = pickWeeklyEnergySources([{ performed_at: '2026-12-01T07:00:00Z', calories_burned: 500, duration_min: 60 }], [{ day: '2026-12-01', kcal: 2600 }], 1800);
  check('MS-77', 'invariante 7', 'dia com total do relógio: fonte wearable_total e kcal = total − basal (não soma a sessão)', d.days[0].source === 'wearable_total' && d.days[0].kcal === 800, JSON.stringify(d.days[0]));
}
// ─── Invariante 8 · restrição respeitada em todas as famílias ───
{
  const r = planActivitySafety([{ bodyRegion: 'wrist', status: 'rehab', active: true, userConfirmed: true }], ['combat.bjj', 'other.climbing', 'cardio.running', 'swim.pool']);
  const lvl = (m: string) => r.find((x) => x.modalityId === m)!.level;
  check('MS-78', 'invariante 8', 'punho em reabilitação: BJJ e escalada (grip alto) restritos/cautela; corrida compatível',
    lvl('combat.bjj') !== 'compatible' && lvl('other.climbing') !== 'compatible' && lvl('cardio.running') === 'compatible', r.map((x) => `${x.modalityId}=${x.level}`).join(' · '));
}

summary('INTEGRAÇÃO (Fase 2)');
