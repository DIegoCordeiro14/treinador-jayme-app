// weight-trend.ts
// ─────────────────────────────────────────────────────────────────────────────
// NU-06 / NU-07 / NU-08 — TENDÊNCIA DE PESO ROBUSTA (fonte única).
//
// Antes cada rota lia a tendência como "última pesagem − primeira pesagem" da
// janela. Isso faz UMA pesagem fora da curva (retenção hídrica, jantar salgado,
// roupa, balança em piso diferente) mudar o diagnóstico, a meta calórica e o
// TDEE observado. Com ±0,4 kg de ruído normal de pesagem, a leitura de ritmo
// oscilava mais que o próprio emagrecimento.
//
// Aqui a tendência vem de um estimador de Theil–Sen (mediana das inclinações
// par a par) com intercepto pela mediana dos resíduos. Propriedades:
//   · resiste a até ~29% de pontos contaminados — 1 outlier em 10 pesagens não
//     move a reta de forma perceptível;
//   · usa TODAS as pesagens da janela, não só as duas pontas;
//   · devolve o peso AJUSTADO de hoje (ponto da reta), que é o peso de
//     tendência a usar na prescrição, no lugar da última pesagem crua;
//   · devolve o span REAL coberto pelas pesagens (NU-08), para o diagnóstico
//     não afirmar "30 dias" quando só há 9 dias de dados.
//
// Puro/determinístico. Sem I/O.
// ─────────────────────────────────────────────────────────────────────────────

const DAY = 86400000;

/** Mínimo de pesagens em 28 dias para confiar na tendência (NU-06). */
export const MIN_WEIGH_INS_28D = 8;

export interface WeighIn {
  /** epoch ms da pesagem */
  t: number;
  kg: number;
}

export type TrendQuality = 'insufficient' | 'weak' | 'fair' | 'good';

/**
 * Quantos erros-padrão o ritmo precisa ter para ser lido como ritmo, e não como
 * ruído de pesagem (~87% de confiança de um lado). Abaixo disso a balança não
 * distingue "emagrecendo devagar" de "parado": afirmar o ritmo seria inventar
 * precisão que o dado não tem, e é o que fazia o diagnóstico oscilar.
 */
export const SIGNIFICANCE_FACTOR = 1.5;

export interface WeightTrend {
  /**
   * Variação de peso no span coberto (kg; negativo = perdeu). null se
   * insuficiente, e **exatamente 0** quando o ritmo não se distingue do ruído.
   */
  trendKg: number | null;
  /** Variação crua da reta, sem o corte de significância — para transparência. */
  trendKgRaw: number | null;
  /** O ritmo se distingue do ruído de pesagem do atleta? */
  significant: boolean;
  /** Ritmo em kg/semana (negativo = perdeu). null se insuficiente. */
  weeklyRateKg: number | null;
  /** Peso de tendência de hoje: ponto da reta robusta na última data. */
  smoothedKg: number | null;
  /** Dias realmente cobertos entre a primeira e a última pesagem da janela (NU-08). */
  spanDays: number;
  /** Nº de pesagens usadas. */
  n: number;
  /** Dispersão residual em torno da reta (kg) — ruído de pesagem do atleta. */
  residualKg: number | null;
  /** Erro-padrão aproximado do ritmo semanal (kg/sem). */
  rateStdErrKg: number | null;
  /** Confiança 0..1 da tendência: cresce com n e span, cai com ruído (NU-07). */
  confidence: number;
  quality: TrendQuality;
  /** Motivo em PT-BR quando não há tendência confiável. */
  note: string;
}

function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Inclinação de Theil–Sen em kg/dia: mediana das inclinações de todos os pares
 * de pesagens com datas distintas. O(n²), e n aqui é no máximo algumas dezenas.
 */
function theilSenSlopePerDay(pts: WeighIn[]): number {
  const slopes: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const dt = (pts[j].t - pts[i].t) / DAY;
      if (dt > 0) slopes.push((pts[j].kg - pts[i].kg) / dt);
    }
  }
  return slopes.length ? median(slopes) : 0;
}

export interface WeightTrendOptions {
  /** Instante de referência (default: agora). */
  nowMs?: number;
  /** Tamanho da janela em dias (default 28). */
  windowDays?: number;
  /** Mínimo de pesagens exigido na janela. Default: proporcional a MIN_WEIGH_INS_28D. */
  minPoints?: number;
}

/**
 * Tendência robusta de peso na janela. Devolve `trendKg = null` quando não há
 * pesagens suficientes — e nesse caso o chamador NÃO deve diagnosticar nem
 * recalibrar: dado faltando não é dado neutro.
 */
export function robustWeightTrend(series: WeighIn[], opts: WeightTrendOptions = {}): WeightTrend {
  const nowMs = opts.nowMs ?? Date.now();
  const windowDays = opts.windowDays ?? 28;
  const minPoints = opts.minPoints ?? Math.max(3, Math.round((MIN_WEIGH_INS_28D * windowDays) / 28));

  const pts = series
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.kg) && p.kg > 20 && p.kg < 400)
    .filter((p) => p.t <= nowMs && p.t >= nowMs - windowDays * DAY)
    .sort((a, b) => a.t - b.t);

  const empty = (note: string, n: number, spanDays: number): WeightTrend => ({
    trendKg: null, trendKgRaw: null, significant: false, weeklyRateKg: null,
    smoothedKg: pts.length ? pts[pts.length - 1].kg : null,
    spanDays, n, residualKg: null, rateStdErrKg: null, confidence: 0, quality: 'insufficient', note,
  });

  if (!pts.length) return empty('Sem pesagens na janela.', 0, 0);
  const spanDays = Math.round((pts[pts.length - 1].t - pts[0].t) / DAY);
  if (pts.length < minPoints) {
    return empty(`${pts.length} pesagem(ns) em ${windowDays} dias — a tendência exige ao menos ${minPoints}.`, pts.length, spanDays);
  }
  if (spanDays < 7) return empty(`Pesagens cobrem só ${spanDays} dia(s) — sem span para ler ritmo.`, pts.length, spanDays);

  const slopePerDay = theilSenSlopePerDay(pts);
  const intercepts = pts.map((p) => p.kg - slopePerDay * (p.t / DAY));
  const intercept = median(intercepts);
  const fitAt = (t: number) => intercept + slopePerDay * (t / DAY);

  // Ruído residual pela MAD (robusta), convertida para escala de desvio-padrão.
  const resid = pts.map((p) => Math.abs(p.kg - fitAt(p.t)));
  const residualKg = Math.round(median(resid) * 1.4826 * 100) / 100;

  // Erro-padrão do ritmo: sigma / (desvio das datas × sqrt(n)), em kg/semana.
  const tDays = pts.map((p) => p.t / DAY);
  const tMean = tDays.reduce((a, b) => a + b, 0) / tDays.length;
  const tSd = Math.sqrt(tDays.reduce((a, b) => a + (b - tMean) ** 2, 0) / Math.max(1, tDays.length - 1));
  const rateStdErrKg = tSd > 0
    ? Math.round(((residualKg / (tSd * Math.sqrt(pts.length))) * 7) * 100) / 100
    : null;

  const trendKgRaw = Math.round(slopePerDay * spanDays * 100) / 100;
  const weeklyRateRaw = Math.round(slopePerDay * 7 * 100) / 100;
  const smoothedKg = Math.round(fitAt(pts[pts.length - 1].t) * 10) / 10;

  // Corte de significância: ritmo menor que o próprio erro é lido como ZERO.
  const significant = rateStdErrKg == null
    ? Math.abs(weeklyRateRaw) > 0
    : Math.abs(weeklyRateRaw) >= SIGNIFICANCE_FACTOR * rateStdErrKg;
  const trendKg = significant ? trendKgRaw : 0;
  const weeklyRateKg = significant ? weeklyRateRaw : 0;

  // Confiança (NU-07): nº de pesagens, span e precisão do ritmo.
  const nScore = Math.min(1, pts.length / MIN_WEIGH_INS_28D);
  const spanScore = Math.min(1, spanDays / 21);
  const precision = rateStdErrKg != null ? Math.max(0, 1 - Math.min(1, rateStdErrKg / 0.25)) : 0.4;
  const confidence = Math.round(Math.min(1, 0.35 * nScore + 0.3 * spanScore + 0.35 * precision) * 100) / 100;
  const quality: TrendQuality = confidence >= 0.7 ? 'good' : confidence >= 0.5 ? 'fair' : 'weak';

  return {
    trendKg, trendKgRaw, significant, weeklyRateKg, smoothedKg, spanDays, n: pts.length,
    residualKg, rateStdErrKg, confidence, quality,
    note: significant
      ? `${pts.length} pesagens em ${spanDays} dias · ritmo ${weeklyRateKg > 0 ? '+' : ''}${weeklyRateKg} kg/sem (±${rateStdErrKg ?? '?'}), ruído de pesagem ±${residualKg} kg.`
      : `${pts.length} pesagens em ${spanDays} dias · peso estável: a variação lida (${weeklyRateRaw > 0 ? '+' : ''}${weeklyRateRaw} kg/sem) é menor que o seu próprio ruído de pesagem (±${residualKg} kg), então não dá para chamar de ritmo.`,
  };
}

/**
 * Peso de tendência para a prescrição: ponto da reta robusta hoje. Cai para a
 * última pesagem quando não há série suficiente — explicitando qual foi usado,
 * porque peso assumido muda a confiança da meta (§11).
 */
export function trendWeightKg(series: WeighIn[], opts: WeightTrendOptions = {}):
  { kg: number | null; source: 'trend' | 'last_weigh_in' | 'none'; trend: WeightTrend } {
  const trend = robustWeightTrend(series, opts);
  if (trend.smoothedKg != null && trend.trendKg != null) return { kg: trend.smoothedKg, source: 'trend', trend };
  if (trend.smoothedKg != null) return { kg: trend.smoothedKg, source: 'last_weigh_in', trend };
  return { kg: null, source: 'none', trend };
}
