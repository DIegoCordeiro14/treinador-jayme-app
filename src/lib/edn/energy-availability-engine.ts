// src/lib/edn/energy-availability-engine.ts
// ─────────────────────────────────────────────────────────────────────────────
// IN-01 — Disponibilidade energética e CARGA TOTAL. PURO.
//
// Cada motor olhava um pedaço e acertava o seu pedaço: a recuperação via sono e
// sessões, o cardio via ACWR, a nutrição via peso. Ninguém somava. O atleta de
// déficit agressivo + 6 treinos onde o plano pede 5 + 25 km de corrida + 5,2 h
// de sono recebia, no mesmo dia, "descanse hoje" e "reduza mais 100 kcal" — duas
// orientações certas isoladamente e contraditórias juntas.
//
// Este motor não prescreve nada: ele mede a soma, nomeia a causa e devolve dois
// números que os outros usam — quanto conter o déficit e quanto descontar da
// recuperação. A hierarquia é a do curso: recuperação antes de energia.
// ─────────────────────────────────────────────────────────────────────────────

export type EnergyRisk = 'none' | 'watch' | 'high' | 'severe';

export interface EnergyLoadInput {
  /** O atleta está em fase de corte (déficit planejado). */
  goalIsCut: boolean;
  /** Déficit atual como fração do TDEE (0.18 = 18%). Negativo/nulo = sem déficit. */
  deficitPctOfTdee?: number | null;
  /** Ritmo de perda semanal em fração do peso corporal (0.01 = 1%/semana). */
  weeklyRatePctBw?: number | null;
  sessionsLast7?: number | null;
  plannedPerWeek?: number | null;
  cardioAcwr?: number | null;
  cardioKmWeek?: number | null;
  cardioGoalKm?: number | null;
  /** Fase 2 (docs/multisport-intelligence/11 §3): ACWR da carga interna de TODAS as atividades e carga planejada da semana (au). */
  acwrInternal?: number | null;
  plannedLoadWeekAu?: number | null;
  externalLoadWeekAu?: number | null;
  /** Horas de sono medidas/declaradas. */
  sleepHours?: number | null;
  recoveryScore?: number | null;
  /** Variação % do top set recente (negativo = força caindo). */
  strengthTrendPct?: number | null;
}

export interface EnergyLoadAssessment {
  risk: EnergyRisk;
  /** Sinais que somaram (texto curto, em PT-BR). */
  drivers: string[];
  /** A causa única, quando há combinação — para alerta e Coach. */
  cause: string | null;
  /** Fator a aplicar sobre o DÉFICIT calculado (1 = sem conter). */
  deficitFactor: number;
  /** Pontos a descontar da recuperação por conta do déficit (0 quando não há). */
  recoveryPenalty: number;
  note: string;
}

// Limites conservadores: a ideia é pegar a soma, não discutir com quem está
// num corte normal e dormindo bem.
export const AGGRESSIVE_DEFICIT_PCT = 0.20;
export const SEVERE_DEFICIT_PCT = 0.25;
export const FAST_RATE_PCT_BW = 0.01;     // 1% do peso por semana
export const VERY_FAST_RATE_PCT_BW = 0.012;
export const LOW_SLEEP_HOURS = 6;

const DEFICIT_FACTOR: Record<EnergyRisk, number> = { none: 1, watch: 1, high: 0.6, severe: 0.35 };

export function assessEnergyLoad(i: EnergyLoadInput): EnergyLoadAssessment {
  const drivers: string[] = [];

  const deficitPct = i.deficitPctOfTdee ?? null;
  const ratePct = i.weeklyRatePctBw ?? null;
  const aggressiveDeficit = (deficitPct != null && deficitPct >= AGGRESSIVE_DEFICIT_PCT)
    || (ratePct != null && ratePct >= FAST_RATE_PCT_BW);
  const severeDeficit = (deficitPct != null && deficitPct >= SEVERE_DEFICIT_PCT)
    || (ratePct != null && ratePct >= VERY_FAST_RATE_PCT_BW);
  if (aggressiveDeficit) {
    drivers.push(severeDeficit ? 'déficit calórico muito agressivo' : 'déficit calórico agressivo');
  }

  if (i.sessionsLast7 != null && i.plannedPerWeek != null && i.plannedPerWeek > 0 && i.sessionsLast7 > i.plannedPerWeek) {
    drivers.push(`volume de treino acima do plano (${i.sessionsLast7} de ${i.plannedPerWeek})`);
  }
  const cardioHigh = (i.cardioAcwr != null && i.cardioAcwr >= 1.3)
    || (i.cardioKmWeek != null && i.cardioGoalKm != null && i.cardioGoalKm > 0 && i.cardioKmWeek > i.cardioGoalKm * 1.2);
  if (cardioHigh) drivers.push('carga de cardio acima da meta');
  // Fase 2: carga de atividades (luta, funcional, natação…) sem km também conta — uma vez só
  else if (i.acwrInternal != null && i.acwrInternal >= 1.3) drivers.push(`carga de atividades subindo (ACWR interno ${i.acwrInternal.toFixed(2)})`);
  if (i.plannedLoadWeekAu != null && i.externalLoadWeekAu != null && i.externalLoadWeekAu > 0 && i.plannedLoadWeekAu > i.externalLoadWeekAu * 1.3) drivers.push('semana planejada com carga de atividades acima do habitual');
  if (i.sleepHours != null && i.sleepHours < LOW_SLEEP_HOURS) drivers.push(`sono curto (${i.sleepHours} h)`);
  if (i.strengthTrendPct != null && i.strengthTrendPct <= -3) drivers.push(`força caindo (${i.strengthTrendPct}%)`);
  if (i.recoveryScore != null && i.recoveryScore < 50) drivers.push(`recuperação baixa (${i.recoveryScore}/100)`);

  // Sem déficit (ou fora de corte), a soma vira carga de treino — relevante, mas
  // não é "baixa disponibilidade energética".
  const energyRelevant = i.goalIsCut && (aggressiveDeficit || (deficitPct != null && deficitPct > 0));

  let risk: EnergyRisk = 'none';
  if (drivers.length >= 4) risk = 'severe';
  else if (drivers.length === 3) risk = 'high';
  else if (drivers.length >= 1) risk = 'watch';
  // A soma só aperta o déficit quando existe déficit para apertar.
  if (!energyRelevant && risk !== 'none') risk = drivers.length >= 3 ? 'high' : 'watch';

  const recoveryPenalty = !energyRelevant ? 0 : severeDeficit ? 14 : aggressiveDeficit ? 8 : 0;

  const cause = drivers.length >= 3
    ? `Baixa disponibilidade energética: ${drivers.slice(0, 4).join(' + ')}. Somados, estes sinais são UMA causa — não quatro problemas separados.`
    : null;

  const note = risk === 'none'
    ? 'Carga total e energia dentro do esperado.'
    : risk === 'watch'
      ? `Atenção à carga total: ${drivers.join('; ')}.`
      : `Carga total alta com energia baixa (${drivers.join('; ')}). Recuperação vem antes de aprofundar déficit: o plano contém o déficit em vez de aumentá-lo.`;

  return {
    risk, drivers, cause,
    deficitFactor: energyRelevant ? DEFICIT_FACTOR[risk] : 1,
    recoveryPenalty, note,
  };
}

/**
 * Desconto de recuperação por déficit energético, isolado para o
 * recovery-engine: ele já conta sono, sessões, ACWR e performance, então aqui
 * entra SÓ o que faltava — a energia.
 */
export function deficitRecoveryPenalty(deficitPctOfTdee: number | null | undefined, weeklyRatePctBw: number | null | undefined): { points: number; factor: string | null } {
  const d = deficitPctOfTdee ?? null;
  const r = weeklyRatePctBw ?? null;
  if ((d != null && d >= SEVERE_DEFICIT_PCT) || (r != null && r >= VERY_FAST_RATE_PCT_BW)) {
    return { points: 14, factor: 'Déficit calórico muito agressivo — recuperar com pouca energia disponível é mais lento, mesmo dormindo bem' };
  }
  if ((d != null && d >= AGGRESSIVE_DEFICIT_PCT) || (r != null && r >= FAST_RATE_PCT_BW)) {
    return { points: 8, factor: 'Déficit calórico agressivo — parte da sua capacidade de recuperação está sendo gasta no corte' };
  }
  return { points: 0, factor: null };
}
