-- PROPOSTA — NÃO APLICAR sem aprovação. Fase 1: modalidade canônica + proveniência.
-- Aditiva e idempotente. Nenhum consumidor atual quebra: `type` continua preenchido.

-- modalidade canônica (ids do catálogo 04-SPORT-CATALOG.csv)
alter table public.cardio_sessions add column if not exists modality_id text;
alter table public.cardio_sessions add column if not exists modality_confirmed boolean default false;
alter table public.cardio_sessions add column if not exists source_title text;
alter table public.cardio_sessions add column if not exists session_type text;
alter table public.cardio_sessions add column if not exists rpe_source text;          -- athlete | estimated
alter table public.cardio_sessions add column if not exists status text default 'completed';
alter table public.cardio_sessions add column if not exists started_at timestamptz;
alter table public.cardio_sessions add column if not exists ended_at timestamptz;
alter table public.cardio_sessions add column if not exists calories_active_kcal numeric;
alter table public.cardio_sessions add column if not exists calories_total_kcal numeric;
alter table public.cardio_sessions add column if not exists energy_kind text;          -- measured_active | measured_total | estimated_met | estimated_hr
alter table public.cardio_sessions add column if not exists specific_metrics jsonb;
alter table public.cardio_sessions add column if not exists load jsonb;
alter table public.cardio_sessions add column if not exists load_version text;
alter table public.cardio_sessions add column if not exists data_quality jsonb;
alter table public.cardio_sessions add column if not exists confidence text;           -- high | medium | low
alter table public.cardio_sessions add column if not exists provenance jsonb;

comment on column public.cardio_sessions.modality_id is 'BLOCO 04/08: id estável do catálogo (ex.: combat.bjj). Substitui o texto livre `type` como fonte da modalidade; `type` vira rótulo derivado.';
comment on column public.cardio_sessions.specific_metrics is 'BLOCO 12: métricas por família (natação, luta, funcional, ciclismo). Campo ausente = desconhecido; nunca default numérico.';
comment on column public.cardio_sessions.load is 'BLOCO 13/14: saída do Multisport Load Engine (método, dimensões, confiança, limites).';
comment on column public.cardio_sessions.provenance is 'BLOCO 09/36: provider, transporte, app de origem, dispositivo, método de registro, última modificação na origem, campos editados pelo atleta.';

create index if not exists cardio_sessions_user_modality_started on public.cardio_sessions (user_id, modality_id, started_at desc);

-- fontes múltiplas da mesma atividade (BLOCO 10): estende a tabela existente
alter table public.cardio_session_sources add column if not exists fingerprint text;
alter table public.cardio_session_sources add column if not exists match_confidence numeric;
alter table public.cardio_session_sources add column if not exists match_status text default 'auto'; -- auto | confirmed | rejected | suggested
create index if not exists cardio_session_sources_user_fp on public.cardio_session_sources (user_id, fingerprint);

-- cursor da Changes API do Health Connect (BLOCO 10): um por usuário × dispositivo
create table if not exists public.health_sync_cursors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null,
  provider text not null default 'health_connect',
  changes_token text,
  last_full_sync_at timestamptz,
  last_sync_at timestamptz,
  last_error text,
  unique (user_id, device_id, provider)
);
alter table public.health_sync_cursors enable row level security;
drop policy if exists "Users manage own health cursors" on public.health_sync_cursors;
create policy "Users manage own health cursors" on public.health_sync_cursors
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- fontes de wearable que hoje são rejeitadas pelo CHECK (F18)
alter table public.wearable_metrics drop constraint if exists wearable_metrics_source_check;
alter table public.wearable_metrics add constraint wearable_metrics_source_check
  check (source = any (array['manual','apple_health','health_connect','garmin','polar','fitbit','coros','suunto','amazfit','samsung_health','zepp','xiaomi','huawei','strava','wear_os']));

-- back-fill (executar separadamente, após o catálogo existir no app; aqui só o esqueleto)
-- update public.cardio_sessions set status = 'completed' where status is null;
-- update public.cardio_sessions set started_at = performed_at where started_at is null;
-- update public.cardio_sessions set ended_at = performed_at + (duration_min || ' minutes')::interval where ended_at is null and duration_min is not null;
-- modality_id: feito pelo script scripts/multisport/backfill-modality.ts (lê type + source_sport_type → catálogo; o que não casar fica other.unknown e entra na fila de classificação).

-- preferência lembrada de classificação (07 §2 regra 4): (provider|tipo original|título) → modality_id
alter table public.profiles add column if not exists modality_preferences jsonb default '{}'::jsonb;
comment on column public.profiles.modality_preferences is 'BLOCO 08: preferências de classificação do atleta por origem; pré-selecionam a modalidade nas próximas importações iguais (ainda a confirmar).';

-- Depois desta migração, rode o back-fill gerado: docs/multisport-intelligence/migrations/BACKFILL_modality_phase1.sql
-- (npm run multisport:backfill-sql regenera a partir do catálogo).
