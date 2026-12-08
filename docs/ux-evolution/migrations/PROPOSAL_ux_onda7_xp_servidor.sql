-- ============================================================================
-- UX Evolution · Onda 7 — PROPOSTA: XP concedido no servidor (18 O-D11, aprovado em 29 §0).
-- Aplicar manualmente no SQL Editor do Supabase (udetswmnejfqtetvjpjz) ANTES de ligar
-- NEXT_PUBLIC_UX_WAVE_7. Aditivo e idempotente. Não altera award_xp(uuid,int,text) existente
-- nem o trigger handle_session_complete (XP de treino continua como hoje).
-- ============================================================================

-- 1) Eventos de XP idempotentes: o mesmo (usuário, evento, referência) nunca pontua duas vezes.
create table if not exists public.xp_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  event text not null,          -- 'challenge_completed' | 'onboarding_completed' | 'first_weight' ...
  ref text not null,            -- id do desafio, data, etc.
  xp int not null,
  created_at timestamptz not null default now(),
  unique (user_id, event, ref)
);
alter table public.xp_events enable row level security;
drop policy if exists "Users read own xp events" on public.xp_events;
create policy "Users read own xp events" on public.xp_events for select using (auth.uid() = user_id);
-- Sem política de insert: só a função abaixo (security definer) escreve.

-- 2) Função chamada pelo app: `supabase.rpc('award_xp_event', { p_event, p_ref })`.
--    O usuário é sempre auth.uid() (ninguém pontua outra conta) e o valor é decidido AQUI,
--    não pelo cliente. Reaproveita award_xp() para user_xp + xp_logs.
create or replace function public.award_xp_event(p_event text, p_ref text)
returns table (awarded boolean, xp int, xp_total int, level int)
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_xp int;
  v_reason text;
begin
  if v_user is null then raise exception 'not authenticated'; end if;

  if p_event = 'challenge_completed' then
    -- XP do desafio vem da própria tabela, só se o desafio pertence ao usuário e está concluído.
    select c.xp_reward, 'Desafio concluído: ' || c.title
      into v_xp, v_reason
      from public.challenges c
      join public.challenge_participants cp on cp.challenge_id = c.id and cp.user_id = v_user
     where c.id::text = p_ref and cp.completed = true;
    if v_xp is null then
      return query select false, 0, u.xp_total, u.level from public.user_xp u where u.user_id = v_user;
      return;
    end if;
  elsif p_event = 'onboarding_completed' then
    v_xp := 50; v_reason := 'Primeiros passos concluídos';
  else
    raise exception 'unknown xp event %', p_event;
  end if;

  begin
    insert into public.xp_events (user_id, event, ref, xp) values (v_user, p_event, p_ref, v_xp);
  exception when unique_violation then
    return query select false, 0, u.xp_total, u.level from public.user_xp u where u.user_id = v_user;
    return;
  end;

  perform public.award_xp(v_user, v_xp, v_reason);
  return query select true, v_xp, u.xp_total, u.level from public.user_xp u where u.user_id = v_user;
end $$;

revoke all on function public.award_xp_event(text, text) from public;
grant execute on function public.award_xp_event(text, text) to authenticated;

-- 3) Fecha a brecha atual: o cliente deixa de poder somar XP direto.
--    (Só depois de a flag 7 estar ligada em produção; antes disso o app ainda grava pelo caminho antigo.)
-- revoke update on public.user_xp from authenticated;
-- revoke insert on public.xp_logs from authenticated;
