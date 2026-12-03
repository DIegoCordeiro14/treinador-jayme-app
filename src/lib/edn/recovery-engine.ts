/**
 * Recovery Engine — EDN V6.5 (Pilar 3)
 * Calcula o RecoveryState do atleta combinando:
 *  - Anamnese (sono, estresse, tipo de trabalho — Módulo 0)
 *  - Carga aguda de treino (dias desde o último treino, RIR médio, frequência)
 *  - Wearables (HRV, FC repouso, Body Battery, Training Readiness) — quando disponíveis
 *
 * Fonte de verdade para o Decision Engine e para o ajuste pré-treino (Pilar 5).
 */

/**
 * IN-04 / SF-04a — 'unknown' existe porque ausência de dado não é notícia boa.
 * Sem wearable e sem anamnese, o motor devolvia 75 pontos e categoria 'good':
 * uma recuperação inventada, que depois liberava progressão de carga.
 */
import { deficitRecoveryPenalty } from './energy-availability-engine';

export type RecoveryCategory = 'excellent' | 'good' | 'moderate' | 'low' | 'critical' | 'unknown';

export const RECOVERY_CATEGORY_LABELS: Record<RecoveryCategory, string> = {
  excellent: 'Excelente',
  good: 'Boa',
  moderate: 'Moderada',
  low: 'Baixa',
  critical: 'Crítica',
  unknown: 'Sem dados',
};

/** Confiança da leitura de recuperação, pela evidência que a sustenta. */
export type RecoveryConfidence = 'high' | 'medium' | 'low' | 'none';

/**
 * SF-04c — idade máxima de uma leitura de wearable para valer como "hoje".
 * HRV, Body Battery e Training Readiness são estados do dia: uma leitura de três
 * semanas atrás dizia "Training Readiness 92, recuperação excelente" para quem
 * nem usou o relógio desde então.
 */
export const WEARABLE_MAX_AGE_HOURS = 48;

/**
 * IN-06 — a partir de quantos dias sem treinar a ausência de carga deixa de ser
 * "recuperação" e passa a ser DESTREINO.
 *
 * O motor dava 98 pontos e categoria 'excellent' para quem estava 45 dias
 * parado — "totalmente recuperado" — e o motor de decisão, lendo isso, mandava
 * AUMENTAR A CARGA no primeiro treino da volta. Estar descansado e estar apto
 * são coisas diferentes: força, tolerância a volume e padrão de movimento
 * regridem, e o primeiro treino depois de uma pausa longa é o de maior risco de
 * lesão de todo o ciclo.
 */
export const DETRAINING_DAYS = 14;
export const DETRAINING_HIGH_DAYS = 28;

export interface DetrainingSignal {
  daysOff: number;
  severity: 'mild' | 'moderate' | 'high';
  /** Quantas semanas de reintrodução sugeridas antes de voltar a progredir. */
  reintroductionWeeks: number;
}

// ── Wearables (Pilar 1 — campos prontos para integração futura) ──────────────
export interface WearableMetrics {
  hrvMs?: number | null;              // HRV atual
  hrvBaselineMs?: number | null;      // média 7 dias
  restingHr?: number | null;          // FC repouso
  sleepHoursMeasured?: number | null; // sono medido (substitui anamnese)
  bodyBattery?: number | null;        // Garmin 0-100
  trainingReadiness?: number | null;  // Garmin 0-100
  recoveryTimeHours?: number | null;  // Garmin/Polar
  /** SF-04c — quando a leitura foi registrada. Sem isto, não há como saber se é de hoje. */
  recordedAtMs?: number | null;
}

export interface RecoveryInput {
  // Anamnese (Módulo 0)
  sleepHours?: string | null;   // 'lt_5h' | '5_6h' | '7_8h' | 'gt_8h'
  sleepQuality?: string | null; // 'poor' | 'regular' | 'good' | 'excellent'
  stressLevel?: string | null;  // 'low' | 'medium' | 'high'
  workType?: string | null;     // 'sedentary' | 'moderate' | 'active'
  // Carga aguda
  daysSinceLastWorkout: number; // 999 = nunca treinou
  avgRir: number | null;        // RIR médio dos top sets recentes
  sessionsLast7: number;
  plannedPerWeek: number;
  // Carga de endurance / cardio (opcional): razão agudo:crônico (ACWR). >1.5 = pico de carga.
  cardioAcwr?: number | null;
  /**
   * Fase 2 (docs/multisport-intelligence/13): carga INTERNA de todas as atividades (au, Multisport Load
   * Engine). `acwrInternal` = au7 / (au28/4). Quando há `cardioAcwr` em km (corredor), o ACWR interno não
   * soma de novo: entra só em `factors`. Lutas/funcional/natação sem distância passam a afetar a
   * recuperação sistêmica por aqui.
   */
  acwrInternal?: number | null;
  externalLoad7dAu?: number | null;
  externalLoad28dAu?: number | null;
  /** Confiança da carga externa (low = estimada só por duração). */
  externalLoadConfidence?: 'high' | 'medium' | 'low' | null;
  /** Fadiga localizada após decaimento (fatigue-state-engine). NÃO baixa o score global — vai para factors. */
  fatigueByRegion?: { lower?: number; upper?: number; core?: number; grip?: number; central?: number } | null;
  /**
   * IN-01a — energia disponível. O motor media sono, sessões, ACWR e performance
   * e nunca soube se o atleta estava num déficit de 15% ou de 30%: dois corpos
   * diferentes recebiam o mesmo "recuperação boa". Recuperar custa energia.
   */
  energyDeficitPctOfTdee?: number | null;
  /** Ritmo de perda semanal em fração do peso (0.01 = 1%/semana). */
  weeklyWeightRatePctBw?: number | null;
  // Tendência de performance recente (opcional): variação % do top set nas últimas sessões.
  // Negativo = performance caindo (fadiga). Ex.: -8 = -8%.
  recentPerformanceDeltaPct?: number | null;
  // Wearables (opcional — quando presentes têm prioridade)
  wearable?: WearableMetrics | null;
  /** Instante de referência para julgar a idade do dado de wearable (default: agora). */
  nowMs?: number;
}

export interface RecoveryState {
  score: number;                // 0–100
  category: RecoveryCategory;
  factors: string[];            // Camada 2 — interpretação de cada fator
  usedWearable: boolean;
  /** SF-04a — o quanto de evidência real sustenta este número. */
  confidence: RecoveryConfidence;
  /** De onde veio a evidência, para a tela poder dizer. */
  evidence: { wearable: boolean; wearableAgeHours: number | null; anamnesis: boolean; trainingLoad: boolean };
  /**
   * IN-06 — pausa longa o bastante para o problema ser destreino, não fadiga.
   * Quando preenchido, nenhum motor deve ler este estado como permissão para
   * progredir carga.
   */
  detraining: DetrainingSignal | null;
}

function categorize(score: number): RecoveryCategory {
  if (score >= 85) return 'excellent';
  if (score >= 70) return 'good';
  if (score >= 55) return 'moderate';
  if (score >= 40) return 'low';
  return 'critical';
}

export function computeRecoveryState(input: RecoveryInput): RecoveryState {
  const factors: string[] = [];
  const nowMs = input.nowMs ?? Date.now();
  const wRaw = input.wearable;

  // ── SF-04c: a leitura precisa ser de HOJE para valer como hoje ────────────
  const ageHours = wRaw?.recordedAtMs != null && Number.isFinite(wRaw.recordedAtMs)
    ? Math.max(0, (nowMs - wRaw.recordedAtMs) / 3600000)
    : null;
  const wearableStale = ageHours != null && ageHours > WEARABLE_MAX_AGE_HOURS;
  const w = wearableStale ? null : wRaw;
  if (wearableStale && ageHours != null) {
    factors.push(`Última leitura do relógio tem ${Math.round(ageHours / 24)} dia(s) — velha demais para dizer como você está hoje, então não entra na conta.`);
  }
  const hasWearable = !!(w && (w.hrvMs != null || w.trainingReadiness != null || w.bodyBattery != null));
  const hasAnamnesis = !!(input.sleepHours || input.sleepQuality || input.stressLevel || input.workType);
  const hasTrainingLoad = input.daysSinceLastWorkout < 999 || input.avgRir != null || input.sessionsLast7 > 0;

  let score = 70; // base neutra

  // ── 1. Wearables (prioridade máxima quando disponíveis) ───────────────────
  if (hasWearable && w) {
    if (w.trainingReadiness != null) {
      // Training Readiness já é um índice consolidado — peso alto
      score = Math.round(score * 0.3 + w.trainingReadiness * 0.7);
      factors.push(`Training Readiness ${w.trainingReadiness}/100 (wearable)`);
    }
    if (w.hrvMs != null && w.hrvBaselineMs != null && w.hrvBaselineMs > 0) {
      const deltaPct = Math.round(((w.hrvMs - w.hrvBaselineMs) / w.hrvBaselineMs) * 100);
      score += Math.max(-15, Math.min(15, deltaPct));
      factors.push(deltaPct >= 0
        ? `HRV ${deltaPct}% acima da média de 7 dias — sistema nervoso recuperado`
        : `HRV ${Math.abs(deltaPct)}% abaixo da média de 7 dias — sinal de fadiga`);
    }
    if (w.bodyBattery != null) {
      score += w.bodyBattery >= 70 ? 5 : w.bodyBattery < 35 ? -10 : 0;
      factors.push(`Body Battery ${w.bodyBattery}/100`);
    }
    if (w.sleepHoursMeasured != null) {
      score += w.sleepHoursMeasured >= 7 ? 5 : w.sleepHoursMeasured < 5.5 ? -10 : 0;
      factors.push(`Sono medido: ${w.sleepHoursMeasured.toFixed(1)}h`);
    }
  } else {
    // ── 2. Anamnese (fallback sem wearable) ──────────────────────────────────
    switch (input.sleepHours) {
      case 'gt_8h': score += 10; factors.push('Sono habitual >8h — recuperação favorecida'); break;
      case '7_8h':  score += 5;  factors.push('Sono habitual 7-8h — adequado'); break;
      case '5_6h':  score -= 5;  factors.push('Sono habitual 5-6h — abaixo do ideal para hipertrofia'); break;
      case 'lt_5h': score -= 15; factors.push('Sono habitual <5h — recuperação comprometida'); break;
    }
    switch (input.sleepQuality) {
      case 'excellent': score += 8; break;
      case 'good':      score += 4; break;
      case 'poor':      score -= 10; factors.push('Qualidade de sono ruim relatada'); break;
    }
    switch (input.stressLevel) {
      case 'low':  score += 8; break;
      case 'high': score -= 12; factors.push('Estresse alto — eleva cortisol e atrasa recuperação'); break;
    }
    switch (input.workType) {
      case 'sedentary': score += 3; break;
      case 'active':    score -= 5; factors.push('Trabalho fisicamente ativo — fadiga acumulada extra'); break;
    }
  }

  // ── 3. Carga aguda de treino (sempre aplicada) ────────────────────────────
  if (input.daysSinceLastWorkout >= 999) {
    factors.push('Nenhum treino registrado — estado de recuperação total, sem carga acumulada');
    score += 10;
  } else if (input.daysSinceLastWorkout === 0) {
    score -= 10;
    factors.push('Treinou hoje — músculos em janela de recuperação');
  } else if (input.daysSinceLastWorkout === 1) {
    score += 5;
    factors.push('Último treino: ontem — recuperação parcial em andamento');
  } else if (input.daysSinceLastWorkout >= DETRAINING_DAYS) {
    // IN-06: nada de bônus de "totalmente recuperado" aqui. Quem está há duas
    // semanas ou mais sem treinar não está pronto para progredir — está
    // voltando, e a volta tem regra própria.
    factors.push(`${input.daysSinceLastWorkout} dias sem treinar — isto não é descanso, é destreino. A volta pede reintrodução de carga, não progressão.`);
  } else if (input.daysSinceLastWorkout >= 3) {
    score += 8;
    factors.push(`${input.daysSinceLastWorkout} dias desde o último treino — totalmente recuperado`);
  }

  if (input.avgRir !== null && input.avgRir < 1) {
    score -= 12;
    factors.push(`RIR médio ${input.avgRir.toFixed(1)} — treinos muito próximos da falha, fadiga elevada`);
  }

  if (input.plannedPerWeek > 0 && input.sessionsLast7 > input.plannedPerWeek) {
    score -= 8;
    factors.push(`${input.sessionsLast7} treinos nos últimos 7 dias (planejado: ${input.plannedPerWeek}) — volume acima do programado`);
  }

  // ── 4. Carga de endurance (ACWR) — nunca decide sozinha, apenas modula ────
  if (input.cardioAcwr != null && input.cardioAcwr > 0) {
    if (input.cardioAcwr >= 1.5) { score -= 10; factors.push(`Carga de cardio elevada (ACWR ${input.cardioAcwr.toFixed(2)}) — pico de volume de endurance nesta semana`); }
    else if (input.cardioAcwr >= 1.3) { score -= 5; factors.push(`Carga de cardio subindo (ACWR ${input.cardioAcwr.toFixed(2)})`); }
    else if (input.cardioAcwr < 0.8) { score += 3; factors.push(`Carga de cardio baixa (ACWR ${input.cardioAcwr.toFixed(2)}) — endurance leve`); }
    if (input.acwrInternal != null && input.acwrInternal > 0) factors.push(`Carga interna de todas as atividades: ACWR ${input.acwrInternal.toFixed(2)} (informativo; o ACWR em km já pesou)`);
  } else if (input.acwrInternal != null && input.acwrInternal > 0) {
    // Fase 2: sem km (lutador, nadador, funcional) a carga interna faz o papel do ACWR — mesmos pesos.
    const low = input.externalLoadConfidence === 'low';
    const tag = low ? ' — carga externa estimada por duração, confiança baixa' : '';
    if (input.acwrInternal >= 1.5) { score -= low ? 5 : 10; factors.push(`Carga de atividades elevada (ACWR interno ${input.acwrInternal.toFixed(2)}) — pico de carga nesta semana${tag}`); }
    else if (input.acwrInternal >= 1.3) { score -= low ? 3 : 5; factors.push(`Carga de atividades subindo (ACWR interno ${input.acwrInternal.toFixed(2)})${tag}`); }
    else if (input.acwrInternal < 0.8) { score += 3; factors.push(`Carga de atividades baixa (ACWR interno ${input.acwrInternal.toFixed(2)})${tag}`); }
    else factors.push(`Carga de atividades estável (ACWR interno ${input.acwrInternal.toFixed(2)})${tag}`);
  }
  // Fase 2 (13 §2): fadiga localizada NÃO rebaixa a recuperação geral — só informa a região para o pré-treino.
  if (input.fatigueByRegion) {
    const f = input.fatigueByRegion;
    const hot = (Object.entries({ pernas: f.lower, superiores: f.upper, core: f.core, pegada: f.grip }) as [string, number | undefined][])
      .filter(([, v]) => (v ?? 0) >= 55).map(([k, v]) => `${k} ${Math.round(v as number)}`);
    if (hot.length) factors.push(`Fadiga localizada por atividade: ${hot.join(', ')} — não altera o score geral; o pré-treino ajusta a região`);
  }

  // ── 5. Tendência de performance recente ───────────────────────────────────
  if (input.recentPerformanceDeltaPct != null) {
    if (input.recentPerformanceDeltaPct <= -7) { score -= 10; factors.push(`Performance caiu ${Math.abs(Math.round(input.recentPerformanceDeltaPct))}% nas últimas sessões — sinal de fadiga acumulada`); }
    else if (input.recentPerformanceDeltaPct <= -3) { score -= 5; factors.push(`Leve queda de performance (${Math.round(input.recentPerformanceDeltaPct)}%) nas últimas sessões`); }
    else if (input.recentPerformanceDeltaPct >= 5) { score += 3; factors.push(`Performance em alta (+${Math.round(input.recentPerformanceDeltaPct)}%) — boa adaptação`); }
  }

  // IN-01a: déficit energético entra DEPOIS dos outros fatores e só com o que
  // eles não contam (sono, volume e ACWR já pesaram acima).
  const energyPenalty = deficitRecoveryPenalty(input.energyDeficitPctOfTdee, input.weeklyWeightRatePctBw);
  if (energyPenalty.points > 0) {
    score -= energyPenalty.points;
    if (energyPenalty.factor) factors.push(energyPenalty.factor);
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  // ── SF-04a: sem evidência de recuperação, o estado é DESCONHECIDO ─────────
  // Dias desde o último treino e volume semanal dizem sobre a CARGA, não sobre
  // como o atleta recuperou dela. Sem wearable e sem anamnese, afirmar "boa
  // recuperação" é inventar — e era com base nisso que o motor de decisão
  // liberava aumento de carga.
  // ── IN-06: sinal de destreino ─────────────────────────────────────────────
  const daysOff = input.daysSinceLastWorkout;
  const detraining: DetrainingSignal | null = daysOff >= DETRAINING_DAYS && daysOff < 999
    ? {
      daysOff,
      severity: daysOff >= DETRAINING_HIGH_DAYS * 2 ? 'high' : daysOff >= DETRAINING_HIGH_DAYS ? 'moderate' : 'mild',
      reintroductionWeeks: daysOff >= DETRAINING_HIGH_DAYS * 2 ? 3 : daysOff >= DETRAINING_HIGH_DAYS ? 2 : 1,
    }
    : null;

  const confidence: RecoveryConfidence = hasWearable
    ? (hasAnamnesis ? 'high' : 'medium')
    : hasAnamnesis ? 'medium' : 'none';
  const evidence = { wearable: hasWearable, wearableAgeHours: ageHours != null ? Math.round(ageHours) : null, anamnesis: hasAnamnesis, trainingLoad: hasTrainingLoad };

  if (confidence === 'none') {
    factors.unshift('Sem sono, estresse ou dado de relógio registrados — não há como avaliar a sua recuperação. O que aparece abaixo é só a carga de treino.');
    return { score, category: 'unknown', factors, usedWearable: false, confidence, evidence, detraining };
  }

  // IN-06: com destreino, a categoria não sobe a 'excellent'. "Excelente" é o
  // que libera progressão nos outros motores, e progressão é justamente o que
  // não se faz no primeiro treino depois de uma pausa longa.
  let category = categorize(score);
  if (detraining && (category === 'excellent' || category === 'good')) category = 'moderate';

  return {
    score,
    category,
    factors,
    usedWearable: hasWearable,
    confidence,
    evidence,
    detraining,
  };
}
