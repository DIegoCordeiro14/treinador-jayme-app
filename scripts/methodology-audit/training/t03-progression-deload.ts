// t03 — Carga, progressão, RIR planejado × real, estagnação e deload.
// Compara, com as MESMAS entradas, os motores de progressão que coexistem no código:
//  - progression-engine.suggestProgression  (usado na tela de execução, feedback pós-exercício)
//  - load-intelligence.prescribeLoads       (usado em /api/prescribe-loads, sugestão por série)
//  - double-progression-engine.suggestNextSet (sem chamador em produção)
//  - heurística inline da tela (ednSuggestions, page.tsx:319-325) — reimplementada aqui só para registro
// e os caminhos de deload (deload-engine, prescribe-loads, deload-banner, apply-action).
// Rodar: npx tsx scripts/methodology-audit/training/t03-progression-deload.ts
import { record, inv, summary } from './_lib';
import { suggestProgression } from '../../../src/lib/edn/progression-engine';
import { prescribeLoads } from '../../../src/lib/edn/load-intelligence';
import { suggestNextSet } from '../../../src/lib/edn/double-progression-engine';
import { computeExerciseDeload, deloadSignal } from '../../../src/lib/edn/deload-engine';
import { detectMesocyclePhase } from '../../../src/lib/edn/training-periodization-engine';
import { buildAthleteTrainingSnapshot, type SnapshotSetRow } from '../../../src/lib/edn/athlete-training-snapshot';
import { analyzeExerciseHistory } from '../../../src/lib/edn/exercise-history-intelligence';
import { safeTargetRir } from '../../../src/lib/edn/rir-rpe-engine';
import { defaultSets } from '../../../src/lib/edn/set-types';
import { blockModulation, applyBlockToVolumeTargets, applyBlockToRir, NEUTRAL_MODULATION } from '../../../src/lib/edn/training-block-engine';

const out: Record<string, unknown> = {};
const cases = [
  { id: 'P1', desc: 'Bateu topo da faixa (12) com RIR 2', w: 60, reps: 12, rir: 2 },
  { id: 'P2', desc: 'Bateu topo (12) mas em FALHA (RIR 0)', w: 60, reps: 12, rir: 0 },
  { id: 'P3', desc: 'Meio da faixa (10) com RIR 3', w: 60, reps: 10, rir: 3 },
  { id: 'P4', desc: 'Meio da faixa (10) com RIR 1', w: 60, reps: 10, rir: 1 },
  { id: 'P5', desc: 'Abaixo da faixa (6) em falha', w: 60, reps: 6, rir: 0 },
  { id: 'P6', desc: 'Topo (12) sem RIR informado', w: 60, reps: 12, rir: null as number | null },
];
const rows = cases.map((c) => {
  const pe = suggestProgression({ weightKg: c.w, reps: c.reps, rir: c.rir, repsMin: 8, repsMax: 12 });
  const li = prescribeLoads({ history: [{ weightKg: c.w, reps: c.reps, rir: c.rir, dateMs: 1 }], repsMin: 8, repsMax: 12, isCompound: true, workingSetsCount: 2, recoveryCategory: 'good' })!;
  const dp = suggestNextSet({ load: c.w, reps: c.reps, repsMin: 8, repsMax: 12, targetRir: 2, rir: { planned: 2, reportedByAthlete: c.rir, estimated: null } });
  return { caso: c.id, desc: c.desc, progression_engine: `${pe.type} ${pe.nextWeightKg ?? '-'}kg×${pe.nextReps ?? '-'}`, load_intelligence: `${li.strategy} top ${li.topSet.weightKg}kg×${li.topSet.reps}`, double_progression: `${dp.action} ${dp.suggestedLoad ?? '-'}kg` };
});
console.log('=== Mesma entrada, três motores de progressão (faixa 8–12, RIR alvo 2)'); console.table(rows);
out.progressionComparison = rows;
const p2 = rows.find((r) => r.caso === 'P2')!, p4 = rows.find((r) => r.caso === 'P4')!;
inv('P2 (topo em falha): motores concordam', p2.progression_engine.split(' ')[0] === 'hold' === (p2.double_progression.startsWith('hold')) && !/carga/.test(p2.load_intelligence), JSON.stringify(p2));
inv('P4 (RIR 1 < alvo 2): todos mantêm carga e reps', /hold/.test(p4.progression_engine) && /hold/.test(p4.double_progression) && /60kg×10$/.test(p4.load_intelligence), JSON.stringify(p4));
const p5 = rows.find((r) => r.caso === 'P5')!;
inv('P5 (6 reps em falha, abaixo da faixa): motores concordam em reduzir/manter carga com reps alcançáveis', /reduce/.test(p5.progression_engine) && /reduce/.test(p5.double_progression) && !/60kg×8/.test(p5.load_intelligence), JSON.stringify(p5));
const p6 = rows.find((r) => r.caso === 'P6')!;
inv('P6 (sem RIR): não sobe carga sem saber o esforço', !/increase_load/.test(p6.progression_engine) && !/carga\)/.test(p6.load_intelligence), JSON.stringify(p6));

// Progresso real × aumento de esforço: +1 rep, mesma carga, mas RIR caiu de 3 para 0
{
  const prev = { weightKg: 60, reps: 10, rir: 3, dateMs: 1 }, cur = { weightKg: 60, reps: 11, rir: 0, dateMs: 2 };
  const li = prescribeLoads({ history: [prev, cur], repsMin: 8, repsMax: 12, isCompound: true, workingSetsCount: 2, recoveryCategory: 'good' })!;
  out.effortVsProgress = { prev, cur, decision: `${li.strategy} ${li.topSet.weightKg}×${li.topSet.reps}`, reason: li.reason };
  inv('+1 rep com RIR 3→0 não é tratado como progressão (piora de reserva)', !/Progressão por repetições/.test(li.strategy), `${li.strategy}: ${li.reason}`);
}

// Estagnação: progressão por REPETIÇÕES com carga fixa (dupla progressão legítima)
{
  const NOW = Date.parse('2026-12-01T12:00:00Z');
  const sets: SnapshotSetRow[] = [];
  for (let k = 0; k < 8; k++) {
    const d = new Date(NOW - (56 - k * 7) * 86400000).toISOString();
    sets.push({ exercise_id: 'rosca', exercise_name: 'Rosca Direta', muscle_group: 'biceps', performed_at: d, weight_kg: 20, reps: 8 + Math.min(k, 4), rir: 2 });
  }
  const snap = buildAthleteTrainingSnapshot({ profile: { sex: 'male', experience: 'intermediate', objective: 'hypertrophy', days_per_week: 4 }, sets, nowMs: NOW });
  const ex = snap.perExercise[0];
  const dec = analyzeExerciseHistory({ exercises: snap.perExercise, recovery: 'good' })[0];
  out.repProgressionStagnation = { trend: ex.trend, weeks_stagnant: ex.weeks_stagnant, decision: dec.action, reason: dec.reason };
  console.log(`\nRosca 20kg, reps 8→12 em 8 semanas: trend=${ex.trend}, semanas estagnado=${ex.weeks_stagnant}, decisão=${dec.action}`);
  inv('Ganho de repetições com carga fixa não é classificado como estagnação', ex.trend !== 'plateau' && ex.trend !== 'regressing' && dec.action !== 'rotate' && dec.action !== 'replace', `${ex.trend}/${ex.weeks_stagnant} sem → ${dec.action}`);
}

// RIR alvo para iniciante
out.safeTargetRir = { beginnerCompound: safeTargetRir('beginner', true, 2), note: 'motor existe mas não é chamado em produção' };
// TR-05: safeTargetRir passou a decidir de fato (set-types.defaultSets e load-intelligence).
const rirIniciante = defaultSets(3, { isCompound: true, experience: 'beginner' }).filter((x) => x.setType === 'top' || x.setType === 'working');
const prescIniciante = prescribeLoads({ history: [{ weightKg: 60, reps: 10, rir: 2, dateMs: 1 }], repsMin: 8, repsMax: 12, isCompound: true, workingSetsCount: 2, experience: 'beginner', recoveryCategory: 'good' })!;
out.safeTargetRir = { beginnerCompound: safeTargetRir('beginner', true, 2), execucao: rirIniciante.map((x) => x.plannedRir), prescricao: prescIniciante.sets.filter((x) => x.kind === 'top' || x.kind === 'working').map((x) => x.targetRir) };
inv('Iniciante em composto recebe RIR planejado ≥ 3 na execução',
  rirIniciante.every((x) => Number(x.plannedRir) >= 3) && (prescIniciante.topSet.targetRir ?? 0) >= 3,
  `execução=${rirIniciante.map((x) => x.plannedRir).join(',')} prescrição top=${prescIniciante.topSet.targetRir}`);

// Deload: cinco números para o mesmo conceito
{
  const recs = [1, 2, 3].map((k) => ({ performedAt: `2026-11-0${k}`, weightKg: 100, reps: 8, rir: 1, setType: 'top', completed: true }));
  const d = computeExerciseDeload(recs, 4, 8, 12);
  const sig = deloadSignal(recs);
  const li = prescribeLoads({ history: [{ weightKg: 100, reps: 8, rir: 1, dateMs: 3 }], repsMin: 8, repsMax: 12, isCompound: true, workingSetsCount: 3, recoveryCategory: 'good', deloadActive: true })!;
  const table = [
    { caminho: 'create_deload → deload-engine (grava workout_exercises)', series: `${d.currentSets}→${d.deloadSets} (−${Math.round((1 - d.deloadSets / d.currentSets) * 100)}%)`, carga: `${d.deloadLoadKg}kg gravado em deload_load_kg (nunca lido)` },
    { caminho: 'prescribe-loads com deload_until ativo', series: `working = sets−1 (já reduzido)`, carga: `top ${li.topSet.weightKg}kg (−10% do último top), reps=${li.topSet.reps} (topo da faixa)` },
    { caminho: 'DeloadBanner (componente sem uso)', series: '−50%', carga: '−20% (só grava em deloads; nada lê para aplicar)' },
    { caminho: 'apply-action apply_deload', series: '−50% (só texto/registro)', carga: '0%, sem end_date' },
    { caminho: 'Fonte secundária EDN (JAYME_INFERRED)', series: 'iniciante: mantém; inter/avançado: −50%', carga: 'iniciante: −10%; inter/avançado: mantém' },
  ];
  console.log('\n=== Deload: caminhos e números'); console.table(table);
  out.deload = { table, signal: sig, engine: d };
  const dBeg = computeExerciseDeload(recs, 4, 8, 12, { experience: 'beginner' });
  const dInt = computeExerciseDeload(recs, 4, 8, 12, { experience: 'intermediate' });
  inv('Deload diferencia iniciante (−10% carga, mantém séries) de intermediário/avançado (−50% volume, carga mantida)',
    dBeg.deloadSets === 4 && dBeg.deloadLoadKg === 90 && dInt.deloadSets === 2 && dInt.deloadLoadKg === 100,
    `iniciante ${dBeg.currentSets}→${dBeg.deloadSets} séries @ ${dBeg.deloadLoadKg}kg · inter ${dInt.currentSets}→${dInt.deloadSets} @ ${dInt.deloadLoadKg}kg`);
  // TR-16: o número GRAVADO pelo deload-engine é o que a prescrição aplica, e
  // apply_deload deixou de ser caminho paralelo (delega ao create_deload).
  const liComPlano = prescribeLoads({ history: [{ weightKg: 100, reps: 8, rir: 1, dateMs: 3 }], repsMin: 8, repsMax: 12, isCompound: true,
    workingSetsCount: 3, recoveryCategory: 'good', deloadActive: true, deloadLoadKg: dBeg.deloadLoadKg })!;
  out.deloadSingleSource = { gravado: dBeg.deloadLoadKg, prescrito: liComPlano.topSet.weightKg };
  inv('Um único caminho de deload aplica os números que exibe',
    liComPlano.topSet.weightKg === dBeg.deloadLoadKg,
    `gravado ${dBeg.deloadLoadKg}kg → prescrito ${liComPlano.topSet.weightKg}kg`);
}

// TR-27: o BLOCO de periodização tem efeito (volume e RIR), não é só rótulo.
{
  const hoje = Date.UTC(2026, 11, 2, 12, 0, 0);
  const diaISO = (d: number) => new Date(hoje - d * 86400000).toISOString().slice(0, 10);
  const alvo = { chest: 14, back: 14, legs: 16 };
  const piso = { chest: 10, back: 10, legs: 10 };
  const semBloco = applyBlockToVolumeTargets(alvo, NEUTRAL_MODULATION, piso);
  const emDeload = blockModulation({ phase: 'deload', startedOn: diaISO(2), weeks: 1 }, hoje);
  const alvoDeload = applyBlockToVolumeTargets(alvo, emDeload, piso);
  const rirDeload = applyBlockToRir(1, emDeload);
  out.trainingBlock = { semBloco, alvoDeload, rirPrescrito: 1, rirComBloco: rirDeload, nota: emDeload.note };
  console.log(`
Bloco de deload: peito ${semBloco.chest} → ${alvoDeload.chest} séries; RIR 1 → ${rirDeload}`);
  inv('Mudança de fase altera alvo de volume e RIR (bloco persistido, não rótulo)',
    alvoDeload.chest < semBloco.chest && rirDeload > 1,
    `peito ${semBloco.chest}→${alvoDeload.chest}, RIR 1→${rirDeload} (${emDeload.phaseLabel}, semana ${emDeload.weekInBlock}/${emDeload.weeksTotal})`);
}

// Periodização: fase por calendário
{
  const ph = [4, 5, 10, 15].map((w) => ({ semanas: w, fase: detectMesocyclePhase({ weeksOnPlan: w, recentVolumeTrendPct: 0, recoveryCategory: 'low', hadPrRecently: true }).phase }));
  out.periodization = ph;
  console.log('\nFase por semana (recuperação "low", com PR recente):', ph.map((p) => `${p.semanas}sem→${p.fase}`).join(' '));
  inv('Fase de deload com recuperação baixa não depende de semana múltipla de 5', ph.every((p) => p.fase === ph[0].fase), ph.map((p) => `${p.semanas}:${p.fase}`).join(' '));
}

record('t03-progression-deload', out);
summary('t03-progression-deload');
