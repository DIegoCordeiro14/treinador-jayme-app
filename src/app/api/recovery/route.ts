// /api/recovery — UX Onda 6 (16 E-05/E-06): "Registrar como me sinto".
//  GET  → últimos 14 dias de recovery_logs do atleta + o registro de hoje (para a seção Recuperação).
//  POST { sleepQuality 1–5, soreness 1–5, energy 1–5, sleepHours?, notes? }
//       → upsert em recovery_logs por (user_id, log_date), source 'manual'.
//       O recovery_score gravado é determinístico (média das três escalas em 0–100) — assim o
//       evolution-intelligence passa a usar o registro em vez do substituto do perfil.
// Escalas (iguais às da tela): sono 1 péssimo … 5 ótimo · dor muscular 1 nenhuma … 5 forte · energia 1 sem … 5 alta.
// Requer PROPOSAL_ux_onda6_coach_evolucao.sql (colunas soreness/energy/sleep_quality/notes). Flag desligada → 404.
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { parseJsonBody } from '@/lib/api/validate';
import { uxWave } from '@/lib/ux-flags';
import { invalidateAthleteContext } from '@/lib/edn/athlete-context';

export const runtime = 'nodejs';

const scale = z.number().int().min(1).max(5);
const postBody = z.object({
  sleepQuality: scale,
  soreness: scale,
  energy: scale,
  sleepHours: z.number().min(0).max(16).nullable().optional(),
  notes: z.string().max(280).nullable().optional(),
  /** 'YYYY-MM-DD' local do aparelho; padrão: hoje no servidor. */
  logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/** Puro e determinístico: três escalas 1–5 → 0–100 (dor muscular invertida). */
function selfReportScore(sleepQuality: number, soreness: number, energy: number): number {
  const pts = (sleepQuality - 1) + (5 - soreness) + (energy - 1); // 0..12
  return Math.round((pts / 12) * 100);
}

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export async function GET() {
  if (!uxWave(6)) return Response.json({ error: 'Indisponível' }, { status: 404 });
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Não autenticado' }, { status: 401 });
  const since = localDay(new Date(Date.now() - 14 * 86400000));
  const { data, error } = await supabase
    .from('recovery_logs')
    .select('log_date, sleep_hours, hrv_ms, resting_hr, recovery_score, source, soreness, energy, sleep_quality, notes')
    .eq('user_id', user.id).gte('log_date', since).order('log_date', { ascending: true });
  if (error) return Response.json({ logs: [], today: null, migrationPending: true });
  const today = localDay(new Date());
  const logs = data ?? [];
  return Response.json({ logs, today: logs.find((l: { log_date: string }) => String(l.log_date) === today) ?? null, migrationPending: false });
}

export async function POST(req: NextRequest) {
  if (!uxWave(6)) return Response.json({ error: 'Indisponível' }, { status: 404 });
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Não autenticado' }, { status: 401 });
  const parsed = await parseJsonBody(req, postBody);
  if (!parsed.ok) return parsed.response;
  const b = parsed.data;
  const logDate = b.logDate ?? localDay(new Date());
  const score = selfReportScore(b.sleepQuality, b.soreness, b.energy);
  const row: Record<string, unknown> = {
    user_id: user.id, log_date: logDate, source: 'manual',
    sleep_quality: b.sleepQuality, soreness: b.soreness, energy: b.energy,
    recovery_score: score,
    notes: b.notes ?? null,
  };
  if (b.sleepHours !== undefined) row.sleep_hours = b.sleepHours;
  const { error } = await supabase.from('recovery_logs').upsert(row, { onConflict: 'user_id,log_date' });
  if (error) {
    console.error('[recovery] upsert', error.message);
    return Response.json({ ok: false, error: 'Não foi possível gravar como você se sente. Nada mudou.' }, { status: 500 });
  }
  invalidateAthleteContext(user.id);
  return Response.json({ ok: true, logDate, recoveryScore: score });
}
