// muscle-volume-intelligence.ts
// ─────────────────────────────────────────────────────────────────────────────
// BLOCOS 5, 6 e 7 — Inteligência de VOLUME e FREQUÊNCIA por grupo muscular.
//
// A partir do volume REAL recente (perMuscle do snapshot) e dos landmarks
// individuais (MEV/MAV/MRV), decide de forma determinística:
//   - status do volume atual (abaixo/ótimo/excesso)
//   - volume-alvo de séries/semana para o próximo bloco
//   - frequência recomendada (1x/2x/3x por semana)
// Respeita: pontos fracos (viés de volume ↑), recuperação baixa e interferência
// de cardio (viés ↓). Não inventa números — usa landmarks + regras.
// ─────────────────────────────────────────────────────────────────────────────

export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';
export type RecoveryCategory = 'excellent' | 'good' | 'moderate' | 'low' | 'critical';

export interface VolumeLandmarks {
  mev: number; // minimum effective volume (sets/week)
  mav: number; // maximum adaptive volume
  mrv: number; // maximum recoverable volume
}

export interface MuscleVolumeState {
  muscle_group: string;
  weekly_sets: number;      // volume real recente
  sessions_per_week: number;
}

export type VolumeStatus =
  | 'below_mev'
  | 'at_mev'
  | 'optimal'
  | 'near_mrv'
  | 'over_mrv';

export interface MuscleVolumePlan {
  muscle_group: string;
  current_weekly_sets: number;
  status: VolumeStatus;
  landmarks: VolumeLandmarks;
  target_weekly_sets: number;
  recommended_frequency: 1 | 2 | 3;
  is_weak_point: boolean;
  /** TR-12 — grupo priorizado pelo atleta (não é ponto fraco detectado). */
  is_declared_priority?: boolean;
  reason: string;
}

export interface VolumeIntelligenceInput {
  muscles: MuscleVolumeState[];
  experience: ExperienceLevel;
  weakPoints?: string[];                       // grupos priorizados
  /**
   * TR-12 — prioridades DECLARADAS pelo atleta (priority_muscle_1/2). Existiam
   * três regras textuais conflitantes e nenhum efeito determinístico: o plano
   * dizia "prioridade peito via posição>seleção>frequência" e o alvo de volume
   * de peito saía idêntico ao de qualquer outro grupo.
   */
  declaredPriorities?: string[];
  recovery?: RecoveryCategory;
  cardioInterferenceMuscles?: string[];        // grupos afetados por cardio
  individualLandmarks?: Record<string, VolumeLandmarks>; // override do training-response-profile
  /**
   * Fase 2 (docs/multisport-intelligence/10 §2, BLOCO 15): demanda EXTERNA semanal por grupo (0–1) vinda
   * das atividades fora da musculação (luta → costas/bíceps/antebraço, funcional → pernas/ombros…).
   * O alvo cai até 20 % no grupo com demanda alta, SE ele não for prioridade declarada; nunca vira séries.
   */
  externalDemand?: Record<string, number> | null;
}

export const EXTERNAL_DEMAND_MAX_CUT = 0.2;

// Landmarks base (intermediário) em séries/semana.
// TR-08/11 — FIEL AO CURSO EDN ("Volume de treino"): a faixa recomendada é 10 a 20
// séries por grupo muscular por semana (mais perto de 10 iniciante, 20 avançado), e
// acima de ~20–30 raramente é necessário. Os valores por músculo são um refinamento de
// engenharia DENTRO dessa faixa; o teto (mrv) do avançado é limitado a 20 em landmarksFor.
const BASE_LANDMARKS: Record<string, VolumeLandmarks> = {
  chest: { mev: 10, mav: 16, mrv: 18 },
  back: { mev: 10, mav: 16, mrv: 18 },
  shoulders: { mev: 8, mav: 16, mrv: 18 },
  biceps: { mev: 8, mav: 14, mrv: 18 },
  triceps: { mev: 8, mav: 14, mrv: 18 },
  legs: { mev: 10, mav: 16, mrv: 18 },
  glutes: { mev: 8, mav: 14, mrv: 18 },
  abs: { mev: 8, mav: 14, mrv: 18 },
  calves: { mev: 8, mav: 14, mrv: 18 },
  forearms: { mev: 6, mav: 12, mrv: 16 },
  full_body: { mev: 10, mav: 16, mrv: 18 },
};

const DEFAULT_LM: VolumeLandmarks = { mev: 8, mav: 14, mrv: 18 };

/**
 * TR-08 — grupos que um plano de hipertrofia precisa cobrir. O alvo de volume
 * saía SÓ do histórico (snapshot.perMuscle), então atleta novo não recebia alvo
 * nenhum: o validador não tinha o que comparar e a IA escolhia o volume livre.
 */
export const TRAINABLE_MUSCLE_GROUPS: readonly string[] = [
  'chest', 'back', 'legs', 'glutes', 'shoulders', 'biceps', 'triceps', 'abs', 'calves',
];

// Teto do curso: a faixa prática vai até ~20 séries/sem (avançado). Nunca ultrapassa 20.
const COURSE_CEILING = 20;

function experienceScale(exp: ExperienceLevel): number {
  // iniciantes toleram/precisam menos volume; avançados um pouco mais
  if (exp === 'beginner') return 0.7;
  if (exp === 'advanced') return 1.1;
  return 1.0;
}

export function landmarksFor(
  muscle: string,
  exp: ExperienceLevel,
  override?: VolumeLandmarks
): VolumeLandmarks {
  if (override) return override;
  const base = BASE_LANDMARKS[muscle] ?? DEFAULT_LM;
  const s = experienceScale(exp);
  // Teto do curso (20 séries/sem) nunca é ultrapassado, nem no avançado.
  const mrv = Math.min(COURSE_CEILING, Math.round(base.mrv * s));
  const mav = Math.min(mrv, Math.round(base.mav * s));
  const mev = Math.min(mav, Math.round(base.mev * s));
  return { mev, mav, mrv };
}

function statusFor(sets: number, lm: VolumeLandmarks): VolumeStatus {
  if (sets < lm.mev) return 'below_mev';
  if (sets < lm.mev + 2) return 'at_mev';
  if (sets <= lm.mav) return 'optimal';
  if (sets <= lm.mrv) return 'near_mrv';
  return 'over_mrv';
}

function frequencyForSets(sets: number): 1 | 2 | 3 {
  // manter ~6-9 séries de qualidade por sessão
  if (sets <= 9) return 1;
  if (sets <= 16) return 2;
  return 3;
}

export function planMuscleVolume(input: VolumeIntelligenceInput): MuscleVolumePlan[] {
  const recovery = input.recovery ?? 'good';
  const weak = new Set(input.weakPoints ?? []);
  const declared = new Set(input.declaredPriorities ?? []);
  const cardioHit = new Set(input.cardioInterferenceMuscles ?? []);
  const recoveryPoor = recovery === 'low' || recovery === 'critical';

  return input.muscles.map((m) => {
    const lm = landmarksFor(m.muscle_group, input.experience, input.individualLandmarks?.[m.muscle_group]);
    const status = statusFor(m.weekly_sets, lm);
    const isWeak = weak.has(m.muscle_group);
    const cardioAffected = cardioHit.has(m.muscle_group);

    // volume-alvo base: caminhar em direção a MAV, sem ultrapassar MRV
    let target: number;
    const reasons: string[] = [];

    if (status === 'below_mev') {
      target = lm.mev + 2;
      reasons.push(`Abaixo do MEV (${lm.mev}) — subir para estímulo mínimo efetivo.`);
    } else if (status === 'at_mev' || status === 'optimal') {
      // progressão de volume: +1 a +2 séries rumo ao MAV
      target = Math.min(lm.mav, m.weekly_sets + 2);
      reasons.push(`Na faixa produtiva — progredir volume rumo ao MAV (${lm.mav}).`);
    } else if (status === 'near_mrv') {
      target = lm.mav; // recuar para MAV
      reasons.push(`Perto do MRV (${lm.mrv}) — recuar para MAV (${lm.mav}) para sustentar.`);
    } else {
      target = lm.mev; // acima do MRV: deload de volume
      reasons.push(`Acima do MRV (${lm.mrv}) — deload de volume para MEV.`);
    }

    // ponto fraco: viés para o topo da faixa produtiva
    if (isWeak && status !== 'over_mrv') {
      target = Math.min(lm.mrv, Math.max(target, lm.mav));
      reasons.push('Ponto fraco — priorizar volume no topo da faixa adaptativa.');
    }

    // TR-12: prioridade declarada tem EFEITO — alvo no topo da faixa produtiva
    // (teto do MRV, nunca além) e frequência mínima de 2x/semana. Acima do MRV a
    // prioridade não vira mais volume: viraria lesão, não resultado.
    const isPriority = declared.has(m.muscle_group);
    if (isPriority && status !== 'over_mrv') {
      target = Math.min(lm.mrv, Math.max(target, lm.mav + 2));
      reasons.push('Prioridade declarada — volume no topo da faixa, com frequência 2x/semana.');
    } else if (isPriority) {
      reasons.push('Prioridade declarada, mas o grupo já está acima do MRV — sustentar antes de somar volume.');
    }

    // recuperação baixa: conter
    if (recoveryPoor) {
      target = Math.max(lm.mev, target - 2);
      reasons.push('Recuperação baixa — conter volume nesta semana.');
    }

    // cardio interfere (ex.: pernas em corredor): conter levemente
    if (cardioAffected) {
      target = Math.max(lm.mev, target - 1);
      reasons.push('Cardio interfere neste grupo — leve redução de volume.');
    }

    // Fase 2: demanda externa (luta, funcional, natação…) reduz o alvo até 20 % — nunca em prioridade declarada
    const ext = Math.max(0, Math.min(1, input.externalDemand?.[m.muscle_group] ?? 0));
    if (ext >= 0.5 && !isPriority && status !== 'below_mev') {
      const cut = Math.round(target * EXTERNAL_DEMAND_MAX_CUT * ext);
      if (cut > 0) { target = Math.max(lm.mev, target - cut); reasons.push(`Demanda externa alta neste grupo (${Math.round(ext * 100)} %) — alvo reduzido em ${cut} série(s); a atividade não vira série, só modera o volume.`); }
    } else if (ext >= 0.5 && isPriority) {
      reasons.push(`Demanda externa alta (${Math.round(ext * 100)} %), mas o grupo é prioridade declarada — alvo mantido; atenção à recuperação local.`);
    }

    target = Math.max(0, Math.round(target));
    const frequency = isPriority && status !== 'over_mrv'
      ? (Math.max(2, frequencyForSets(target)) as 1 | 2 | 3)
      : frequencyForSets(target);

    return {
      muscle_group: m.muscle_group,
      current_weekly_sets: m.weekly_sets,
      status,
      landmarks: lm,
      target_weekly_sets: target,
      recommended_frequency: frequency,
      is_weak_point: isWeak,
      is_declared_priority: isPriority,
      reason: reasons.join(' '),
    };
  });
}
