// cardio-energy-engine.ts
// ─────────────────────────────────────────────────────────────────────────────
// Cardio OS §9 — Calorias de cardio por PRIORIDADE de fonte (com transparência).
//
// Prioridade: (1) kcal medido pelo wearable; (2) modelo por FC (Keytel) quando há
// FC média, peso, idade, sexo; (3) modelo por MET × peso × duração por modalidade;
// (4) fallback simples por distância. Sempre informa a ORIGEM. Puro/determinístico.
// ─────────────────────────────────────────────────────────────────────────────

import { getProfile } from '../sports/profiles';

export type EnergySourceKind = 'wearable' | 'hr_model' | 'met_model' | 'distance_fallback';

export interface CardioEnergyInput {
  wearableKcal?: number | null;
  weightKg?: number | null;
  age?: number | null;
  gender?: string | null;            // 'male' | 'female'
  durationMin?: number | null;
  distanceKm?: number | null;
  avgHr?: number | null;
  modality: 'running' | 'walking' | 'cycling' | 'swimming' | 'hiit' | 'rowing' | 'other';
  intensity?: 'leve' | 'moderada' | 'alta' | 'muito_alta' | null;
  /**
   * Fase 2 (docs/multisport-intelligence/11 §2): modalidade canônica do catálogo. Quando há perfil sp-1,
   * o MET vem de `metBase` da modalidade real (luta, funcional, escalada…) em vez do genérico `other` = 7.
   * Continua rotulado como estimativa.
   */
  modalityId?: string | null;
  /** Kcal medida pelo relógio é ATIVA ou TOTAL? Total não entra como se fosse só da sessão. */
  energyKind?: 'measured_active' | 'measured_total' | 'estimated_met' | 'estimated_hr' | null;
}

export interface CardioEnergyResult {
  kcal: number;
  source: EnergySourceKind;
  sourceLabel: string;
  estimated: boolean;
}

// MET aproximado por modalidade e intensidade
const MET: Record<string, Record<string, number>> = {
  running: { leve: 8, moderada: 10, alta: 12.5, muito_alta: 15 },
  walking: { leve: 3, moderada: 4.3, alta: 5.5, muito_alta: 6.5 },
  cycling: { leve: 6, moderada: 8, alta: 10, muito_alta: 12 },
  swimming: { leve: 6, moderada: 8, alta: 10, muito_alta: 11 },
  hiit: { leve: 8, moderada: 10, alta: 12, muito_alta: 14 },
  rowing: { leve: 6, moderada: 8.5, alta: 10.5, muito_alta: 12 },
  other: { leve: 5, moderada: 7, alta: 9, muito_alta: 11 },
};

function keytelKcal(i: CardioEnergyInput): number | null {
  if (i.avgHr == null || i.weightKg == null || i.age == null || i.durationMin == null) return null;
  const isFemale = /f/i.test(String(i.gender ?? ''));
  const hr = i.avgHr, w = i.weightKg, a = i.age, t = i.durationMin;
  // Keytel et al. (kcal/min) × minutos
  const perMin = isFemale
    ? (-20.4022 + 0.4472 * hr - 0.1263 * w + 0.074 * a) / 4.184
    : (-55.0969 + 0.6309 * hr + 0.1988 * w + 0.2017 * a) / 4.184;
  return perMin > 0 ? Math.round(perMin * t) : null;
}

/** MET pelo perfil sp-1 da modalidade (Fase 2). `null` sem perfil ou sem MET para a intensidade. */
export function metFromProfile(modalityId: string | null | undefined, intensity: 'leve' | 'moderada' | 'alta' | 'muito_alta'): number | null {
  const p = getProfile(modalityId);
  if (!p) return null;
  if (intensity === 'leve') return p.metBase.light;
  if (intensity === 'moderada') return p.metBase.moderate;
  return p.metBase.high ?? p.metBase.moderate;
}

export function computeCardioEnergy(i: CardioEnergyInput): CardioEnergyResult {
  // 1) wearable — kcal TOTAL do relógio inclui a basal do período; desconta aqui para não contar duas vezes
  if (i.wearableKcal != null && i.wearableKcal > 0) {
    if (i.energyKind === 'measured_total' && i.weightKg != null && i.durationMin != null && i.durationMin > 0) {
      const basalPerMin = (10 * i.weightKg + 6.25 * 175 - 5 * (i.age ?? 30) + (/f/i.test(String(i.gender ?? '')) ? -161 : 5)) / 1440;
      const active = Math.max(0, Math.round(i.wearableKcal - basalPerMin * i.durationMin));
      return { kcal: active, source: 'wearable', sourceLabel: 'Wearable (total − basal do período)', estimated: false };
    }
    return { kcal: Math.round(i.wearableKcal), source: 'wearable', sourceLabel: 'Wearable', estimated: false };
  }
  // 2) modelo por FC (Keytel)
  const hrModel = keytelKcal(i);
  if (hrModel != null && hrModel > 0) {
    return { kcal: hrModel, source: 'hr_model', sourceLabel: 'Estimativa por FC', estimated: true };
  }
  // 3) modelo MET × peso × duração (Fase 2: MET do perfil da modalidade real quando existe)
  if (i.weightKg != null && i.durationMin != null && i.durationMin > 0) {
    const intensity = i.intensity ?? 'moderada';
    const fromProfile = i.modality === 'other' || !MET[i.modality] ? metFromProfile(i.modalityId, intensity) : null;
    const met = fromProfile ?? (MET[i.modality] ?? MET.other)[intensity] ?? 7;
    const kcal = Math.round(met * 3.5 * i.weightKg / 200 * i.durationMin); // fórmula ACSM
    return { kcal, source: 'met_model', sourceLabel: fromProfile != null ? 'Estimativa EDN (MET da modalidade)' : 'Estimativa EDN (MET)', estimated: true };
  }
  // 4) fallback por distância
  const km = i.distanceKm ?? 0;
  const kcalPerKm = i.modality === 'walking' ? 50 : i.modality === 'cycling' ? 30 : 65;
  return { kcal: Math.round(km * kcalPerKm), source: 'distance_fallback', sourceLabel: 'Estimativa simples (distância)', estimated: true };
}

// ── NU-13: gasto LÍQUIDO do cardio, para entrar no TDEE ─────────────────────
//
// `computeCardioEnergy` devolve o gasto BRUTO da sessão. Somar o bruto a um TDEE
// que já inclui a taxa basal das 24 h contaria duas vezes a energia basal do
// tempo em que a pessoa estava correndo. O que o TDEE precisa é o ADICIONAL:
// bruto menos a basal do mesmo período.
//
// Isto substitui o antigo acréscimo no fator de atividade, que tinha teto de
// +0,12 e cobria só ~55% do custo real de quem corre 40 km/semana — subalimentar
// corredor em fase de corte é a receita de perder massa e performance.

export interface CardioSessionEnergyInput extends CardioEnergyInput {
  /** Minutos da sessão; sem isto a basal do período não é descontável. */
  durationMin?: number | null;
}

export interface WeeklyCardioEnergy {
  /** Gasto líquido semanal (kcal) — o que o TDEE deve somar. */
  netKcalWeek: number;
  grossKcalWeek: number;
  /** Minutos de cardio na semana (medidos ou estimados pelo pace). */
  minutesWeek: number;
  sessions: number;
  /** Alguma sessão teve o gasto estimado (não medido por wearable). */
  estimated: boolean;
  note: string;
}

/** Pace assumido quando a sessão não traz duração (min/km, por modalidade). */
const ASSUMED_PACE_MIN_PER_KM: Record<string, number> = {
  running: 5.5, walking: 12, cycling: 2.2, swimming: 25, rowing: 4, hiit: 6, other: 6,
};

/**
 * Gasto líquido semanal de cardio. Cada sessão passa pelo motor de energia
 * (wearable → FC → MET → distância) e tem a basal do próprio período descontada.
 */
export function weeklyCardioNetKcal(
  sessions: CardioSessionEnergyInput[],
  ctx: { bmrKcalPerDay: number | null },
): WeeklyCardioEnergy {
  let gross = 0, minutes = 0, estimated = false, n = 0;
  for (const s of sessions) {
    const e = computeCardioEnergy(s);
    if (e.kcal <= 0) continue;
    const mins = s.durationMin != null && s.durationMin > 0
      ? s.durationMin
      : (s.distanceKm ?? 0) * (ASSUMED_PACE_MIN_PER_KM[s.modality] ?? 6);
    gross += e.kcal;
    minutes += Math.max(0, mins);
    estimated = estimated || e.estimated;
    n++;
  }
  const bmrPerMin = ctx.bmrKcalPerDay != null && ctx.bmrKcalPerDay > 0 ? ctx.bmrKcalPerDay / 1440 : 0;
  const basal = Math.round(bmrPerMin * minutes);
  const net = Math.max(0, Math.round(gross - basal));
  return {
    netKcalWeek: net, grossKcalWeek: Math.round(gross), minutesWeek: Math.round(minutes), sessions: n, estimated,
    note: n === 0
      ? 'Sem cardio registrado na semana.'
      : `${n} sessão(ões), ${Math.round(minutes)} min: ${Math.round(gross)} kcal brutas − ${basal} kcal de taxa basal do mesmo período = ${net} kcal adicionais na semana${estimated ? ' (estimadas)' : ' (medidas)'}.`,
  };
}
