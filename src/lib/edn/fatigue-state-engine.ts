// fatigue-state-engine.ts
// ─────────────────────────────────────────────────────────────────────────────
// Cardio OS (laço) — Estado de fadiga por região com DECAIMENTO.
//
// Agrega o impacto das atividades recentes (activity-impact-engine) aplicando
// decaimento temporal para um estado de fadiga ATUAL por região. É lido pelo
// gerador/adaptive-session/pré-treino para aliviar o treino da região sobrecarregada.
// Puro/determinístico.
//
// Fase 2 (docs/multisport-intelligence/10, 13): regiões core e pegada; meia-vida por
// perfil sp-1 (`recoveryBaseH`); contribuintes principais; e a regra BLOCO 15 — só
// atividades com intensidade conhecida (FC, RPE ou tipo de sessão) disparam redução
// automática; as demais entram no estado, mas com nota "sem intensidade".
// ─────────────────────────────────────────────────────────────────────────────

import { computeActivityImpact, type ActivityKind } from './activity-impact-engine';
import type { ModalityId } from '../sports/catalog';

export interface FatigueActivity {
  dateMs: number;
  kind?: ActivityKind;
  modalityId?: ModalityId | null;   // Fase 2
  label?: string | null;
  sessionType?: string | null;
  rpe?: number | null;
  durationMin: number;
  distanceKm?: number | null;
  avgHrPctMax?: number | null;
  elevationGainM?: number | null;
  strengthMuscles?: string[];
  maxHrRef?: number | null;
}

export type FatigueRegion = 'lower' | 'upper' | 'core' | 'grip' | 'central';

export interface FatigueContributor { label: string; modalityId: ModalityId | null; region: FatigueRegion; value: number; ageHours: number; intensityKnown: boolean }

export interface FatigueState {
  lowerBodyFatigue: number;      // 0..100 (após decaimento)
  upperBodyFatigue: number;
  centralFatigue: number;
  coreFatigue: number;           // Fase 2
  gripFatigue: number;           // Fase 2
  dominantRegion: FatigueRegion | 'none';
  note: string;
  // recomendações para o gerador (só com intensidade conhecida — BLOCO 15)
  reduceLegVolume: boolean;
  reduceUpperVolume: boolean;
  reduceGripWork: boolean;       // Fase 2
  reduceIntensity: boolean;      // fadiga central alta
  /** Fase 2 — fadiga por região (mesmos números, em mapa) e quem contribuiu. */
  byRegion: Record<FatigueRegion, number>;
  /** Mesma conta, só com atividades de intensidade conhecida (é o que decide reduzir). */
  confirmedByRegion: Record<FatigueRegion, number>;
  topContributors: FatigueContributor[];
  unconfirmedActivities: number;
  confidence: 'high' | 'medium' | 'low';
}

const HALF_LIFE_HOURS = 36;      // legado: metade da fadiga dissipa em 36h

function decay(value: number, ageHours: number, halfLife = HALF_LIFE_HOURS): number {
  return value * Math.pow(0.5, ageHours / halfLife);
}

export const REDUCE_THRESHOLD = 55;
export const CENTRAL_THRESHOLD = 60;

export function computeFatigueState(activities: FatigueActivity[], nowMs = Date.now()): FatigueState {
  const all: Record<FatigueRegion, number> = { lower: 0, upper: 0, core: 0, grip: 0, central: 0 };
  const confirmed: Record<FatigueRegion, number> = { lower: 0, upper: 0, core: 0, grip: 0, central: 0 };
  const contributors: FatigueContributor[] = [];
  let unconfirmed = 0, known = 0;
  for (const a of activities) {
    const ageHours = Math.max(0, (nowMs - a.dateMs) / 3_600_000);
    if (ageHours > 96) continue; // >4 dias: fadiga já dissipada
    const impact = computeActivityImpact({
      kind: a.kind, modalityId: a.modalityId ?? null, sessionType: a.sessionType ?? null, rpe: a.rpe ?? null,
      durationMin: a.durationMin, distanceKm: a.distanceKm ?? null,
      avgHrPctMax: a.avgHrPctMax ?? null, elevationGainM: a.elevationGainM ?? null, strengthMuscles: a.strengthMuscles, maxHrRef: a.maxHrRef ?? null,
    });
    const hl = impact.halfLifeHours;
    const parts: [FatigueRegion, number][] = [
      ['lower', impact.lowerBodyFatigue], ['upper', impact.upperBodyFatigue], ['core', impact.coreFatigue], ['grip', impact.gripFatigue], ['central', impact.centralFatigue],
    ];
    if (impact.intensityKnown) known++; else unconfirmed++;
    const label = a.label ?? impact.modalityId ?? a.kind ?? 'atividade';
    for (const [region, v] of parts) {
      const d = decay(v, ageHours, hl);
      // soma com decaimento (fadigas se acumulam, saturando em 100)
      all[region] = Math.min(100, all[region] + d);
      if (impact.intensityKnown) confirmed[region] = Math.min(100, confirmed[region] + d);
      if (d >= 10) contributors.push({ label, modalityId: impact.modalityId, region, value: Math.round(d), ageHours: Math.round(ageHours), intensityKnown: impact.intensityKnown });
    }
  }
  const r = (x: number) => Math.round(x);
  const byRegion: Record<FatigueRegion, number> = { lower: r(all.lower), upper: r(all.upper), core: r(all.core), grip: r(all.grip), central: r(all.central) };
  const confirmedByRegion: Record<FatigueRegion, number> = { lower: r(confirmed.lower), upper: r(confirmed.upper), core: r(confirmed.core), grip: r(confirmed.grip), central: r(confirmed.central) };

  const max = Math.max(byRegion.lower, byRegion.upper, byRegion.central, byRegion.core, byRegion.grip);
  const dominantRegion: FatigueState['dominantRegion'] = max < 20 ? 'none'
    : byRegion.lower === max ? 'lower' : byRegion.upper === max ? 'upper' : byRegion.central === max ? 'central' : byRegion.grip === max ? 'grip' : 'core';

  // BLOCO 15: a redução automática só com intensidade conhecida
  const reduceLegVolume = confirmedByRegion.lower >= REDUCE_THRESHOLD;
  const reduceUpperVolume = confirmedByRegion.upper >= REDUCE_THRESHOLD;
  const reduceGripWork = confirmedByRegion.grip >= REDUCE_THRESHOLD;
  const reduceIntensity = confirmedByRegion.central >= CENTRAL_THRESHOLD;

  const parts: string[] = [];
  if (reduceLegVolume) parts.push('fadiga de membros inferiores alta (atividade recente) — aliviar volume de pernas');
  if (reduceUpperVolume) parts.push('fadiga de membros superiores alta — RIR +1 em puxadas/empurradas');
  if (reduceGripWork) parts.push('pegada fatigada — preferir variantes com apoio (máquina/straps) em puxadas e terra');
  if (reduceIntensity) parts.push('fadiga central alta — conter intensidade');
  if (unconfirmed > 0 && !parts.length && max >= REDUCE_THRESHOLD) parts.push(`${unconfirmed} atividade(s) registrada(s) sem intensidade — não ajustei o treino; informe o RPE para eu considerar`);
  const note = parts.length ? parts.join('; ') + '.' : 'Fadiga de atividade dentro do normal.';

  const total = known + unconfirmed;
  const confidence: FatigueState['confidence'] = total === 0 ? 'high' : known === total ? 'high' : known > 0 ? 'medium' : 'low';
  const topContributors = contributors.sort((a, b) => b.value - a.value).slice(0, 6);

  return {
    lowerBodyFatigue: byRegion.lower, upperBodyFatigue: byRegion.upper, centralFatigue: byRegion.central, coreFatigue: byRegion.core, gripFatigue: byRegion.grip,
    dominantRegion, note, reduceLegVolume, reduceUpperVolume, reduceGripWork, reduceIntensity,
    byRegion, confirmedByRegion, topContributors, unconfirmedActivities: unconfirmed, confidence,
  };
}
