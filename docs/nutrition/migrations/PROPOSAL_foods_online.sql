-- PROPOSAL_foods_online.sql — base de alimentos: chave de deduplicacao + permissao para o app gravar o que vem do
-- Open Food Facts (a busca online grava o produto encontrado em public.foods, source 'open_food_facts', para a
-- proxima busca ser local). Rode ANTES de PROPOSAL_foods_taco_seed.sql.
-- Cole no SQL Editor do Supabase. Idempotente.

-- 1) dedupe: mesmo nome + marca + origem so uma vez (TACO e cache do OFF usam ON CONFLICT nesta chave)
create unique index if not exists foods_name_brand_source_uidx
  on public.foods (lower(name), lower(coalesce(brand, '')), source);

-- 2) usuario autenticado pode gravar SOMENTE linhas vindas do Open Food Facts (a base propria e a TACO continuam so leitura)
alter table public.foods enable row level security;
drop policy if exists foods_insert_off_cache on public.foods;
create policy foods_insert_off_cache on public.foods
  for insert to authenticated
  with check (source = 'open_food_facts' and serving_size = 100 and serving_unit in ('g', 'ml') and calories between 0 and 950);

-- 3) busca por texto mais rapida (ilike em name/search_terms)
create extension if not exists pg_trgm;
create index if not exists foods_name_trgm_idx on public.foods using gin (lower(name) gin_trgm_ops);
create index if not exists foods_terms_trgm_idx on public.foods using gin (lower(coalesce(search_terms, '')) gin_trgm_ops);

-- conferencia
-- select source, count(*) from public.foods group by source;
