// Auditoria metodológica — DESCANSO ADAPTATIVO (frente 06).
// Cenários sintéticos chamando os motores REAIS (sem banco/rede).
// Rodar: npx tsx scripts/methodology-audit/rest/rest-scenarios.ts
import { prescribeRest, type ExerciseRestMeta } from '../../../src/lib/edn/adaptive-rest-engine';
import {
  prescribeSessionRest, exerciseRestMeta, estimateSessionFatigue, toEngineSetType,
  pendingRestFrom, closeRestOutcome, classifyPerformanceChange,
  type SessionSetLite,
} from '../../../src/lib/edn/session-rest-integration';
import { learnRestPreference, type RestObservation } from '../../../src/lib/edn/rest-response-profile';

let pass = 0, fail = 0;
const results: string[] = [];
function check(id: string, desc: string, cond: boolean, detail: string) {
  const tag = cond ? 'OK  ' : 'ACHADO';
  if (cond) pass++; else fail++;
  const line = `[${tag}] ${id} ${desc} :: ${detail}`;
  results.push(line); console.log(line);
}
function show(label: string, v: unknown) { console.log(`  · ${label}: ${JSON.stringify(v)}`); }

const S = (setType: string, weight: string, reps: string, rir: string, plannedRir: string | null, completed = true): SessionSetLite =>
  ({ setType, weight, reps, rir, plannedRir, completed });
// RS-08: a mesma série, com técnica marcada.
const T = (setType: string, weight: string, reps: string, rir: string, plannedRir: string | null, technique: string, completed = true): SessionSetLite =>
  ({ setType, weight, reps, rir, plannedRir, completed, technique });
import * as fs from 'fs';
import * as path from 'path';
const readRepoFile = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', '..', '..', rel), 'utf8');

const SQUAT = { name: 'Agachamento livre', muscle_group: 'legs', equipment: 'barbell', difficulty: 'advanced', is_compound: true };
const LEGPRESS = { name: 'Leg press 45', muscle_group: 'legs', equipment: 'machine', difficulty: 'beginner', is_compound: true };
const ROW = { name: 'Remada baixa na polia', muscle_group: 'back', equipment: 'cable', difficulty: 'beginner', is_compound: true };
const CURL = { name: 'Rosca direta', muscle_group: 'biceps', equipment: 'barbell', difficulty: 'beginner', is_compound: false };
const LATRAISE = { name: 'Elevação lateral', muscle_group: 'shoulders', equipment: 'dumbbell', difficulty: 'beginner', is_compound: false };
const UNKNOWN_COMPOUND = { name: 'Movimento X', muscle_group: 'other', equipment: null, difficulty: null, is_compound: true };

function run(ex: typeof SQUAT, sets: SessionSetLite[], idx: number, effDone = 4, obs: RestObservation[] = []) {
  return prescribeSessionRest({ exerciseId: 'ex1', exercise: ex, sets, completedIdx: idx, effectiveSetsDoneInSession: effDone, observations: obs });
}

console.log('\n=== Metadados derivados por exercício (exerciseRestMeta) ===');
for (const e of [SQUAT, LEGPRESS, ROW, CURL, LATRAISE, UNKNOWN_COMPOUND]) show(e.name, exerciseRestMeta(e));
const mSquat = exerciseRestMeta(SQUAT), mLeg = exerciseRestMeta(LEGPRESS), mRow = exerciseRestMeta(ROW);

// ── C1 Top set RIR 0 no agachamento → back-off ──────────────────────────────
console.log('\n=== C1 Top set agachamento RIR 0 (planejado 1) → back-off ===');
const c1 = run(SQUAT, [S('aquecimento','60','8','5','4'), S('feeder','100','3','4','3'), S('top','140','5','0','1'), S('backoff','125','8','','2', false)], 2);
show('prescrição', c1.prescription);
check('C1a', 'top RIR0 recebe descanso >= 180 s', c1.prescription.recommendedSeconds >= 180, `${c1.prescription.recommendedSeconds}s`);
const c1b = run(SQUAT, [S('top','140','5','0','0'), S('backoff','125','8','','2', false)], 0);
show('top RIR0 planejado 0 (sem desvio)', c1b.prescription.recommendedSeconds);

// ── C2 Back-off → back-off ──────────────────────────────────────────────────
console.log('\n=== C2 Back-off (RIR 2 = plano) → back-off ===');
const c2 = run(SQUAT, [S('top','140','5','1','1'), S('backoff','125','8','2','2'), S('backoff','125','','','2', false)], 1);
show('prescrição', c2.prescription);
check('C2', 'back-off após top recebe descanso diferente do top (motor distingue tipo)', c2.prescription.recommendedSeconds !== c1b.prescription.recommendedSeconds,
  `backoff=${c2.prescription.recommendedSeconds}s vs top(RIR0 plan0)=${c1b.prescription.recommendedSeconds}s`);

const topR2 = run(SQUAT, [S('top','140','5','2','2'), S('backoff','125','','','2', false)], 0).prescription.recommendedSeconds;
const boR2 = run(SQUAT, [S('backoff','125','8','2','2'), S('backoff','125','','','2', false)], 0).prescription.recommendedSeconds;
check('C2b', 'com o MESMO RIR, top e back-off recebem descansos diferentes', topR2 !== boR2, `top RIR2=${topR2}s, back-off RIR2=${boR2}s (diferença do C2 vem só do RIR)`);

// ── C3 Feeder → top ─────────────────────────────────────────────────────────
console.log('\n=== C3 Feeder (agachamento) → top set ===');
const c3 = run(SQUAT, [S('feeder','100','3','4','3'), S('top','140','','','1', false)], 0);
show('prescrição', c3.prescription);
check('C3a', 'feeder→top: próxima série efetiva muda o tempo (regra preserve_next_effective)',
  (() => { const alt = run(SQUAT, [S('feeder','100','3','4','3'), S('feeder','110','','','3', false)], 0); return alt.prescription.recommendedSeconds !== c3.prescription.recommendedSeconds; })(),
  `feeder→top=${c3.prescription.recommendedSeconds}s; feeder→feeder=${run(SQUAT, [S('feeder','100','3','4','3'), S('feeder','110','','','3', false)], 0).prescription.recommendedSeconds}s`);
check('C3b', 'feeder→top em multiarticular pesado >= 90 s', c3.prescription.recommendedSeconds >= 90, `${c3.prescription.recommendedSeconds}s`);

// ── C4 Aquecimento → feeder (tela não abre timer) ───────────────────────────
console.log('\n=== C4 Aquecimento → feeder ===');
const c4 = run(SQUAT, [S('aquecimento','60','8','5','4'), S('feeder','100','','','3', false)], 0);
show('motor (a tela NÃO chama: page.tsx:562 "Sem timer após aquecimento")', c4.prescription.recommendedSeconds);

// ── C5 Monoarticular RIR 2 ──────────────────────────────────────────────────
console.log('\n=== C5 Rosca direta working RIR 2 (=plano) → working ===');
const c5 = run(CURL, [S('working','30','10','2','2'), S('working','30','','','2', false)], 0);
show('prescrição', c5.prescription);
const c5r0 = run(CURL, [S('working','30','12','0','2'), S('working','30','','','2', false)], 0);
const c5r4 = run(CURL, [S('working','30','8','4','2'), S('working','30','','','2', false)], 0);
show('rosca RIR0 (plano 2)', c5r0.prescription.recommendedSeconds);
show('rosca RIR4 (plano 2) — esforço ABAIXO do plano', c5r4.prescription.recommendedSeconds);
check('C5', 'RIR acima do planejado (série mais fácil) reduz descanso', c5r4.prescription.recommendedSeconds < c5.prescription.recommendedSeconds,
  `RIR4=${c5r4.prescription.recommendedSeconds}s vs RIR2=${c5.prescription.recommendedSeconds}s`);

// ── C6 Faixa de reps e carga relativa ───────────────────────────────────────
console.log('\n=== C6 Sensibilidade a reps/carga (agachamento working, RIR=plano) ===');
const heavy = run(SQUAT, [S('working','160','3','2','2'), S('working','160','','','2', false)], 0).prescription.recommendedSeconds;
const light = run(SQUAT, [S('working','80','20','2','2'), S('working','80','','','2', false)], 0).prescription.recommendedSeconds;
check('C6', 'série de 3 reps pesada descansa diferente de série de 20 reps leve', heavy !== light, `3 reps@160=${heavy}s, 20 reps@80=${light}s`);

// ── C7 Demanda sistêmica entre multiarticulares ─────────────────────────────
console.log('\n=== C7 Demanda sistêmica entre compostos (mesma série working RIR=plano) ===');
const pr = (m: ExerciseRestMeta) => prescribeRest(m, { setType: 'working', plannedRir: 2, actualRir: 2, reps: 8, load: 100 }, { setType: 'working', isEffective: true }, { level: 0.2 }).recommendedSeconds;
const tSquat = pr(mSquat), tLeg = pr(mLeg), tRow = pr(mRow);
show('agachamento/leg press/remada', { tSquat, tLeg, tRow });
check('C7', 'systemicDemand diferencia compostos (agachamento x remada)', pr({ ...mSquat, technicalDifficulty: 0.5 }) !== pr({ ...mRow, technicalDifficulty: 0.5 }),
  `mesma dificuldade: agach=${pr({ ...mSquat, technicalDifficulty: 0.5 })}s remada=${pr({ ...mRow, technicalDifficulty: 0.5 })}s`);

// ── C8 Rest-pause / drop set ────────────────────────────────────────────────
console.log('\n=== C8 Técnicas especiais ===');
// RS-08: a técnica da série agora é marcável na execução e persistida em
// session_sets.technique (migração 20261202_auditoria_metodologia_pendencias).
const rp = run(CURL, [T('working','30','10','0','0','rest_pause'), T('working','30','','','0','rest_pause', false)], 0);
show('rest-pause marcado na série', rp.prescription.recommendedSeconds);
check('C8a', 'rest-pause recebe pausa intra-série de 10–20 s', rp.prescription.recommendedSeconds >= 10 && rp.prescription.recommendedSeconds <= 20, `${rp.prescription.recommendedSeconds}s`);
const ds = run(CURL, [T('working','30','10','0','0','drop_set'), T('working','20','','','0','drop_set', false)], 0);
check('C8b', 'drop set recebe 0 s entre reduções', ds.prescription.recommendedSeconds === 0, `${ds.prescription.recommendedSeconds}s`);
// sem técnica marcada, o descanso é o normal do bloco (comportamento de antes)
const semTec = run(CURL, [S('working','30','10','0','0'), S('working','30','','','0', false)], 0);
show('mesma série SEM técnica marcada', semTec.prescription.recommendedSeconds);
// a tela marca e persiste a técnica?
const telaExec = readRepoFile('src/app/app/treinos/[id]/executar/page.tsx');
check('C8c', 'a execução permite marcar a técnica e a persiste',
  /cycleTechnique/.test(telaExec) && /session_sets'\)\.update\(\{ technique/.test(telaExec),
  `marcação: ${/cycleTechnique/.test(telaExec)} · persistência: ${/session_sets'\)\.update\(\{ technique/.test(telaExec)}`);
show('tipo de série desconhecido "rest_pause" mapeia para', toEngineSetType('rest_pause'));
show('tipo "drop" mapeia para', toEngineSetType('drop'));

// ── C9 Fadiga acumulada (sessão longa) ──────────────────────────────────────
console.log('\n=== C9 Fadiga acumulada: mesma série (rosca working RIR=plano) ao longo da sessão ===');
const fat: Record<number, string> = {};
for (const n of [0, 6, 12, 16, 17, 24, 40]) {
  const r = run(CURL, [S('working','30','10','2','2'), S('working','30','','','2', false)], 0, n);
  fat[n] = `${r.prescription.recommendedSeconds}s (fadiga ${r.fatigueLevel.toFixed(2)})`;
}
show('séries efetivas feitas → descanso', fat);
check('C9', 'fadiga cresce de forma gradual (não degrau único)', run(CURL, [S('working','30','10','2','2'), S('working','30','','','2', false)], 0, 12).prescription.recommendedSeconds
  !== run(CURL, [S('working','30','10','2','2'), S('working','30','','','2', false)], 0, 0).prescription.recommendedSeconds, `0→${fat[0]}, 12→${fat[12]}, 16→${fat[16]}, 17→${fat[17]}`);
show('estimateSessionFatigue(17), (24)', [estimateSessionFatigue(17), estimateSessionFatigue(24)]);

// ── C10 Usuário que sempre estende ──────────────────────────────────────────
console.log('\n=== C10 Usuário que sempre estende (+30 s × 2) e mantém rendimento ===');
const base10 = run(SQUAT, [S('working','120','8','2','2'), S('working','120','','','2', false)], 1 - 1, 4);
const pres = base10.prescription.recommendedSeconds;
const obsExt: RestObservation[] = Array.from({ length: 8 }, () => ({ exerciseId: 'ex1', setType: 'working', restActualSeconds: pres + 60, previousReps: 8, nextReps: 8, previousLoad: 120, nextLoad: 120, previousRir: 2, nextRir: 2 }));
const after4 = run(SQUAT, [S('working','120','8','2','2'), S('working','120','','','2', false)], 0, 4, obsExt.slice(0, 4));
const after8 = run(SQUAT, [S('working','120','8','2','2'), S('working','120','','','2', false)], 0, 4, obsExt);
show('sem histórico', pres);
show('após 4 obs (+60 s)', { rec: after4.prescription.recommendedSeconds, learned: after4.learning, conf: after4.prescription.confidence });
show('após 8 obs (+60 s)', { rec: after8.prescription.recommendedSeconds, conf: after8.prescription.confidence });
check('C10a', 'ajuste manual do usuário realimenta a prescrição', after8.prescription.recommendedSeconds > pres, `${pres}s → ${after8.prescription.recommendedSeconds}s`);
check('C10b', 'converge para o descanso que o usuário de fato usa', Math.abs(after8.prescription.recommendedSeconds - (pres + 60)) <= 5,
  `alvo ${pres + 60}s, recomendado ${after8.prescription.recommendedSeconds}s (puxa só 50% — nunca converge)`);
// sessão seguinte iterando: a prescrição sobe, o usuário estende de novo → deriva?
let rec = pres; const drift: number[] = [rec];
for (let s = 0; s < 6; s++) {
  const obs = Array.from({ length: 8 }, () => ({ exerciseId: 'ex1', setType: 'working', restActualSeconds: rec + 60, previousReps: 8, nextReps: 8, previousLoad: 120, nextLoad: 120, previousRir: 2, nextRir: 2 }));
  rec = run(SQUAT, [S('working','120','8','2','2'), S('working','120','','','2', false)], 0, 4, obs).prescription.recommendedSeconds; drift.push(rec);
}
show('deriva sessão a sessão (usuário sempre +60 s)', drift);
check('C10c', 'aprendizado tem teto/estabilidade contra deriva', drift[drift.length - 1] < 420, `trajetória ${drift.join('→')}`);

// ── C11 Usuário que pula o timer e mesmo assim mantém (registro enviesado) ───
console.log('\n=== C11 Pular descanso imediatamente (actual ~3 s) e manter reps ===');
const obsSkip: RestObservation[] = Array.from({ length: 6 }, () => ({ exerciseId: 'ex1', setType: 'working', restActualSeconds: 3, previousReps: 8, nextReps: 8, previousLoad: 120, nextLoad: 120, previousRir: 2, nextRir: 2 }));
const c11 = run(SQUAT, [S('working','120','8','2','2'), S('working','120','','','2', false)], 0, 4, obsSkip);
show('aprendido / recomendado', { learned: c11.learning.learnedPreferredSeconds, rec: c11.prescription.recommendedSeconds });
check('C11', 'observação de 3 s (pulo de timer) é descartada como implausível', c11.learning.learnedPreferredSeconds == null || c11.learning.learnedPreferredSeconds > 30,
  `learned=${c11.learning.learnedPreferredSeconds}s, rec=${c11.prescription.recommendedSeconds}s`);

// ── C12 Top set nunca aprende (par top→back-off tem carga diferente) ────────
console.log('\n=== C12 Aprendizado para top set ===');
const pend = pendingRestFrom('ex1', S('top','140','5','0','1'), 200);
const closed = closeRestOutcome({ ...pend, actualSeconds: 210 }, 'ex1', S('backoff','125','8','2','2'));
show('par top→back-off', closed?.performanceChange);
const topObs: RestObservation[] = Array.from({ length: 10 }, () => ({ exerciseId: 'ex1', setType: 'top', restActualSeconds: 210, previousReps: 5, nextReps: 8, previousLoad: 140, nextLoad: 125, previousRir: 0, nextRir: 2 }));
const lt = learnRestPreference(topObs, 'ex1', 'top');
check('C12', 'há aprendizado individual para o descanso após top set', lt.learnedPreferredSeconds != null, `sampleSize=${lt.sampleSize}: ${lt.rationale}`);

// ── C13 Próxima série = outro exercício ─────────────────────────────────────
console.log('\n=== C13 Última série de rosca → próximo exercício = agachamento ===');
const c13 = run(CURL, [S('working','30','10','2','2'), S('working','30','10','2','2')], 1);
show('nextSetIdx / rec', { next: c13.nextSetIdx, rec: c13.prescription.recommendedSeconds });
check('C13', 'transição considera o exercício seguinte (agachamento pesado)', c13.prescription.recommendedSeconds >= 120, `${c13.prescription.recommendedSeconds}s (motor não recebe o próximo exercício)`);

// ── C14 Queda de rendimento e o "maintained" tolerante ──────────────────────
console.log('\n=== C14 Queda de rendimento ===');
const d1 = run(SQUAT, [S('working','120','8','2','2'), S('working','120','7','1','2'), S('working','120','','','2', false)], 1);
const d2 = run(SQUAT, [S('working','120','8','2','2'), S('working','120','6','1','2'), S('working','120','','','2', false)], 1);
show('queda de 1 rep / 2 reps', [d1.prescription.adjustments, d2.prescription.adjustments]);
show('classifyPerformanceChange 8→7 mesma carga', classifyPerformanceChange({ load: 120, reps: 8, rir: 2 }, { load: 120, reps: 7, rir: 1 }));

// ── C15 Limites e arredondamentos ───────────────────────────────────────────
console.log('\n=== C15 Limites ===');
const extreme = prescribeRest({ ...mSquat, technicalDifficulty: 0.9 }, { setType: 'top', plannedRir: 4, actualRir: 0, reps: 5, load: 150, performanceDropVsPrev: true }, { setType: 'top', isEffective: true }, { level: 1 }, { learnedPreferredSeconds: 600, sampleSize: 10 });
show('caso extremo', { rec: extreme.recommendedSeconds, range: extreme.preferredRange, adj: extreme.adjustments });
const lowPull = prescribeRest(mSquat, { setType: 'working', plannedRir: 2, actualRir: 2, reps: 8, load: 100 }, { setType: 'working', isEffective: true }, { level: 0 }, { learnedPreferredSeconds: 30, sampleSize: 10 });
show('composto com aprendizado 30 s', { rec: lowPull.recommendedSeconds, min: lowPull.minimumSeconds, range: lowPull.preferredRange });
const feederFloor = prescribeRest(mSquat, { setType: 'feeder', plannedRir: 3, actualRir: 3, reps: 3, load: 100 }, { setType: 'top', isEffective: true }, { level: 0 }, { learnedPreferredSeconds: 20, sampleSize: 10 });
show('feeder→top com aprendizado 20 s', { rec: feederFloor.recommendedSeconds, min: feederFloor.minimumSeconds });
check('C15', 'feeder→top nunca cai abaixo do mínimo "decente" de 60 s', feederFloor.recommendedSeconds >= 60, `${feederFloor.recommendedSeconds}s (o max(mid,60) é aplicado ANTES do aprendizado)`);

// ── C16 Tipo "corrective" e strings desconhecidas ───────────────────────────
console.log('\n=== C16 Mapeamento de tipos ===');
show('corrective é efetiva?', ['corrective', 'backoff', 'qualquer'].map(t => `${t}→${toEngineSetType(t)}`));

// ── C17 RIR pré-preenchido pela tela (page.tsx:123/284: rir = plannedRir) ────
console.log('\n=== C17 Usuário vai à falha mas não edita o RIR pré-preenchido ===');
// TR-04: o RIR relatado nasce VAZIO (antes vinha pré-enchido com o planejado).
// O que se mede agora é que "não informado" não é lido como "informou o plano":
// sem RIR o motor não pode supor folga, e o descanso fica do lado conservador.
const semRir = run(SQUAT, [S('top','140','5','','2'), S('working','125','','','2', false)], 0).prescription.recommendedSeconds;
const confirmou2 = run(SQUAT, [S('top','140','5','2','2'), S('working','125','','','2', false)], 0).prescription.recommendedSeconds;
const confirmou0 = run(SQUAT, [S('top','140','5','0','2'), S('working','125','','','2', false)], 0).prescription.recommendedSeconds;
show('descanso por fonte do RIR', { semRir, confirmou2, confirmou0 });
const nasceVazio = /rir: ''/.test(readRepoFile('src/lib/edn/set-types.ts'));
check('C17', 'descanso reflete o esforço real mesmo sem edição manual do RIR',
  nasceVazio && semRir >= confirmou2,
  `RIR nasce vazio: ${nasceVazio} · sem RIR=${semRir}s, confirmou 2=${confirmou2}s, confirmou 0=${confirmou0}s`);

console.log(`\n=== RESUMO: ${pass} OK, ${fail} ACHADOS (checagens que expõem lacuna), total ${pass + fail} ===`);
