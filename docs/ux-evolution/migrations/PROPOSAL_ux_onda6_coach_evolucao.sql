-- ============================================================================
-- UX Evolution · Onda 6 (Coach contextual e Evolução) — PROPOSTA de migração.
-- Aplicar manualmente no SQL Editor do Supabase (udetswmnejfqtetvjpjz) ANTES de ligar
-- NEXT_PUBLIC_UX_WAVE_6. Aprovado em 29 §0 (2026-12-08). Aditivo e idempotente.
-- ============================================================================

-- 1) Persistência das propostas do Coach (17 CO-03): a tabela coach_proposals já existe
--    (fingerprint, action_type, status, applied_at). Passa a guardar também a proposta em si,
--    para reidratar ao reabrir a conversa e aplicar uma vez só.
alter table public.coach_proposals
  add column if not exists payload jsonb null,                 -- a ação completa (tipo, parâmetros, prévia)
  add column if not exists conversation_id uuid null references public.ai_conversations(id) on delete set null,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists resolved_at timestamptz null;       -- quando foi aplicada ou recusada
alter table public.coach_proposals alter column applied_at drop not null;
alter table public.coach_proposals alter column applied_at drop default;
alter table public.coach_proposals drop constraint if exists coach_proposals_status_check;
alter table public.coach_proposals
  add constraint coach_proposals_status_check
  check (status in ('proposed','applied','declined','expired'));
create index if not exists coach_proposals_user_status
  on public.coach_proposals (user_id, status, created_at desc);
comment on column public.coach_proposals.payload is
  'UX Onda 6 · CO-03: proposta completa para reidratar o cartão; aplicada só pelo portão /api/coach-actions/apply.';

-- 2) "Registrar como me sinto" (16 E-06): três respostas rápidas em recovery_logs (que hoje
--    ninguém escreve). Colunas existentes: sleep_hours, hrv_ms, resting_hr, recovery_score, source.
alter table public.recovery_logs
  add column if not exists soreness smallint null,   -- dor muscular 1–5
  add column if not exists energy smallint null,     -- energia 1–5
  add column if not exists sleep_quality smallint null, -- qualidade do sono 1–5
  add column if not exists notes text null;
alter table public.recovery_logs drop constraint if exists recovery_logs_scales_check;
alter table public.recovery_logs
  add constraint recovery_logs_scales_check
  check ((soreness is null or soreness between 1 and 5)
     and (energy is null or energy between 1 and 5)
     and (sleep_quality is null or sleep_quality between 1 and 5));
-- UNIQUE (user_id, log_date) já existe: um registro por dia, atualizável.

-- 3) Ações novas do Coach (log_weight, adjust_nutrition_target) e aposentadoria de /api/apply-action
--    são só código (contrato do portão). Nenhuma RLS muda: coach_proposals e recovery_logs já têm
--    política "usuário gerencia os próprios registros".
