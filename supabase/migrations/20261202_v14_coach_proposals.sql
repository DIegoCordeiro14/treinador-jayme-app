-- Coach EDN · APEX V14 — PR-05: idempotência das ações do Coach.
-- Registra cada ação de treino aplicada (impressão digital) para que a MESMA proposta
-- tocada duas vezes (duplo toque / repetição) seja consumida uma só vez.
-- Aditiva e idempotente. Até esta tabela existir, o app aplica as ações sem o registro
-- (a trava de deload por `deload_active` continua funcionando sem ela).

create table if not exists public.coach_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fingerprint text not null,          -- hash estável do conteúdo da ação (sem campos narrativos)
  action_type text not null,          -- adjust_volume | create_deload | increase_muscle_volume | upgrade_training_level
  status text not null default 'applied',
  applied_at timestamptz not null default now()
);

create index if not exists coach_proposals_user_fp on public.coach_proposals (user_id, fingerprint, applied_at desc);

alter table public.coach_proposals enable row level security;
drop policy if exists "Users manage own coach proposals" on public.coach_proposals;
create policy "Users manage own coach proposals" on public.coach_proposals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
