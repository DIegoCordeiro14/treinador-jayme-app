-- ============================================================================
-- UX Evolution · Onda 5 (Nutrição, metas e peso) — PROPOSTA de migração.
-- Aplicar manualmente no SQL Editor do Supabase (udetswmnejfqtetvjpjz) ANTES de ligar
-- NEXT_PUBLIC_UX_WAVE_5. Aprovado em 29 §0 (2026-12-08). Aditivo e idempotente, exceto o
-- passo 2 (remove a restrição de 1 pesagem por dia — ver nota).
-- ============================================================================

-- 1) Pesagem com hora e origem (11 §6.3: precedência por data E hora; "nada é sobrescrito").
alter table public.body_weight_logs
  add column if not exists measured_at timestamptz null,
  add column if not exists source text not null default 'manual';
update public.body_weight_logs
   set measured_at = coalesce(measured_at, created_at, (log_date::timestamp at time zone 'America/Sao_Paulo'))
 where measured_at is null;
alter table public.body_weight_logs alter column measured_at set default now();
create index if not exists idx_body_weight_logs_user_measured
  on public.body_weight_logs (user_id, measured_at desc);
comment on column public.body_weight_logs.measured_at is
  'UX Onda 5: momento real da pesagem (data+hora). log_date continua = dia local, para compatibilidade.';
comment on column public.body_weight_logs.source is
  'UX Onda 5: manual | coach | import | bio-sync.';

-- 2) Histórico de peso sem upsert (várias pesagens no mesmo dia). ATENÇÃO: o código anterior à
--    Onda 5 usa upsert onConflict (user_id, log_date). Aplique este passo JUNTO com a ativação da
--    flag 5 (o código novo passa a inserir quando a flag está ligada).
alter table public.body_weight_logs
  drop constraint if exists body_weight_logs_user_id_log_date_key;
create index if not exists idx_body_weight_logs_user_date
  on public.body_weight_logs (user_id, log_date desc);

-- 3) Meta de calorias controlada pelo usuário (14 N-12): origem e política de bloqueio.
--    auto   = Autopilot calcula e propõe via pendingTargets (comportamento atual)
--    manual = definida pelo usuário (UI ou Coach pelo portão); o motor NÃO sobrescreve
--    paused = alvo oculto; refeições e histórico continuam
alter table public.profiles
  add column if not exists nutrition_target_mode text not null default 'auto',
  add column if not exists nutrition_target_set_by text null,          -- 'user' | 'coach' | 'autopilot'
  add column if not exists nutrition_target_note text null;             -- ex.: motivo da pausa
alter table public.profiles drop constraint if exists profiles_nutrition_target_mode_check;
alter table public.profiles
  add constraint profiles_nutrition_target_mode_check
  check (nutrition_target_mode in ('auto','manual','paused'));
comment on column public.profiles.nutrition_target_mode is
  'UX Onda 5 · N-12: auto (motor), manual (usuário/coach; motor não sobrescreve), paused (alvo oculto).';

-- 4) Aceite de quebra de tendência (16 E-07): usa colunas já existentes de athlete_measurements
--    (status, verified_by_user). Nenhuma coluna nova. Índice para a Central de Dados:
create index if not exists idx_athlete_measurements_user_type_time
  on public.athlete_measurements (user_id, metric_type, measured_at desc);

-- Fórmulas (TMB/TDEE, Theil–Sen, Katch-McArdle), RLS e tabelas existentes não mudam.
-- Validade da bio para TMB (30 dias) e refeição retroativa (food_logs.log_date/logged_at já existem)
-- são só código.
