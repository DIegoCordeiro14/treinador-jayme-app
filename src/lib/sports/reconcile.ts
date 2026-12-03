/**
 * Reconciliação planejado × realizado (docs/multisport-intelligence/16) — pura.
 * Pontuação por modalidade/família, proximidade de início, razão de duração e título.
 * ≥ 0,80 auto-link · 0,55–0,80 sugerir (awaiting_confirmation) · < 0,55 sem par.
 * Famílias diferentes NUNCA se reconciliam; ≥ 2 planejadas disputando a mesma realizada → nunca auto (BLOCO 25).
 * Uma planejada nunca recebe duas realizadas; planejada sem par após a data → not_completed (nunca completed).
 */
import { familyOf, type ModalityId } from './catalog';

export interface PlannedLike { id: string; modalityId: ModalityId; startAt: string; plannedDurationMin: number | null; customName?: string | null; status?: string; completedActivityId?: string | null }
export interface RealizedLike { id: string; table: 'cardio_sessions' | 'workout_sessions'; modalityId: ModalityId; startAt: string; durationMin: number | null; sourceTitle?: string | null; plannedActivityId?: string | null }

export type Decision = 'auto_link' | 'suggest' | 'no_match';
export interface Candidate { plannedId: string; realizedId: string; realizedTable: RealizedLike['table']; score: number; reasons: string[]; decision: Decision }

export const AUTO_THRESHOLD = 0.8;
export const SUGGEST_THRESHOLD = 0.55;
export const WINDOW_H = 6;

const minsBetween = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 60000;

/** Pontuação de um par (16 §2). Famílias diferentes → 0 com motivo. */
export function scorePair(p: PlannedLike, r: RealizedLike): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let s = 0;
  const pf = familyOf(p.modalityId), rf = familyOf(r.modalityId);
  if (p.modalityId === r.modalityId) { s += 0.45; reasons.push('mesma modalidade'); }
  else if (r.modalityId === 'other.unknown') { s += 0.15; reasons.push('realizada sem modalidade identificada'); }
  else if (pf === rf) { s += 0.3; reasons.push('mesma família'); }
  else return { score: 0, reasons: ['famílias diferentes'] };
  const dm = minsBetween(p.startAt, r.startAt);
  if (dm > WINDOW_H * 60) return { score: 0, reasons: [`fora da janela de ${WINDOW_H} h`] };
  if (dm <= 15) { s += 0.3; reasons.push(`início a ${Math.round(dm)} min`); }
  else if (dm <= 45) { s += 0.2; reasons.push(`início a ${Math.round(dm)} min`); }
  else if (dm <= 120) { s += 0.1; reasons.push(`início a ${Math.round(dm)} min`); }
  else reasons.push(`início a ${Math.round(dm / 60 * 10) / 10} h`);
  if (p.plannedDurationMin && r.durationMin) {
    const ratio = r.durationMin / p.plannedDurationMin;
    if (ratio >= 0.6 && ratio <= 1.4) { s += 0.15; reasons.push(`duração ${Math.round(ratio * 100)} % da prevista`); }
    else if (ratio >= 0.4 && ratio <= 2) { s += 0.05; reasons.push(`duração ${Math.round(ratio * 100)} % da prevista`); }
    else reasons.push(`duração ${Math.round(ratio * 100)} % da prevista (fora da faixa)`);
  }
  const name = (p.customName ?? '').trim().toLowerCase();
  if (name && (r.sourceTitle ?? '').toLowerCase().includes(name)) { s += 0.1; reasons.push('título da origem contém o nome da planejada'); }
  return { score: Math.round(Math.min(1, s) * 100) / 100, reasons };
}

export function decide(score: number): Decision { return score >= AUTO_THRESHOLD ? 'auto_link' : score >= SUGGEST_THRESHOLD ? 'suggest' : 'no_match'; }

/**
 * Candidatas para um conjunto de planejadas × realizadas. Já aplica: realizada já ligada não concorre; planejada já concluída
 * não recebe outra; disputa (≥ 2 planejadas ≥ 0,55 pela mesma realizada, ou ≥ 2 realizadas ≥ 0,55 pela mesma planejada) → só sugerir.
 */
export function reconcileCandidates(planned: PlannedLike[], realized: RealizedLike[]): Candidate[] {
  const out: Candidate[] = [];
  for (const p of planned) {
    if (p.completedActivityId || p.status === 'completed' || p.status === 'partially_completed' || p.status === 'cancelled') continue;
    for (const r of realized) {
      if (r.plannedActivityId) continue;
      const { score, reasons } = scorePair(p, r);
      if (score < SUGGEST_THRESHOLD) continue;
      out.push({ plannedId: p.id, realizedId: r.id, realizedTable: r.table, score, reasons, decision: decide(score) });
    }
  }
  const byRealized = new Map<string, number>(); const byPlanned = new Map<string, number>();
  for (const c of out) { byRealized.set(c.realizedId, (byRealized.get(c.realizedId) ?? 0) + 1); byPlanned.set(c.plannedId, (byPlanned.get(c.plannedId) ?? 0) + 1); }
  for (const c of out) {
    if (c.decision === 'auto_link' && ((byRealized.get(c.realizedId) ?? 0) > 1 || (byPlanned.get(c.plannedId) ?? 0) > 1)) {
      c.decision = 'suggest'; c.reasons.push('ambiguidade: mais de uma candidata — confirmação necessária');
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Escolhe os links efetivos: só `auto_link`, um por planejada e um por realizada (maior score primeiro). */
export function pickAutoLinks(cands: Candidate[]): Candidate[] {
  const usedP = new Set<string>(), usedR = new Set<string>(); const picked: Candidate[] = [];
  for (const c of cands) {
    if (c.decision !== 'auto_link' || usedP.has(c.plannedId) || usedR.has(c.realizedId)) continue;
    usedP.add(c.plannedId); usedR.add(c.realizedId); picked.push(c);
  }
  return picked;
}

/** Estado da planejada após o link: completed, ou partially_completed quando a realizada tem < 60 % da duração prevista. */
export function plannedStatusAfterLink(p: PlannedLike, r: RealizedLike): 'completed' | 'partially_completed' {
  if (p.plannedDurationMin && r.durationMin && r.durationMin / p.plannedDurationMin < 0.6) return 'partially_completed';
  return 'completed';
}

/**
 * Fechamento do dia: planejadas com início no passado (antes de `nowIso − graceH`) e sem par → `not_completed`.
 * `cancelled` é decisão do atleta e não é tocado aqui. Nunca devolve `completed`.
 */
export function closeDay(planned: PlannedLike[], nowIso: string, graceH = 6): { id: string; status: 'not_completed' }[] {
  const limit = new Date(nowIso).getTime() - graceH * 3_600_000;
  return planned
    .filter((p) => !p.completedActivityId && (p.status === 'planned' || p.status === 'awaiting_confirmation' || !p.status) && new Date(p.startAt).getTime() < limit)
    .map((p) => ({ id: p.id, status: 'not_completed' as const }));
}
