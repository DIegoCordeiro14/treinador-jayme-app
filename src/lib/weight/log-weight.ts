// src/lib/weight/log-weight.ts
// ─────────────────────────────────────────────────────────────────────────────
// UX Evolution · Onda 5 (11 §6.1–6.3, E-07/E-08) — UMA função para registrar peso.
//
// Antes, três telas gravavam pesagem manual cada uma do seu jeito (upsert por dia em
// `body_weight_logs`). Esta função é a única porta de entrada:
//
//  • flag 5 LIGADA  → insere em `body_weight_logs` com `measured_at` e `source` (sem
//    upsert: duas pesagens no mesmo dia convivem e a precedência é por data E hora) e
//    espelha em `athlete_measurements` (metric_type 'weight'), onde o aceite de quebra
//    de tendência fica gravado (`verified_by_user=true`, `status='valid'`).
//  • flag 5 DESLIGADA → comportamento de hoje: upsert por (user_id, log_date).
//
// Isomórfica: recebe o SupabaseClient por parâmetro; não importa next/headers.
// Fila offline: no cliente usa `insertOrQueue`; no servidor grava direto.
// Fórmulas, RLS e motores intactos — aqui só se grava.
// ─────────────────────────────────────────────────────────────────────────────

import type { SupabaseClient } from '@supabase/supabase-js';
import { uxWave } from '@/lib/ux-flags';
import { emitWeightUpdated } from '@/lib/athlete-data/athlete-events';
import { writeMeasurement } from '@/lib/athlete-data/athlete-measurements-repo';

export type WeightSource = 'manual' | 'coach' | 'import';

export interface LogWeightInput {
  weightKg: number;
  /** Data e hora da pesagem (ISO). Padrão: agora. */
  measuredAt?: string;
  source?: WeightSource;
  bodyFatPct?: number | null;
  /**
   * E-07: o atleta viu o aviso de quebra de tendência e confirmou que o valor está certo.
   * Fica gravado em `athlete_measurements` (verified_by_user=true) — é isso que o motor
   * de estabilidade da meta lê para voltar a propor.
   */
  acceptTrendBreak?: boolean;
  /** Id gerado no cliente para idempotência na fila offline. */
  clientGeneratedId?: string;
}

export interface LogWeightResult {
  ok: boolean;
  /** Id da linha em body_weight_logs (quando conhecida). */
  id?: string;
  /** 'sent' gravou agora · 'queued' ficou na fila offline (só no navegador). */
  delivery?: 'sent' | 'queued';
  /** O que existia no dia antes (modo legado) — para o "Desfazer" devolver. */
  previous?: { weight_kg: number; body_fat_pct: number | null } | null;
  message?: string;
}

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const isBrowser = () => typeof window !== 'undefined';

/** Postgres 42P10: "there is no unique or exclusion constraint matching the ON CONFLICT specification". */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function isMissingUniqueError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code ?? '');
  const msg = String(err.message ?? err.details ?? '').toLowerCase();
  return code === '42P10' || msg.includes('no unique or exclusion constraint');
}

/** Registra uma pesagem. Nunca lança: devolve `{ ok:false, message }`. */
export async function logWeight(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  userId: string,
  input: LogWeightInput,
): Promise<LogWeightResult> {
  const kg = Math.round(Number(input.weightKg) * 10) / 10;
  if (!Number.isFinite(kg) || kg < 20 || kg > 400) return { ok: false, message: 'Digite um peso entre 20 e 400 kg.' };
  const when = input.measuredAt ? new Date(input.measuredAt) : new Date();
  if (Number.isNaN(when.getTime())) return { ok: false, message: 'Data da pesagem inválida.' };
  if (when.getTime() > Date.now() + 5 * 60_000) return { ok: false, message: 'A pesagem não pode estar no futuro.' };
  const logDate = localDay(when);
  const source: WeightSource = input.source ?? 'manual';
  const bf = input.bodyFatPct ?? null;

  try {
    if (!uxWave(5)) {
      // ── Legado: upsert por dia (exatamente o que o app fazia) ──
      const { data: existing } = await supabase.from('body_weight_logs').select('weight_kg, body_fat_pct').eq('user_id', userId).eq('log_date', logDate).maybeSingle();
      const row = { user_id: userId, log_date: logDate, weight_kg: kg, body_fat_pct: bf ?? existing?.body_fat_pct ?? null };
      const previous = existing ? { weight_kg: Number(existing.weight_kg), body_fat_pct: existing.body_fat_pct ?? null } : null;
      // Tenta o upsert por dia. Se a migração da Onda 5 já removeu a UNIQUE (user_id, log_date) e a flag
      // está desligada, o Postgres devolve 42P10 — aí cai para um insert com data+hora e origem.
      const up = await supabase.from('body_weight_logs').upsert(row, { onConflict: 'user_id,log_date' });
      if (!up.error) { emitWeightUpdated('self', 'evolution'); return { ok: true, delivery: 'sent', previous }; }
      if (isMissingUniqueError(up.error)) {
        const fallbackRow = { ...row, measured_at: when.toISOString(), source };
        if (isBrowser()) {
          const { insertOrQueue } = await import('@/lib/offline-queue');
          const r = await insertOrQueue(supabase, [{ table: 'body_weight_logs', rows: [fallbackRow] }], 'Peso');
          if (r === 'error') return { ok: false, message: 'Não foi possível registrar o peso. Tente de novo.' };
          emitWeightUpdated('self', 'evolution');
          return { ok: true, delivery: r, previous };
        }
        const { error } = await supabase.from('body_weight_logs').insert(fallbackRow);
        if (error) return { ok: false, message: error.message };
        emitWeightUpdated('self', 'evolution');
        return { ok: true, delivery: 'sent', previous };
      }
      if (isBrowser()) {
        // Sem rede/sessão: a fila offline reenvia depois (mesmo contrato de antes).
        const { insertOrQueue } = await import('@/lib/offline-queue');
        const r = await insertOrQueue(supabase, [{ table: 'body_weight_logs', rows: [row], onConflict: 'user_id,log_date' }], 'Peso');
        if (r === 'error') return { ok: false, message: 'Não foi possível registrar o peso. Tente de novo.' };
        emitWeightUpdated('self', 'evolution');
        return { ok: true, delivery: r, previous };
      }
      return { ok: false, message: up.error.message };
    }

    // ── Onda 5: insert com data+hora e origem; nada é sobrescrito ──
    const id = input.clientGeneratedId ?? (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`);
    const row = { id, user_id: userId, log_date: logDate, measured_at: when.toISOString(), source, weight_kg: kg, body_fat_pct: bf };
    let delivery: 'sent' | 'queued' = 'sent';
    if (isBrowser()) {
      const { insertOrQueue } = await import('@/lib/offline-queue');
      const r = await insertOrQueue(supabase, [{ table: 'body_weight_logs', rows: [row] }], 'Peso');
      if (r === 'error') return { ok: false, message: 'Não foi possível registrar o peso. Tente de novo.' };
      delivery = r;
    } else {
      const { error } = await supabase.from('body_weight_logs').insert(row);
      if (error) return { ok: false, message: error.message };
    }
    // Espelho na tabela unificada (best-effort): é aqui que o aceite fica guardado.
    try {
      await writeMeasurement(supabase, userId, {
        metric: 'weight', value: kg, unit: 'kg',
        source: source === 'coach' ? 'coach_action' : source === 'import' ? 'import' : 'manual',
        confidence: input.acceptTrendBreak ? 'high' : 'medium',
        measuredAt: when.toISOString(),
        verifiedByUser: input.acceptTrendBreak === true,
        clientGeneratedId: id,
        metadata: { origin: 'logWeight', bodyWeightLogId: id, acceptedTrendBreak: input.acceptTrendBreak === true, bodyFatPct: bf },
      });
    } catch { /* tabela unificada opcional — a pesagem já está gravada */ }
    emitWeightUpdated('self', 'evolution');
    return { ok: true, id, delivery };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Não foi possível registrar o peso.' };
  }
}

/**
 * Desfaz uma pesagem gravada por `logWeight` (toast "Desfazer").
 * Onda 5: apaga a linha pelo id e arquiva o espelho. Legado: devolve o que havia no dia.
 */
export async function undoLogWeight(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  userId: string,
  r: LogWeightResult & { logDate: string },
): Promise<boolean> {
  try {
    if (uxWave(5) && r.id) {
      const { error } = await supabase.from('body_weight_logs').delete().eq('user_id', userId).eq('id', r.id);
      if (error) return false;
      try { await supabase.from('athlete_measurements').update({ status: 'archived' }).eq('user_id', userId).eq('client_generated_id', r.id); } catch { /* opcional */ }
    } else if (r.previous) {
      const restore = { user_id: userId, log_date: r.logDate, weight_kg: r.previous.weight_kg, body_fat_pct: r.previous.body_fat_pct };
      const up = await supabase.from('body_weight_logs').upsert(restore, { onConflict: 'user_id,log_date' });
      if (up.error) {
        // Sem a UNIQUE (Onda 5 aplicada, flag desligada): devolve o valor anterior nas linhas daquele dia.
        if (!isMissingUniqueError(up.error)) return false;
        const { error } = await supabase.from('body_weight_logs').update({ weight_kg: restore.weight_kg, body_fat_pct: restore.body_fat_pct }).eq('user_id', userId).eq('log_date', r.logDate);
        if (error) return false;
      }
    } else {
      const { error } = await supabase.from('body_weight_logs').delete().eq('user_id', userId).eq('log_date', r.logDate);
      if (error) return false;
    }
    emitWeightUpdated('self', 'evolution');
    return true;
  } catch { return false; }
}
