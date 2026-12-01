// t02 — Classificação de séries: gerador × execução × motores de carga/volume/descanso.
// Código real: autoSetTypes/defaultSets (tela de execução, extraídos por regex),
// prescribeLoads (load-intelligence), set-type-engine, session-rest-integration,
// workout-summary, methodology-validator. Sem banco/rede.
// Rodar: npx tsx scripts/methodology-audit/training/t02-set-classification.ts
import { extractAndTranspile, record, inv, summary } from './_lib';
import { prescribeLoads } from '../../../src/lib/edn/load-intelligence';
import { computeEffectiveStimulus, isEffectiveSetType as engineIsEffective } from '../../../src/lib/edn/set-type-engine';
import { isEffectiveSetType as uiIsEffective, toEngineSetType } from '../../../src/lib/edn/session-rest-integration';
import { summarizeWorkout } from '../../../src/lib/ui/workout-summary';
import { validatePrescription } from '../../../src/lib/edn-methodology/methodology-validator';
import { evaluateAdditionalSet } from '../../../src/lib/edn/additional-set-engine';

const PAGE = 'src/app/app/treinos/[id]/executar/page.tsx';
const js = extractAndTranspile(PAGE, 'function autoSetTypes', /\n}\n/) + '\n' + extractAndTranspile(PAGE, 'function defaultSets', /\n}\n/);
// eslint-disable-next-line no-new-func
const { autoSetTypes, defaultSets } = new Function(js + '\nreturn { autoSetTypes, defaultSets };')() as {
  autoSetTypes: (n: number) => string[]; defaultSets: (n: number, w: number | null) => { setType: string; rir: string; plannedRir: string }[];
};

const out: Record<string, unknown> = {};

// 1) Conversão das N séries prescritas pelo gerador em tipos na execução
const conv = [1, 2, 3, 4, 5, 6].map((n) => {
  const t = autoSetTypes(n); const d = defaultSets(n, null);
  const eff = t.filter((x) => uiIsEffective(x)).length;
  return { prescritas: n, tipos: t.join(','), efetivas: eff, pctEfetivas: Math.round((eff / n) * 100), rirPadrao: d.map((s) => s.rir).join(',') };
});
console.log('=== Séries prescritas (workout_exercises.sets) → tipos criados na execução (sem workout_exercise_sets)'); console.table(conv);
out.conversion = conv;
inv('Execução preserva como efetivas as séries que o gerador contou como volume', conv.every((c) => c.efetivas === c.prescritas), conv.map((c) => `${c.prescritas}→${c.efetivas}`).join(' '));
inv('Isolado/iniciante não recebe Top Set automático', !autoSetTypes(3).includes('top'), `autoSetTypes(3)=${autoSetTypes(3)} vale para TODO exercício, inclusive Elevação Lateral de iniciante (não recebe nível/tipo)`);
inv('RIR planejado padrão depende de nível/exercício (iniciante composto ≥ 3)', false, `defaultSets fixa RIR 2 para top/working de qualquer atleta (page.tsx:121-124); generator/notes não persistem RIR (treinos/[id]/page.tsx:384 grava notes:"")`);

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
  const p = prescribeLoads({ history: [{ weightKg: 80, reps: 10, rir: 2, dateMs: 1 }], repsMin: 8, repsMax: 12, isCompound: true, workingSetsCount: Math.max(1, sets - 1), recoveryCategory: 'good' })!;
  const kinds = p.sets.map((s) => `${s.kind}:${s.weightKg}x${s.reps}@RIR${s.targetRir}`);
  const ui = autoSetTypes(sets);
  console.log(`\nworkout_exercises.sets=${sets} → prescribe-loads gera ${p.sets.length} séries: ${kinds.join(' | ')}`);
  console.log(`  tela mostra ${ui.length} linhas: ${ui.join(', ')}`);
  out[`loads_${sets}`] = { prescribeLoads: kinds, uiRows: ui };
  inv(`sets=${sets}: nº de séries da prescrição de carga = nº de linhas na execução`, p.sets.length === ui.length, `${p.sets.length} vs ${ui.length} (route prescribe-loads usa workingSetsCount = sets-1, page usa autoSetTypes)`);
  inv(`sets=${sets}: prescrição de carga tem Back-off quando "Top Set + Back-off" é prometido ao avançado`, p.sets.some((s) => (s.kind as string) === 'backoff'), 'load-intelligence só emite aquecimento/feeder/top/working');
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
const add = evaluateAdditionalSet({ requestedSetType: 'working', topSetKg: 80, completedSets: [{ kind: 'top', weightKg: 80, reps: 8, rir: 1 }, { kind: 'working', weightKg: 72.5, reps: 9, rir: 1 }], muscleWeeklySets: 1, estimatedMrv: 22, recoveryScore: 70, repsMin: 8, repsMax: 12 });
out.additionalSet = add;
inv('Série extra considera volume SEMANAL real do músculo e MRV individual', false, `tela passa muscleWeeklySets = séries working do exercício na sessão (page.tsx:200-203), MRV fixo 22 e recoveryScore fixo 70 → decisão: ${add.warningLevel}/${add.reason}`);

record('t02-set-classification', out);
summary('t02-set-classification');
