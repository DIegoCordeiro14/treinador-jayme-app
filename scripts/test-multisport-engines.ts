// Fase 2 — motores existentes recebendo o perfil da modalidade (docs/multisport-intelligence/10–13).
// npm run test:multisport-engines
import { computeActivityImpact } from '../src/lib/edn/activity-impact-engine';
import { computeFatigueState } from '../src/lib/edn/fatigue-state-engine';
import { analyzeConcurrent } from '../src/lib/edn/concurrent-training-engine';
import { computeRecoveryState } from '../src/lib/edn/recovery-engine';
import { prescribeLoads } from '../src/lib/edn/load-intelligence';
import { scoreExercise } from '../src/lib/edn/exercise-suitability-score';
import { planMuscleVolume } from '../src/lib/edn/muscle-volume-intelligence';
import { planActivitySafety } from '../src/lib/edn/cardio-safety-planner';
import { computeCardioEnergy } from '../src/lib/edn/cardio-energy-engine';
import { assessEnergyLoad } from '../src/lib/edn/energy-availability-engine';
import { pickWeeklyEnergySources } from '../src/lib/edn/nutrition-input';
import { buildConcurrentSlots } from '../src/lib/edn/cardio-schedule-slots';
import { demandOfRow, loadForRow, modalityOfRow, toFatigueActivity, weeklyLoadFromRows } from '../src/lib/sports/activity-load';
import { regionAdvice, regionFatigueFor, type FatigueSignal } from '../src/lib/sports/fatigue-signal';

let fail = 0;
const ok = (c: unknown, msg: string) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };
const NOW = Date.UTC(2026, 11, 2, 12);
const h = (x: number) => NOW - x * 3600000;

// ── activity-impact: perfil sp-1 por modalidade ──
{
  const swim = computeActivityImpact({ modalityId: 'swim.pool', durationMin: 50, avgHrPctMax: 0.85, maxHrRef: 190 });
  ok(swim.source === 'profile' && swim.upperBodyFatigue > swim.lowerBodyFatigue, `natação pelo perfil: superior ${swim.upperBodyFatigue} > inferior ${swim.lowerBodyFatigue}`);
  const bjj = computeActivityImpact({ modalityId: 'combat.bjj', sessionType: 'rolling', durationMin: 60, rpe: 8 });
  ok(bjj.gripFatigue >= 60 && bjj.intensityKnown, `BJJ rola: pegada ${bjj.gripFatigue} com intensidade conhecida (RPE)`);
  const noInt = computeActivityImpact({ modalityId: 'combat.boxing', durationMin: 60 });
  ok(noInt.intensityKnown === false && /sem intensidade/.test(noInt.note), 'boxe sem FC/RPE/tipo → intensityKnown=false e nota');
  const legacy = computeActivityImpact({ kind: 'running', durationMin: 50, distanceKm: 9, avgHrPctMax: 0.8 });
  ok(legacy.source === 'legacy_kind' && legacy.lowerBodyFatigue > legacy.upperBodyFatigue, 'sem modalityId mantém o legado por kind');
  ok(computeActivityImpact({ modalityId: 'other.sedentary', durationMin: 90, rpe: 5 }).trainingLoad === 0 || computeActivityImpact({ modalityId: 'other.sedentary', durationMin: 90, rpe: 5 }).lowerBodyFatigue === 0, 'xadrez não gera fadiga (loadFactor 0)');
}

// ── fatigue-state: regiões novas, confiança, BLOCO 15 ──
{
  const boxeSemInt = computeFatigueState([{ dateMs: h(10), modalityId: 'combat.boxing', label: 'Boxe', durationMin: 60 }], NOW);
  ok(boxeSemInt.upperBodyFatigue > 0 && boxeSemInt.reduceUpperVolume === false && boxeSemInt.confidence === 'low' && /sem intensidade/.test(boxeSemInt.note), 'S04 variante: boxe sem FC/RPE entra no estado mas NÃO reduz volume (BLOCO 15)');
  const boxe = computeFatigueState([{ dateMs: h(10), modalityId: 'combat.boxing', label: 'Boxe', durationMin: 60, rpe: 9, sessionType: 'sparring' }], NOW);
  ok(boxe.upperBodyFatigue >= 55 && boxe.reduceUpperVolume && boxe.upperBodyFatigue > boxe.lowerBodyFatigue, `S04: boxe RPE 9 → superiores ${boxe.upperBodyFatigue} ≥ 55 e acima de pernas ${boxe.lowerBodyFatigue}`);
  ok(boxe.topContributors.some((c) => c.label === 'Boxe' && c.region === 'upper'), 'contribuinte principal identificado');
  const bjj = computeFatigueState([{ dateMs: h(14), modalityId: 'combat.bjj', label: 'Jiu-Jitsu', durationMin: 62, rpe: 8, sessionType: 'rolling' }], NOW);
  ok(bjj.gripFatigue >= 55 && bjj.reduceGripWork, `BJJ rola ontem → pegada ${bjj.gripFatigue} ≥ 55 → reduceGripWork`);
  const swim = computeFatigueState([{ dateMs: h(6), modalityId: 'swim.pool', label: 'Natação', durationMin: 50, avgHrPctMax: 0.85, maxHrRef: 190 }], NOW);
  ok(swim.upperBodyFatigue > swim.lowerBodyFatigue && !swim.reduceLegVolume, 'invariante: natação nunca gera fadiga de perna acima da de braço');
  const bjjFresh = computeFatigueState([{ dateMs: h(1), modalityId: 'combat.bjj', durationMin: 60, rpe: 8 }], NOW).gripFatigue;
  const bjj36 = computeFatigueState([{ dateMs: h(36), modalityId: 'combat.bjj', durationMin: 60, rpe: 8 }], NOW).gripFatigue;
  const run36 = computeFatigueState([{ dateMs: h(36), kind: 'running', durationMin: 60, avgHrPctMax: 0.85, distanceKm: 10 }], NOW).lowerBodyFatigue;
  const runFresh = computeFatigueState([{ dateMs: h(1), kind: 'running', durationMin: 60, avgHrPctMax: 0.85, distanceKm: 10 }], NOW).lowerBodyFatigue;
  ok(bjj36 / bjjFresh > run36 / runFresh, `meia-vida do perfil: BJJ (54 h) decai mais devagar que o legado (36 h): ${(bjj36 / bjjFresh).toFixed(2)} vs ${(run36 / runFresh).toFixed(2)}`);
}

// ── concurrent: demanda real, conflito de superiores ──
{
  const legs = analyzeConcurrent({ priority: 'balanced', sessions: [
    { weekday: 2, kind: 'strength_legs' }, { weekday: 3, kind: 'run_easy', modalityId: 'team.soccer', label: 'Futebol', demand: { lower: 80, upper: 15, grip: 0, systemic: 65, known: true } },
  ] });
  ok(legs.conflicts.length === 1 && /Futebol/.test(legs.conflicts[0].reason), 'S10/futebol: demanda de pernas 80 na véspera de perna gera conflito pelo nome real');
  const upper = analyzeConcurrent({ priority: 'balanced', sessions: [
    { weekday: 1, kind: 'strength_upper' }, { weekday: 2, kind: 'run_easy', modalityId: 'combat.bjj', label: 'Jiu-Jitsu', demand: { lower: 40, upper: 65, grip: 90, systemic: 60, known: true } },
  ] });
  ok(upper.conflicts.length === 1 && /pegada 90/.test(upper.conflicts[0].reason) && upper.recommendations.some((r) => /apoio/.test(r)), 'novo: BJJ (pegada 90) a <24 h de superiores vira conflito de superiores/pegada');
  const unknown = analyzeConcurrent({ priority: 'balanced', sessions: [
    { weekday: 2, kind: 'strength_legs' }, { weekday: 3, kind: 'run_easy', modalityId: 'combat.boxing', label: 'Boxe', demand: { lower: 60, upper: 70, grip: 20, systemic: 60, known: false } },
  ] });
  ok(unknown.conflicts.length === 0, 'BLOCO 15: demanda sem intensidade conhecida não gera conflito');
  const legacy = analyzeConcurrent({ priority: 'balanced', sessions: [{ weekday: 2, kind: 'strength_legs' }, { weekday: 3, kind: 'run_interval' }] });
  ok(legacy.conflicts.length === 1, 'sem demand o comportamento por kind continua');
  const slots = buildConcurrentSlots({ performed: [{ weekday: 3, type: 'Boxe', modalityId: 'combat.boxing', demand: { lower: 20, upper: 70, grip: 30, systemic: 60, known: true } }] });
  ok(slots[0].modalityId === 'combat.boxing' && slots[0].demand?.upper === 70 && slots[0].kind !== 'cycling', 'F12: boxe realizado leva modalidade e demanda ao slot (não vira "corrida leve" cega)');
}

// ── recovery: ACWR interno sem km, fadiga localizada só em factors ──
{
  const base = { sleepHours: '7_8h', sleepQuality: 'good', stressLevel: 'low', workType: 'sedentary', daysSinceLastWorkout: 2, avgRir: 2, sessionsLast7: 3, plannedPerWeek: 4 };
  const noKm = computeRecoveryState({ ...base, cardioAcwr: null, acwrInternal: 1.6, externalLoadConfidence: 'medium' });
  const calm = computeRecoveryState({ ...base, cardioAcwr: null, acwrInternal: 1.0 });
  ok(noKm.score < calm.score && noKm.factors.some((f) => /ACWR interno 1\.60/.test(f)), `invariante 13: lutador sem km — ACWR interno 1,6 baixa o score (${noKm.score} < ${calm.score})`);
  const both = computeRecoveryState({ ...base, cardioAcwr: 1.6, acwrInternal: 1.6 });
  const onlyKm = computeRecoveryState({ ...base, cardioAcwr: 1.6 });
  ok(both.score === onlyKm.score, 'ACWR em km e interno nunca somam duas vezes');
  const grip = computeRecoveryState({ ...base, fatigueByRegion: { grip: 90, upper: 30 } });
  ok(grip.score === computeRecoveryState(base).score && grip.factors.some((f) => /pegada 90/.test(f)), 'pegada 90 não rebaixa o score geral; aparece em factors');
  const low = computeRecoveryState({ ...base, acwrInternal: 1.6, externalLoadConfidence: 'low' });
  ok(low.score > noKm.score && low.factors.some((f) => /estimada por duração/.test(f)), 'carga externa estimada só por duração pesa menos e é declarada');
}

// ── prescrição de carga: RIR +1 na região fatigada ──
{
  const hist = [{ weightKg: 60, reps: 10, rir: 2, dateMs: h(100) }, { weightKg: 60, reps: 10, rir: 2, dateMs: h(50) }];
  const base = prescribeLoads({ history: hist, repsMin: 8, repsMax: 12, isCompound: true, workingSetsCount: 3, recoveryCategory: 'good', experience: 'intermediate' })!;
  const fat = prescribeLoads({ history: hist, repsMin: 8, repsMax: 12, isCompound: true, workingSetsCount: 3, recoveryCategory: 'good', experience: 'intermediate', regionFatigue: 78, regionFatigueSource: 'Jiu-Jitsu (78)' })!;
  ok(fat.topSet.targetRir === (base.topSet.targetRir ?? 0) + 1 && fat.sets.filter((s) => s.kind === 'working').every((s, i) => (s.targetRir ?? 0) === (base.sets.filter((x) => x.kind === 'working')[i].targetRir ?? 0) + 1), 'fadiga 78 → RIR +1 no top e nas working');
  ok(fat.topSet.weightKg === base.topSet.weightKg && fat.sets.length === base.sets.length && /Jiu-Jitsu/.test(fat.topSet.reason ?? ''), 'carga e nº de séries mantidos; motivo cita a fonte');
  const below = prescribeLoads({ history: hist, repsMin: 8, repsMax: 12, isCompound: true, workingSetsCount: 3, recoveryCategory: 'good', experience: 'intermediate', regionFatigue: 40 })!;
  ok(below.topSet.targetRir === base.topSet.targetRir, 'fadiga 40 não altera');
}

// ── seleção de exercício: rebaixa, não remove ──
{
  const ctx = { objective: 'hypertrophy', experience: 'intermediate', grip_fatigue: 80 };
  const pullup = scoreExercise({ id: 'a', name: 'Barra fixa', muscle_group: 'back', equipment: 'barra', difficulty: 'intermediate', is_compound: true }, ctx);
  const machine = scoreExercise({ id: 'b', name: 'Remada máquina', muscle_group: 'back', equipment: 'máquina', difficulty: 'intermediate', is_compound: true }, ctx);
  ok(pullup.score < machine.score && pullup.score > 0 && /Pegada fatigada/.test(pullup.reason), `pegada 80: barra fixa ${pullup.score} < remada máquina ${machine.score}, nenhum removido`);
  const noFat = scoreExercise({ id: 'a', name: 'Barra fixa', muscle_group: 'back', equipment: 'barra', difficulty: 'intermediate', is_compound: true }, { objective: 'hypertrophy', experience: 'intermediate' });
  ok(noFat.score > pullup.score && noFat.factors.external_fatigue === 0, 'sem fadiga, sem penalidade');
}

// ── volume por músculo: demanda externa ──
{
  const m = [{ muscle_group: 'back', weekly_sets: 14 }, { muscle_group: 'chest', weekly_sets: 14 }, { muscle_group: 'legs', weekly_sets: 14 }];
  const plain = planMuscleVolume({ muscles: m as any, experience: 'intermediate' });
  const ext = planMuscleVolume({ muscles: m as any, experience: 'intermediate', externalDemand: { back: 0.9, legs: 0.9 }, declaredPriorities: ['legs'] });
  const back = (p: typeof plain) => p.find((x) => x.muscle_group === 'back')!;
  const legs = (p: typeof plain) => p.find((x) => x.muscle_group === 'legs')!;
  ok(back(ext).target_weekly_sets < back(plain).target_weekly_sets && back(ext).target_weekly_sets >= back(plain).target_weekly_sets * 0.8 - 1 && /Demanda externa/.test(back(ext).reason), `S01: costas com demanda externa 0,9 → alvo ${back(plain).target_weekly_sets} → ${back(ext).target_weekly_sets} (≤ 20 %)`);
  ok(legs(ext).target_weekly_sets >= legs(plain).target_weekly_sets && /prioridade declarada/.test(legs(ext).reason), 'prioridade declarada não perde volume');
  ok(!JSON.stringify(ext).includes('"sets_from_activity"'), 'invariante 6: atividade externa não vira série');
}

// ── segurança por modalidade ──
{
  const knee = [{ bodyRegion: 'joelho', status: 'rehab', active: true, userConfirmed: true }];
  const r = planActivitySafety(knee, ['team.soccer', 'functional.general', 'swim.pool', 'combat.bjj']);
  const lvl = (m: string) => r.find((x) => x.modalityId === m)!.level;
  ok(lvl('team.soccer') === 'restricted' && lvl('functional.general') === 'caution' && lvl('swim.pool') === 'compatible', `S10 joelho em reabilitação: futebol ${lvl('team.soccer')}, funcional ${lvl('functional.general')}, natação ${lvl('swim.pool')}`);
  const wrist = planActivitySafety([{ bodyRegion: 'punho', status: 'recovering', active: true, userConfirmed: true }], ['combat.bjj', 'cardio.running']);
  ok(wrist.find((x) => x.modalityId === 'combat.bjj')!.level !== 'compatible' && wrist.find((x) => x.modalityId === 'cardio.running')!.level === 'compatible', 'punho em recuperação: BJJ em cautela/restrito, corrida livre');
}

// ── energia: MET do perfil, total do relógio, fonte do dia ──
{
  const bjj = computeCardioEnergy({ modality: 'other', modalityId: 'combat.bjj', weightKg: 80, durationMin: 60, intensity: 'alta' });
  const generic = computeCardioEnergy({ modality: 'other', weightKg: 80, durationMin: 60, intensity: 'alta' });
  ok(bjj.kcal !== generic.kcal && bjj.estimated && /modalidade/.test(bjj.sourceLabel), `MET do perfil (BJJ ${bjj.kcal} kcal) ≠ genérico (${generic.kcal} kcal), rotulado estimado`);
  const total = computeCardioEnergy({ modality: 'running', weightKg: 80, age: 30, durationMin: 60, wearableKcal: 700, energyKind: 'measured_total' });
  const active = computeCardioEnergy({ modality: 'running', weightKg: 80, age: 30, durationMin: 60, wearableKcal: 700, energyKind: 'measured_active' });
  ok(total.kcal < active.kcal && active.kcal === 700, 'kcal TOTAL do relógio desconta a basal do período; ativa entra inteira');
  const days = pickWeeklyEnergySources(
    [{ performed_at: '2026-12-01T07:00:00Z', calories_burned: 500, duration_min: 60 }, { performed_at: '2026-12-02T07:00:00Z', calories_burned: 400, duration_min: 45 }],
    [{ day: '2026-12-01', kcal: 2600 }], 1800,
  );
  ok(days.days.find((d) => d.day === '2026-12-01')!.source === 'wearable_total' && days.days.find((d) => d.day === '2026-12-02')!.source === 'sessions' && days.override === 800 + Math.round(400 - (1800 / 1440) * 45), 'invariante 7: dia com total do relógio usa só o relógio; dia sem usa sessões; nunca soma');
  const e = assessEnergyLoad({ goalIsCut: true, deficitPctOfTdee: 0.1, acwrInternal: 1.4 });
  ok(e.drivers.some((d) => /ACWR interno/.test(d)), 'IN-01: carga de atividades sem km entra na avaliação energética');
}

// ── activity-load: ponte das linhas do banco ──
{
  const rows = [
    { id: 'a', performed_at: new Date(h(20)).toISOString(), type: 'Boxe', duration_min: 60, perceived_effort: 8 },
    { id: 'b', performed_at: new Date(h(60)).toISOString(), type: 'Corrida', duration_min: 30, distance_km: 6, avg_hr: 165 },
    { id: 'c', performed_at: new Date(h(300)).toISOString(), type: 'Natação em piscina', duration_min: 40, distance_km: 1.5 },
  ];
  const msById = { b: { modality_id: 'cardio.running', load: null } };
  ok(modalityOfRow(rows[0], null) === 'combat.boxing' && modalityOfRow(rows[1], msById.b) === 'cardio.running', 'modalidade: coluna quando existe, rótulo via catálogo quando não');
  const w = weeklyLoadFromRows(rows, msById, new Date(NOW).toISOString(), { maxHrRef: 190 });
  ok(w.internalAu > 0 && (w.byFamily.combat ?? 0) > 0 && w.acwr.legacyKm != null && w.counted === 2, `semana (natação há 300 h fica fora dos 7 d): ${Math.round(w.internalAu)} au · famílias ${Object.keys(w.byFamily).join(',')}`);
  const f = toFatigueActivity(rows[0], null, 190);
  ok(f.modalityId === 'combat.boxing' && f.rpe === 8 && f.avgHrPctMax === null, 'fatigue activity leva modalidade, RPE e FC relativa só com referência');
  const d = demandOfRow(rows[0], null, 190)!;
  ok(d.known && d.upper > d.lower, 'demanda do boxe: conhecida (RPE) e superiores > pernas');
  ok(loadForRow(rows[2], null).runningKm === 0, 'natação: 0 km de corrida');
}

// ── fatigue-signal helpers ──
{
  const sig: FatigueSignal = { asOfDate: '2026-12-02', lower: 20, upper: 60, central: 30, core: 25, grip: 85, dominantRegion: 'grip', topContributors: [{ label: 'Jiu-Jitsu', region: 'grip', value: 85 }, { label: 'Jiu-Jitsu', region: 'upper', value: 60 }], confidence: 'high', engineVersion: 'sp-1/msl-1' };
  ok(regionFatigueFor(sig, 'back', 'Remada curvada').value === 85 && regionFatigueFor(sig, 'back', 'Remada máquina').value === 60 && regionFatigueFor(sig, 'legs', 'Agachamento').value === 20, 'remada livre herda a pegada; máquina só superiores; perna só pernas');
  ok(regionAdvice(sig).some((a) => /pegada/i.test(a)) && regionAdvice({ ...sig, confidence: 'low' }).some((a) => /não ajustei/.test(a)), 'aviso por região; confiança baixa → não ajusta');
}

if (fail) { console.error(`${fail} testes falharam`); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
