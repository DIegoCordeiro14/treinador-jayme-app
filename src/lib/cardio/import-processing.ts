/**
 * Import Processing — reconstrói a corrida importada com fidelidade.
 * Normaliza rota GPS e série de FC de fontes oficiais e calcula (determinístico)
 * FC média/máx/mín, tempo por zona, distribuição %, deriva cardíaca e pace×FC.
 * A IA NÃO calcula esses números — apenas interpreta o resultado.
 */
import { resolveMaxHr, type HrMaxSource } from '../edn/heart-rate-zone-engine';import { cleanHeartRate } from '../edn/hr-outlier-engine';

export interface ImportedGpsPoint { timestamp?: string | null; latitude: number; longitude: number; altitude?: number | null; accuracy?: number | null; speedMps?: number | null; bearing?: number | null }
export interface ImportedHeartRateSample { timestamp?: string | null; bpm: number }

export interface ImportedCardioActivity {
  externalId: string; provider: string; performedAt: string; activityType: string;
  durationSeconds: number; distanceMeters?: number | null; caloriesKcal?: number | null;
  averageHeartRate?: number | null; maxHeartRate?: number | null; cadence?: number | null; elevationGainMeters?: number | null;
  gpsPoints: ImportedGpsPoint[]; heartRateSamples: ImportedHeartRateSample[];
  rawMetadata?: Record<string, unknown>;
}

// ── GPS: validar/ordenar/dedup (wearable = só validação, sem filtro agressivo) ─
export function processGpsPoints(points: ImportedGpsPoint[]): ImportedGpsPoint[] {
  const valid = points.filter(p =>
    Number.isFinite(p.latitude) && Number.isFinite(p.longitude) &&
    Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180 &&
    !(p.latitude === 0 && p.longitude === 0));
  const withT = valid.filter(p => p.timestamp);
  if (withT.length === valid.length && withT.length > 0) {
    valid.sort((a, b) => new Date(a.timestamp as string).getTime() - new Date(b.timestamp as string).getTime());
  }
  // remove duplicados consecutivos (mesma coordenada e timestamp)
  const out: ImportedGpsPoint[] = [];
  for (const p of valid) {
    const last = out[out.length - 1];
    if (last && last.latitude === p.latitude && last.longitude === p.longitude && last.timestamp === p.timestamp) continue;
    out.push(p);
  }
  return out;
}

// ── FC: zonas por %FCmáx (Z1<60, Z2 60-70, Z3 70-80, Z4 80-90, Z5 90+) ─────────
export interface HrMetrics {
  avg: number | null; max: number | null; min: number | null;
  maxHrRef: number | null;          // CA-06: FC máx de referência; null quando não há base
  maxHrRefSource?: HrMaxSource;     // de onde veio
  reliableMax?: number | null;      // pico SUSTENTADO (sem outliers)
  hrFlags?: string[];               // o que o motor de outlier removeu
  timeInZonePct: number[];          // [Z1..Z5] em % das amostras
  drift: number | null;             // deriva: FC média 2ª metade vs 1ª metade (%)
  samples: number;
}

export function processHeartRate(samples: ImportedHeartRateSample[], maxHrProvided: number | null, age: number | null): HrMetrics {
  const bpms = samples.map(s => s.bpm).filter(b => Number.isFinite(b) && b >= 30 && b <= 230);
  if (!bpms.length) {
    // CA-06/TC-17: sem amostras e sem idade não existe FCmáx de referência. Antes
    // devolvia 190 fixo e as zonas saíam calculadas sobre um número inventado.
    const r = resolveMaxHr({ configuredMaxHr: maxHrProvided, age });
    return { avg: null, max: null, min: null, maxHrRef: r.maxHr, maxHrRefSource: r.source, reliableMax: null, hrFlags: ['sem amostras de FC'], timeInZonePct: [0, 0, 0, 0, 0], drift: null, samples: 0 };
  }
  const max = Math.max(...bpms);
  const min = Math.min(...bpms);
  const avg = Math.round(bpms.reduce((a, b) => a + b, 0) / bpms.length);

  // CA-06/TC-19: o pico da sessão passa pelo motor de outlier antes de virar
  // referência. Um único artefato de 224 bpm não é a FCmáx do atleta.
  const cleaned = cleanHeartRate(
    samples.map((s, idx) => {
      const t = s.timestamp ? new Date(s.timestamp).getTime() : NaN;
      return { tSec: Number.isFinite(t) ? Math.round(t / 1000) : idx, bpm: s.bpm };
    }),
    { historicalMax: maxHrProvided ?? null },
  );
  const resolved = resolveMaxHr({
    measuredMaxHr: cleaned.reliableMax,
    configuredMaxHr: maxHrProvided,
    age,
  });
  // sem medida confiável, sem configurada e sem idade: usa o pico limpo observado
  const maxHrRef = resolved.maxHr ?? cleaned.reliableMax ?? max;

  const zoneCount = [0, 0, 0, 0, 0];
  for (const b of bpms) {
    const pct = b / maxHrRef;
    const z = pct < 0.6 ? 0 : pct < 0.7 ? 1 : pct < 0.8 ? 2 : pct < 0.9 ? 3 : 4;
    zoneCount[z]++;
  }
  const timeInZonePct = zoneCount.map(c => Math.round((c / bpms.length) * 100));
  // deriva cardíaca: metade final vs inicial
  let drift: number | null = null;
  if (bpms.length >= 6) {
    const mid = Math.floor(bpms.length / 2);
    const a1 = bpms.slice(0, mid).reduce((a, b) => a + b, 0) / mid;
    const a2 = bpms.slice(mid).reduce((a, b) => a + b, 0) / (bpms.length - mid);
    if (a1 > 0) drift = Math.round(((a2 - a1) / a1) * 1000) / 10;
  }
  return { avg, max, min, maxHrRef, maxHrRefSource: resolved.source, reliableMax: cleaned.reliableMax, hrFlags: cleaned.flags, timeInZonePct, drift, samples: bpms.length };
}

// Estado da importação (sincronização incremental).
export function importStatus(a: { gpsPoints: unknown[]; heartRateSamples: unknown[]; distanceMeters?: number | null }): string {
  const hasGps = a.gpsPoints.length > 1;
  const hasHr = a.heartRateSamples.length > 0;
  if (hasGps && hasHr) return 'complete';
  if (hasGps || hasHr) return 'partial';
  return 'summary_imported';
}
