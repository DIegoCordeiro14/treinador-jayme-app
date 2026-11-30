-- Coach EDN V9 — P0 de privacidade/segurança (auditoria Bloco 01: P0-01, P0-02, P0-03, P0-05, P2-03).
-- STATUS: PREPARADA, NÃO APLICADA. Aplicar só com aprovação do dono do projeto e JUNTO com o deploy
-- do código que troca `profiles(name, avatar_url)` por `profile_cards(name, avatar_url)` (feed/ranking).
-- Idempotente (pode rodar 2x). Não apaga linhas de nenhuma tabela de dados do atleta.
--
-- Compatibilidade:
--  * Telas do próprio usuário: inalteradas (política "Users can view own profile" continua).
--  * Feed/ranking: passam a embutir `profile_cards` (só id, nome, avatar). Código novo exige esta migração;
--    código antigo + esta migração = feed/ranking sem nomes (por isso deploy junto).
--  * Integrações externas de wearable: o token é ROTACIONADO (o antigo pode ter vazado) — quem usa
--    atalho/integração externa precisa copiar o token novo em Perfil.
-- Rollback: ver bloco no final.

begin;

-- ── P0-02: perfil completo só para o dono; cartão público mínimo para o social ─────────────────
create table if not exists public.profile_cards (
  id uuid primary key references public.profiles(id) on delete cascade,
  name text,
  avatar_url text,
  updated_at timestamptz not null default now()
);
alter table public.profile_cards enable row level security;
drop policy if exists "profile_cards readable by authenticated" on public.profile_cards;
create policy "profile_cards readable by authenticated" on public.profile_cards
  for select to authenticated using (true);
-- escrita só via trigger (sem políticas de insert/update/delete para clientes)

create or replace function public.sync_profile_card()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profile_cards (id, name, avatar_url, updated_at)
  values (new.id, new.name, new.avatar_url, now())
  on conflict (id) do update set name = excluded.name, avatar_url = excluded.avatar_url, updated_at = now();
  return new;
end $$;
revoke execute on function public.sync_profile_card() from public, anon, authenticated;

drop trigger if exists trg_sync_profile_card on public.profiles;
create trigger trg_sync_profile_card after insert or update of name, avatar_url on public.profiles
  for each row execute function public.sync_profile_card();

-- backfill idempotente
insert into public.profile_cards (id, name, avatar_url)
select id, name, avatar_url from public.profiles
on conflict (id) do update set name = excluded.name, avatar_url = excluded.avatar_url, updated_at = now();

-- relações para os embeds do PostgREST (NOT VALID: não falha se houver órfãos antigos)
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'activity_feed_user_card_fkey') then
    alter table public.activity_feed add constraint activity_feed_user_card_fkey
      foreign key (user_id) references public.profile_cards(id) on delete cascade not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'activity_comments_user_card_fkey') then
    alter table public.activity_comments add constraint activity_comments_user_card_fkey
      foreign key (user_id) references public.profile_cards(id) on delete cascade not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'leaderboard_user_card_fkey') then
    alter table public.leaderboard add constraint leaderboard_user_card_fkey
      foreign key (user_id) references public.profile_cards(id) on delete cascade not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'user_xp_user_card_fkey') then
    alter table public.user_xp add constraint user_xp_user_card_fkey
      foreign key (user_id) references public.profile_cards(id) on delete cascade not valid;
  end if;
end $$;

drop policy if exists "Authenticated can view profiles" on public.profiles;

-- ── P0-03: token de wearable pode ter vazado enquanto P0-02 existia → rotacionar ───────────────
update public.profiles set wearable_sync_token = gen_random_uuid() where wearable_sync_token is not null;

-- ── P0-01: medidas corporais não vão mais para o feed; social só para usuários logados ─────────
create or replace function public.handle_bio_feed()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- só o evento, sem peso/%gordura/músculo (dado de saúde não vira conteúdo social)
  insert into activity_feed (user_id, type, data) values (new.user_id, 'body_update', '{}'::jsonb);
  return new;
end $$;
-- remove números já publicados (os dados originais continuam em bioimpedance_data)
update public.activity_feed set data = data - 'weight_kg' - 'body_fat_pct' - 'muscle_kg'
where type = 'body_update' and (data ? 'weight_kg' or data ? 'body_fat_pct' or data ? 'muscle_kg');

alter policy activity_feed_select on public.activity_feed to authenticated;
alter policy comments_select on public.activity_comments to authenticated;
alter policy reactions_select on public.activity_reactions to authenticated;
alter policy team_members_select on public.team_members to authenticated;
alter policy "Anyone can view leaderboard" on public.leaderboard to authenticated;
alter policy "Anyone can view challenge leaderboard" on public.challenge_participants to authenticated;

-- ── P0-05: funções internas fora da API pública ────────────────────────────────────────────────
-- (EXECUTE não é checado quando a função roda como trigger; triggers continuam funcionando)
revoke execute on function public.award_xp(uuid, integer, text) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_session_complete() from public, anon, authenticated;
revoke execute on function public.refresh_user_leaderboard(uuid, text, date, date) from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
revoke execute on function public.refresh_leaderboards_now() from public, anon;      -- tela de ranking (logado) continua
-- ingest_wearable_metrics continua executável por anon: é a porta de integrações externas, protegida pelo token.

-- ── P2-03: search_path fixo nas SECURITY DEFINER ───────────────────────────────────────────────
alter function public.handle_session_complete() set search_path = public, pg_temp;
alter function public.refresh_leaderboards_now() set search_path = public, pg_temp;
alter function public.refresh_user_leaderboard(uuid, text, date, date) set search_path = public, pg_temp;

commit;

-- ── Testes RLS pós-aplicação (rodar como usuário A autenticado) ────────────────────────────────
-- select count(*) from profiles;                         -- esperado: 1 (só o próprio)
-- select id, name from profile_cards limit 5;            -- esperado: vê nomes de outros, sem dados de saúde
-- select wearable_sync_token from profiles where id <> auth.uid(); -- esperado: 0 linhas
-- (anon) select * from activity_feed limit 1;            -- esperado: 0 linhas
-- (anon) rpc award_xp                                     -- esperado: permission denied
--
-- ── Rollback (se necessário) ───────────────────────────────────────────────────────────────────
-- create policy "Authenticated can view profiles" on public.profiles for select to authenticated using (true);
-- alter policy activity_feed_select on public.activity_feed to public;  (idem demais políticas sociais)
-- grant execute on function public.award_xp(uuid, integer, text) to anon, authenticated; (idem demais)
-- (tokens rotacionados e números removidos do feed NÃO voltam — intencional)
