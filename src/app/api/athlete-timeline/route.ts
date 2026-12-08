import { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { buildTimeline, detectInterference, heavyVolumeThreshold, longCardioThreshold, type TimelineInputs } from '@/lib/athlete-data';
import { projectPlannedWeek } from '@/lib/edn/cardio-schedule-slots';
import { applySessionTrashFilter } from '@/lib/workouts/session-trash';

export const runtime = 'nodejs';

/**
 * GET /api/athlete-timeline?days=60 — READ ONLY (§22/§26).
 * Timeline multi-domínio unificada + avisos de interferência (§27). Cada query é
 * best-effort: uma tabela ausente/errada não derruba a resposta.
 */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const days = Math.min(180, Math.max(7, Number(new URL(req.url).searchParams.get('days') ?? 60)));
  const sinceISO = new Date(Date.now() - days * 86400000).toISOString();
  const sinceDate = sinceISO.slice(0, 10);
  const uid = user.id;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const q = (fn: () => any) => Promise.resolve(fn()).then((r: any) => r?.data ?? []).catch(() => []);

  // Colunas conferidas no schema real (V10): antes pedia workout_sessions.name, cardio_sessions.sport,
  // personal_records.created_at/exercise_name e *.region — inexistentes. Cada consulta falhava em silêncio
  // e treinos, cardio, recordes, condições e desconfortos NUNCA apareciam na linha do tempo.
  const [sessions, cardios, weights, bios, prs, deloads, plans, conditions, discomforts, activePlan] = await Promise.all([
    q(() => applySessionTrashFilter(supabase.from('workout_sessions').select('started_at, total_volume_kg, workout_day:workout_days(name)')).eq('user_id', uid).gte('started_at', sinceISO)),
    q(() => supabase.from('cardio_sessions').select('performed_at, created_at, distance_km, type').eq('user_id', uid).is('deleted_at', null)
      .or(`performed_at.gte.${sinceISO},and(performed_at.is.null,created_at.gte.${sinceISO})`)),
    q(() => supabase.from('body_weight_logs').select('weight_kg, log_date').eq('user_id', uid).gte('log_date', sinceDate)),
    q(() => supabase.from('bioimpedance_data').select('measured_at').eq('user_id', uid).gte('measured_at', sinceISO)),
    q(() => supabase.from('personal_records').select('achieved_at, type, exercise:exercises(name)').eq('user_id', uid).gte('achieved_at', sinceISO)),
    q(() => supabase.from('deloads').select('created_at').eq('user_id', uid).gte('created_at', sinceISO)),
    q(() => supabase.from('workout_plan_versions').select('created_at').eq('user_id', uid).gte('created_at', sinceISO)),
    q(() => supabase.from('physical_conditions').select('created_at, body_region, title').eq('user_id', uid).gte('created_at', sinceISO)),
    q(() => supabase.from('workout_discomfort_logs').select('created_at, body_region').eq('user_id', uid).gte('created_at', sinceISO)),
    // CA-07: plano ativo para projetar a semana que vem
    Promise.resolve(supabase.from('workout_plans').select('schedule_config').eq('user_id', uid).eq('is_active', true).maybeSingle())
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .then((r: any) => r?.data ?? null).catch(() => null),
  ]);

  // Data no fuso do atleta (app é focado no Brasil) — evita off-by-one em
  // relação ao calendário, que agrupa por dia local.
  const dOf = (v: string | null | undefined) => {
    if (!v) return '';
    const t = new Date(v);
    if (Number.isNaN(t.getTime())) return String(v).slice(0, 10);
    try { return t.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); }
    catch { return String(v).slice(0, 10); }
  };
  // CA-07: "pesado" e "longo" medidos contra o próprio histórico do atleta — os
  // 8.000 kg / 12 km absolutos só valem como piso quando falta história.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const heavyThr = heavyVolumeThreshold((sessions as any[]).map((w) => w.total_volume_kg));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const longThr = longCardioThreshold((cardios as any[]).map((c) => c.distance_km));

  // CA-07: o que o calendário prescreve para os próximos 7 dias, para o aviso
  // chegar ANTES da semana acontecer (antes era só retrospectivo).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const planned = projectPlannedWeek((activePlan as any)?.schedule_config ?? null, Date.now(), 7);
  const INTENSE_KINDS = ['hiit', 'run_interval'];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const inputs: TimelineInputs = {
    workouts: [
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...(sessions as any[]).map((w) => ({ date: dOf(w.started_at), label: w.workout_day?.name ?? 'Treino', heavy: (w.total_volume_kg ?? 0) > heavyThr })),
      ...planned.filter((p) => p.isStrength).map((p) => ({
        date: p.date,
        label: p.isLower ? 'Planejado: pernas' : 'Planejado: superiores',
        heavy: p.intensity === 'high',
        planned: true,
      })),
    ],
    cardios: [
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...(cardios as any[]).map((c) => ({ date: dOf(c.performed_at ?? c.created_at), label: c.type ?? 'Cardio', km: c.distance_km ?? null, long: (c.distance_km ?? 0) >= longThr })),
      ...planned.filter((p) => !p.isStrength).map((p) => ({
        date: p.date,
        label: `Planejado: ${p.kind === 'hiit' ? 'HIIT' : p.kind === 'run_interval' ? 'intervalado' : p.kind === 'run_long' ? 'longão' : 'cardio'}`,
        km: null,
        long: p.kind === 'run_long',
        intense: INTENSE_KINDS.includes(p.kind) || p.intensity === 'high',
        planned: true,
      })),
    ],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    weights: (weights as any[]).map((w) => ({ date: dOf(w.log_date), kg: w.weight_kg ?? null })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    bioimpedances: (bios as any[]).map((b) => ({ date: dOf(b.measured_at) })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    prs: (prs as any[]).map((p) => ({ date: dOf(p.achieved_at), label: p.exercise?.name ? `Recorde: ${p.exercise.name}` : 'Novo recorde' })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    deloads: (deloads as any[]).map((d) => ({ date: dOf(d.created_at) })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    planChanges: (plans as any[]).map((p) => ({ date: dOf(p.created_at) })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    conditions: (conditions as any[]).map((c) => ({ date: dOf(c.created_at), label: c.title ? `Condição: ${c.title}` : c.body_region ? `Condição: ${c.body_region}` : 'Condição física' })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    discomforts: (discomforts as any[]).map((d) => ({ date: dOf(d.created_at), region: d.body_region ?? undefined })),
  };
  const all = buildTimeline(inputs).filter((e) => e.date);
  // A timeline mostrada continua sendo a do que aconteceu; a interferência olha
  // também o planejado, para avisar antes (CA-07).
  const events = all.filter((e) => e.meta?.planned !== 1);
  const interference = detectInterference(all);
  return Response.json({ events, interference, days, plannedDays: planned.length ? 7 : 0 });
}
