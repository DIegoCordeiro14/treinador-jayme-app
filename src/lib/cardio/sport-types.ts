/**
 * Tipos de atividade esportiva LEGADOS (26 categorias) — mantidos como rótulo de compatibilidade.
 *
 * Fase 1 (docs/multisport-intelligence/07 §1): este módulo deixou de ter a própria tabela de regex e passou a
 * DERIVAR do catálogo único (`src/lib/sports/catalog.ts` via `normalize.ts` + `legacy-map.ts`). Qualquer rótulo
 * cru de provider (Health Connect/HealthKit/relógio/texto digitado) vira primeiro um `modalityId` canônico e só
 * depois o tipo legado — assim todas as telas e motores antigos continuam funcionando com UMA tradução.
 */
import { legacySportTypeOf, modalityFromText, type LegacySportType } from '../sports/legacy-map';
import { getModality } from '../sports/catalog';

export type SportActivityType = LegacySportType;

const GPS_TYPES = new Set<SportActivityType>(['corrida', 'caminhada', 'trilha', 'ciclismo', 'mtb']);

/** Rótulo cru → tipo legado, passando pelo catálogo (modalidade canônica). */
export function normalizeSportType(raw: string | null | undefined): SportActivityType {
  const r = (raw ?? '').trim();
  if (!r) return 'outro';
  return legacySportTypeOf(modalityFromText(r));
}

/** Rótulo cru → modalidade canônica do catálogo (para quem já pode usar o vocabulário novo). */
export function modalityIdFromRaw(raw: string | null | undefined): string {
  const r = (raw ?? '').trim();
  return r ? modalityFromText(r) : 'other.unknown';
}

export function sportUsesGps(t: SportActivityType): boolean { return GPS_TYPES.has(t); }

/** `usesGps` pela modalidade canônica (preferível ao tipo legado quando houver `modality_id`). */
export function modalityUsesGps(modalityId: string | null | undefined): boolean {
  return !!getModality(modalityId)?.usesGps;
}

export const SPORT_LABEL: Record<SportActivityType, string> = {
  corrida: 'Corrida', caminhada: 'Caminhada', trilha: 'Trilha', ciclismo: 'Ciclismo', mtb: 'Mountain Bike',
  natacao: 'Natação', remo: 'Remo', eliptico: 'Elíptico', esteira: 'Esteira', hiit: 'HIIT',
  musculacao: 'Musculação', crosstraining: 'Cross Training', funcional: 'Funcional', yoga: 'Yoga', mobilidade: 'Mobilidade',
  futebol: 'Futebol', futsal: 'Futsal', basquete: 'Basquete', volei: 'Vôlei', tenis: 'Tênis',
  luta: 'Luta', boxe: 'Boxe', muaythai: 'Muay Thai', jiujitsu: 'Jiu-Jitsu', mma: 'MMA', outro: 'Outro',
};
