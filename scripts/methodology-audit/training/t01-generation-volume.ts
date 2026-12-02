// t01 — Geração: split, volume-alvo, prioridade, equipamento, validação pós-IA.
// Chama os motores REAIS que /api/generate-workout usa (generation-intelligence v2 +
// orchestrator v3 + plan-quality-validator + plan-postprocess), com os MESMOS
// parâmetros que a rota passa (ver route.ts:449-465 e 538-550). Sem banco/rede.
// Rodar: npx tsx scripts/methodology-audit/training/t01-generation-volume.ts
import { loadCatalog, record, inv, summary, readRepoFile } from './_lib';
import { autoSetTypes } from '../../../src/lib/edn/set-types';
import { buildGenerationIntelligence } from '../../../src/lib/edn/generation-intelligence';
import { orchestrateGenerationV3 } from '../../../src/lib/edn/workout-generation-orchestrator-v3';
import { computeEffectiveVolume, type MovementKind } from '../../../src/lib/edn/effective-muscle-volume-engine';
import { classifyPattern } from '../../../src/lib/edn/exercise-rotation-engine';
import { reorderPlan } from '../../../src/lib/edn/plan-postprocess';
import type { SnapshotSetRow } from '../../../src/lib/edn/athlete-training-snapshot';

const catalog = loadCatalog();
const NOW = Date.parse('2026-12-01T12:00:00Z');
const byName = (n: string) => { const e = catalog.find((c) => c.name === n); if (!e) throw new Error('sem ' + n); return e; };

// Tipos de série que a tela de execução cria por padrão (código real, importado
// de set-types.ts — antes extraído do .tsx por regex, o que quebrava a auditoria)

// Histórico sintético: cada exercício registrado como a tela grava (autoSetTypes) — linhas com set_type,
// mas a rota NÃO seleciona set_type (route.ts:417), então is_working_set fica undefined.
function history(exNames: string[], sessionsPerWeek: number, weeks: number, setsPerEx: number, withFlag: boolean): SnapshotSetRow[] {
  const rows: SnapshotSetRow[] = [];
  const types = autoSetTypes(setsPerEx);
  for (let w = 0; w < weeks; w++) for (let s = 0; s < sessionsPerWeek; s++) {
    const day = new Date(NOW - ((weeks - w) * 7 - s * 2) * 86400000).toISOString();
    exNames.forEach((n, i) => {
      if ((i + s) % 2 !== 0 && sessionsPerWeek > 2) return; // metade dos exercícios por sessão
      const e = byName(n);
      types.forEach((t) => rows.push({
        exercise_id: e.id, exercise_name: e.name, muscle_group: e.muscle_group, performed_at: day,
        weight_kg: t === 'aquecimento' ? 20 : t === 'feeder' ? 40 : 50 + w, reps: t === 'aquecimento' ? 12 : t === 'feeder' ? 5 : 10, rir: t === 'aquecimento' ? 4 : 2,
        ...(withFlag ? { is_working_set: !(t === 'aquecimento' || t === 'feeder') } : {}),
      }));
    });
  }
  return rows;
}

const HIST_EX = ['Supino Reto', 'Puxada Frontal', 'Agachamento', 'Remada Curvada', 'Desenvolvimento com Halteres', 'Rosca Direta', 'Tríceps Corda', 'Stiff', 'Elevação Lateral', 'Panturrilha em Pé'];
const candidates = catalog.map((c) => ({ id: c.id, name: c.name, muscle_group: c.muscle_group, equipment: c.equipment ?? 'machine', difficulty: 'intermediate', is_compound: undefined, objective_tags: undefined }));

interface Fx { id: string; label: string; exp: 'beginner' | 'intermediate' | 'advanced'; days: number; equipment?: string[]; weak?: string[]; declaredPriorities?: string[]; sets: SnapshotSetRow[] }
const fixtures: Fx[] = [
  { id: 'A', label: 'Iniciante hipertrofia 3 dias, sem histórico', exp: 'beginner', days: 3, sets: [] },
  { id: 'B', label: 'Intermediário hipertrofia 4 dias, 8 semanas de histórico', exp: 'intermediate', days: 4, sets: history(HIST_EX, 4, 8, 4, false) },
  { id: 'C', label: 'Avançado 5 dias, prioridade declarada peito', exp: 'advanced', days: 5, declaredPriorities: ['chest'], sets: history(HIST_EX, 5, 8, 5, false) },
  { id: 'D', label: 'Intermediário 2 dias/semana', exp: 'intermediate', days: 2, sets: history(HIST_EX, 2, 8, 3, false) },
  { id: 'E', label: 'Restrição de equipamento (casa: halteres + peso corporal), 3 dias', exp: 'intermediate', days: 3, equipment: ['dumbbell', 'bodyweight'], sets: [] },
];

const out: Record<string, unknown> = {};
for (const f of fixtures) {
  console.log(`\n=== Fixture ${f.id}: ${f.label}`);
  const g = buildGenerationIntelligence({
    profile: { sex: 'male', experience: f.exp, objective: 'hypertrophy', aesthetic_goal: null, days_per_week: f.days, available_equipment: f.equipment },
    sets: f.sets, candidates, weakPoints: f.weak ?? [], declaredPriorities: f.declaredPriorities ?? [], recovery: 'good', likedIds: [], dislikedIds: [], individualLandmarks: {}, nowMs: NOW,
  });
  // exatamente como a rota monta o v3 (route.ts:510-550)
  const volumeTargets: Record<string, number> = {}; const minFloor: Record<string, number> = {};
  for (const v of g.volumePlan) { volumeTargets[v.muscle_group] = v.target_weekly_sets; minFloor[v.muscle_group] = v.landmarks?.mev ?? 8; }
  const v3 = orchestrateGenerationV3({
    objective: 'hypertrophy', experience: f.exp,
    priorities: (f.declaredPriorities ?? []).map((mg) => ({ muscle_group: mg, userDeclared: true, isWeakPoint: false, aestheticGoalMatch: false, historicalResponse: null, stagnant: false, recoveryCapacity: 0.6, timeAvailability: 0.7, fatigue: 0.4, cardioLoad: 0 })),
    budget: { recoveryScore: null, hrvTrendPerWeek: null, sleepHours: null, acwr: null, recentWeeklySets: null, avgRir: null, sessionDurationMin: 60, weeklyFrequency: f.days, cardioSessionsPerWeek: 0, experience: f.exp, priorVolumeResponsePositive: null },
    volumeTargets, minFloor, plannedForVolume: [], plannedPatterns: [],
    safeExerciseIds: catalog.map((c) => c.id), forbiddenIds: [], restrictedIds: [],
  });
  const topEquip = g.topSuitable.map((t) => catalog.find((c) => c.id === t.id)!.equipment);
  const res = {
    split: g.split?.name, splitFreq: g.split?.weekly_frequency,
    volumePlan: g.volumePlan.map((v) => ({ m: v.muscle_group, current: v.current_weekly_sets, status: v.status, target: v.target_weekly_sets, freq: v.recommended_frequency, mev: v.landmarks.mev, mrv: v.landmarks.mrv })),
    topSuitable: g.topSuitable.slice(0, 8).map((t) => `${t.name}|${catalog.find((c) => c.id === t.id)!.equipment}|${t.score}`),
    priorityAllocations: v3.priorityAllocations, recoveryBudget: v3.recoveryBudget,
    v3Balanced: v3.balance.balanced, v3FloorViolations: v3.balance.floorViolations.length, v3Coverage: v3.coverage,
    promptBlockV3: v3.promptBlock,
  };
  out[f.id] = res;
  console.log(`  split=${res.split} | grupos com alvo de volume=${g.volumePlan.length} | v3.balanced=${res.v3Balanced} floorViolations=${res.v3FloorViolations} coverage=${v3.coverage.coveragePct}%`);
  console.log('  volume:', res.volumePlan.map((v) => `${v.m}:${v.current}->${v.target}(${v.status})`).join(' '));

  if (f.id === 'A' || f.id === 'E') inv(`${f.id}: atleta sem histórico recebe alvo de volume por músculo`, g.volumePlan.length > 0, `volumePlan vazio (snapshot.perMuscle só existe com histórico)`);
  if (f.equipment) inv(`${f.id}: candidatos top-20 respeitam equipamento disponível`, topEquip.every((e) => f.equipment!.includes(e)), `fora: ${topEquip.filter((e) => !f.equipment!.includes(e)).join(',')}`);
  inv(`${f.id}: bloco v3 enviado à IA não afirma desequilíbrio/padrões ausentes sem plano (plannedForVolume=[] na rota)`, v3.balance.balanced || g.volumePlan.length === 0 ? (v3.coverage.adequate || g.volumePlan.length === 0) : false,
    `balanced=${v3.balance.balanced}, floorViolations=${v3.balance.floorViolations.length}, coverage=${v3.coverage.coveragePct}% → prompt: "${v3.promptBlock.split('\n').filter((l) => /Equilíbrio|padrões/.test(l)).join(' / ').slice(0, 160)}"`);
  if (f.declaredPriorities) {
    // TR-12: a prioridade declarada muda o alvo (topo da faixa) e a frequência.
    const pa = v3.priorityAllocations.find((p) => p.muscle_group === 'chest');
    const semPrioridade = buildGenerationIntelligence({
      profile: { sex: 'male', experience: f.exp, objective: 'hypertrophy', aesthetic_goal: null, days_per_week: f.days, available_equipment: f.equipment },
      sets: f.sets, candidates, weakPoints: [], declaredPriorities: [], recovery: 'good', likedIds: [], dislikedIds: [], individualLandmarks: {}, nowMs: NOW,
    }).volumePlan.find((v) => v.muscle_group === 'chest');
    const comPrioridade = g.volumePlan.find((v) => v.muscle_group === 'chest');
    const mudou = !!comPrioridade && !!semPrioridade
      && (comPrioridade.target_weekly_sets > semPrioridade.target_weekly_sets
        || comPrioridade.recommended_frequency > semPrioridade.recommended_frequency
        || comPrioridade.status === 'over_mrv');
    inv(`${f.id}: prioridade declarada vira volume/frequência efetivos no plano determinístico`,
      mudou && comPrioridade!.is_declared_priority === true && comPrioridade!.target_weekly_sets <= comPrioridade!.landmarks.mrv,
      `${pa?.level} via ${pa?.interventionOrder.join('>')} | sem prioridade ${semPrioridade?.target_weekly_sets}x${semPrioridade?.recommended_frequency} → com prioridade ${comPrioridade?.target_weekly_sets}x${comPrioridade?.recommended_frequency} (status ${comPrioridade?.status}, MRV ${comPrioridade?.landmarks.mrv})`);
  }
}

// ── Volume histórico contado com e sem aquecimento (mesmo histórico de B) ──
{
  const sets = history(HIST_EX, 4, 8, 4, false), setsFlag = history(HIST_EX, 4, 8, 4, true);
  const p = { sex: 'male' as const, experience: 'intermediate' as const, objective: 'hypertrophy', aesthetic_goal: null, days_per_week: 4 };
  const g1 = buildGenerationIntelligence({ profile: p, sets, candidates, nowMs: NOW });
  const g2 = buildGenerationIntelligence({ profile: p, sets: setsFlag, candidates, nowMs: NOW });
  const chest1 = g1.volumePlan.find((v) => v.muscle_group === 'chest')!, chest2 = g2.volumePlan.find((v) => v.muscle_group === 'chest')!;
  console.log(`\n=== Volume histórico de peito (route: sem set_type) = ${chest1.current_weekly_sets} séries/sem; só efetivas = ${chest2.current_weekly_sets}`);
  out.warmupInHistory = { routeCount: chest1.current_weekly_sets, effectiveOnly: chest2.current_weekly_sets, statusRoute: chest1.status, statusEffective: chest2.status, targetRoute: chest1.target_weekly_sets, targetEffective: chest2.target_weekly_sets };
  // TR-06: a rota passou a selecionar set_type e a derivar is_working_set, então
  // a contagem da geração é a mesma do volume efetivo. Verifica as duas pontas:
  // o cálculo (com a flag) e a rota que a alimenta.
  const routeSrc = readRepoFile('src/app/api/generate-workout/route.ts');
  const rotaSelecionaTipo = /session_sets[\s\S]{0,600}set_type/.test(routeSrc) && /is_working_set:\s*isEffectiveSetType/.test(routeSrc);
  out.warmupInHistory = { ...(out.warmupInHistory as object), rotaSelecionaTipo };
  inv('Volume histórico usado na geração exclui aquecimento/feeder',
    rotaSelecionaTipo && chest2.current_weekly_sets < chest1.current_weekly_sets,
    `sem a flag conta ${chest1.current_weekly_sets}; com set_type (como a rota faz agora) ${chest2.current_weekly_sets}; rota seleciona set_type: ${rotaSelecionaTipo}`);
  // janela fixa de 90 dias: atleta com 2 semanas de histórico
  const short = history(HIST_EX, 4, 2, 4, true);
  const g3 = buildGenerationIntelligence({ profile: p, sets: short, candidates, nowMs: NOW });
  const c3 = g3.volumePlan.find((v) => v.muscle_group === 'chest')!;
  out.fixedWindow = { weeksOfHistory: 2, chestWeeklySetsComputed: c3.current_weekly_sets, status: c3.status };
  inv('Volume semanal não é diluído por janela fixa de 90 dias em atleta com 2 semanas de histórico', c3.current_weekly_sets >= 4, `peito = ${c3.current_weekly_sets} séries/sem calculadas; nas 2 semanas reais foram ~${(short.filter((r) => r.muscle_group === 'chest' && r.is_working_set).length / 2).toFixed(1)} séries efetivas/sem (snapshot divide por 90/7 semanas)`);
}

// ── Plano "da IA" sintético (fixture B) → validação v3 vs volume efetivo vs execução ──
{
  const plan = [
    { dayIndex: 0, exercises: [['Supino Reto', 4], ['Supino Inclinado', 3], ['Crucifixo', 3], ['Tríceps Corda', 3], ['Elevação Lateral', 3]] },
    { dayIndex: 1, exercises: [['Agachamento', 4], ['Leg Press 45°', 3], ['Stiff', 3], ['Cadeira Extensora', 3], ['Panturrilha em Pé', 3]] },
    { dayIndex: 2, exercises: [['Puxada Frontal', 4], ['Remada Curvada', 4], ['Rosca Direta', 3], ['Desenvolvimento com Halteres', 3], ['Face Pull', 3]] },
    { dayIndex: 3, exercises: [['Rosca Direta', 3], ['Cadeira Flexora', 3], ['Supino Reto', 3], ['Leg Press 45°', 3], ['Abdominal Crunch', 3]] },
  ].map((d) => ({ ...d, exercises: d.exercises.map(([n, s]) => ({ exerciseId: byName(n as string).id, sets: s as number, targetRir: 2 })) }));
  const meta = Object.fromEntries(catalog.map((c) => [c.id, { id: c.id, name: c.name, muscle_group: c.muscle_group, equipment: c.equipment, is_compound: undefined, difficulty: undefined }]));
  const reordered = reorderPlan(plan, { metaById: meta, priorityMuscles: ['chest'], objective: 'hypertrophy' });
  const orderDay0 = reordered[0].exercises.map((e) => meta[e.exerciseId].name);
  const orderDay3 = reordered[3].exercises.map((e) => meta[e.exerciseId].name);
  console.log('\n=== Ordem pós-processada dia 0:', orderDay0.join(' > '));
  console.log('=== Ordem pós-processada dia 3 (prioridade peito):', orderDay3.join(' > '));
  inv('Ordem: composto antes de isolado no mesmo músculo quando is_compound vem nulo (dado do catálogo ausente/nulo)', orderDay0.indexOf('Supino Reto') < orderDay0.indexOf('Crucifixo'), orderDay0.join(' > '));
  inv('Ordem: Leg Press antes de abdominal/isolados quando is_compound vem nulo', orderDay3.indexOf('Leg Press 45°') < orderDay3.indexOf('Abdominal Crunch'), orderDay3.join(' > '));
  // Variante: is_compound preenchido (heurística da auditoria por nome) — mostra que a ordem depende 100% do dado
  const COMP = /supino|agachamento|leg press|stiff|puxada|remada|desenvolvimento|terra|barra fixa|mergulho|hack|afundo|passada|b[uú]lgaro|hip thrust|eleva[cç][aã]o p[eé]lvica/i;
  const meta2 = Object.fromEntries(catalog.map((c) => [c.id, { ...meta[c.id], is_compound: COMP.test(c.name) }]));
  const r2 = reorderPlan(plan, { metaById: meta2, priorityMuscles: ['chest'], objective: 'hypertrophy' });
  const o0b = r2[0].exercises.map((e) => meta[e.exerciseId].name), o3b = r2[3].exercises.map((e) => meta[e.exerciseId].name);
  console.log('=== (variante is_compound preenchido) dia 0:', o0b.join(' > '), '| dia 3:', o3b.join(' > '));
  inv('Ordem com is_compound preenchido: composto antes de isolado', o0b.indexOf('Supino Reto') < o0b.indexOf('Crucifixo') && o3b.indexOf('Leg Press 45°') < o3b.indexOf('Abdominal Crunch'), `${o0b.join(' > ')} | ${o3b.join(' > ')}`);

  const forVol = plan.flatMap((d) => d.exercises.map((e) => { const c = meta[e.exerciseId]; const p = classifyPattern({ id: c.id, name: c.name, muscle_group: c.muscle_group, equipment: c.equipment }); return { muscle_group: c.muscle_group, pattern: (p.pattern === 'other' ? 'isolation' : p.pattern) as MovementKind, sets: e.sets }; }));
  const eff = computeEffectiveVolume(forVol);
  const executedEffective: Record<string, number> = {};
  for (const d of plan) for (const e of d.exercises) { const m = meta[e.exerciseId].muscle_group; const eff2 = autoSetTypes(e.sets).filter((t) => ['top', 'working', 'backoff'].includes(t)).length; executedEffective[m] = (executedEffective[m] ?? 0) + eff2; }
  const v3 = orchestrateGenerationV3({ objective: 'hypertrophy', experience: 'intermediate', priorities: [], budget: { recoveryScore: null, hrvTrendPerWeek: null, sleepHours: null, acwr: null, recentWeeklySets: null, avgRir: null, sessionDurationMin: 60, weeklyFrequency: 4, cardioSessionsPerWeek: 0, experience: 'intermediate', priorVolumeResponsePositive: null }, volumeTargets: { chest: 12, triceps: 10, biceps: 10, back: 14 }, minFloor: { chest: 10 }, plannedForVolume: [], plannedPatterns: [], safeExerciseIds: catalog.map((c) => c.id), forbiddenIds: [], restrictedIds: [] });
  // TR-10: o validador recebe o padrão de cada exercício e mede VOLUME EFETIVO,
  // a mesma métrica do alvo que o prompt manda à IA.
  const vDays = plan.map((d) => ({ exercises: d.exercises.map((e) => {
    const c = meta[e.exerciseId];
    const pat = classifyPattern({ id: c.id, name: c.name, muscle_group: c.muscle_group, equipment: c.equipment });
    return { exerciseId: e.exerciseId, muscle_group: c.muscle_group, sets: e.sets, pattern: (pat.pattern === 'other' ? 'isolation' : pat.pattern) as MovementKind };
  }) }));
  const val = v3.validate(vDays);
  const table = ['chest', 'triceps', 'biceps', 'back', 'shoulders', 'legs', 'glutes'].map((m) => ({ m, prescritas_diretas: eff.direct[m] ?? 0, efetivo_com_indireto: eff.effective[m] ?? 0, efetivas_apos_execucao: executedEffective[m] ?? 0 }));
  console.log('\n=== Volume semanal do plano B (séries):'); console.table(table);
  console.log('validator issues:', val.validation.issues.map((i) => i.message).join(' | ') || '(nenhum)');
  out.planB = { order: { day0: orderDay0, day3: orderDay3 }, volume: table, validatorIssues: val.validation.issues, equilibrium: val.equilibrium };
  const tri = table.find((t) => t.m === 'triceps')!;
  // Com alvo de tríceps 10 e 9,2 séries EFETIVAS, não há issue de volume; se o
  // validador ainda somasse só as 3 diretas, reprovaria "fora do alvo".
  const triIssue = val.validation.issues.find((x) => x.stage === 'volume' && /triceps/.test(x.message));
  out.validatorMetric = { triDireto: tri.prescritas_diretas, triEfetivo: tri.efetivo_com_indireto, issue: triIssue?.message ?? null };
  inv('Validador pós-IA usa a mesma métrica do alvo (efetivo com indireto)', !triIssue,
    `tríceps direto=${tri.prescritas_diretas} efetivo=${tri.efetivo_com_indireto} (alvo 10) → issue: ${triIssue?.message ?? 'nenhuma'}`);
  const ch = table.find((t) => t.m === 'chest')!;
  inv('Séries prescritas pelo gerador = séries efetivas executadas (sem conversão silenciosa em aquecimento)', ch.prescritas_diretas === ch.efetivas_apos_execucao, `peito: prescritas ${ch.prescritas_diretas} → efetivas na execução ${ch.efetivas_apos_execucao}`);
  // duração estimada (estimativa da AUDITORIA: 40 s/série + descanso prescrito; a app não calcula)
  const restC = 120, restI = 75;
  const durations = plan.map((d) => Math.round(d.exercises.reduce((a, e) => { const c = meta[e.exerciseId]; const p = classifyPattern({ id: c.id, name: c.name, muscle_group: c.muscle_group, equipment: c.equipment }); const rest = p.pattern === 'isolation' || p.pattern === 'other' ? restI : restC; return a + e.sets * (40 + rest); }, 0) / 60));
  out.planB_estimatedMinutes_auditEstimate = durations;
  console.log('duração estimada (estimativa da auditoria, min):', durations.join(', '));
}

record('t01-generation-volume', out);
summary('t01-generation-volume');
