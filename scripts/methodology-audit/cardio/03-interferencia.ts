// Auditoria cardio — INTERFERÊNCIA força × endurance (motor, rota e calendário).
// Rodar: npx tsx scripts/methodology-audit/cardio/03-interferencia.ts
import { analyzeConcurrent, type SessionSlot } from '../../../src/lib/edn/concurrent-training-engine';
import { buildTimeline, detectInterference } from '../../../src/lib/athlete-data/athlete-timeline';
import { buildCardioPlan, type CardioPlanInput } from '../../../src/lib/edn/cardio-plan-engine';
import { EVENT_PIPELINE } from '../../../src/lib/athlete-os/event-bus';
import { check, summary, genRuns, NOW, DAY } from './_harness';

// ─── S2a · Motor puro: HIIT/intervalado na terça, perna pesada na quarta ───
{
  const r = analyzeConcurrent({ priority: 'hypertrophy_first', sessions: [
    { weekday: 1, kind: 'strength_upper' }, { weekday: 2, kind: 'run_interval' }, { weekday: 3, kind: 'strength_legs' }, { weekday: 5, kind: 'strength_upper' },
  ] });
  check('TC-21', 'S2a intervalado (ter) → pernas (qua), motor direto', 'conflito <24h detectado', r.conflicts.length > 0, `risco=${r.interferenceRisk}; conflitos=${r.conflicts.length}; recs=${r.recommendations.join(' | ')}`);
  check('TC-22', 'S2a', 'motor devolve a semana REORGANIZADA (não só texto), preservando o estímulo',
    Object.keys(r).some((k) => /schedule|slots|reorgan|moved/i.test(k)), `chaves do resultado: ${Object.keys(r).join(',')}`);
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
  const slots: SessionSlot[] = [];
  for (const ednDay of sched.pattern) {
    const weekday = ednDay === 7 ? 0 : ednDay;
    const label = String((sched.day_assignments as Record<string, string>)[String(ednDay)] ?? '').toLowerCase();
    slots.push({ weekday, kind: /perna|leg|quadr|posterior|gluteo|panturr/.test(label) ? 'strength_legs' : 'strength_upper', intensity: 'high' });
  }
  const intervalSession = '4–6× 800m'; // fase build
  for (let d = 0; d < 7; d++) if (!slots.some((s) => s.weekday === d)) { slots.push({ weekday: d, kind: intervalSession ? 'run_interval' : 'run_easy' }); break; }
  const r = analyzeConcurrent({ sessions: slots, priority: 'hypertrophy_first', doms: false });
  check('TC-24', 'S2c HIIT "após treino" em todo dia de musculação (inclusive pernas)', 'a rota modela o cardio que o calendário prescreve',
    r.conflicts.length > 0, `slots modelados: ${slots.map((s) => `${s.weekday}:${s.kind}`).join(', ')} ⇒ conflitos=${r.conflicts.length}. Só 1 sessão de cardio é inserida no 1º dia livre (domingo); o HIIT no dia de perna nunca é visto.`);
}
// ─── S2d · Calendário: detector retrospectivo da timeline ───
{
  const d = (n: number) => new Date(NOW - n * DAY).toISOString().slice(0, 10);
  const run = (cfg: { legVol: number; cardioKm: number; gap: number }) => detectInterference(buildTimeline({
    workouts: [{ date: d(5), label: 'Pernas', heavy: cfg.legVol > 8000 }],          // regra da rota: heavy = total_volume_kg > 8000
    cardios: [{ date: d(5 + cfg.gap), label: 'Corrida', km: cfg.cardioKm, long: cfg.cardioKm >= 12 }], // regra da rota: long = ≥12 km
  }));
  const hiit = run({ legVol: 9500, cardioKm: 5, gap: 1 });
  check('TC-25', 'S2d HIIT 5 km na véspera de perna pesada (9.500 kg)', 'calendário avisa interferência', hiit.length > 0, `avisos=${hiit.length} (só longão ≥12 km conta)`);
  const lightLeg = run({ legVol: 6500, cardioKm: 15, gap: -1 });
  check('TC-26', 'S2d perna 6.500 kg + longão 15 km no dia seguinte', 'perna pesada definida pelo atleta, não por 8.000 kg absolutos', lightLeg.length > 0, `avisos=${lightLeg.length} (iniciante/mulher raramente passa de 8.000 kg por sessão)`);
  const classic = run({ legVol: 9500, cardioKm: 15, gap: -1 });
  check('TC-27', 'S2d perna 9.500 kg + longão 15 km no dia seguinte', 'conflito clássico detectado', classic.length > 0, `avisos=${classic.length}: ${classic[0]?.reason ?? '-'}`);
}
// ─── S2e · Aumento simultâneo de volume de força e cardio ───
{
  const runs = genRuns({ weeks: 8, perWeek: 3, km: 6, pace: 6, avgHr: 150 });
  const input: CardioPlanInput = { goal: 'hypertrophy', modality: 'running', bodyFatPct: null, gender: 'male', weeksOnPlan: 8, recoveryCategory: 'good', daysPerWeekAvailable: 4, runs, cardioKm7: 18, cardioSessions7: 3, raceWeeks: null, strengthPriority: true };
  const p = buildCardioPlan(input);
  check('TC-28', 'S2e força subindo volume de pernas no mesmo bloco', 'cardio-plan recebe volume/tendência de força para não progredir os dois juntos',
    Object.keys(input).some((k) => /strengthVolume|legVolume|strengthTrend/i.test(k)), `entradas do motor: ${Object.keys(input).join(',')} ⇒ canIncreaseLoad=${p.canIncreaseLoad}, progressão ${p.progression.map((w) => w.km).join('/')}`);
}
// ─── S2f · Demanda alta com recuperação baixa ───
{
  const runs = genRuns({ weeks: 8, perWeek: 4, km: 8, pace: 5.5, avgHr: 150 });
  const p = buildCardioPlan({ goal: 'performance', modality: 'running', bodyFatPct: null, gender: 'male', weeksOnPlan: 8, recoveryCategory: 'low', daysPerWeekAvailable: 5, runs, cardioKm7: 32, cardioSessions7: 4, raceWeeks: 6, strengthPriority: false });
  check('TC-29', 'S2f recuperação baixa + fase build', 'motor contém sessões, rebaixa intensidade e suspende intervalado', p.adjustedForRecovery && p.intervalSession == null && p.intensityDistribution.z2Pct >= 90,
    `${p.sessionsPerWeek}×${p.minutesPerSession}, z2=${p.intensityDistribution.z2Pct}%, intervalado=${p.intervalSession}, canIncrease=${p.canIncreaseLoad}`);
  const c = analyzeConcurrent({ priority: 'balanced', sessions: [{ weekday: 1, kind: 'strength_legs' }, { weekday: 3, kind: 'run_interval' }, { weekday: 5, kind: 'run_long' }] });
  check('TC-30', 'S2f motor de interferência', 'recuperação baixa entra no risco de interferência', Object.keys({ sessions: 0, priority: 0, recentLegVolumeHigh: 0, doms: 0 }).some((k) => /recover/i.test(k)),
    `ConcurrentInput só aceita sessions/priority/recentLegVolumeHigh/doms (a rota passa doms=false fixo e não passa recentLegVolumeHigh) ⇒ risco=${c.interferenceRisk}`);
}
// ─── Reavaliação: mudança de treino dispara cardio? ───
{
  const evs = ['WorkoutPlanStructureChanged', 'WorkoutGenerated', 'PlanCreated', 'WorkoutCompleted'] as const;
  const missing = evs.filter((e) => !EVENT_PIPELINE[e].some((m) => /cardio/.test(m)));
  check('TC-31', 'troca/geração do plano de musculação', 'evento de mudança de treino inclui reavaliação do cardio', missing.length === 0,
    `eventos sem cardio no pipeline: ${missing.join(', ')} (e o EventBus não tem nenhum .on/.emit em src/ — pipeline declarativo)`);
}

summary('03-interferencia');
