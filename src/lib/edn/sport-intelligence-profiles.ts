// sport-intelligence-profiles.ts
// ─────────────────────────────────────────────────────────────────────────────
// Cardio OS §16 — Sport Intelligence Profiles.
//
// Perfil de inteligência por modalidade: métricas principais, driver de carga,
// unidade de progressão, foco de fadiga e observações de segurança. Uniformiza o
// tratamento multiesporte (hoje centrado em corrida). Puro/determinístico.
// ─────────────────────────────────────────────────────────────────────────────

import { getModality } from '../sports/catalog';
import { modalityFromText, sportKeyOf } from '../sports/legacy-map';

export type SportKey = 'running' | 'walking' | 'cycling' | 'swimming' | 'hiit' | 'rowing' | 'trail' | 'other';

export interface SportProfile {
  sport: SportKey;
  label: string;
  primaryMetrics: string[];        // ex: ['pace','distance','hr','elevation']
  loadDriver: 'distance' | 'duration' | 'power' | 'intervals';
  progressionUnit: 'km_per_week' | 'minutes_per_week' | 'intervals_per_week';
  fatigueFocus: 'lower' | 'upper' | 'mixed' | 'central';
  usesGps: boolean;
  safetyNotes: string[];
}

const PROFILES: Record<SportKey, SportProfile> = {
  running: { sport: 'running', label: 'Corrida', primaryMetrics: ['pace', 'distance', 'hr', 'elevation', 'cadence'], loadDriver: 'distance', progressionUnit: 'km_per_week', fatigueFocus: 'lower', usesGps: true, safetyNotes: ['Alto impacto — cuidado com joelho/tornozelo/pé.'] },
  trail: { sport: 'trail', label: 'Trilha', primaryMetrics: ['pace', 'distance', 'elevation', 'hr'], loadDriver: 'duration', progressionUnit: 'minutes_per_week', fatigueFocus: 'lower', usesGps: true, safetyNotes: ['Terreno irregular — risco de torção.'] },
  walking: { sport: 'walking', label: 'Caminhada', primaryMetrics: ['distance', 'duration', 'hr'], loadDriver: 'duration', progressionUnit: 'minutes_per_week', fatigueFocus: 'lower', usesGps: true, safetyNotes: ['Baixo impacto — segura na maioria dos casos.'] },
  cycling: { sport: 'cycling', label: 'Ciclismo', primaryMetrics: ['power', 'speed', 'hr', 'elevation', 'distance'], loadDriver: 'power', progressionUnit: 'minutes_per_week', fatigueFocus: 'lower', usesGps: true, safetyNotes: ['Sem impacto articular — bom substituto na corrida em recuperação.'] },
  swimming: { sport: 'swimming', label: 'Natação', primaryMetrics: ['distance', 'pace_100m', 'swolf', 'hr'], loadDriver: 'distance', progressionUnit: 'minutes_per_week', fatigueFocus: 'upper', usesGps: false, safetyNotes: ['Sem impacto — excelente para lesões de membros inferiores.'] },
  hiit: { sport: 'hiit', label: 'HIIT', primaryMetrics: ['intervals', 'hr', 'duration'], loadDriver: 'intervals', progressionUnit: 'intervals_per_week', fatigueFocus: 'central', usesGps: false, safetyNotes: ['Alta fadiga central — dosar frequência.'] },
  rowing: { sport: 'rowing', label: 'Remo', primaryMetrics: ['distance', 'pace_500m', 'power', 'hr'], loadDriver: 'distance', progressionUnit: 'minutes_per_week', fatigueFocus: 'mixed', usesGps: false, safetyNotes: ['Cuidado com lombar na técnica.'] },
  other: { sport: 'other', label: 'Outro', primaryMetrics: ['duration', 'hr'], loadDriver: 'duration', progressionUnit: 'minutes_per_week', fatigueFocus: 'mixed', usesGps: false, safetyNotes: [] },
};

/**
 * Fase 1: deriva do catálogo único (texto → modalityId → SportKey). Aceita também um `modalityId`
 * canônico direto (`cardio.trail`, `swim.pool`…). O fallback por regex só entra quando o catálogo não
 * reconhece o texto (ex.: `athlete_sport` antigo como "corrida_recreativa").
 */
export function getSportProfile(sport: string | null | undefined): SportProfile {
  const s = String(sport ?? '').trim();
  if (!s) return PROFILES.other;
  if (getModality(s)) return PROFILES[sportKeyOf(s)];
  const mid = modalityFromText(s);
  if (mid !== 'other.unknown') return PROFILES[sportKeyOf(mid)];
  const l = s.toLowerCase();
  if (/trail|trilha/.test(l)) return PROFILES.trail;
  if (/run|corr/.test(l)) return PROFILES.running;
  if (/walk|caminh/.test(l)) return PROFILES.walking;
  if (/cycl|bike|bicicl|ciclis|mtb/.test(l)) return PROFILES.cycling;
  if (/swim|nata|nado/.test(l)) return PROFILES.swimming;
  if (/hiit|interval/.test(l)) return PROFILES.hiit;
  if (/row|remo/.test(l)) return PROFILES.rowing;
  return PROFILES.other;
}

export function listSportProfiles(): SportProfile[] { return Object.values(PROFILES); }
