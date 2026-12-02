// src/lib/athlete-data/canonical-weight.ts
// ─────────────────────────────────────────────────────────────────────────────
// IN-05a / PR-05c — UM peso canônico. PURO.
//
// O peso do atleta vinha de quatro lugares (perfil, bioimpedância, pesagem
// manual, balança conectada) e cada consumidor montava a sua própria cadeia de
// fallback à mão: um preferia a bioimpedância, outro o último log de 14 dias,
// outro o perfil. Resultado: o mesmo atleta, no mesmo dia, com 81,4 kg na
// nutrição e 85 kg no Coach IA. Esta função é a única cadeia; todo mundo chama.
//
// Ela também responde o que faltava em PR-05c: quando duas fontes recentes
// discordam (balança 81,4 × manual 84,0 no mesmo dia), o peso continua sendo
// usado — não dá para parar o app — mas sai marcado como NÃO CONFIRMADO, para
// a tela perguntar e a prescrição não se mover em cima de uma dúvida.
// ─────────────────────────────────────────────────────────────────────────────

import type { DataSource, Measurement, ResolvedMeasurement } from './types';
import { resolveMeasurement } from './measurement-resolver';
import { resolveMetric, type MetricConflict, type MetricMeasurement } from './data-resolution-engine';

export interface CanonicalWeight {
  kg: number | null;
  source: DataSource | null;
  measuredAt: string | null;
  ageDays: number | null;
  /** Veio do número estático da anamnese (sem data de medição): é estimativa. */
  isAssumed: boolean;
  /** Divergência entre fontes recentes, ou leitura que contradiz o histórico. */
  conflict: MetricConflict | null;
  trendBreak: boolean;
  /**
   * O atleta precisa dizer qual valor vale antes de o app tratar este peso como
   * verdade (conflito entre fontes recentes ou quebra de tendência).
   */
  needsConfirmation: boolean;
  note: string | null;
  resolved: ResolvedMeasurement | null;
}

const EMPTY: CanonicalWeight = {
  kg: null, source: null, measuredAt: null, ageDays: null, isAssumed: false,
  conflict: null, trendBreak: false, needsConfirmation: false, note: null, resolved: null,
};

/**
 * @param measurements medições de corpo já coletadas (collectBodyMeasurements)
 * @param profileWeightKg peso declarado na anamnese — entra como último recurso
 */
export function canonicalWeight(
  measurements: Measurement[],
  profileWeightKg?: number | null,
  nowMs = Date.now(),
): CanonicalWeight {
  const all: Measurement[] = [...measurements];
  if (profileWeightKg != null && !all.some((m) => m.metric === 'weight' && m.source === 'profile')) {
    all.push({ metric: 'weight', value: profileWeightKg, source: 'profile', measuredAt: null } as Measurement);
  }
  const resolved = resolveMeasurement('weight', all, nowMs);
  if (!resolved || resolved.value == null) return EMPTY;

  // O valor sai do measurement-resolver (regra de sempre: recência > fonte).
  // A DETECÇÃO DE CONFLITO vem do data-resolution-engine, que é quem compara
  // fontes recentes entre si. São dois papéis, não duas verdades: o número é um.
  let conflict: MetricConflict | null = null;
  try {
    const asMetric = all
      .filter((m) => m.metric === 'weight')
      .map((m) => ({ metric: 'weight', value: m.value, source: m.source, measuredAt: m.measuredAt } as MetricMeasurement));
    conflict = resolveMetric('weight', asMetric, nowMs)?.conflict ?? null;
  } catch { /* sem conflito detectável: segue com o valor canônico */ }

  const trendBreak = resolved.trendBreak === true;
  const needsConfirmation = conflict != null || trendBreak;
  const note = trendBreak
    ? resolved.suspectNote ?? null
    : conflict
      ? `Duas pesagens recentes discordam: ${conflict.a.value} kg (${conflict.a.source}) e ${conflict.b.value} kg (${conflict.b.source}). Confirme qual vale antes de ajustar metas.`
      : null;

  return {
    kg: resolved.value,
    source: resolved.source,
    measuredAt: resolved.measuredAt,
    ageDays: resolved.ageDays,
    isAssumed: resolved.source === 'profile' && resolved.measuredAt == null,
    conflict, trendBreak, needsConfirmation, note, resolved,
  };
}
