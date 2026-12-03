/**
 * Derivações LEGADAS do catálogo (docs/multisport-intelligence/07 §1, regra 3 do prompt de implementação).
 *
 * Antes havia cinco vocabulários de esporte independentes (SportMap.kt, sport-types.ts, nutrition-input.ts,
 * activity-impact-engine.ts, sport-intelligence-profiles.ts) e um sexto para slots (cardio-schedule-slots.ts).
 * A partir da Fase 1 todos derivam de `catalog.ts`: este módulo traduz um `modalityId` canônico para cada
 * vocabulário antigo, para que os motores existentes continuem funcionando sem mudar de assinatura
 * (a substituição dos vocabulários antigos pelos perfis `sp-1` é a Fase 2).
 */
import { familyOf, type ModalityId } from './catalog';
import { fromProviderString } from './normalize';

/** Os 26 tipos de `src/lib/cardio/sport-types.ts` (mantidos como rótulo de compatibilidade). */
export type LegacySportType =
  | 'corrida' | 'caminhada' | 'trilha' | 'ciclismo' | 'mtb' | 'natacao' | 'remo' | 'eliptico' | 'esteira'
  | 'hiit' | 'musculacao' | 'crosstraining' | 'funcional' | 'yoga' | 'mobilidade'
  | 'futebol' | 'futsal' | 'basquete' | 'volei' | 'tenis'
  | 'luta' | 'boxe' | 'muaythai' | 'jiujitsu' | 'mma'
  | 'outro';

const LEGACY_EXACT: Record<string, LegacySportType> = {
  'cardio.running': 'corrida', 'cardio.treadmill': 'esteira', 'cardio.trail': 'trilha', 'cardio.walking': 'caminhada',
  'cardio.cycling': 'ciclismo', 'cardio.spinning': 'ciclismo', 'cardio.mtb': 'mtb',
  'cardio.rowing': 'remo', 'cardio.rowing_water': 'remo', 'cardio.elliptical': 'eliptico', 'cardio.hiit': 'hiit',
  'functional.crossfit': 'crosstraining', 'mobility.yoga': 'yoga',
  'team.soccer': 'futebol', 'team.futsal': 'futsal', 'team.basketball': 'basquete', 'team.volleyball': 'volei', 'team.beach_volleyball': 'volei',
  'racket.tennis': 'tenis',
  'combat.boxing': 'boxe', 'combat.muay_thai': 'muaythai', 'combat.bjj': 'jiujitsu', 'combat.mma': 'mma',
};

/** modalityId → um dos 26 tipos legados (o mais próximo; família quando não há equivalente exato). */
export function legacySportTypeOf(modalityId: ModalityId | null | undefined): LegacySportType {
  if (!modalityId) return 'outro';
  const exact = LEGACY_EXACT[modalityId];
  if (exact) return exact;
  if (modalityId.startsWith('swim.')) return 'natacao';
  switch (familyOf(modalityId)) {
    case 'strength': return 'musculacao';
    case 'functional': return 'funcional';
    case 'mobility': return 'mobilidade';
    case 'combat': return 'luta';
    default: return 'outro';
  }
}

/** Modalidade do motor de energia (`cardio-energy-engine.ts` / `nutrition-input.ts:normalizeModality`). */
export type EnergyModality = 'running' | 'walking' | 'cycling' | 'swimming' | 'hiit' | 'rowing' | 'other';
export function energyModalityOf(modalityId: ModalityId | null | undefined): EnergyModality {
  switch (modalityId) {
    case 'cardio.running': case 'cardio.treadmill': case 'cardio.trail': return 'running';
    case 'cardio.walking': return 'walking';
    case 'cardio.cycling': case 'cardio.spinning': case 'cardio.mtb': return 'cycling';
    case 'swim.pool': case 'swim.open_water': return 'swimming';
    case 'cardio.hiit': return 'hiit';
    case 'cardio.rowing': case 'cardio.rowing_water': return 'rowing';
    default: return 'other';
  }
}

/** `ActivityKind` do `activity-impact-engine.ts` (Fase 2 passa a usar o perfil sp-1 direto). */
export type LegacyActivityKind = 'running' | 'walking' | 'cycling' | 'swimming' | 'hiit' | 'rowing' | 'strength' | 'other';
export function activityKindOf(modalityId: ModalityId | null | undefined): LegacyActivityKind {
  if (modalityId && familyOf(modalityId) === 'strength') return 'strength';
  return energyModalityOf(modalityId);
}

/** `SportKey` do `sport-intelligence-profiles.ts`. */
export type LegacySportKey = 'running' | 'walking' | 'cycling' | 'swimming' | 'hiit' | 'rowing' | 'trail' | 'other';
export function sportKeyOf(modalityId: ModalityId | null | undefined): LegacySportKey {
  if (modalityId === 'cardio.trail') return 'trail';
  return energyModalityOf(modalityId);
}

/** Resolve texto livre (rótulo do banco, nome digitado, tipo de provedor) para `modalityId` via normalizador único. */
export function modalityFromText(text: string | null | undefined, provider?: string | null): ModalityId {
  return fromProviderString(text, provider ?? null).modalityId;
}
