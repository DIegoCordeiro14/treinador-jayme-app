-- PROPOSAL — UX Evolution · pendências do Calendário e do Cardio (2026-12-08)
-- Aplicar no SQL Editor do Supabase. Nada aqui roda sozinho; o código já tolera a ausência
-- destas colunas (grava sem elas e avisa no console), então a ordem não importa.
--
-- 1) CD-5 — local e objetivo também na SÉRIE (activity_recurrences), não só na ocorrência avulsa.
--    Hoje a folha "Agendar" oferece Local/Objetivo, mas quando "Repetir" está ligado os dois campos
--    eram descartados porque a tabela da série não tinha onde guardá-los.
alter table public.activity_recurrences
  add column if not exists location text,
  add column if not exists goal     text;

comment on column public.activity_recurrences.location is 'CD-5: local padrão das ocorrências da série (texto livre do atleta)';
comment on column public.activity_recurrences.goal     is 'CD-5: objetivo da série (texto livre do atleta)';

-- 2) CW-05 — metas semanais por família de cardio definidas pelo atleta.
--    Corrida continua vindo do plano (cardio-intelligence/autopilot) e NÃO é guardada aqui.
--    Formato: {"cycling": km, "swim": metros, "other": minutos}; chaves ausentes = sem meta.
--    Enquanto a coluna não existir, a meta fica só no aparelho (localStorage).
alter table public.profiles
  add column if not exists cardio_family_goals jsonb;

comment on column public.profiles.cardio_family_goals is 'CW-05: metas semanais por família {cycling: km, swim: m, other: min}; corrida vem do plano';

-- Verificação:
-- select column_name from information_schema.columns where table_name = 'activity_recurrences' and column_name in ('location','goal');
-- select column_name from information_schema.columns where table_name = 'profiles' and column_name = 'cardio_family_goals';
