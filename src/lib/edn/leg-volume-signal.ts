// leg-volume-signal.ts
// ─────────────────────────────────────────────────────────────────────────────
// CA-12 — O que a musculação está fazendo com os membros inferiores, em forma de
// sinal para o cardio. Sem isso, força e cardio progrediam no mesmo bloco e a
// fadiga de MMII se somava sem ninguém controlar.
//
// Tudo relativo ao próprio atleta: "volume alto" é alto PARA ELE (CA-07), não um
// número absoluto. Puro e determinístico.
// ─────────────────────────────────────────────────────────────────────────────

export interface StrengthSessionLite {
  startedAtMs: number;
  totalVolumeKg?: number | null;
  dayLabel?: string | null;      // nome do dia do treino (ex.: "Pernas")
}

export interface LegVolumeSignal {
  trend: 'rising' | 'stable' | 'falling' | null;  // null = sem história suficiente
  recentHigh: boolean;
  last7Kg: number;
  prev7Kg: number;
  weeklyBaselineKg: number;
  legSessions28: number;
}

const LOWER_RE = /perna|lower|inferior|quadr[ií]|posterior|gl[uú]teo|gluteo|panturr|leg/i;

/** A sessão é de membros inferiores (pelo nome do dia)? */
export function isLowerDay(label?: string | null): boolean {
  return LOWER_RE.test(String(label ?? ''));
}

export function computeLegVolumeSignal(sessions: StrengthSessionLite[], nowMs: number): LegVolumeSignal {
  const legs = (sessions ?? []).filter((s) => Number.isFinite(s?.startedAtMs) && isLowerDay(s.dayLabel));
  const sumIn = (fromDaysAgo: number, toDaysAgo: number) => legs
    .filter((s) => s.startedAtMs > nowMs - fromDaysAgo * 86400000 && s.startedAtMs <= nowMs - toDaysAgo * 86400000)
    .reduce((a, s) => a + (Number(s.totalVolumeKg) || 0), 0);

  const last7Kg = sumIn(7, 0);
  const prev7Kg = sumIn(14, 7);
  const total28 = sumIn(28, 0);
  const weeklyBaselineKg = Math.round(total28 / 4);
  const legSessions28 = legs.filter((s) => s.startedAtMs > nowMs - 28 * 86400000).length;

  // menos de 2 sessões de perna no mês: não há o que afirmar
  if (legSessions28 < 2 || (last7Kg === 0 && prev7Kg === 0)) {
    return { trend: null, recentHigh: false, last7Kg, prev7Kg, weeklyBaselineKg, legSessions28 };
  }

  let trend: LegVolumeSignal['trend'] = 'stable';
  if (prev7Kg > 0) {
    if (last7Kg >= prev7Kg * 1.10) trend = 'rising';
    else if (last7Kg <= prev7Kg * 0.90) trend = 'falling';
  } else if (last7Kg > 0) {
    trend = 'rising';   // voltou a treinar perna depois de uma semana sem
  }

  const recentHigh = weeklyBaselineKg > 0 && last7Kg >= weeklyBaselineKg * 1.15;

  return { trend, recentHigh, last7Kg, prev7Kg, weeklyBaselineKg, legSessions28 };
}
