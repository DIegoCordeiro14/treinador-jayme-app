// Auditoria cardio — MULTIESPORTE (Fase 2: CA-20..CA-26). Os 47 checks anteriores permanecem; estes cobrem
// o que a frente de cardio nunca testou: natação, luta, funcional e futebol entrando em fadiga, concorrência,
// recuperação e segurança pelos motores reais (docs/multisport-intelligence/10, 12, 13).
// Rodar: npx tsx scripts/methodology-audit/cardio/05-multisport.ts
import { computeFatigueState } from '../../../src/lib/edn/fatigue-state-engine';
import { analyzeConcurrent } from '../../../src/lib/edn/concurrent-training-engine';
import { computeRecoveryState } from '../../../src/lib/edn/recovery-engine';
import { planActivitySafety } from '../../../src/lib/edn/cardio-safety-planner';
import { weeklyLoadFromRows } from '../../../src/lib/sports/activity-load';
import { check, summary, NOW } from './_harness';

const h = (x: number) => NOW - x * 3600000;

// CA-20 · natação intensa não vira fadiga de perna
{
  const s = computeFatigueState([{ dateMs: h(8), modalityId: 'swim.pool', label: 'Natação', durationMin: 50, avgHrPctMax: 0.85, maxHrRef: 190 }], NOW);
  check('CA-20', 'natação FC 85 % antes de costas/ombros', 'fadiga superior > inferior; pernas não reduzem; superiores reduzem (10 §3)',
    s.upperBodyFatigue > s.lowerBodyFatigue && !s.reduceLegVolume && s.reduceUpperVolume, `upper ${s.upperBodyFatigue} · lower ${s.lowerBodyFatigue}`);
}
// CA-21 · boxe sem FC/RPE não reduz treino sozinho (BLOCO 15)
{
  const s = computeFatigueState([{ dateMs: h(10), modalityId: 'combat.boxing', label: 'Boxe', durationMin: 60 }], NOW);
  check('CA-21', 'boxe 60 min sem FC nem RPE', 'nenhuma redução automática; nota pede RPE; confiança baixa',
    !s.reduceUpperVolume && !s.reduceLegVolume && s.confidence === 'low' && /sem intensidade/.test(s.note), s.note);
}
// CA-22 · Jiu-Jitsu rola → pegada
{
  const s = computeFatigueState([{ dateMs: h(14), modalityId: 'combat.bjj', label: 'Jiu-Jitsu', durationMin: 62, rpe: 8, sessionType: 'rolling' }], NOW);
  check('CA-22', 'Jiu-Jitsu rola ontem', 'grip ≥ 55 → reduceGripWork; contribuinte cita a fonte (10 §5)',
    s.gripFatigue >= 55 && s.reduceGripWork && s.topContributors.some((c) => c.label === 'Jiu-Jitsu' && c.region === 'grip'), `grip ${s.gripFatigue}`);
}
// CA-23 · futebol na véspera de perna: conflito pelo nome real + proposta
{
  const r = analyzeConcurrent({ priority: 'hypertrophy_first', sessions: [
    { weekday: 2, kind: 'strength_legs' }, { weekday: 3, kind: 'run_easy', modalityId: 'team.soccer', label: 'Futebol', demand: { lower: 80, upper: 15, grip: 0, systemic: 65, known: true } },
  ] });
  check('CA-23', 'futebol (pernas 80) a <24 h de perna pesada', 'conflito detectado com o nome da modalidade, não "corrida leve" (F12)',
    r.conflicts.length === 1 && /Futebol/.test(r.conflicts[0].reason) && r.interferenceRisk !== 'low', r.conflicts[0]?.reason ?? 'sem conflito');
}
// CA-24 · lutador sem km: recuperação reflete a carga interna
{
  const rows = Array.from({ length: 6 }, (_, i) => ({ id: `b${i}`, performed_at: new Date(h(24 * (1 + i * 2))).toISOString(), type: 'Jiu-Jitsu', duration_min: 60, perceived_effort: 8 }));
  const old = Array.from({ length: 2 }, (_, i) => ({ id: `o${i}`, performed_at: new Date(h(24 * (14 + i * 7))).toISOString(), type: 'Jiu-Jitsu', duration_min: 60, perceived_effort: 6 }));
  const w = weeklyLoadFromRows([...rows, ...old], {}, new Date(NOW).toISOString());
  const base = { sleepHours: '7_8h', sleepQuality: 'good', stressLevel: 'low', workType: 'sedentary', daysSinceLastWorkout: 2, avgRir: 2, sessionsLast7: 3, plannedPerWeek: 4 };
  const rec = computeRecoveryState({ ...base, cardioAcwr: w.acwr.legacyKm, acwrInternal: w.acwr.internal });
  const calm = computeRecoveryState(base);
  check('CA-24', 'duas semanas de BJJ 3×/sem sem corrida', 'acwrInternal não nulo, ACWR em km nulo e a recuperação reflete a carga (13 §3)',
    w.acwr.legacyKm == null && w.acwr.internal != null && w.acwr.internal > 1.3 && rec.score < calm.score, `ACWR interno ${w.acwr.internal} · km ${w.acwr.legacyKm} · score ${rec.score} vs ${calm.score}`);
}
// CA-25 · boxe não vira km, mas conta como estímulo cardiovascular
{
  const rows = [{ id: 'x', performed_at: new Date(h(20)).toISOString(), type: 'Boxe', duration_min: 60, perceived_effort: 8 }];
  const w = weeklyLoadFromRows(rows, {}, new Date(NOW).toISOString());
  check('CA-25', 'boxe 60 min RPE 8 na semana', 'Σ km = 0 e cardiovascular > 0 (12 §2.1, invariante 5)',
    w.acwr.legacyKm == null && w.byDim.cardiovascular > 0 && w.internalAu > 0, `cardio ${w.byDim.cardiovascular} · au ${Math.round(w.internalAu)}`);
}
// CA-26 · segurança por dimensão × condição confirmada
{
  const r = planActivitySafety([{ bodyRegion: 'joelho', status: 'rehab', active: true, userConfirmed: true }], ['team.soccer', 'cardio.jump_rope', 'functional.general', 'swim.pool', 'combat.bjj']);
  const lvl = (m: string) => r.find((x) => x.modalityId === m)!.level;
  check('CA-26', 'joelho em reabilitação confirmado', 'futebol/corda restritos, funcional em cautela, natação compatível; BJJ não é bloqueado pelo joelho (12 §2.6, S10)',
    lvl('team.soccer') === 'restricted' && lvl('cardio.jump_rope') !== 'compatible' && lvl('functional.general') === 'caution' && lvl('swim.pool') === 'compatible',
    r.map((x) => `${x.modalityId}=${x.level}`).join(' · '));
}

summary('MULTIESPORTE (CA-20..26)');
