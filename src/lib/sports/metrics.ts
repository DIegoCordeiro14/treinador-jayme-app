/**
 * CW-05 — métrica principal por modalidade (UX Evolution, pendências do Cardio).
 * Pace só faz sentido para a família de corrida (corrida, esteira, trilha, caminhada);
 * bike fala em km/h, natação em ritmo por 100 m e o resto só em duração.
 * Puro e determinístico: nenhum motor é tocado aqui, só apresentação.
 */
import { metricsFamilyOf, type ModalityId } from './catalog';

export type PrimaryMetric = 'pace_km' | 'speed_kmh' | 'pace_100m' | 'duration';

/** Família de métricas usada para agrupar metas semanais: corrida (km), bike (km), natação (m) e outras (min). */
export type GoalFamily = 'running' | 'cycling' | 'swim' | 'other';

export function primaryMetricOf(modalityId: ModalityId | null | undefined): PrimaryMetric {
  switch (metricsFamilyOf(modalityId)) {
    case 'running': return 'pace_km';
    case 'cycling': return 'speed_kmh';
    case 'swim': return 'pace_100m';
    default: return 'duration';
  }
}

export function goalFamilyOf(modalityId: ModalityId | null | undefined): GoalFamily {
  switch (metricsFamilyOf(modalityId)) {
    case 'running': return 'running';
    case 'cycling': return 'cycling';
    case 'swim': return 'swim';
    default: return 'other';
  }
}

export const GOAL_FAMILY_LABEL: Record<GoalFamily, string> = { running: 'Corrida', cycling: 'Bike', swim: 'Natação', other: 'Outras' };
/** Unidade da meta semanal de cada família. */
export const GOAL_FAMILY_UNIT: Record<GoalFamily, 'km' | 'm' | 'min'> = { running: 'km', cycling: 'km', swim: 'm', other: 'min' };

/** Rótulo curto da unidade da métrica principal ("/km", "km/h", "/100 m", ""). */
export function primaryMetricUnit(metric: PrimaryMetric): string {
  return metric === 'pace_km' ? '/km' : metric === 'speed_kmh' ? 'km/h' : metric === 'pace_100m' ? '/100 m' : '';
}

/** Nome da métrica para títulos ("pace", "velocidade", "ritmo", "tempo"). */
export function primaryMetricName(metric: PrimaryMetric): string {
  return metric === 'pace_km' ? 'pace' : metric === 'speed_kmh' ? 'velocidade' : metric === 'pace_100m' ? 'ritmo' : 'tempo';
}

function mmss(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.round(totalSec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Formata a métrica principal a partir do pace em segundos por km (o que o GPS calcula).
 * `duration` devolve '' porque o tempo já aparece em outro lugar da tela.
 */
export function formatPrimaryFromSecPerKm(metric: PrimaryMetric, secPerKm: number | null | undefined): string {
  if (metric === 'duration') return '';
  if (secPerKm == null || !isFinite(secPerKm) || secPerKm <= 0) return '--:--';
  if (metric === 'pace_km') return mmss(secPerKm);
  if (metric === 'pace_100m') return mmss(secPerKm / 10);
  const kmh = 3600 / secPerKm;
  return kmh.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** O mesmo, a partir do pace em minutos por km (o que as sessões gravadas permitem derivar). */
export function formatPrimaryFromMinPerKm(metric: PrimaryMetric, minPerKm: number | null | undefined): string {
  return formatPrimaryFromSecPerKm(metric, minPerKm != null ? minPerKm * 60 : null);
}

/** "5:12/km", "27,4 km/h", "1:48/100 m" ou null quando a métrica não existe para a modalidade. */
export function primaryMetricLabel(modalityId: ModalityId | null | undefined, minPerKm: number | null | undefined): string | null {
  const metric = primaryMetricOf(modalityId);
  if (metric === 'duration' || minPerKm == null) return null;
  const v = formatPrimaryFromMinPerKm(metric, minPerKm);
  return metric === 'speed_kmh' ? `${v} km/h` : `${v}${primaryMetricUnit(metric)}`;
}

/** Faixas de intensidade por velocidade média (km/h), por família. Rótulos iguais aos já gravados em cardio_sessions.intensity. */
export function intensityFromSpeed(modalityId: ModalityId | null | undefined, speedKmh: number): 'leve' | 'moderada' | 'alta' | 'muito alta' {
  const fam = goalFamilyOf(modalityId);
  const t = fam === 'cycling' ? [18, 25, 30] : fam === 'swim' ? [2, 3, 4] : modalityId === 'cardio.walking' ? [4, 5.5, 6.5] : [5, 8, 12];
  return speedKmh > t[2] ? 'muito alta' : speedKmh > t[1] ? 'alta' : speedKmh > t[0] ? 'moderada' : 'leve';
}
