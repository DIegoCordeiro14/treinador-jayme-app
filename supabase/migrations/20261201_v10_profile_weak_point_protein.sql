-- Coach EDN — colunas que o app já escreve/lê mas não existiam no banco (pendência antiga do CLAUDE.md).
-- Sem elas: as ações do Coach "definir ponto fraco" e "meta de proteína" (apply-action) falham em silêncio.
-- Aditivas e nulas; não alteram dados existentes. Idempotente.
alter table public.profiles add column if not exists weak_point text;
alter table public.profiles add column if not exists target_protein_g integer;
-- Aplicada pelo SQL Editor em 01/12/2026.
