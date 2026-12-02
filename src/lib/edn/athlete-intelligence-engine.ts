/**
 * Athlete Intelligence Engine — EDN V8 (motor central)
 * Consolida os scores dos sub-motores (treino, nutrição, recuperação, cardio)
 * num EDN 360 Score, identifica o PRINCIPAL LIMITADOR e a PRÓXIMA AÇÃO, e
 * detecta o ponto fraco muscular (Weak Point Engine).
 * 100% determinístico — a IA apenas narra o que sai daqui.
 */

// Fonte unica do tipo (IN-04): era redeclarado aqui, e um 'unknown' adicionado no
// motor de recuperacao nao chegava a este arquivo -- tres copias da mesma uniao.
export type { RecoveryCategory } from './recovery-engine';
import type { RecoveryCategory } from './recovery-engine';

export interface Edn360Input {
  training: number;     // 0–100
  nutrition: number;    // 0–100
  recovery: number;     // 0–100
  cardio: number;       // 0–100
  /**
   * SF-02g — nível de segurança (do training-safety-gate / athlete-state-2).
   * A segurança não é um pilar com nota: é um TETO. Antes um atleta com joelho
   * em reabilitação e bloqueio ativo de exercícios aparecia com "EDN 360 85 —
   * limitador: recuperação", como se o que o freasse fosse o sono.
   */
  safetyLevel?: SafetyLevel | null;
}

export type SafetyLevel = 'none' | 'watch' | 'restricted' | 'block';
export type Edn360Pillar = 'recovery' | 'training' | 'nutrition' | 'cardio';
export type Edn360Limiter = Edn360Pillar | 'safety';

export interface Edn360Result {
  overall: number;
  scores: Edn360Input;
  limiter: Edn360Limiter;
  limiterLabel: string;
  limiterMessage: string;
  nextAction: string;
  /** Teto aplicado pela segurança, quando houver. */
  safetyCapped: boolean;
}

const PILLAR_LABEL: Record<Edn360Limiter, string> = {
  recovery: 'Recuperação', training: 'Treino', nutrition: 'Nutrição', cardio: 'Cardio',
  safety: 'Segurança',
};

// Teto do EDN 360 por nível de segurança: com exercícios bloqueados, não existe
// "atleta 90/100" — existe atleta limitado por uma condição física.
const SAFETY_CAP: Record<SafetyLevel, number> = { none: 100, watch: 100, restricted: 75, block: 65 };

// Pesos do EDN 360 (recuperação tem peso menor no overall, mas é tratada como
// limitadora prioritária quando está claramente baixa — fisiologia manda).
export function computeEdn360(i: Edn360Input): Edn360Result {
  const raw = Math.round(i.training * 0.34 + i.nutrition * 0.24 + i.cardio * 0.16 + i.recovery * 0.26);
  const level: SafetyLevel = i.safetyLevel ?? 'none';
  const cap = SAFETY_CAP[level];
  const overall = Math.min(raw, cap);
  const safetyCapped = overall < raw;

  // Limitador: pilar com menor score; recuperação baixa (<55) tem prioridade.
  const entries: [Edn360Pillar, number][] = [
    ['recovery', i.recovery], ['training', i.training], ['nutrition', i.nutrition], ['cardio', i.cardio],
  ];
  let limiter: Edn360Pillar = entries[0][0];
  let min = entries[0][1];
  for (const [p, v] of entries) { if (v < min) { min = v; limiter = p; } }
  if (i.recovery < 55 && limiter !== 'recovery') limiter = 'recovery';

  // Segurança na frente de tudo: uma região em reabilitação define o que dá para
  // treinar hoje, por mais altos que estejam os outros pilares.
  let limiterOut: Edn360Limiter = limiter;
  if (level === 'restricted' || level === 'block') limiterOut = 'safety';

  const limiterMessage: Record<Edn360Limiter, string> = {
    recovery: 'Sua recuperação está abaixo do ideal — ela pode estar limitando sua evolução.',
    training: 'Sua consistência/progressão de treino é o que mais pesa hoje.',
    nutrition: 'Sua nutrição (aderência/ajuste) é o elo mais fraco agora.',
    cardio: 'Seu condicionamento cardiovascular é o ponto a desenvolver.',
    safety: 'Há uma condição física ativa com exercícios restritos — é ela que define o seu treino agora.',
  };
  const nextAction: Record<Edn360Limiter, string> = {
    recovery: 'Priorize sono e reduza volume/intensidade hoje (ex.: -25% no treino pesado).',
    training: 'Cumpra os treinos planejados da semana e mantenha a progressão de carga.',
    nutrition: 'Aperte a aderência alimentar e confirme o ajuste calórico da fase.',
    cardio: 'Adicione 1–2 sessões de Z2 na semana para subir a base aeróbica.',
    safety: 'Revise em Condições o que está restrito e troque os exercícios da região afetada antes de buscar progressão.',
  };

  return {
    overall, scores: i, limiter: limiterOut,
    limiterLabel: PILLAR_LABEL[limiterOut],
    limiterMessage: limiterMessage[limiterOut],
    nextAction: nextAction[limiterOut],
    safetyCapped,
  };
}

// ── Weak Point Engine ───────────────────────────────────────────────────────
export interface MuscleVolume {
  muscle: string;
  recentVolume: number;   // volume (carga×reps) no período recente (ex.: 30d)
  priorVolume: number;    // volume no período anterior (ex.: 30–60d)
  sessions: number;       // nº de vezes que o grupo foi treinado no recente
}

export interface WeakPointResult {
  weakest: { muscle: string; evolutionPct: number; sessions: number } | null;
  strongest: { muscle: string; evolutionPct: number } | null;
  evolutionByMuscle: { muscle: string; evolutionPct: number; sessions: number }[];
  recommendation: string | null;
}

const MUSCLE_LABEL: Record<string, string> = {
  chest: 'Peitoral', back: 'Costas', legs: 'Pernas', shoulders: 'Ombros',
  biceps: 'Bíceps', triceps: 'Tríceps', glutes: 'Glúteos', hamstrings: 'Posteriores',
  quads: 'Quadríceps', calves: 'Panturrilhas', abs: 'Abdômen', forearms: 'Antebraços',
};
const label = (m: string) => MUSCLE_LABEL[m] ?? (m ? m.charAt(0).toUpperCase() + m.slice(1) : m);

export function detectWeakPoint(muscles: MuscleVolume[]): WeakPointResult {
  const evo = muscles
    .filter((m) => m.priorVolume > 0 || m.recentVolume > 0)
    .map((m) => ({
      muscle: m.muscle,
      sessions: m.sessions,
      evolutionPct: m.priorVolume > 0 ? Math.round(((m.recentVolume - m.priorVolume) / m.priorVolume) * 100) : (m.recentVolume > 0 ? 100 : 0),
    }))
    .sort((a, b) => a.evolutionPct - b.evolutionPct);

  if (evo.length < 2) {
    return { weakest: null, strongest: null, evolutionByMuscle: evo, recommendation: null };
  }
  const weakest = evo[0];
  const strongest = evo[evo.length - 1];
  let recommendation: string | null = null;
  // Especializa quando há clara defasagem (gap ≥ 6 p.p.) ou estagnação (<2%).
  if (strongest.evolutionPct - weakest.evolutionPct >= 6 || weakest.evolutionPct < 2) {
    recommendation = `Seu ${label(weakest.muscle)} evoluiu ${weakest.evolutionPct}% enquanto ${label(strongest.muscle)} evoluiu ${strongest.evolutionPct}%. Recomendo especialização de ${label(weakest.muscle)} por ~8 semanas: +1 frequência/semana, novos exercícios e mais volume efetivo.`;
  }
  return {
    weakest: { muscle: label(weakest.muscle), evolutionPct: weakest.evolutionPct, sessions: weakest.sessions },
    strongest: { muscle: label(strongest.muscle), evolutionPct: strongest.evolutionPct },
    evolutionByMuscle: evo.map((e) => ({ ...e, muscle: label(e.muscle) })),
    recommendation,
  };
}

// ── AthleteState — estado consolidado do atleta (motor central V8) ──────────
// Todas as decisões do app devem consumir este estado. Ele é montado pelos
// sub-motores (cada *State* já é determinístico) e alimenta o EDN 360.
export interface AthleteState {
  profile: { sex: string | null; age: number | null; heightCm: number | null; experience: string | null; mainGoal: string | null; aestheticGoal: string | null; sport: string | null };
  bodyComposition: { weightKg: number | null; bodyFatPct: number | null; leanMassKg: number | null; tmbKcal: number | null };
  trainingState: { score: number; sessionsLast7: number; weeklyVolumeKg: number | null; consistency: number; progression: number };
  cardioState: { score: number; km7: number; km28: number; loadRisk: string | null };
  nutritionState: { score: number; phase: string | null; targetKcal: number | null; adherencePct: number | null };
  recoveryState: { score: number; category: RecoveryCategory; usedWearable: boolean };
  wearableState: { hrvMs: number | null; sleepHours: number | null; restingHr: number | null; bodyBattery: number | null; trainingReadiness: number | null } | null;
  goalState: { mainGoal: string | null; targetRaceDate: string | null; weeksToRace: number | null };
}

// Deriva o EDN 360 diretamente do AthleteState (decisão central).
export function computeEdn360FromState(st: AthleteState, safetyLevel?: SafetyLevel | null): Edn360Result {
  return computeEdn360({
    safetyLevel: safetyLevel ?? null,
    training: st.trainingState.score,
    nutrition: st.nutritionState.score,
    recovery: st.recoveryState.score,
    cardio: st.cardioState.score,
  });
}

