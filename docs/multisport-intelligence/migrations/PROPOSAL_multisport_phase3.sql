-- PROPOSTA — NÃO APLICAR sem aprovação. Fase 3: calendário unificado (planejado, recorrência, reconciliação).
-- Aditiva e idempotente.

create table if not exists public.planned_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  modality_id text not null,
  custom_name text,
  start_at timestamptz not null,
  tz text not null default 'America/Sao_Paulo',
  planned_duration_min integer,
  planned_intensity text,                 -- low | moderate | high
  planned_rpe smallint check (planned_rpe between 1 and 10),
  location text,
  goal text,
  notes text,
  priority text not null default 'flexible',      -- mandatory | priority | flexible | optional | competitive | recreational
  flexibility text not null default 'movable_same_day', -- fixed | movable_same_day | movable_week
  recurrence_id uuid,
  occurrence_date date,
  status text not null default 'planned',          -- planned | in_progress | completed | partially_completed | awaiting_confirmation | not_completed | cancelled
  completed_activity_id uuid,
  completed_activity_table text,                   -- cardio_sessions | workout_sessions
  created_by text not null default 'athlete',      -- athlete | coach_action | generator
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, recurrence_id, occurrence_date)
);
create index if not exists planned_activities_user_start on public.planned_activities (user_id, start_at);
alter table public.planned_activities enable row level security;
drop policy if exists "Users manage own planned activities" on public.planned_activities;
create policy "Users manage own planned activities" on public.planned_activities
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
comment on table public.planned_activities is 'BLOCO 22/25/26: atividade planejada (avulsa ou ocorrência materializada de uma série). Nunca conta como realizada; reconciliação aponta para a realizada.';

create table if not exists public.activity_recurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  modality_id text not null,
  custom_name text,
  rrule text not null,                     -- RFC 5545 (FREQ/INTERVAL/BYDAY/BYMONTHDAY/UNTIL/COUNT)
  dtstart timestamptz not null,
  tz text not null default 'America/Sao_Paulo',
  until timestamptz,
  count integer,
  planned_duration_min integer,
  planned_intensity text,
  priority text not null default 'flexible',
  flexibility text not null default 'fixed',
  paused_from date,
  paused_until date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists activity_recurrences_user_active on public.activity_recurrences (user_id, active);
alter table public.activity_recurrences enable row level security;
drop policy if exists "Users manage own recurrences" on public.activity_recurrences;
create policy "Users manage own recurrences" on public.activity_recurrences
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
comment on table public.activity_recurrences is 'BLOCO 23: série recorrente. As ocorrências são expandidas na janela consultada; só viram linha em planned_activities quando editadas, concluídas ou reconciliadas.';

create table if not exists public.activity_occurrence_overrides (
  id uuid primary key default gen_random_uuid(),
  recurrence_id uuid not null references public.activity_recurrences(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  original_date date not null,
  action text not null,                    -- cancel | reschedule | edit
  new_start_at timestamptz,
  patch jsonb,
  created_at timestamptz not null default now(),
  unique (recurrence_id, original_date)
);
alter table public.activity_occurrence_overrides enable row level security;
drop policy if exists "Users manage own occurrence overrides" on public.activity_occurrence_overrides;
create policy "Users manage own occurrence overrides" on public.activity_occurrence_overrides
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
comment on table public.activity_occurrence_overrides is 'BLOCO 24: exceção de uma ocorrência (cancelar/reagendar/editar só esta). Edição "esta e as próximas" fecha a série com UNTIL e abre outra.';

-- reconciliação (BLOCO 25)
alter table public.cardio_sessions add column if not exists planned_activity_id uuid;
alter table public.cardio_sessions add column if not exists recurrence_id uuid;
alter table public.workout_sessions add column if not exists planned_activity_id uuid;
create index if not exists cardio_sessions_planned on public.cardio_sessions (planned_activity_id);
create index if not exists workout_sessions_planned on public.workout_sessions (planned_activity_id);

-- leitura unificada (BLOCO 20/31). Ocorrências de recorrência NÃO entram: são expandidas em memória.
create or replace view public.v_unified_activities as
  select c.id, c.user_id, 'realized'::text as kind, 'cardio_sessions'::text as src, c.modality_id,
         coalesce(c.started_at, c.performed_at) as start_at,
         coalesce(c.ended_at, c.performed_at + (coalesce(c.duration_min,0) || ' minutes')::interval) as end_at,
         c.duration_min, coalesce(c.status,'completed') as status, c.planned_activity_id, c.load, c.confidence
    from public.cardio_sessions c where c.deleted_at is null
  union all
  select w.id, w.user_id, 'realized', 'workout_sessions', 'strength.gym', w.started_at, w.finished_at,
         (w.duration_seconds/60)::int, 'completed', w.planned_activity_id, null::jsonb, 'high'
    from public.workout_sessions w
  union all
  select p.id, p.user_id, 'planned', 'planned_activities', p.modality_id, p.start_at,
         p.start_at + (coalesce(p.planned_duration_min,0) || ' minutes')::interval,
         p.planned_duration_min, p.status, null::uuid, null::jsonb, null::text
    from public.planned_activities p where p.status <> 'cancelled';
-- A view herda a RLS das tabelas base (security_invoker em PG15+):
alter view public.v_unified_activities set (security_invoker = on);
