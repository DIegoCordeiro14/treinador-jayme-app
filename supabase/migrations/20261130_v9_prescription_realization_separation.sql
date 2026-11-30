-- Coach EDN V9 — Bloco 49: separar prescrição de realização + histórico de descanso.
-- Aplicada via Supabase em 30/11/2026 (projeto udetswmnejfqtetvjpjz). Aditiva/nullable.
alter table public.session_sets
  add column if not exists prescribed_load double precision,
  add column if not exists prescribed_reps_min integer,
  add column if not exists prescribed_reps_max integer,
  add column if not exists prescribed_rir integer,
  add column if not exists prescribed_rest_seconds integer,
  add column if not exists actual_rest_seconds integer,
  add column if not exists rir_source text,
  add column if not exists methodology_version text,
  add column if not exists prescription_reason_codes text[];

create table if not exists public.rest_prescription_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid, exercise_id uuid, set_type text,
  prescribed_seconds integer, actual_seconds integer, rule_version text,
  previous_set_id uuid, next_set_id uuid,
  previous_rir integer, next_rir integer,
  previous_load double precision, next_load double precision,
  previous_reps integer, next_reps integer,
  performance_change text, created_at timestamptz not null default now()
);
create index if not exists idx_rest_hist_user_ex on public.rest_prescription_history (user_id, exercise_id, created_at desc);
alter table public.rest_prescription_history enable row level security;
create policy "own rest hist select" on public.rest_prescription_history for select using (user_id = auth.uid());
create policy "own rest hist insert" on public.rest_prescription_history for insert with check (user_id = auth.uid());
