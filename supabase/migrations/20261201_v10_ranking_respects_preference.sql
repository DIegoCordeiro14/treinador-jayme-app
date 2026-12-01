-- Coach EDN — ranking passa a respeitar profiles.show_in_ranking (bug achado na auditoria V10).
-- Antes: refresh_leaderboards_now() percorria TODOS os perfis e refresh_user_leaderboard() nunca olhava a
-- preferência → quem desligou "aparecer no ranking" continuava aparecendo para os outros.
-- Idempotente. Remove do ranking só as linhas de quem optou por não aparecer.
begin;

create or replace function public.refresh_user_leaderboard(p_user_id uuid, p_period_type text, p_period_start date, p_period_end date)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_weekly_freq int;
  v_period_weeks numeric;
  v_target_days int;
  v_actual int;
  v_started int;
  v_consistency numeric;
  v_progression numeric;
  v_adherence numeric;
  v_participation numeric;
  v_total numeric;
  v_volume numeric;
  v_challenge int;
  v_show boolean;
begin
  select coalesce(weekly_frequency, 3), coalesce(show_in_ranking, true) into v_weekly_freq, v_show from profiles where id = p_user_id;

  -- Preferência de privacidade: fora do ranking → remove a linha do período e sai.
  if v_show is false then
    delete from leaderboard where user_id = p_user_id and period_type = p_period_type and period_start = p_period_start;
    return;
  end if;

  v_period_weeks := greatest((p_period_end - p_period_start)::numeric / 7.0, 1.0 / 7.0);
  v_target_days  := greatest(round(v_weekly_freq * v_period_weeks), 1);

  select count(*) into v_actual from workout_sessions
   where user_id = p_user_id and started_at::date between p_period_start and p_period_end
     and finished_at is not null;

  select count(*) into v_started from workout_sessions
   where user_id = p_user_id and started_at::date between p_period_start and p_period_end;

  if v_started = 0 and v_actual = 0 then
    delete from leaderboard where user_id = p_user_id and period_type = p_period_type and period_start = p_period_start;
    return;
  end if;

  v_consistency := least(100.0, (v_actual::numeric / v_target_days) * 100.0);

  select count(*) into v_progression from (
    select exercise_id from progressions
     where user_id = p_user_id and recorded_at::date between p_period_start and p_period_end
       and set_type = 'topset'
     group by exercise_id having max(weight_kg) > min(weight_kg)
  ) prog;
  v_progression := least(100.0, v_progression * 20.0);

  v_adherence := case when v_started > 0 then (v_actual::numeric / v_started) * 100.0 else 0 end;

  select count(*) into v_challenge from challenge_participants
   where user_id = p_user_id and joined_at::date between p_period_start and p_period_end;
  v_participation := least(100.0, v_challenge * 25.0);

  v_total := round(v_consistency * 0.40 + v_progression * 0.30 + v_adherence * 0.20 + v_participation * 0.10, 2);

  select coalesce(sum(total_volume_kg), 0) into v_volume from workout_sessions
   where user_id = p_user_id and started_at::date between p_period_start and p_period_end
     and finished_at is not null;

  insert into leaderboard (
    user_id, score_total, score_consistency, score_progression, score_adherence, score_participation,
    period_type, period_start, period_end, rank_position, workouts_count, total_volume_kg, calculated_at
  ) values (
    p_user_id, v_total, round(v_consistency,2), round(v_progression,2), round(v_adherence,2), round(v_participation,2),
    p_period_type, p_period_start, p_period_end, null, v_actual, v_volume, now()
  )
  on conflict (user_id, period_type, period_start) do update set
    score_total        = excluded.score_total,
    score_consistency  = excluded.score_consistency,
    score_progression  = excluded.score_progression,
    score_adherence    = excluded.score_adherence,
    score_participation= excluded.score_participation,
    period_end         = excluded.period_end,
    workouts_count     = excluded.workouts_count,
    total_volume_kg    = excluded.total_volume_kg,
    calculated_at      = now();
end $$;
revoke execute on function public.refresh_user_leaderboard(uuid, text, date, date) from public, anon, authenticated;

-- remove quem já optou por não aparecer
delete from public.leaderboard l using public.profiles p where p.id = l.user_id and p.show_in_ranking is false;

commit;
-- Verificação: select count(*) from leaderboard l join profiles p on p.id = l.user_id where p.show_in_ranking is false;  -- esperado 0
