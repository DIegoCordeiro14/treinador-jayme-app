// cardio-plan-engine.ts
// ─────────────────────────────────────────────────────────────────────────────
// Cardio OS §1 — FONTE ÚNICA de metas de cardio (equivalente ao computeNutritionTargets).
//
// Compõe os motores existentes (cardio-progression-engine, cardio-autopilot,
// endurance-engine) numa decisão ÚNICA: meta semanal, frequência, minutos, km,
// distribuição de intensidade, longão, intervalados, progressão/deload/taper e
// metas ADAPTATIVAS em faixa (mín/ideal/limite). Nenhum outro módulo define metas
// concorrentes. Puro/determinístico. A IA só interpreta o resultado.
// ─────────────────────────────────────────────────────────────────────────────

import { computeCardioPrescription, type CardioAutopilotInput } from './cardio-autopilot';
import { computeCardioEvolution, type CardioRun, type WeekTarget, type RecoveryCategory } from './cardio-progression-engine';
import { planCardioSafety, type PhysicalConditionLite } from './cardio-safety-planner';
import { canonicalGoal } from './goal';

export type CardioModality = 'running' | 'walking' | 'cycling' | 'swimming' | 'hiit' | 'rowing' | 'other';
export type RacePriority = 'hypertrophy_first' | 'race_first' | 'balanced';
export type RunnerLevel = 'iniciante' | 'intermediario' | 'avancado' | 'competitivo';

export interface CardioPlanInput {
  goal: string | null;                 // objetivo oficial
  modality: CardioModality;
  bodyFatPct: number | null;
  gender: string | null;
  weeksOnPlan: number;
  recoveryCategory: RecoveryCategory;
  daysPerWeekAvailable: number;
  // histórico real
  runs: CardioRun[];                   // corridas com dateMs/km/durationMin/avgHr
  cardioKm7: number;
  cardioSessions7: number;
  // prova
  raceWeeks: number | null;            // semanas até a prova (null se não há)
  // integração com musculação
  strengthPriority: boolean;           // hipertrofia é prioridade?
  // segurança (CA-02): condições físicas CONFIRMADAS e ativas, para trocar modalidade restrita
  conditions?: PhysicalConditionLite[];
  // CA-16: individualização — nível do corredor e objetivo secundário
  level?: RunnerLevel | null;
  secondaryGoal?: string | null;
  // CA-17: âncoras de intensidade alternativas (quando houver base)
  maxHr?: number | null;
  restingHr?: number | null;
  thresholdPaceSecPerKm?: number | null;   // ritmo de limiar do atleta (s/km), se conhecido
  // CA-12: o que a musculação está fazendo com os membros inferiores. Sem isso, força e
  // cardio progrediam no mesmo bloco e a fadiga de MMII se somava sem controle.
  legVolumeTrend?: 'rising' | 'stable' | 'falling' | null;
  recentLegVolumeHigh?: boolean;
}

export interface AdaptiveGoal { min: number; ideal: number; safetyLimit: number; }

// CA-17: alvo de intensidade por zona com âncoras redundantes (FC, pace, RPE, teste da fala).
export interface IntensityTarget {
  zone: 'z2' | 'threshold' | 'interval';
  label: string;
  rpe: string;            // percepção de esforço (0–10)
  talkTest: string;       // teste da fala (sempre disponível, sem equipamento)
  hrRange: [number, number] | null;   // bpm, só quando há FCmáx
  paceRange: string | null;           // min:seg/km, só quando há ritmo de limiar
}

export interface CardioPlan {
  modality: CardioModality;
  phaseLabel: string;
  phase: 'base' | 'build' | 'peak' | 'taper' | 'maintenance';
  sessionsPerWeek: number;
  minutesPerSession: number;
  intensityDistribution: { z2Pct: number; thresholdPct: number; intervalPct: number };
  weeklyKm: AdaptiveGoal;              // meta adaptativa em faixa
  longRunKm: number | null;
  intervalSession: string | null;
  progression: WeekTarget[];           // próximas 4 semanas (do progression-engine)
  canIncreaseLoad: boolean;
  adjustedForRecovery: boolean;
  racePriority: RacePriority;
  intensityTargets: IntensityTarget[]; // CA-17
  explanation: string[];
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

// CA-17: formata s/km → "m:ss/km".
function fmtPace(secPerKm: number): string {
  const s = Math.max(0, Math.round(secPerKm));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}/km`;
}

// CA-17: constrói as âncoras de intensidade. RPE e teste da fala SEMPRE existem;
// FC só quando há FCmáx (Karvonen simples com FCrep quando disponível); pace só
// quando há ritmo de limiar do atleta.
function buildIntensityTargets(maxHr: number | null, restingHr: number | null, thrPace: number | null): IntensityTarget[] {
  const hrAt = (loPct: number, hiPct: number): [number, number] | null => {
    if (maxHr == null || maxHr <= 0) return null;
    const rest = restingHr ?? 0;
    const reserve = maxHr - rest;
    const lo = Math.round(rest + reserve * loPct);
    const hi = Math.round(rest + reserve * hiPct);
    return [lo, hi];
  };
  const paceAround = (deltaLo: number, deltaHi: number): string | null => {
    if (thrPace == null || thrPace <= 0) return null;
    return `${fmtPace(thrPace + deltaLo)}–${fmtPace(thrPace + deltaHi)}`;
  };
  return [
    { zone: 'z2', label: 'Base (Z2)', rpe: 'RPE 3–4', talkTest: 'Consegue conversar em frases completas.', hrRange: hrAt(0.60, 0.70), paceRange: paceAround(60, 90) },
    { zone: 'threshold', label: 'Limiar', rpe: 'RPE 7–8', talkTest: 'Só frases curtas.', hrRange: hrAt(0.80, 0.88), paceRange: paceAround(-5, 5) },
    { zone: 'interval', label: 'Intervalado', rpe: 'RPE 9–10', talkTest: 'Palavras soltas apenas.', hrRange: hrAt(0.90, 0.96), paceRange: paceAround(-25, -10) },
  ];
}

function derivePhase(raceWeeks: number | null, weeksOnPlan: number): CardioPlan['phase'] {
  if (raceWeeks != null) {
    if (raceWeeks <= 1) return 'taper';
    if (raceWeeks <= 3) return 'peak';
    if (raceWeeks <= 8) return 'build';
    return 'base';
  }
  return weeksOnPlan >= 8 ? 'maintenance' : 'base';
}

// Alternativas de baixo impacto que também são modalidades válidas do plano.
const SAFE_MODALITY_FALLBACK: CardioModality[] = ['cycling', 'swimming', 'rowing', 'walking'];

export function buildCardioPlan(i: CardioPlanInput): CardioPlan {
  const explanation: string[] = [];

  // 0) CA-02 — segurança: se a modalidade escolhida for restrita por condição física
  // confirmada, troca para a alternativa segura preservando minutos/zona e removendo
  // impacto (longão e intervalado de corrida). A segurança é só EXIBIDA se não trocar.
  let modality: CardioModality = i.modality;
  const safety = i.conditions && i.conditions.length ? planCardioSafety(i.conditions) : null;
  if (safety) {
    const lvl = safety.modalities.find((m) => m.modality === (modality as unknown as string))?.level;
    if (lvl === 'restricted') {
      const alt = SAFE_MODALITY_FALLBACK.find((a) => safety.modalities.find((m) => m.modality === (a as unknown as string))?.level === 'compatible') ?? 'cycling';
      explanation.push(`Modalidade "${modality}" restrita por condição física confirmada — troquei para "${alt}", mantendo os minutos e a zona e sem impacto de corrida.`);
      modality = alt;
    } else if (lvl === 'caution') {
      explanation.push(`Modalidade "${modality}" em cautela por condição física — sem longão nem intervalado de corrida nesta fase.`);
    }
  }
  const cautionOnChosen = safety?.modalities.find((m) => m.modality === (modality as unknown as string))?.level === 'caution';

  // 1) prescrição base (autopilot) — sessões/min/intensidade por objetivo+fase+recuperação
  const presc = computeCardioPrescription({
    mainGoal: i.goal, bodyFatPct: i.bodyFatPct, gender: i.gender,
    weeksOnPlan: i.weeksOnPlan,
    recovery: null,  // recuperação tratada abaixo de forma unificada
    cardioKmThisWeek: i.cardioKm7, cardioSessionsThisWeek: i.cardioSessions7,
  } as CardioAutopilotInput);

  // 2) progressão por histórico (progression-engine) — metas 4 semanas + regra de validação
  const evo = computeCardioEvolution({ runs: i.runs, recoveryCategory: i.recoveryCategory, goal: i.goal });
  // CA-12: não se progride força de MMII e cardio ao mesmo tempo. Se o volume de pernas
  // está subindo (bloco de acumulação) ou já está alto, o cardio consolida em vez de subir.
  const legsLoading = i.legVolumeTrend === 'rising' || i.recentLegVolumeHigh === true;
  const canIncreaseLoad = evo.validateIncrease && !legsLoading;

  // 3) prioridade (hipertrofia vs prova) — quem se adapta a quem
  const racePriority: RacePriority = i.raceWeeks != null && i.raceWeeks <= 12
    ? 'race_first'
    : i.strengthPriority ? 'hypertrophy_first' : 'balanced';
  if (racePriority === 'hypertrophy_first') explanation.push('Hipertrofia é prioridade — o cardio se adapta ao treino de força (mínimo efetivo).');
  if (racePriority === 'race_first') explanation.push('Prova próxima é prioridade — a musculação se adapta ao cardio.');

  // 4) recuperação: contém sessões/min e segura a carga
  const recoveryPoor = i.recoveryCategory === 'low' || i.recoveryCategory === 'critical';
  let sessions = clamp(presc.sessionsPerWeek, 1, Math.max(1, i.daysPerWeekAvailable));
  let minutes = presc.minutesPerSession;
  let adjustedForRecovery = presc.adjustedForRecovery;
  if (recoveryPoor) { sessions = Math.max(1, sessions - 1); minutes = Math.max(15, minutes - 10); adjustedForRecovery = true; explanation.push('Recuperação baixa — cardio contido nesta semana.'); }
  if (racePriority === 'hypertrophy_first') { sessions = Math.min(sessions, 3); minutes = Math.min(minutes, 30); }

  // CA-16: nível do corredor modula a dose; objetivo secundário ajusta o equilíbrio.
  const level = i.level ?? null;
  if (level === 'iniciante') { minutes = Math.min(minutes, 35); sessions = Math.min(sessions, 4); explanation.push('Corredor iniciante — sessões mais curtas e progressão conservadora.'); }
  else if (level === 'avancado' || level === 'competitivo') { explanation.push(`Corredor ${level} — longão e intensidade mais altos liberados conforme a fase.`); }
  const secondary = i.secondaryGoal ? canonicalGoal(i.secondaryGoal) : null;
  if ((secondary === 'hypertrophy' || secondary === 'mass_gain') && racePriority !== 'race_first') {
    sessions = Math.min(sessions, 3); minutes = Math.min(minutes, 40);
    explanation.push('Objetivo secundário de hipertrofia — cardio contido para não competir com o ganho de massa.');
  }

  const phase = derivePhase(i.raceWeeks, i.weeksOnPlan);

  // 5) meta de km ADAPTATIVA (faixa) a partir do alvo da próxima semana da progressão
  let nextWeekKm = evo.nextTargets[0]?.km ?? presc.weeklyTargetKm;
  // CA-12: com as pernas em acumulação, o cardio não passa do volume atual.
  if (legsLoading && i.cardioKm7 > 0) nextWeekKm = Math.min(nextWeekKm, i.cardioKm7);
  const idealKm = Math.round(nextWeekKm);
  const weeklyKm: AdaptiveGoal = {
    ideal: idealKm,
    min: Math.round(idealKm * (recoveryPoor ? 0.75 : 0.85)),
    safetyLimit: Math.round(idealKm * 1.2),  // regra de segurança (não passar +20%)
  };

  // 6) distribuição de intensidade por fase (80/20 base; mais threshold/interval no build/peak)
  let dist = { z2Pct: 80, thresholdPct: 12, intervalPct: 8 };
  if (phase === 'build' || phase === 'peak') dist = { z2Pct: 70, thresholdPct: 18, intervalPct: 12 };
  if (phase === 'taper' || recoveryPoor) dist = { z2Pct: 90, thresholdPct: 7, intervalPct: 3 };

  // 7) longão e intervalado (só corrida e nunca sob restrição/cautela de impacto)
  // CA-16: fração do longão cresce com o nível do corredor.
  let longRunFrac = level === 'iniciante' ? 0.30 : level === 'avancado' ? 0.40 : level === 'competitivo' ? 0.45 : 0.35;
  // CA-12: pernas em acumulação => longão contido (o impacto compete com a força de MMII)
  if (legsLoading) longRunFrac = Math.min(longRunFrac, 0.30);
  const longRunKm = modality === 'running' && phase !== 'taper' && !cautionOnChosen ? Math.round(idealKm * longRunFrac) : null;
  const intervalSession = (phase === 'build' || phase === 'peak') && !recoveryPoor && !cautionOnChosen
    ? (modality === 'running' ? '4–6× 800m a ritmo forte, trote de recuperação' : 'Intervalado moderado conforme modalidade')
    : null;

  explanation.push(`Meta ${weeklyKm.min}–${weeklyKm.safetyLimit} km (ideal ${weeklyKm.ideal}), ${sessions}×${minutes}min, fase ${phase}.`);
  if (!canIncreaseLoad) explanation.push('Sem validação para subir carga — consolidar antes de progredir.');
  if (legsLoading) explanation.push(i.legVolumeTrend === 'rising'
    ? 'Volume de pernas na musculação está subindo — o cardio mantém o volume em vez de progredir junto.'
    : 'Volume recente de pernas está alto — o cardio mantém o volume nesta semana.');

  // CA-12: a progressão de 4 semanas não sobe enquanto as pernas acumulam
  const progression = legsLoading
    ? evo.nextTargets.map((w) => ({ ...w, km: Math.min(w.km, idealKm) }))
    : evo.nextTargets;

  // CA-17: âncoras de intensidade (FC quando houver FCmáx; pace quando houver limiar; RPE/fala sempre)
  const intensityTargets = buildIntensityTargets(i.maxHr ?? null, i.restingHr ?? null, i.thresholdPaceSecPerKm ?? null);
  if (i.maxHr == null) explanation.push('Sem FCmáx medida — intensidade ancorada em percepção de esforço (RPE) e teste da fala.');

  return {
    modality, phaseLabel: presc.phaseLabel, phase,
    sessionsPerWeek: sessions, minutesPerSession: minutes,
    intensityDistribution: dist, weeklyKm, longRunKm, intervalSession,
    progression, canIncreaseLoad, adjustedForRecovery, racePriority, intensityTargets, explanation,
  };
}
