// Auditoria cardio — PRESCRIÇÃO (cenários sintéticos chamando os motores reais).
// Rodar: npx tsx scripts/methodology-audit/cardio/01-prescricao.ts
import { buildCardioPlan, type CardioPlanInput } from '../../../src/lib/edn/cardio-plan-engine';
import { computeCardioPrescription, ASSUMED_Z2_KMH } from '../../../src/lib/edn/cardio-autopilot';
import { computeCardioEvolution } from '../../../src/lib/edn/cardio-progression-engine';
import { classifyRunner, computeRunnerStats } from '../../../src/lib/cardio/endurance-engine';
import { check, summary, genRuns, NOW, DAY, fmtPace, type SynthRun } from './_harness';

const km = (runs: SynthRun[], days: number) => runs.filter((r) => r.dateMs >= NOW - days * DAY).reduce((a, r) => a + r.km, 0);
const base = (o: Partial<CardioPlanInput>): CardioPlanInput => ({
  goal: 'hypertrophy', modality: 'running', bodyFatPct: null, gender: 'male', weeksOnPlan: 0,
  recoveryCategory: 'good', daysPerWeekAvailable: 4, runs: [], cardioKm7: 0, cardioSessions7: 0,
  raceWeeks: null, strengthPriority: false, ...o,
});
/** pace exigido para cumprir a meta de km dentro de sessões×minutos prescritos */
const requiredPace = (p: ReturnType<typeof buildCardioPlan>) => (p.sessionsPerWeek * p.minutesPerSession) / Math.max(0.1, p.weeklyKm.ideal);

// ─── S1 · Hipertrofia + corrida 3×/sem (6 semanas de histórico, 5 km a 6:00/km) ───
{
  const runs = genRuns({ weeks: 6, perWeek: 3, km: 5, pace: 6.0, avgHr: 148 });
  const chronic = km(runs, 28) / 4;
  const p = buildCardioPlan(base({ goal: 'hypertrophy', strengthPriority: true, weeksOnPlan: 6, runs, cardioKm7: km(runs, 7), cardioSessions7: 3 }));
  console.log('S1 plano:', JSON.stringify({ s: p.sessionsPerWeek, m: p.minutesPerSession, km: p.weeklyKm, phase: p.phase, can: p.canIncreaseLoad, prog: p.progression.map((w) => w.km) }));
  check('TC-01', 'S1 hipertrofia+corrida 3×', 'meta semanal com progressão liberada não pode ficar abaixo de 80% do volume crônico real',
    p.weeklyKm.ideal >= 0.8 * chronic,
    `volume crônico real ${chronic.toFixed(1)} km/sem; meta ideal ${p.weeklyKm.ideal} km (canIncreaseLoad=${p.canIncreaseLoad}). Base = km90/13 mesmo com só 6 semanas de histórico.`);
  check('TC-02', 'S1 hipertrofia+corrida 3×', 'hipertrofia prioridade ⇒ cardio ≤3 sessões e ≤30 min (regra declarada no motor)',
    p.sessionsPerWeek <= 3 && p.minutesPerSession <= 30, `${p.sessionsPerWeek}×${p.minutesPerSession} min`);
  // Mesma pessoa vista pelo autopilot (AutopilotCard na MESMA tela de cardio)
  // CA-13: as duas vias (AutopilotCard e cardio-plan) passam a MESMA prioridade e o
  // mesmo pace habitual — o teto de hipertrofia vive só dentro do autopilot.
  const a = computeCardioPrescription({
    mainGoal: 'hypertrophy', bodyFatPct: null, gender: 'male', weeksOnPlan: 12, recovery: null,
    cardioKmThisWeek: km(runs, 7), cardioSessionsThisWeek: 3,
    priority: 'hypertrophy_first', habitualPaceMinPerKm: 6.0,
  });
  const p12 = buildCardioPlan(base({ goal: 'hypertrophy', strengthPriority: true, weeksOnPlan: 12, runs, cardioKm7: km(runs, 7), cardioSessions7: 3 }));
  check('TC-03', 'S1 (12 sem de plano)', 'autopilot e cardio-plan devem prescrever a MESMA dose (fonte única declarada)',
    a.sessionsPerWeek === p12.sessionsPerWeek && a.minutesPerSession === p12.minutesPerSession,
    `autopilot ${a.sessionsPerWeek}×${a.minutesPerSession} min (${a.weeklyTargetKm} km) vs cardio-plan ${p12.sessionsPerWeek}×${p12.minutesPerSession} min (${p12.weeklyKm.ideal} km)`);
  // CA-10/TC-04: a velocidade implícita na meta de km tem que ser a do atleta quando
  // há pace registrado, e a velocidade SUPOSTA declarada quando não há.
  const impliedKmh = a.weeklyTargetKm / ((a.sessionsPerWeek * a.minutesPerSession) / 60);
  const noPace = computeCardioPrescription({
    mainGoal: 'hypertrophy', bodyFatPct: null, gender: 'male', weeksOnPlan: 12, recovery: null,
    cardioKmThisWeek: 0, cardioSessionsThisWeek: 0, priority: 'hypertrophy_first',
  });
  const assumedKmh = noPace.weeklyTargetKm / ((noPace.sessionsPerWeek * noPace.minutesPerSession) / 60);
  check('TC-04', 'S1 autopilot', 'km alvo coerente com o pace real do atleta (e com a velocidade suposta quando não há)',
    Math.abs(impliedKmh - 10) < 0.6 && Math.abs(assumedKmh - ASSUMED_Z2_KMH) < 0.6,
    `com pace real 6:00/km ⇒ ${impliedKmh.toFixed(1)} km/h; sem histórico ⇒ ${assumedKmh.toFixed(1)} km/h (suposta ${ASSUMED_Z2_KMH} km/h)`);
}

// ─── S5 · Iniciante sedentário, sem histórico nenhum, objetivo emagrecimento ───
{
  const p = buildCardioPlan(base({ goal: 'fat_loss', runs: [], weeksOnPlan: 0 }));
  const evo = computeCardioEvolution({ runs: [], recoveryCategory: 'good', goal: 'fat_loss' });
  console.log('S5 plano:', JSON.stringify({ s: p.sessionsPerWeek, m: p.minutesPerSession, km: p.weeklyKm, long: p.longRunKm, prog: p.progression.map((w) => w.km), modal: p.modality }));
  check('TC-05', 'S5 sedentário sem histórico', 'sem dados, o motor não deve "validar aumento" nem inventar base de km',
    !(evo.validateIncrease && p.weeklyKm.ideal > 0),
    `validateIncrease=${evo.validateIncrease}; base inventada 10 km ⇒ metas ${evo.nextTargets.map((t) => t.km).join('/')} km; ideal ${p.weeklyKm.ideal} km`);
  const rp = requiredPace(p);
  check('TC-06', 'S5 sedentário', 'pace implícito da meta (min÷km) compatível com iniciante (≥ 8:00/km, caminhada/trote)',
    rp >= 8, `${p.sessionsPerWeek}×${p.minutesPerSession} min para ${p.weeklyKm.ideal} km ⇒ pace exigido ${fmtPace(rp)}`);
  check('TC-07', 'S5 sedentário', 'iniciante sem histórico não deve receber longão de corrida por padrão',
    p.longRunKm == null || p.longRunKm === 0, `longRunKm=${p.longRunKm}, modalidade=${p.modality} (padrão da rota quando athlete_sport é nulo: running)`);
}

// ─── S6 · Meio-maratonista: 12 sem a 45 km/sem, 5×/sem, longão 18 km, pace 5:00, prova em 6 sem ───
{
  const runs = genRuns({ weeks: 12, perWeek: 5, km: 6.75, pace: 5.0, avgHr: 150, longKm: 18 });
  const chronic = km(runs, 28) / 4;
  const p = buildCardioPlan(base({ goal: 'performance', weeksOnPlan: 12, runs, cardioKm7: km(runs, 7), cardioSessions7: 5, raceWeeks: 6, daysPerWeekAvailable: 5 }));
  const rp = requiredPace(p);
  console.log('S6 plano:', JSON.stringify({ s: p.sessionsPerWeek, m: p.minutesPerSession, km: p.weeklyKm, long: p.longRunKm, phase: p.phase, dist: p.intensityDistribution, chronic }));
  check('TC-08', 'S6 meio-maratonista', 'sessões×minutos precisam comportar a meta de km no pace habitual do atleta (≥ 5:00/km, 70–80% em Z2)',
    rp >= 5.0, `${p.sessionsPerWeek}×${p.minutesPerSession} min = ${p.sessionsPerWeek * p.minutesPerSession} min para ${p.weeklyKm.ideal} km ⇒ pace exigido ${fmtPace(rp)} (habitual 5:00/km)`);
  check('TC-09', 'S6 meio-maratonista', 'longão prescrito na fase build não deve regredir abaixo do longão atual (18 km)',
    (p.longRunKm ?? 0) >= 18 * 0.9, `longRunKm=${p.longRunKm} km (= 35% do ideal ${p.weeklyKm.ideal})`);
  // CA-15: a rota e a auditoria usam a MESMA função de estatísticas (janela de 13 semanas).
  const km90 = km(runs, 90);
  const stats = computeRunnerStats({ runs: runs.map((r) => ({ dateMs: r.dateMs, km: r.km })), nowMs: NOW });
  const cls = classifyRunner({ weeklyKmAvg: stats.weeklyKmAvg, sessionsPerWeek: stats.sessionsPerWeek, weeksConsistent: stats.weeksConsistent, longestKm: stats.longestKm });
  check('TC-10', 'S6 (via computeRunnerStats)', 'média semanal do classificador = km reais ÷ semanas reais',
    Math.abs(stats.weeklyKmAvg - chronic) / chronic < 0.15,
    `média ${stats.weeklyKmAvg.toFixed(1)} km/sem em ${stats.weeksCovered} semanas cobertas vs crônico real ${chronic.toFixed(1)} km/sem (km90=${km90.toFixed(0)})`);
  const cls2 = classifyRunner({ weeklyKmAvg: 60, sessionsPerWeek: 6, weeksConsistent: stats.weeksConsistent, longestKm: 30 });
  check('TC-11', 'S6/atleta 60 km/sem', 'nível "competitivo" deve ser alcançável',
    cls2.level === 'competitivo', `weeksConsistent = ${stats.weeksConsistent} (janela de 13 semanas) ⇒ ${cls2.level}; S6 classificado como ${cls.level}`);
}

// ─── S4 · Sem relógio/FC: prescrição continua possível? ───
{
  const runs = genRuns({ weeks: 6, perWeek: 3, km: 5, pace: 6.5, avgHr: null });
  const p = buildCardioPlan(base({ goal: 'recomposition', weeksOnPlan: 6, runs, cardioKm7: km(runs, 7), cardioSessions7: 3 }));
  check('TC-12', 'S4 sem FC', 'sem FC, a distribuição de intensidade ainda é expressa só em zonas de FC (Z2%) — precisa de âncora alternativa (RPE/pace/fala)',
    // CA-17: o plano traz intensityTargets com RPE e teste da fala sempre, e FC/pace só quando há base medida.
    p.intensityTargets.length > 0
      && p.intensityTargets.every((t) => !!t.rpe && !!t.talkTest)
      && p.intensityTargets.every((t) => t.hrRange === null),
    `âncoras: ${p.intensityTargets.map((t) => `${t.zone}: RPE ${t.rpe}, fala "${t.talkTest}", FC ${t.hrRange ?? 'n/d'}`).join(' | ')}`);
}

summary('01-prescricao');
