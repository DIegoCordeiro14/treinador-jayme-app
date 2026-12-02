// Auditoria cardio — INTERFERÊNCIA força × endurance (motor, rota e calendário).
// Rodar: npx tsx scripts/methodology-audit/cardio/03-interferencia.ts
import { analyzeConcurrent, proposeConcurrentSchedule, type SessionSlot } from '../../../src/lib/edn/concurrent-training-engine';
import { buildConcurrentSlots } from '../../../src/lib/edn/cardio-schedule-slots';
import { buildTimeline, detectInterference, heavyVolumeThreshold, longCardioThreshold } from '../../../src/lib/athlete-data/athlete-timeline';
import { buildCardioPlan, type CardioPlanInput } from '../../../src/lib/edn/cardio-plan-engine';
import { EVENT_PIPELINE } from '../../../src/lib/athlete-os/event-bus';
import { check, summary, genRuns, NOW, DAY } from './_harness';

// ─── S2a · Motor puro: HIIT/intervalado na terça, perna pesada na quarta ───
{
  const r = analyzeConcurrent({ priority: 'hypertrophy_first', sessions: [
    { weekday: 1, kind: 'strength_upper' }, { weekday: 2, kind: 'run_interval' }, { weekday: 3, kind: 'strength_legs' }, { weekday: 5, kind: 'strength_upper' },
  ] });
  check('TC-21', 'S2a intervalado (ter) → pernas (qua), motor direto', 'conflito <24h detectado', r.conflicts.length > 0, `risco=${r.interferenceRisk}; conflitos=${r.conflicts.length}; recs=${r.recommendations.join(' | ')}`);
  // CA-19: a semana reorganizada vem de proposeConcurrentSchedule (mesmo nº e tipos de sessões).
  const prop = proposeConcurrentSchedule({ priority: 'hypertrophy_first', sessions: [
    { weekday: 1, kind: 'strength_upper' }, { weekday: 2, kind: 'run_interval' }, { weekday: 3, kind: 'strength_legs' }, { weekday: 5, kind: 'strength_upper' },
  ] });
  check('TC-22', 'S2a', 'motor devolve a semana REORGANIZADA (não só texto), preservando o estímulo',
    prop.moves.length > 0 && prop.sessions.length === 4 && prop.afterConflicts < prop.beforeConflicts,
    `movimentos=${prop.moves.map((m) => `${m.kind} ${m.from}→${m.to}`).join(', ')}; conflitos ${prop.beforeConflicts}→${prop.afterConflicts}; sessões=${prop.sessions.length}`);
}
// ─── S2b · HIIT na bike na véspera de perna ───
{
  const r = analyzeConcurrent({ priority: 'balanced', sessions: [{ weekday: 2, kind: 'cycling', intensity: 'high' }, { weekday: 3, kind: 'strength_legs' }] });
  check('TC-23', 'S2b HIIT de bike (intensity=high) na véspera de perna', 'intensidade alta de membros inferiores perto de perna pesada é sinalizada',
    r.conflicts.length > 0, `conflitos=${r.conflicts.length}; o campo intensity é ignorado e não existe kind "hiit"`);
}
// ─── S2c · Réplica da rota /api/cardio-intelligence:186-205 com o schedule_config real gerado pela IA ───
{
  const sched = {
    pattern: [1, 3, 5],
    day_assignments: { '1': 'Peito / Tríceps', '3': 'Pernas', '5': 'Costas / Bíceps' },
    cardio: { training_days: { type: 'HIIT 15min', duration_min: 15, intensity: 'alta', when: 'após treino' }, rest_days: { type: 'caminhada', duration_min: 30, intensity: 'leve' }, frequency_per_week: 3 },
  };
  // CA-05: a rota e a auditoria usam a MESMA função de construção de slots.
  const intervalSession = '4–6× 800m'; // fase build
  const slots: SessionSlot[] = buildConcurrentSlots({ schedule: sched, performed: [], intervalPhase: !!intervalSession });
  const r = analyzeConcurrent({ sessions: slots, priority: 'hypertrophy_first', doms: false });
  check('TC-24', 'S2c HIIT "após treino" em todo dia de musculação (inclusive pernas)', 'a rota modela o cardio que o calendário prescreve',
    r.conflicts.length > 0, `slots modelados: ${slots.map((s) => `${s.weekday}:${s.kind}/${s.intensity ?? '-'}`).join(', ')} ⇒ conflitos=${r.conflicts.length}`);
}
// ─── S2d · Calendário: detector retrospectivo da timeline ───
{
  const d = (n: number) => new Date(NOW - n * DAY).toISOString().slice(0, 10);
  // CA-07: a rota agora mede "pesado" e "longo" contra o próprio histórico do atleta
  // (heavyVolumeThreshold / longCardioThreshold), não contra 8.000 kg e 12 km fixos.
  const history = [5200, 6000, 6400, 6800, 7000];     // sessões típicas desse atleta
  const cardioHist = [5, 6, 6, 7, 8];
  const heavyThr = heavyVolumeThreshold(history);
  const longThr = longCardioThreshold(cardioHist);
  const run = (cfg: { legVol: number; cardioKm: number; gap: number }) => detectInterference(buildTimeline({
    workouts: [{ date: d(5), label: 'Pernas', heavy: cfg.legVol > heavyThr }],
    cardios: [{ date: d(5 + cfg.gap), label: 'Corrida', km: cfg.cardioKm, long: cfg.cardioKm >= longThr }],
  }));
  const hiit = run({ legVol: 9500, cardioKm: 5, gap: 1 });
  check('TC-25', 'S2d HIIT 5 km na véspera de perna pesada (9.500 kg)', 'calendário avisa interferência', hiit.length > 0, `avisos=${hiit.length}: ${hiit[0]?.reason ?? '-'}`);
  const lightLeg = run({ legVol: 6500, cardioKm: 15, gap: -1 });
  check('TC-26', 'S2d perna 6.500 kg + longão 15 km no dia seguinte', 'perna pesada definida pelo atleta, não por 8.000 kg absolutos', lightLeg.length > 0, `avisos=${lightLeg.length} (limiar do atleta=${heavyThr} kg, longo=${longThr} km): ${lightLeg[0]?.reason ?? '-'}`);
  const classic = run({ legVol: 9500, cardioKm: 15, gap: -1 });
  check('TC-27', 'S2d perna 9.500 kg + longão 15 km no dia seguinte', 'conflito clássico detectado', classic.length > 0, `avisos=${classic.length}: ${classic[0]?.reason ?? '-'}`);
  // CA-07: o aviso também precisa aparecer para a semana FUTURA (planejado)
  const future = detectInterference(buildTimeline({
    workouts: [{ date: d(-3), label: 'Planejado: pernas', heavy: true, planned: true }],
    cardios: [{ date: d(-4), label: 'Planejado: HIIT', km: null, intense: true, planned: true }],
  }));
  check('TC-25b', 'S2d semana FUTURA: perna planejada + HIIT planejado na véspera', 'aviso aparece antes de a semana acontecer',
    future.length > 0 && future[0].planned === true, `avisos=${future.length}; planned=${future[0]?.planned}`);
}
// ─── S2e · Aumento simultâneo de volume de força e cardio ───
{
  const runs = genRuns({ weeks: 8, perWeek: 3, km: 6, pace: 6, avgHr: 150 });
  const base: CardioPlanInput = { goal: 'hypertrophy', modality: 'running', bodyFatPct: null, gender: 'male', weeksOnPlan: 8, recoveryCategory: 'good', daysPerWeekAvailable: 4, runs, cardioKm7: 18, cardioSessions7: 3, raceWeeks: null, strengthPriority: true };
  // CA-12: o volume de pernas da musculação entra como entrada do plano de cardio
  const input: CardioPlanInput = { ...base, legVolumeTrend: 'rising', recentLegVolumeHigh: true };
  const p = buildCardioPlan(input);
  const flat = buildCardioPlan(base);
  check('TC-28', 'S2e força subindo volume de pernas no mesmo bloco', 'cardio-plan recebe volume/tendência de força para não progredir os dois juntos',
    Object.keys(input).some((k) => /strengthVolume|legVolume|strengthTrend/i.test(k))
      && p.canIncreaseLoad === false
      && p.weeklyKm.ideal <= flat.weeklyKm.ideal
      && p.explanation.some((e) => /pernas/i.test(e)),
    `entradas do motor: ${Object.keys(input).join(',')} ⇒ canIncreaseLoad=${p.canIncreaseLoad}, ideal ${p.weeklyKm.ideal} km (sem o sinal: ${flat.weeklyKm.ideal} km), progressão ${p.progression.map((w) => w.km).join('/')}`);
}
// ─── S2f · Demanda alta com recuperação baixa ───
{
  const runs = genRuns({ weeks: 8, perWeek: 4, km: 8, pace: 5.5, avgHr: 150 });
  const p = buildCardioPlan({ goal: 'performance', modality: 'running', bodyFatPct: null, gender: 'male', weeksOnPlan: 8, recoveryCategory: 'low', daysPerWeekAvailable: 5, runs, cardioKm7: 32, cardioSessions7: 4, raceWeeks: 6, strengthPriority: false });
  check('TC-29', 'S2f recuperação baixa + fase build', 'motor contém sessões, rebaixa intensidade e suspende intervalado', p.adjustedForRecovery && p.intervalSession == null && p.intensityDistribution.z2Pct >= 90,
    `${p.sessionsPerWeek}×${p.minutesPerSession}, z2=${p.intensityDistribution.z2Pct}%, intervalado=${p.intervalSession}, canIncrease=${p.canIncreaseLoad}`);
  const week = [{ weekday: 1, kind: 'strength_legs' as const }, { weekday: 2, kind: 'run_interval' as const }, { weekday: 5, kind: 'run_long' as const }];
  const cGood = analyzeConcurrent({ priority: 'balanced', sessions: week, recoveryCategory: 'good' });
  const c = analyzeConcurrent({ priority: 'balanced', sessions: week, recoveryCategory: 'low' });
  check('TC-30', 'S2f motor de interferência', 'recuperação baixa entra no risco de interferência',
    c.interferenceRisk === 'high' && cGood.interferenceRisk !== c.interferenceRisk,
    `recuperação boa ⇒ risco=${cGood.interferenceRisk}; recuperação baixa ⇒ risco=${c.interferenceRisk}; recs=${c.recommendations.join(' | ')}`);
}
// ─── Reavaliação: mudança de treino dispara cardio? ───
{
  const evs = ['WorkoutPlanStructureChanged', 'WorkoutGenerated', 'PlanCreated', 'WorkoutCompleted'] as const;
  const missing = evs.filter((e) => !EVENT_PIPELINE[e].some((m) => /cardio/.test(m)));
  check('TC-31', 'troca/geração do plano de musculação', 'evento de mudança de treino inclui reavaliação do cardio', missing.length === 0,
    `eventos sem cardio no pipeline: ${missing.join(', ')} (e o EventBus não tem nenhum .on/.emit em src/ — pipeline declarativo)`);
}

summary('03-interferencia');
