-- PROPOSTA — NÃO APLICAR sem aprovação. Fase 5: conexão com o Strava (OAuth). Aditiva e idempotente.
-- Os segredos do app (client id/secret) ficam no ambiente da Vercel, nunca aqui; esta tabela guarda só os tokens do atleta.
create table if not exists public.strava_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  athlete_id bigint,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  scope text,
  last_sync_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.strava_connections enable row level security;
drop policy if exists "Users manage own strava connection" on public.strava_connections;
create policy "Users manage own strava connection" on public.strava_connections
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
comment on table public.strava_connections is 'Fase 5: tokens OAuth do Strava por atleta. Importação por /api/strava/sync com dedup (08) e reconciliação (16).';
