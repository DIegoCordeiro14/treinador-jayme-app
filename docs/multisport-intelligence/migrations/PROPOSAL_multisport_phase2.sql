-- PROPOSTA — NÃO APLICAR sem aprovação. Fase 2: fadiga por região completa (core, pegada) e contribuintes.
-- Aditiva e idempotente. O código grava estas colunas em update separado com try/catch até elas existirem.
alter table public.activity_fatigue_signals add column if not exists core_fatigue numeric;
alter table public.activity_fatigue_signals add column if not exists grip_fatigue numeric;
alter table public.activity_fatigue_signals add column if not exists top_contributors jsonb;
alter table public.activity_fatigue_signals add column if not exists engine_version text;      -- 'sp-1/msl-1'
alter table public.activity_fatigue_signals add column if not exists confidence text;          -- high | medium | low
comment on column public.activity_fatigue_signals.top_contributors is 'BLOCO 15: quais atividades e quanto contribuíram por região (após decaimento sp-1).';
