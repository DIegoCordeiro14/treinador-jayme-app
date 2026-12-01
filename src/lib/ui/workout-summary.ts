// src/lib/ui/workout-summary.ts — resumo do treino antes de salvar (V10, Bloco 22). PURO.
// Só agrega o que a tela já registrou; não prescreve nem recalcula carga/descanso.
// Séries efetivas = working/top/backoff (aquecimento e feeder são preparatórias, regra do set-type-engine).

const EFFECTIVE = new Set(['working', 'top', 'backoff']);

export interface SummarySet {
  setType: string;
  weight: string;
  reps: string;
  rir: string;
  completed: boolean;
  restPrescribedSec?: number;
  restActualSec?: number;
}

export interface SummaryExercise {
  name: string;
  exerciseId: string;
  isometric: boolean;
  sets: SummarySet[];
  previousBestKg: number | null; // maior carga registrada antes (histórico recente)
}

export interface ExerciseSummary {
  name: string;
  setsDone: number;
  setsTotal: number;
  effectiveSets: number;
  volumeKg: number;
  bestSet: { kg: number; reps: number } | null;
  loadRecord: { kg: number; previousKg: number } | null;
}

export interface WorkoutSummary {
  exercisesDone: number;      // exercícios com todas as séries concluídas
  exercisesTotal: number;
  setsDone: number;
  setsTotal: number;
  effectiveSets: number;
  volumeKg: number;           // carga × reps das séries concluídas (isométricos fora)
  avgRir: number | null;      // média do RIR informado nas séries efetivas
  rest: { avgActualSec: number; avgPrescribedSec: number; count: number } | null;
  records: Array<{ name: string; kg: number; previousKg: number }>;
  exercises: ExerciseSummary[];
}

const num = (v: string) => { const n = Number(v); return v !== '' && Number.isFinite(n) ? n : null; };
const round1 = (n: number) => Math.round(n * 10) / 10;

export function summarizeWorkout(exs: SummaryExercise[]): WorkoutSummary {
  let setsDone = 0, setsTotal = 0, effective = 0, volume = 0, rirSum = 0, rirN = 0;
  let restA = 0, restP = 0, restN = 0;
  const records: WorkoutSummary['records'] = [];

  const exercises = exs.map((e): ExerciseSummary => {
    const done = e.sets.filter(s => s.completed);
    const eff = done.filter(s => EFFECTIVE.has(s.setType));
    let exVol = 0; let best: { kg: number; reps: number } | null = null;
    for (const s of done) {
      const kg = num(s.weight), reps = num(s.reps);
      if (!e.isometric && kg != null && reps != null) exVol += kg * reps;
      if (s.restActualSec != null && s.restPrescribedSec != null) { restA += s.restActualSec; restP += s.restPrescribedSec; restN++; }
    }
    for (const s of eff) {
      const kg = num(s.weight), reps = num(s.reps), rir = num(s.rir);
      if (rir != null) { rirSum += rir; rirN++; }
      if (!e.isometric && kg != null && kg > 0 && reps != null && (!best || kg > best.kg || (kg === best.kg && reps > best.reps))) best = { kg, reps };
    }
    // recorde de carga só com histórico para comparar (sem histórico ≠ recorde)
    const loadRecord = best && e.previousBestKg != null && e.previousBestKg > 0 && best.kg > e.previousBestKg
      ? { kg: best.kg, previousKg: e.previousBestKg } : null;
    if (loadRecord) records.push({ name: e.name, ...loadRecord });
    setsDone += done.length; setsTotal += e.sets.length; effective += eff.length; volume += exVol;
    return { name: e.name, setsDone: done.length, setsTotal: e.sets.length, effectiveSets: eff.length, volumeKg: Math.round(exVol), bestSet: best, loadRecord };
  });

  return {
    exercisesDone: exercises.filter(x => x.setsTotal > 0 && x.setsDone === x.setsTotal).length,
    exercisesTotal: exercises.length,
    setsDone, setsTotal, effectiveSets: effective,
    volumeKg: Math.round(volume),
    avgRir: rirN ? round1(rirSum / rirN) : null,
    rest: restN ? { avgActualSec: Math.round(restA / restN), avgPrescribedSec: Math.round(restP / restN), count: restN } : null,
    records,
    exercises,
  };
}
