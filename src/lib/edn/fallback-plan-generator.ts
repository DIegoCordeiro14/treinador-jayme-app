// src/lib/edn/fallback-plan-generator.ts
// ─────────────────────────────────────────────────────────────────────────────
// TR-02/TR-24 — gerador RESERVA (quando a IA falha). PURO.
//
// Vivia dentro da tela de plano, com uma quarta tabela de divisão própria
// (SPLIT_TEMPLATES). Dois problemas: a tabela dava frequência 1x/semana para
// cada grupo num plano de 3 dias (o split-engine escolhe Full Body justamente
// para dar 2x) e não tinha GLÚTEOS em nenhum dia — um plano sem glúteos para
// quem pediu glúteos. Agora a divisão vem do split-engine (a mesma que a IA
// recebe) e o filtro de segurança é o mesmo da rota.
//
// Aqui não há banco nem React: a tela passa o que já carregou.
// ─────────────────────────────────────────────────────────────────────────────

import { bestSplit } from './split-generation-engine';

export interface FallbackExerciseCandidate {
  id: string;
  name: string;
  muscle_group: string;
  equipment?: string | null;
  difficulty?: string | null;
}

export interface FallbackDayInput { id: string; name: string }

export interface FallbackExercise {
  exerciseId: string;
  exerciseName: string;
  muscleGroup: string;
  sets: number;
  repsMin: number;
  repsMax: number;
  restSeconds: number;
  orderIndex: number;
}

export interface FallbackDayPlan {
  dayId: string;
  dayName: string;
  focusLabel: string;
  muscleGroups: string[];
  exercises: FallbackExercise[];
}

export interface FallbackOptions {
  daysPerWeek: number;
  goal: string;
  level: string;
  highBMI?: boolean;
  /** Nomes (minúsculos) proibidos pelo atleta ou restritos por condição física. */
  excludedNames?: Set<string>;
  /** Equipamento disponível; vazio = sem restrição. */
  availableEquipment?: string[] | null;
  /** Grupo priorizado pelo atleta/ponto fraco (entra no split). */
  weakPoint?: string | null;
  muscleLabels?: Record<string, string>;
}

type GoalParams = {
  setsCompound: number; setsIsolation: number;
  repsMinCompound: number; repsMaxCompound: number;
  repsMinIsolation: number; repsMaxIsolation: number;
  restCompound: number; restIsolation: number;
};

const GOAL_PARAMS: Record<string, GoalParams> = {
  definition: { setsCompound: 4, setsIsolation: 3, repsMinCompound: 10, repsMaxCompound: 15, repsMinIsolation: 12, repsMaxIsolation: 20, restCompound: 75, restIsolation: 60 },
  weight_loss: { setsCompound: 3, setsIsolation: 3, repsMinCompound: 12, repsMaxCompound: 18, repsMinIsolation: 15, repsMaxIsolation: 20, restCompound: 60, restIsolation: 45 },
  hypertrophy: { setsCompound: 4, setsIsolation: 3, repsMinCompound: 8, repsMaxCompound: 12, repsMinIsolation: 10, repsMaxIsolation: 15, restCompound: 90, restIsolation: 75 },
  strength: { setsCompound: 5, setsIsolation: 4, repsMinCompound: 4, repsMaxCompound: 6, repsMinIsolation: 6, repsMaxIsolation: 10, restCompound: 180, restIsolation: 120 },
  recomp: { setsCompound: 4, setsIsolation: 3, repsMinCompound: 8, repsMaxCompound: 12, repsMinIsolation: 10, repsMaxIsolation: 15, restCompound: 90, restIsolation: 75 },
};

const COMPOUND_KW = ['Supino', 'Agachamento', 'Levantamento Terra', 'Remada', 'Puxada', 'Desenvolvimento', 'Stiff', 'Leg Press', 'Barra Fixa', 'Afundo', 'Elevação Pélvica', 'Hip Thrust'];

const MUSCLE_PRIORITY: Record<string, string[]> = {
  chest: ['Supino Reto', 'Supino Inclinado', 'Crucifixo'],
  back: ['Puxada Frontal', 'Remada Curvada', 'Levantamento Terra'],
  shoulders: ['Desenvolvimento com Barra', 'Desenvolvimento Arnold', 'Elevação Lateral'],
  biceps: ['Rosca Direta', 'Rosca Scott'],
  triceps: ['Tríceps Testa', 'Tríceps Corda'],
  legs: ['Agachamento', 'Leg Press 45°', 'Stiff', 'Cadeira Extensora', 'Cadeira Flexora'],
  glutes: ['Elevação Pélvica', 'Hip Thrust', 'Agachamento Búlgaro', 'Cadeira Abdutora'],
  calves: ['Panturrilha em Pé'],
  abs: ['Abdominal Crunch', 'Prancha'],
};

export function isCompoundName(n: string): boolean {
  return COMPOUND_KW.some((k) => n.includes(k));
}

export function generateFallbackPlan(
  days: FallbackDayInput[],
  pool: FallbackExerciseCandidate[],
  o: FallbackOptions,
): FallbackDayPlan[] {
  const params = GOAL_PARAMS[o.goal] ?? GOAL_PARAMS.hypertrophy;

  // TR-24: a divisão é a MESMA do gerador principal (split-engine) — era uma
  // tabela própria com 1x/semana por grupo e sem glúteos.
  const split = bestSplit({
    days_per_week: Math.max(1, o.daysPerWeek),
    experience: (o.level === 'beginner' || o.level === 'advanced' ? o.level : 'intermediate') as 'beginner' | 'intermediate' | 'advanced',
    weak_point: o.weakPoint ?? null,
  });
  const splitDays = split?.days ?? [];

  const excluded = o.excludedNames ?? new Set<string>();
  const equip = (o.availableEquipment ?? []).filter(Boolean);
  // TR-02: os MESMOS filtros da rota — proibidos/restritos, nível e equipamento.
  const safePool = pool
    .filter((ex) => !excluded.has(ex.name.toLowerCase()))
    .filter((ex) => o.level !== 'beginner' || ex.difficulty !== 'advanced')
    .filter((ex) => !equip.length || !ex.equipment || equip.includes(ex.equipment));

  return days.map((day, i) => {
    const sd = splitDays.length ? splitDays[i % splitDays.length] : { label: 'Treino', muscles: ['chest', 'back', 'legs'] };
    const mgs = sd.muscles;
    const dayEx: FallbackExercise[] = [];
    let order = 0;
    mgs.forEach((mg, mgIdx) => {
      const prio = MUSCLE_PRIORITY[mg] ?? [];
      let exs = safePool.filter((e) => e.muscle_group === mg).sort((a, b) => {
        const aP = prio.indexOf(a.name), bP = prio.indexOf(b.name);
        return (aP === -1 ? 99 : aP) - (bP === -1 ? 99 : bP);
      });
      if (o.highBMI && mg === 'legs') exs = [...exs.filter((e) => e.equipment === 'machine'), ...exs.filter((e) => e.equipment !== 'machine')];
      const max = mgIdx === 0 ? 3 : mgIdx === 1 ? 2 : 1;
      exs.slice(0, Math.min(max, exs.length)).forEach((ex) => {
        const comp = isCompoundName(ex.name);
        dayEx.push({
          exerciseId: ex.id, exerciseName: ex.name, muscleGroup: ex.muscle_group,
          sets: comp ? params.setsCompound : params.setsIsolation,
          repsMin: comp ? params.repsMinCompound : params.repsMinIsolation,
          repsMax: comp ? params.repsMaxCompound : params.repsMaxIsolation,
          restSeconds: comp ? params.restCompound : params.restIsolation,
          orderIndex: order++,
        });
      });
    });
    const labels = o.muscleLabels ?? {};
    return {
      dayId: day.id, dayName: day.name,
      focusLabel: sd.label || mgs.map((x) => labels[x] ?? x).join(' + '),
      muscleGroups: mgs,
      exercises: dayEx,
    };
  });
}
