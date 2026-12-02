/**
 * V7.7 — Classificador automático de tipo de corrida.
 * Recebe a série de velocidades (km/h) por amostra e classifica cada trecho,
 * gerando distribuição de tempo por faixa + análise textual (ex: nº de tiros).
 */

export type RunZone = 'walk' | 'easy' | 'moderate' | 'hard' | 'sprint';

export const ZONE_LABELS: Record<RunZone, string> = {
  walk: 'Caminhada',
  easy: 'Corrida leve',
  moderate: 'Corrida moderada',
  hard: 'Corrida forte',
  sprint: 'Tiro',
};

export const ZONE_COLORS: Record<RunZone, string> = {
  walk: '#6b7280', easy: '#63D9C5', moderate: '#C8FA75', hard: '#E0773A', sprint: '#C0453A',
};

// ─── CA-24: intensidade RELATIVA ao atleta ───────────────────────────────────
// As faixas absolutas de km/h rotulavam rodagem leve de quem corre a 3:45/km como
// "forte" e esforço máximo de sedentário a 9 km/h como "leve". Quando existe um
// pace de referência do atleta (limiar, ou rodagem leve), as fronteiras passam a
// ser múltiplos desse pace. Sem referência, mantém as faixas absolutas.
export interface RunReference {
  thresholdPaceSecPerKm?: number | null;  // pace de limiar (anaeróbio) em s/km
  easyPaceSecPerKm?: number | null;       // pace de rodagem leve em s/km (fallback)
}

/** Faixas absolutas (km/h) usadas quando não há referência individual. */
export const ABSOLUTE_BOUNDS = { walk: 7, easy: 10, moderate: 13, hard: 16 } as const;

/** Pace de limiar efetivo em s/km, derivado da referência; null se não houver. */
export function resolveThresholdPace(ref?: RunReference | null): number | null {
  const t = ref?.thresholdPaceSecPerKm;
  if (typeof t === 'number' && Number.isFinite(t) && t >= 120 && t <= 900) return t;
  const e = ref?.easyPaceSecPerKm;
  // rodagem leve costuma ficar ~75 s/km mais lenta que o limiar
  if (typeof e === 'number' && Number.isFinite(e) && e >= 150 && e <= 1000) return Math.max(120, e - 75);
  return null;
}

export interface ZoneBounds { walk: number; easy: number; moderate: number; hard: number; relative: boolean }

/** Fronteiras de velocidade (km/h) de cada zona, relativas ao atleta quando possível. */
export function zoneBounds(ref?: RunReference | null): ZoneBounds {
  const T = resolveThresholdPace(ref);
  if (T == null) return { ...ABSOLUTE_BOUNDS, relative: false };
  const speedAt = (paceMult: number) => 3600 / (T * paceMult);
  return {
    walk: speedAt(1.45),      // >45% mais lento que o limiar = caminhada
    easy: speedAt(1.15),      // 15-45% mais lento = rodagem leve
    moderate: speedAt(1.02),  // até 15% mais lento = moderado
    hard: speedAt(0.92),      // do limiar até 8% mais rápido = forte
    relative: true,           // acima disso = tiro
  };
}

export function classifySpeed(kmh: number, ref?: RunReference | null): RunZone {
  const b = zoneBounds(ref);
  if (kmh < b.walk) return 'walk';
  if (kmh < b.easy) return 'easy';
  if (kmh < b.moderate) return 'moderate';
  if (kmh < b.hard) return 'hard';
  return 'sprint';
}

export interface SpeedSample { speedKmh: number; dtSec: number }

export interface RunAnalysis {
  zoneSeconds: Record<RunZone, number>;
  dominant: RunZone;
  sprintCount: number;     // nº de "tiros" (trechos > 16 km/h com duração mínima)
  maxSpeedKmh: number;
  insights: string[];
  relativeBounds?: boolean;   // CA-24: true quando as faixas vieram do pace do atleta
}

const SPRINT_MIN_SEC = 5; // um tiro precisa durar ao menos 5s contínuos

export function analyzeRun(samples: SpeedSample[], ref?: RunReference | null): RunAnalysis {
  const zoneSeconds: Record<RunZone, number> = { walk: 0, easy: 0, moderate: 0, hard: 0, sprint: 0 };
  const bounds = zoneBounds(ref);
  const sprintKmh = Math.round(bounds.hard * 10) / 10;
  let maxSpeed = 0;
  let sprintCount = 0;
  let inSprint = false;
  let sprintDur = 0;

  for (const s of samples) {
    const z = classifySpeed(s.speedKmh, ref);
    zoneSeconds[z] += s.dtSec;
    if (s.speedKmh > maxSpeed) maxSpeed = s.speedKmh;

    if (z === 'sprint') {
      sprintDur += s.dtSec;
      if (!inSprint && sprintDur >= SPRINT_MIN_SEC) { inSprint = true; sprintCount++; }
    } else {
      inSprint = false; sprintDur = 0;
    }
  }

  const dominant = (Object.keys(zoneSeconds) as RunZone[])
    .reduce((a, b) => (zoneSeconds[b] > zoneSeconds[a] ? b : a), 'easy');

  const insights: string[] = [];
  if (sprintCount > 0) insights.push(`Você executou ${sprintCount} tiro${sprintCount > 1 ? 's' : ''} acima de ${sprintKmh} km/h.`);
  insights.push(`Predominância: ${ZONE_LABELS[dominant].toLowerCase()}.`);
  if (zoneSeconds.walk > 0.4 * total(zoneSeconds)) insights.push('Boa parte foi em caminhada — considere reduzir as pausas para ganhar volume aeróbico.');
  if (maxSpeed >= bounds.hard) insights.push(`Velocidade máxima: ${maxSpeed.toFixed(1)} km/h.`);
  if (bounds.relative) insights.push('Faixas calibradas pelo seu pace de referência, não por velocidade fixa.');

  return { zoneSeconds, dominant, sprintCount, maxSpeedKmh: maxSpeed, insights, relativeBounds: bounds.relative };
}

function total(z: Record<RunZone, number>): number {
  return Object.values(z).reduce((a, b) => a + b, 0) || 1;
}
