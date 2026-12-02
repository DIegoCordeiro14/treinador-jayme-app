// t02 — Classificação de séries: gerador × execução × motores de carga/volume/descanso.
// Código real: autoSetTypes/defaultSets (tela de execução, extraídos por regex),
// prescribeLoads (load-intelligence), set-type-engine, session-rest-integration,
// workout-summary, methodology-validator. Sem banco/rede.
// Rodar: npx tsx scripts/methodology-audit/training/t02-set-classification.ts
import { record, inv, summary } from './_lib';
import { prescribeLoads } from '../../../src/lib/edn/load-intelligence';
import { computeEffectiveStimulus, isEffectiveSetType as engineIsEffective } from '../../../src/lib/edn/set-type-engine';
import { isEffectiveSetType as uiIsEffective, toEngineSetType } from '../../../src/lib/edn/session-rest-integration';
import { summarizeWorkout } from '../../../src/lib/ui/workout-summary';
import { validatePrescription } from '../../../src/lib/edn-methodology/methodology-validator';
import { evaluateAdditionalSet } from '../../../src/lib/edn/additional-set-engine';
import { landmarksFor } from '../../../src/lib/edn/muscle-volume-intelligence';

// TR-17: autoSetTypes/defaultSets saíram de dentro da página para set-types.ts.
// A auditoria as lia por regex do .tsx — e quebrava a cada mudança de formatação
// (foi assim que t01/t02 ficaram sem rodar). Agora importa o código real.
import { autoSetTypes, defaultSets } from '../../../src/lib/edn/set-types';

const out: Record<string, unknown> = {};

// 1) Conversão das N séries prescritas pelo gerador em tipos na execução
const conv = [1, 2, 3, 4, 5, 6].map((n) => {
  const t = autoSetTypes(n); const d = defaultSets(n);
  const eff = t.filter((x) => uiIsEffective(x)).length;
  return { prescritas: n, tipos: t.join(','), efetivas: eff, pctEfetivas: Math.round((eff / n) * 100), rirPadrao: d.map((s) => s.plannedRir).join(','), rirRelatado: d.map((s) => s.rir === '' ? 'vazio' : s.rir).join(',') };
});
console.log('=== Séries prescritas (workout_exercises.sets) → tipos criados na execução (sem workout_exercise_sets)'); console.table(conv);
out.conversion = conv;
inv('Execução preserva como efetivas as séries que o gerador contou como volume', conv.every((c) => c.efetivas === c.prescritas), conv.map((c) => `${c.prescritas}→${c.efetivas}`).join(' '));
// TR-05: o tipo de série passou a receber contexto (isolado × composto, nível).
const isoIniciante = autoSetTypes(3, { isCompound: false, experience: 'beginner' });
const compAvancado = autoSetTypes(3, { isCompound: true, experience: 'advanced' });
inv('Isolado/iniciante não recebe Top Set automático', !isoIniciante.includes('top'),
  `isolado+iniciante=${isoIniciante.join(',')} | composto+avançado=${compAvancado.join(',')}`);
const rirIniciante = defaultSets(3, { isCompound: true, experience: 'beginner' }).filter((x) => x.setType !== 'aquecimento' && x.setType !== 'feeder');
const rirAvancado = defaultSets(3, { isCompound: true, experience: 'advanced' }).filter((x) => x.setType !== 'aquecimento' && x.setType !== 'feeder');
inv('RIR planejado padrão depende de nível/exercício (iniciante composto ≥ 3)',
  rirIniciante.every((x) => Number(x.plannedRir) >= 3) && rirAvancado.some((x) => Number(x.plannedRir) <= 2),
  `iniciante=${rirIniciante.map((x) => x.plannedRir).join(',')} avançado=${rirAvancado.map((x) => x.plannedRir).join(',')}`);
// TR-04: o RIR RELATADO nasce vazio — "confirmou 2" deixa de ser indistinguível de "não tocou".
inv('RIR relatado começa vazio (não pré-enchido com o planejado)',
  defaultSets(4).every((x) => x.rir === ''), `rir=${defaultSets(4).map((x) => x.rir === '' ? 'vazio' : x.rir).join(',')}`);
// TR-03: quando o plano traz a estrutura de séries, ela manda.
const doPlano = defaultSets(3, { isCompound: true, experience: 'advanced', prescribed: [
  { setType: 'top', targetRir: 1 }, { setType: 'backoff', targetRir: 3 }, { setType: 'working', targetRir: 2 }] });
inv('Estrutura de séries do plano (workout_exercise_sets) sobrepõe o padrão',
  doPlano.map((x) => x.setType).join(',') === 'top,backoff,working' && doPlano[0].plannedRir === '1',
  doPlano.map((x) => `${x.setType}:RIR${x.plannedRir}`).join(' '));

// 2) Vocabulário de tipos: UI/banco × motores
const vocab = ['aquecimento', 'warmup', 'feeder', 'top', 'topset', 'top_set', 'working', 'backoff', 'corrective'].map((t) => ({
  tipo: t, ui_session_rest: uiIsEffective(t), toEngine: toEngineSetType(t), set_type_engine: (() => { try { return engineIsEffective(t as never); } catch { return 'erro'; } })(),
}));
console.log('\n=== Mesmo rótulo, motores diferentes'); console.table(vocab);
out.vocab = vocab;
const aq = vocab.find((v) => v.tipo === 'aquecimento')!;
inv('set-type-engine reconhece o rótulo gravado no banco ("aquecimento") como não efetivo', aq.set_type_engine === false, `set-type-engine.isEffectiveSetType("aquecimento") = ${aq.set_type_engine} (cai no default "working")`);

// 3) Prescrição de cargas (prescribe-loads) × linhas da tela
for (const sets of [3, 4]) {
  // TR-19: a prescrição recebe as LINHAS da sessão (setPlan) e cobre exatamente elas.
  const ui = autoSetTypes(sets, { isCompound: true, experience: 'advanced' });
  const p = prescribeLoads({ history: [{ weightKg: 80, reps: 10, rir: 2, dateMs: 1 }], repsMin: 8, repsMax: 12, isCompound: true, workingSetsCount: Math.max(1, sets - 1), setPlan: ui, experience: 'advanced', recoveryCategory: 'good' })!;
  const kinds = p.sets.map((s) => `${s.kind}:${s.weightKg}x${s.reps}@RIR${s.targetRir}`);
  console.log(`\nworkout_exercises.sets=${sets} → prescribe-loads gera ${p.sets.length} séries: ${kinds.join(' | ')}`);
  console.log(`  tela mostra ${ui.length} linhas: ${ui.join(', ')}`);
  out[`loads_${sets}`] = { prescribeLoads: kinds, uiRows: ui };
  inv(`sets=${sets}: nº de séries da prescrição de carga = nº de linhas na execução`, p.sets.length === ui.length, `${p.sets.length} vs ${ui.length} (route prescribe-loads usa workingSetsCount = sets-1, page usa autoSetTypes)`);
  // Back-off é prescrito pelo plano: quando a linha existe, a carga vem com ela.
  const comBackoff = prescribeLoads({ history: [{ weightKg: 80, reps: 10, rir: 2, dateMs: 1 }], repsMin: 8, repsMax: 12, isCompound: true,
    workingSetsCount: 1, setPlan: ['aquecimento', 'feeder', 'top', 'backoff', 'working'], experience: 'advanced', recoveryCategory: 'good' })!;
  inv(`sets=${sets}: prescrição de carga tem Back-off quando "Top Set + Back-off" é prometido ao avançado`,
    comBackoff.sets.some((s) => (s.kind as string) === 'backoff') && comBackoff.sets.length === 5,
    comBackoff.sets.map((s) => `${s.kind}:${s.weightKg}`).join(' '));
}

// 4) Volume na tela de resumo vs tonelagem
const sum = summarizeWorkout([{ name: 'Supino', exerciseId: 'x', isometric: false, previousBestKg: 80, sets: [
  { setType: 'aquecimento', weight: '40', reps: '12', rir: '4', completed: true }, { setType: 'feeder', weight: '60', reps: '5', rir: '3', completed: true },
  { setType: 'top', weight: '82.5', reps: '8', rir: '2', completed: true }, { setType: 'working', weight: '75', reps: '10', rir: '2', completed: true } ] }]);
out.summary = sum;
console.log(`\nResumo: efetivas=${sum.effectiveSets} de ${sum.setsDone}; volumeKg=${sum.volumeKg} (inclui aquecimento/feeder)`);
inv('Resumo conta só working/top/back-off como séries efetivas', sum.effectiveSets === 2);

// 5) Validador metodológico (registry) — RIR 0 fora de top
const chk = validatePrescription({ setType: 'working', countsAsEffective: true, targetRir: 0, experience: 'intermediate', isCompound: true, restSeconds: 120 });
out.validatorRir0 = chk;
inv('methodology-validator reprova RIR 0 universal em working', chk.some((c) => c.ruleId === 'rir.no_universal_failure' && !c.ok), JSON.stringify(chk));
const ws = computeEffectiveStimulus([{ setType: 'warmup', directMuscle: true }, { setType: 'top', directMuscle: true }, { setType: 'backoff', directMuscle: true }]);
inv('set-type-engine (motor correto, mas sem chamador) conta 2 efetivas em warmup+top+backoff', ws.effectiveDirectSets === 2);

// 6) Série adicional: contexto que a tela passa
// TR-25: a tela passa agora o volume EFETIVO da semana no músculo e o MRV do
// músculo pelo nível (landmarksFor), não 1 série do exercício e MRV fixo 22.
const feitas = [{ kind: 'top', weightKg: 80, reps: 8, rir: 1 }, { kind: 'working', weightKg: 72.5, reps: 9, rir: 1 }];
const lmPeito = landmarksFor('chest', 'intermediate');
const add = evaluateAdditionalSet({ requestedSetType: 'working', topSetKg: 80, completedSets: feitas,
  muscleWeeklySets: 20, estimatedMrv: lmPeito.mrv, recoveryScore: 50, repsMin: 8, repsMax: 12 });
const addFolga = evaluateAdditionalSet({ requestedSetType: 'working', topSetKg: 80, completedSets: feitas,
  muscleWeeklySets: 6, estimatedMrv: lmPeito.mrv, recoveryScore: 80, repsMin: 8, repsMax: 12 });
out.additionalSet = { noTeto: add, comFolga: addFolga, mrvPeito: lmPeito.mrv };
inv('Série extra considera volume SEMANAL real do músculo e MRV individual',
  lmPeito.mrv !== 22 && add.warningLevel !== 'none' && addFolga.warningLevel === 'none',
  `MRV peito=${lmPeito.mrv} | 20 séries/sem → ${add.warningLevel} | 6 séries/sem → ${addFolga.warningLevel}`);

record('t02-set-classification', out);
summary('t02-set-classification');
