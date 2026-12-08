-- ============================================================================
-- UX Evolution · Onda 3 (Treinos) — PROPOSTA de migração. Aplicar manualmente no
-- SQL Editor do Supabase (projeto udetswmnejfqtetvjpjz) ANTES de ligar
-- NEXT_PUBLIC_UX_WAVE_3. Tudo aditivo e idempotente; nada é apagado.
-- Aprovado em 29 §0 (2026-12-08): T-05 excluir sessão (soft delete), T-06 arquivar plano,
-- T-10 substituição durante a execução.
-- ============================================================================

-- T-05 · Excluir sessão realizada = lixeira (restaurável em 30 dias, como o Cardio).
alter table public.workout_sessions
  add column if not exists deleted_at timestamptz null;
create index if not exists idx_workout_sessions_deleted_at
  on public.workout_sessions (user_id, deleted_at);
comment on column public.workout_sessions.deleted_at is
  'UX Onda 3 · T-05: sessão na lixeira (soft delete). Leituras filtram deleted_at is null.';

-- T-06 · Arquivar plano (is_active=false + carimbo) e renomear plano/dia (usa colunas existentes).
alter table public.workout_plans
  add column if not exists archived_at timestamptz null;
comment on column public.workout_plans.archived_at is
  'UX Onda 3 · T-06: plano arquivado pelo usuário; continua restaurável.';

-- T-10 · Substituição de exercício durante a execução ("só hoje"): a série registra o exercício
-- efetivamente feito sem perder o vínculo com o exercício planejado.
alter table public.session_sets
  add column if not exists substitute_exercise_id uuid null references public.exercises(id) on delete set null;
comment on column public.session_sets.substitute_exercise_id is
  'UX Onda 3 · T-10: exercício realmente executado quando difere do planejado (exercise_id continua o do plano).';

-- As políticas "Users can manage own …" (for all, user_id = auth.uid()) já cobrem update/select
-- das colunas novas. Nenhuma função, trigger ou RLS é alterada.

-- Opcional (rodar depois de 30 dias de uso): purga definitiva da lixeira de sessões.
-- delete from public.workout_sessions where deleted_at < now() - interval '30 days';
