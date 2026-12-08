-- APPLY_nv3_tudo.sql — Nutrition Vision 3.0: TODAS as migrações pendentes em um só script.
-- Projeto: udetswmnejfqtetvjpjz. Colar inteiro no SQL Editor do Supabase e executar uma vez.
-- Idempotente: pode rodar de novo sem duplicar nada. Uma transação: ou aplica tudo, ou nada.
-- Conteúdo = PROPOSAL_nv3_01..04 + PROPOSAL_foods_taco_seed parte 1..3, na ordem de dependência.
-- Gerado em 2026-12-08 a partir dos arquivos originais (fonte da verdade continua sendo cada arquivo).

begin;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Qualidade/proveniência do catálogo + fecha policy aberta + RPC cache_off_food
-- origem: docs/nutrition-vision-v3/sql/PROPOSAL_nv3_01_foods_quality.sql
-- ════════════════════════════════════════════════════════════════════════
-- PROPOSAL_nv3_01_foods_quality.sql — PROPOSTA (nao aplicar sem aprovacao). Idempotente.
-- Objetivo: (a) metadados de qualidade/proveniencia no catalogo; (b) fechar a policy de INSERT aberta;
-- (c) gravar o cache do Open Food Facts por uma funcao validada, nao por INSERT direto do cliente.

-- (a) colunas de qualidade/proveniencia (todas opcionais; o codigo tolera ausencia)
alter table public.foods
  add column if not exists external_code text,            -- codigo de barras (EAN/UPC) ou id externo
  add column if not exists external_source_id text,       -- id na fonte (ex.: codigo TACO, fdcId USDA)
  add column if not exists country text,                  -- 'br', 'us', ... (mercado do rotulo)
  add column if not exists source_date date,              -- data da fonte / do rotulo
  add column if not exists updated_at timestamptz default now(),
  add column if not exists verified boolean default false, -- revisado por humano/curadoria (edn_base e taco: true)
  add column if not exists state text,                    -- 'cru' | 'cozido' | 'grelhado' | 'frito' | 'assado' | null
  add column if not exists edible_portion_factor numeric, -- fracao comestivel (0..1); null = nao se aplica
  add column if not exists density_g_ml numeric,          -- densidade tipica (g/ml) quando conhecida
  add column if not exists quality_flags text[];          -- ex.: {'kcal_vs_atwater','sem_fibra'}

update public.foods set verified = true where source in ('edn_base','taco') and verified is distinct from true;
create index if not exists foods_external_code_idx on public.foods (external_code) where external_code is not null;

-- (b) fecha o INSERT direto: nenhum usuario grava no catalogo compartilhado
drop policy if exists foods_insert_off_cache on public.foods;

-- (c) funcao validada para gravar o cache do OFF (roda como dono da tabela, mas so aceita o formato esperado)
create or replace function public.cache_off_food(
  p_code text, p_name text, p_brand text, p_unit text,
  p_kcal numeric, p_protein numeric, p_carbs numeric, p_fat numeric,
  p_fiber numeric, p_sodium numeric, p_sugar numeric, p_sat_fat numeric,
  p_country text, p_query text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_today int;
begin
  if auth.uid() is null then raise exception 'nao autenticado'; end if;
  -- limite por usuario/dia (anti-abuso): 60 produtos
  select count(*) into v_today from public.foods
   where source = 'open_food_facts' and created_at > now() - interval '1 day'
     and search_terms like '%uid:' || auth.uid()::text || '%';
  if v_today >= 60 then raise exception 'limite diario de cache atingido'; end if;
  -- validacao de formato (o que a policy antiga nao fazia)
  if p_code is null or p_code !~ '^[0-9]{8,14}$' then raise exception 'codigo de barras obrigatorio'; end if;
  if p_name is null or length(trim(p_name)) < 2 or length(p_name) > 120 then raise exception 'nome invalido'; end if;
  if p_unit not in ('g','ml') then raise exception 'unidade invalida'; end if;
  if p_kcal is null or p_kcal < 0 or p_kcal > 950 then raise exception 'kcal fora da faixa'; end if;
  if coalesce(p_protein,0) < 0 or coalesce(p_carbs,0) < 0 or coalesce(p_fat,0) < 0
     or coalesce(p_protein,0) + coalesce(p_carbs,0) + coalesce(p_fat,0) > 105 then raise exception 'macros invalidos'; end if;
  if abs(p_kcal - (4*coalesce(p_protein,0) + 4*coalesce(p_carbs,0) + 9*coalesce(p_fat,0))) > greatest(120, 0.6*p_kcal) then
    raise exception 'energia incoerente com os macros';  -- tolerancia larga: alcool/poliois existem
  end if;
  insert into public.foods (name, brand, serving_size, serving_unit, calories, protein, carbohydrates, fat, fiber, sodium, sugar, saturated_fat,
                            source, search_terms, external_code, country, verified, updated_at)
  values (trim(p_name), nullif(trim(p_brand),''), 100, p_unit, round(p_kcal), coalesce(p_protein,0), coalesce(p_carbs,0), coalesce(p_fat,0),
          p_fiber, p_sodium, p_sugar, p_sat_fat, 'open_food_facts',
          left(lower(coalesce(p_query,'')) || ' | off:' || p_code || ' | uid:' || auth.uid()::text, 200), p_code, lower(p_country), false, now())
  on conflict (lower(name), lower(coalesce(brand,'')), source) do update set updated_at = now()
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.cache_off_food(text,text,text,text,numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric,text,text) from public;
grant execute on function public.cache_off_food(text,text,text,text,numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric,text,text) to authenticated;

-- conferencia
-- select source, verified, count(*) from public.foods group by 1,2;

-- ════════════════════════════════════════════════════════════════════════
-- 2. Proveniência em food_logs, eventos de visão e preferências
-- origem: docs/nutrition-vision-v3/sql/PROPOSAL_nv3_02_food_logs_provenance.sql
-- ════════════════════════════════════════════════════════════════════════
-- PROPOSAL_nv3_02_food_logs_provenance.sql — PROPOSTA (nao aplicar sem aprovacao). Idempotente.
-- Proveniencia por item confirmado: fonte nutricional, metodo da quantidade, estimativa original, analise de origem.
alter table public.food_logs
  add column if not exists food_source text,         -- 'edn_base' | 'taco' | 'open_food_facts' | 'manufacturer' | 'recipe' | 'ai_estimate' | 'user'
  add column if not exists food_external_code text,  -- codigo de barras usado, se houve
  add column if not exists quantity_method text,     -- 'scale' | 'package' | 'household' | 'recipe' | 'visual_ai' | 'visual_user' | 'unknown'
  add column if not exists estimated_quantity numeric, -- o que a IA estimou ANTES da correcao (null = sem IA)
  add column if not exists quantity_low numeric,     -- faixa plausivel
  add column if not exists quantity_high numeric,
  add column if not exists analysis_id uuid,         -- agrupa itens da mesma analise (uma refeicao, varias fotos)
  add column if not exists brand text,
  add column if not exists variant text;             -- 'zero' | 'light' | 'tradicional' | sabor...
create index if not exists food_logs_analysis_idx on public.food_logs (analysis_id) where analysis_id is not null;

-- eventos de visao: passa a registrar correcoes e metodo
alter table public.nutrition_vision_events
  add column if not exists analysis_id uuid,
  add column if not exists model text,
  add column if not exists prompt_version text,
  add column if not exists mode text,                -- 'express' | 'precision' | 'verified' | 'text' | 'voice'
  add column if not exists scale_reference text;     -- 'known' | 'calibrated' | 'approximate' | 'unavailable'

-- preferencias: separar o que foi corrigido/pesado do que foi so aceito
alter table public.user_food_preferences
  add column if not exists quantity_method text,     -- melhor metodo ja usado para este alimento
  add column if not exists n_corrections integer default 0,
  add column if not exists last_estimated numeric,   -- ultima estimativa da IA
  add column if not exists last_corrected numeric;   -- ultima correcao do atleta (null = aceitou)

-- ════════════════════════════════════════════════════════════════════════
-- 3. Utensílios, receitas e correções de porção (RLS por usuário)
-- origem: docs/nutrition-vision-v3/sql/PROPOSAL_nv3_03_utensils_recipes.sql
-- ════════════════════════════════════════════════════════════════════════
-- PROPOSAL_nv3_03_utensils_recipes.sql — PROPOSTA (nao aplicar sem aprovacao). Idempotente.
-- Meus Utensilios (referencia de escala) e receitas pessoais (composicao por 100 g da preparacao final).
create table if not exists public.user_utensils (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('prato','marmita','tigela','copo','xicara','concha','colher_servir','outro')),
  label text not null,
  diameter_cm numeric,          -- prato/tigela
  length_cm numeric, width_cm numeric, height_cm numeric,  -- marmita
  capacity_ml numeric,          -- copo/xicara/concha/colher
  is_default boolean default false,
  created_at timestamptz default now()
);
alter table public.user_utensils enable row level security;
drop policy if exists "own utensils" on public.user_utensils;
create policy "own utensils" on public.user_utensils for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.user_recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  method text,                  -- preparo
  raw_weight_g numeric,         -- peso antes do preparo (soma dos ingredientes)
  cooked_weight_g numeric,      -- peso final (rendimento real)
  servings integer,
  per_100g jsonb not null,      -- {calories, protein, carbohydrates, fat, fiber, sodium} calculados pelo motor
  ingredients jsonb not null,   -- [{food_id, name, source, quantity, unit, grams}]
  created_at timestamptz default now(), updated_at timestamptz default now()
);
alter table public.user_recipes enable row level security;
drop policy if exists "own recipes" on public.user_recipes;
create policy "own recipes" on public.user_recipes for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- correcoes do atleta (dataset de calibracao pessoal; nunca altera public.foods)
create table if not exists public.food_portion_corrections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  analysis_id uuid,
  food_name text not null, food_id uuid,
  estimated_quantity numeric, corrected_quantity numeric not null, unit text not null,
  method text not null check (method in ('scale','package','household','recipe','visual_user')),
  model text, prompt_version text, scale_reference text, utensil_id uuid,
  created_at timestamptz default now()
);
alter table public.food_portion_corrections enable row level security;
drop policy if exists "own corrections" on public.food_portion_corrections;
create policy "own corrections" on public.food_portion_corrections for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ════════════════════════════════════════════════════════════════════════
-- 4. TACO parte 1 (já aplicada; on conflict do nothing)
-- origem: docs/nutrition/migrations/PROPOSAL_foods_taco_seed_parte1.sql
-- ════════════════════════════════════════════════════════════════════════
-- PROPOSAL_foods_taco_seed — parte 1 de 3 (mesmo conteudo do arquivo unico, dividido para colar no SQL Editor). Idempotente.
insert into public.foods (name, brand, serving_size, serving_unit, calories, protein, carbohydrates, fat, fiber, sodium, sugar, saturated_fat, source, search_terms) values
('Arroz integral cozido', NULL, 100, 'g', 124.0, 2.6, 25.8, 1.0, 2.7, 1.2, NULL, 0.3, 'taco', 'arroz integral cozido cereais e derivados taco'),
('Arroz integral cru', NULL, 100, 'g', 360.0, 7.3, 77.5, 1.9, 4.8, 1.6, NULL, 0.3, 'taco', 'arroz integral cru cereais e derivados taco'),
('Arroz tipo 1 cozido', NULL, 100, 'g', 128.0, 2.5, 28.1, 0.2, 1.6, 1.2, NULL, 0.2, 'taco', 'arroz tipo 1 cozido cereais e derivados taco'),
('Arroz tipo 1 cru', NULL, 100, 'g', 358.0, 7.2, 78.8, 0.3, 1.6, 1.0, NULL, 0.1, 'taco', 'arroz tipo 1 cru cereais e derivados taco'),
('Arroz tipo 2 cozido', NULL, 100, 'g', 130.0, 2.6, 28.2, 0.4, 1.1, 2.0, NULL, 0.1, 'taco', 'arroz tipo 2 cozido cereais e derivados taco'),
('Arroz tipo 2 cru', NULL, 100, 'g', 358.0, 7.2, 78.9, 0.3, 1.7, 0.6, NULL, 0.1, 'taco', 'arroz tipo 2 cru cereais e derivados taco'),
('Aveia flocos crua', NULL, 100, 'g', 394.0, 13.9, 66.6, 8.5, 9.1, 4.6, NULL, 1.5, 'taco', 'aveia flocos crua cereais e derivados taco'),
('Biscoito doce maisena', NULL, 100, 'g', 443.0, 8.1, 75.2, 12.0, 2.1, 352.0, NULL, 3.9, 'taco', 'biscoito doce maisena cereais e derivados taco'),
('Biscoito doce recheado com chocolate', NULL, 100, 'g', 472.0, 6.4, 70.5, 19.6, 3.0, 239.2, NULL, 6.2, 'taco', 'biscoito doce recheado com chocolate cereais e derivados taco'),
('Biscoito doce recheado com morango', NULL, 100, 'g', 471.0, 5.7, 71.0, 19.6, 1.5, 229.8, NULL, 6.1, 'taco', 'biscoito doce recheado com morango cereais e derivados taco'),
('Biscoito doce wafer recheado de chocolate', NULL, 100, 'g', 502.0, 5.6, 67.5, 24.7, 1.8, 137.2, NULL, 6.5, 'taco', 'biscoito doce wafer recheado de chocolate cereais e derivados taco'),
('Biscoito doce wafer recheado de morango', NULL, 100, 'g', 513.0, 4.5, 67.4, 26.4, 0.8, 119.9, NULL, 6.7, 'taco', 'biscoito doce wafer recheado de morango cereais e derivados taco'),
('Biscoito salgado cream cracker', NULL, 100, 'g', 432.0, 10.1, 68.7, 14.4, 2.5, 854.4, NULL, 4.4, 'taco', 'biscoito salgado cream cracker cereais e derivados taco'),
('Bolo mistura para', NULL, 100, 'g', 419.0, 6.2, 84.7, 6.1, 1.7, 462.9, NULL, 2.1, 'taco', 'bolo mistura para cereais e derivados taco'),
('Bolo pronto aipim', NULL, 100, 'g', 324.0, 4.4, 47.9, 12.7, 0.7, 111.0, NULL, 5.0, 'taco', 'bolo pronto aipim cereais e derivados taco'),
('Bolo pronto chocolate', NULL, 100, 'g', 410.0, 6.2, 54.7, 18.5, 1.4, 283.3, NULL, 5.5, 'taco', 'bolo pronto chocolate cereais e derivados taco'),
('Bolo pronto coco', NULL, 100, 'g', 333.0, 5.7, 52.3, 11.3, 1.1, 190.3, NULL, 4.9, 'taco', 'bolo pronto coco cereais e derivados taco'),
('Bolo pronto milho', NULL, 100, 'g', 311.0, 4.8, 45.1, 12.4, 0.7, 133.8, NULL, 4.5, 'taco', 'bolo pronto milho cereais e derivados taco'),
('Canjica branca crua', NULL, 100, 'g', 358.0, 7.2, 78.1, 1.0, 5.5, 0.8, NULL, 0.3, 'taco', 'canjica branca crua cereais e derivados taco'),
('Canjica com leite integral', NULL, 100, 'g', 112.0, 2.4, 23.6, 1.2, 1.2, 27.6, NULL, 0.6, 'taco', 'canjica com leite integral cereais e derivados taco'),
('Cereais milho flocos com sal', NULL, 100, 'g', 370.0, 7.3, 80.8, 1.6, 5.3, 271.7, NULL, 0.5, 'taco', 'cereais milho flocos com sal e derivados taco'),
('Cereais milho flocos sem sal', NULL, 100, 'g', 363.0, 6.9, 80.4, 1.2, 1.8, 31.0, NULL, 0.3, 'taco', 'cereais milho flocos sem sal e derivados taco'),
('Cereais mingau milho infantil', NULL, 100, 'g', 394.0, 6.4, 87.3, 1.1, 3.2, 399.4, NULL, 0.3, 'taco', 'cereais mingau milho infantil e derivados taco'),
('Cereais mistura para vitamina trigo cevada e aveia', NULL, 100, 'g', 381.0, 8.9, 81.6, 2.1, 5.0, 1163.3, NULL, 0.5, 'taco', 'cereais mistura para vitamina trigo cevada e aveia derivados taco'),
('Cereal matinal milho', NULL, 100, 'g', 365.0, 7.2, 83.8, 1.0, 4.1, 654.5, NULL, 0.4, 'taco', 'cereal matinal milho cereais e derivados taco'),
('Cereal matinal milho açúcar', NULL, 100, 'g', 377.0, 4.7, 88.8, 0.7, 2.1, 405.3, NULL, 0.2, 'taco', 'cereal matinal milho acucar cereais e derivados taco'),
('Creme de arroz pó', NULL, 100, 'g', 386.0, 7.0, 83.9, 1.2, 1.1, 1.0, NULL, 0.4, 'taco', 'creme de arroz po cereais e derivados taco'),
('Creme de milho pó', NULL, 100, 'g', 333.0, 4.8, 86.1, 1.6, 3.7, 593.8, NULL, 0.3, 'taco', 'creme de milho po cereais e derivados taco'),
('Curau milho verde', NULL, 100, 'g', 78.0, 2.4, 13.9, 1.6, 0.5, 20.5, NULL, 0.8, 'taco', 'curau milho verde cereais e derivados taco'),
('Curau milho verde mistura para', NULL, 100, 'g', 402.0, 2.2, 79.8, 13.4, 2.5, 222.9, NULL, 3.0, 'taco', 'curau milho verde mistura para cereais e derivados taco'),
('Farinha de arroz enriquecida', NULL, 100, 'g', 363.0, 1.3, 85.5, 0.3, 0.6, 17.1, NULL, 0.2, 'taco', 'farinha de arroz enriquecida cereais e derivados taco'),
('Farinha de centeio integral', NULL, 100, 'g', 336.0, 12.5, 73.3, 1.8, 15.5, 41.4, NULL, 0.3, 'taco', 'farinha de centeio integral cereais e derivados taco'),
('Farinha de milho amarela', NULL, 100, 'g', 351.0, 7.2, 79.1, 1.5, 5.5, 44.9, NULL, 0.4, 'taco', 'farinha de milho amarela cereais e derivados taco'),
('Farinha de rosca', NULL, 100, 'g', 371.0, 11.4, 75.8, 1.5, 4.8, 332.5, NULL, 0.6, 'taco', 'farinha de rosca cereais e derivados taco'),
('Farinha de trigo', NULL, 100, 'g', 360.0, 9.8, 75.1, 1.4, 2.3, 0.7, NULL, 0.3, 'taco', 'farinha de trigo cereais e derivados taco'),
('Farinha láctea de cereais', NULL, 100, 'g', 415.0, 11.9, 77.8, 5.8, 1.9, 125.1, NULL, 3.3, 'taco', 'farinha lactea de cereais e derivados taco'),
('Lasanha massa fresca cozida', NULL, 100, 'g', 164.0, 5.8, 32.5, 1.2, 1.6, 206.8, NULL, 0.6, 'taco', 'lasanha massa fresca cozida cereais e derivados taco'),
('Lasanha massa fresca crua', NULL, 100, 'g', 220.0, 7.0, 45.1, 1.3, 1.6, 666.7, NULL, 0.5, 'taco', 'lasanha massa fresca crua cereais e derivados taco'),
('Macarrão instantâneo', NULL, 100, 'g', 436.0, 8.8, 62.4, 17.2, 5.6, 1515.5, NULL, NULL, 'taco', 'macarrao instantaneo cereais e derivados taco'),
('Macarrão trigo cru', NULL, 100, 'g', 371.0, 10.0, 77.9, 1.3, 2.9, 7.2, NULL, NULL, 'taco', 'macarrao trigo cru cereais e derivados taco'),
('Macarrão trigo cru com ovos', NULL, 100, 'g', 371.0, 10.3, 76.6, 2.0, 2.3, 14.7, NULL, 0.5, 'taco', 'macarrao trigo cru com ovos cereais e derivados taco'),
('Milho amido cru', NULL, 100, 'g', 361.0, 0.6, 87.1, 0.0, 0.7, 8.1, NULL, NULL, 'taco', 'milho amido cru cereais e derivados taco'),
('Milho fubá cru', NULL, 100, 'g', 353.0, 7.2, 78.9, 1.9, 4.7, 0.0, NULL, 0.4, 'taco', 'milho fuba cru cereais e derivados taco'),
('Milho verde cru', NULL, 100, 'g', 138.0, 6.6, 28.6, 0.6, 3.9, 1.1, NULL, 0.2, 'taco', 'milho verde cru cereais e derivados taco'),
('Milho verde enlatado drenado', NULL, 100, 'g', 98.0, 3.2, 17.1, 2.4, 4.6, 260.3, NULL, 0.6, 'taco', 'milho verde enlatado drenado cereais e derivados taco'),
('Mingau tradicional pó', NULL, 100, 'g', 373.0, 0.6, 89.3, 0.4, 0.9, 14.9, NULL, 0.1, 'taco', 'mingau tradicional po cereais e derivados taco'),
('Pamonha barra para cozimento pré-cozida', NULL, 100, 'g', 171.0, 2.6, 30.7, 4.8, 2.4, 132.0, NULL, 0.5, 'taco', 'pamonha barra para cozimento pre-cozida cereais e derivados taco'),
('Pão aveia forma', NULL, 100, 'g', 343.0, 12.3, 59.6, 5.7, 6.0, 605.8, NULL, 1.1, 'taco', 'pao aveia forma cereais e derivados taco'),
('Pão de soja', NULL, 100, 'g', 309.0, 11.3, 56.5, 3.6, 5.7, 662.5, NULL, 0.7, 'taco', 'pao de soja cereais e derivados taco'),
('Pão glúten forma', NULL, 100, 'g', 253.0, 12.0, 44.1, 2.7, 2.5, 22.0, NULL, 0.5, 'taco', 'pao gluten forma cereais e derivados taco'),
('Pão milho forma', NULL, 100, 'g', 292.0, 8.3, 56.4, 3.1, 4.3, 506.6, NULL, 0.6, 'taco', 'pao milho forma cereais e derivados taco'),
('Pão trigo forma integral', NULL, 100, 'g', 253.0, 9.4, 49.9, 3.7, 6.9, 506.1, NULL, 0.7, 'taco', 'pao trigo forma integral cereais e derivados taco'),
('Pão trigo francês', NULL, 100, 'g', 300.0, 8.0, 58.6, 3.1, 2.3, 647.7, NULL, 1.0, 'taco', 'pao trigo frances cereais e derivados taco'),
('Pão trigo sovado', NULL, 100, 'g', 311.0, 8.4, 61.5, 2.8, 2.4, 430.8, NULL, 0.8, 'taco', 'pao trigo sovado cereais e derivados taco'),
('Pastel de carne cru', NULL, 100, 'g', 289.0, 10.7, 42.0, 8.8, 1.0, 1309.3, NULL, 3.7, 'taco', 'pastel de carne cru cereais e derivados taco'),
('Pastel de carne frito', NULL, 100, 'g', 388.0, 10.1, 43.8, 20.1, 1.0, 1039.9, NULL, 4.8, 'taco', 'pastel de carne frito cereais e derivados taco'),
('Pastel de queijo cru', NULL, 100, 'g', 308.0, 9.9, 45.9, 9.6, 1.1, 984.6, NULL, NULL, 'taco', 'pastel de queijo cru cereais e derivados taco'),
('Pastel de queijo frito', NULL, 100, 'g', 422.0, 8.7, 48.1, 22.7, 0.9, 821.4, NULL, NULL, 'taco', 'pastel de queijo frito cereais e derivados taco'),
('Pastel massa crua', NULL, 100, 'g', 310.0, 6.9, 57.4, 5.5, 1.4, 1344.2, NULL, 2.1, 'taco', 'pastel massa crua cereais e derivados taco'),
('Pastel massa frita', NULL, 100, 'g', 570.0, 6.0, 49.3, 40.9, 1.3, 1174.7, NULL, 6.9, 'taco', 'pastel massa frita cereais e derivados taco'),
('Pipoca com óleo de soja sem sal', NULL, 100, 'g', 448.0, 9.9, 70.3, 15.9, 14.3, 4.3, NULL, 2.4, 'taco', 'pipoca com oleo de soja sem sal cereais e derivados taco'),
('Polenta pré-cozida', NULL, 100, 'g', 103.0, 2.3, 23.3, 0.3, 2.4, 441.9, NULL, NULL, 'taco', 'polenta pre-cozida cereais e derivados taco'),
('Torrada pão francês', NULL, 100, 'g', 377.0, 10.5, 74.6, 3.3, 3.4, 829.5, NULL, 0.9, 'taco', 'torrada pao frances cereais e derivados taco'),
('Abóbora cabotian cozida', NULL, 100, 'g', 48.0, 1.4, 10.8, 0.7, 2.5, 1.5, NULL, 0.1, 'taco', 'abobora cabotian cozida verduras, hortalicas e derivados taco'),
('Abóbora cabotian crua', NULL, 100, 'g', 39.0, 1.7, 8.4, 0.5, 2.2, 0.0, NULL, 0.1, 'taco', 'abobora cabotian crua verduras, hortalicas e derivados taco'),
('Abóbora menina brasileira crua', NULL, 100, 'g', 14.0, 0.6, 3.3, 0.0, 1.2, 0.0, NULL, NULL, 'taco', 'abobora menina brasileira crua verduras, hortalicas e derivados taco'),
('Abóbora moranga crua', NULL, 100, 'g', 12.0, 1.0, 2.7, 0.1, 1.7, 0.0, NULL, NULL, 'taco', 'abobora moranga crua verduras, hortalicas e derivados taco'),
('Abóbora moranga refogada', NULL, 100, 'g', 29.0, 0.4, 6.0, 0.8, 1.5, 3.0, NULL, 0.1, 'taco', 'abobora moranga refogada verduras, hortalicas e derivados taco'),
('Abóbora pescoço crua', NULL, 100, 'g', 24.0, 0.7, 6.1, 0.1, 2.3, 0.7, NULL, NULL, 'taco', 'abobora pescoco crua verduras, hortalicas e derivados taco'),
('Abobrinha italiana cozida', NULL, 100, 'g', 15.0, 1.1, 3.0, 0.2, 1.6, 0.8, NULL, 0.1, 'taco', 'abobrinha italiana cozida verduras, hortalicas e derivados taco'),
('Abobrinha italiana crua', NULL, 100, 'g', 19.0, 1.1, 4.3, 0.1, 1.4, 0.0, NULL, NULL, 'taco', 'abobrinha italiana crua verduras, hortalicas e derivados taco'),
('Abobrinha italiana refogada', NULL, 100, 'g', 24.0, 1.1, 4.2, 0.8, 1.4, 2.2, NULL, 0.1, 'taco', 'abobrinha italiana refogada verduras, hortalicas e derivados taco'),
('Abobrinha paulista crua', NULL, 100, 'g', 31.0, 0.6, 7.9, 0.1, 2.6, 0.5, NULL, NULL, 'taco', 'abobrinha paulista crua verduras, hortalicas e derivados taco'),
('Acelga crua', NULL, 100, 'g', 21.0, 1.4, 4.6, 0.1, 1.1, 1.2, NULL, NULL, 'taco', 'acelga crua verduras, hortalicas e derivados taco'),
('Agrião cru', NULL, 100, 'g', 17.0, 2.7, 2.3, 0.2, 2.1, 7.5, NULL, NULL, 'taco', 'agriao cru verduras, hortalicas e derivados taco'),
('Aipo cru', NULL, 100, 'g', 19.0, 0.8, 4.3, 0.1, 1.0, 9.5, NULL, NULL, 'taco', 'aipo cru verduras, hortalicas e derivados taco'),
('Alface americana crua', NULL, 100, 'g', 9.0, 0.6, 1.7, 0.1, 1.0, 7.3, NULL, NULL, 'taco', 'alface americana crua verduras, hortalicas e derivados taco'),
('Alface crespa crua', NULL, 100, 'g', 11.0, 1.3, 1.7, 0.2, 1.8, 3.4, NULL, NULL, 'taco', 'alface crespa crua verduras, hortalicas e derivados taco'),
('Alface lisa crua', NULL, 100, 'g', 14.0, 1.7, 2.4, 0.1, 2.3, 4.2, NULL, NULL, 'taco', 'alface lisa crua verduras, hortalicas e derivados taco'),
('Alface roxa crua', NULL, 100, 'g', 13.0, 0.9, 2.5, 0.2, 2.0, 7.1, NULL, NULL, 'taco', 'alface roxa crua verduras, hortalicas e derivados taco'),
('Alfavaca crua', NULL, 100, 'g', 29.0, 2.7, 5.2, 0.5, 4.1, 4.6, NULL, 0.1, 'taco', 'alfavaca crua verduras, hortalicas e derivados taco'),
('Alho cru', NULL, 100, 'g', 113.0, 7.0, 23.9, 0.2, 4.3, 5.4, NULL, NULL, 'taco', 'alho cru verduras, hortalicas e derivados taco'),
('Alho-poró cru', NULL, 100, 'g', 32.0, 1.4, 6.9, 0.1, 2.5, 1.8, NULL, NULL, 'taco', 'alho-poro cru verduras, hortalicas e derivados taco'),
('Almeirão cru', NULL, 100, 'g', 18.0, 1.8, 3.3, 0.2, 2.6, 2.4, NULL, NULL, 'taco', 'almeirao cru verduras, hortalicas e derivados taco'),
('Almeirão refogado', NULL, 100, 'g', 65.0, 1.7, 5.7, 4.8, 3.4, 14.5, NULL, 0.8, 'taco', 'almeirao refogado verduras, hortalicas e derivados taco'),
('Batata baroa cozida', NULL, 100, 'g', 80.0, 0.9, 18.9, 0.2, 1.8, 2.1, NULL, NULL, 'taco', 'batata baroa cozida verduras, hortalicas e derivados taco'),
('Batata baroa crua', NULL, 100, 'g', 101.0, 1.0, 24.0, 0.2, 2.1, 0.0, NULL, NULL, 'taco', 'batata baroa crua verduras, hortalicas e derivados taco'),
('Batata doce cozida', NULL, 100, 'g', 77.0, 0.6, 18.4, 0.1, 2.2, 2.7, NULL, NULL, 'taco', 'batata doce cozida verduras, hortalicas e derivados taco'),
('Batata doce crua', NULL, 100, 'g', 118.0, 1.3, 28.2, 0.1, 2.6, 8.8, NULL, NULL, 'taco', 'batata doce crua verduras, hortalicas e derivados taco'),
('Batata frita tipo chips industrializada', NULL, 100, 'g', 543.0, 5.6, 51.2, 36.6, 2.5, 607.4, NULL, 12.9, 'taco', 'batata frita tipo chips industrializada verduras, hortalicas e derivados taco'),
('Batata inglesa cozida', NULL, 100, 'g', 52.0, 1.2, 11.9, 0.0, 1.3, 2.3, NULL, NULL, 'taco', 'batata inglesa cozida verduras, hortalicas e derivados taco'),
('Batata inglesa crua', NULL, 100, 'g', 64.0, 1.8, 14.7, 0.0, 1.2, 0.0, NULL, NULL, 'taco', 'batata inglesa crua verduras, hortalicas e derivados taco'),
('Batata inglesa frita', NULL, 100, 'g', 267.0, 5.0, 35.6, 13.1, 8.1, 1.9, NULL, 2.1, 'taco', 'batata inglesa frita verduras, hortalicas e derivados taco'),
('Batata inglesa sauté', NULL, 100, 'g', 68.0, 1.3, 14.1, 0.9, 1.4, 8.2, NULL, 0.3, 'taco', 'batata inglesa saute verduras, hortalicas e derivados taco'),
('Berinjela cozida', NULL, 100, 'g', 19.0, 0.7, 4.5, 0.1, 2.5, 1.3, NULL, NULL, 'taco', 'berinjela cozida verduras, hortalicas e derivados taco'),
('Berinjela crua', NULL, 100, 'g', 20.0, 1.2, 4.4, 0.1, 2.9, 0.0, NULL, NULL, 'taco', 'berinjela crua verduras, hortalicas e derivados taco'),
('Beterraba cozida', NULL, 100, 'g', 32.0, 1.3, 7.2, 0.1, 1.9, 22.8, NULL, NULL, 'taco', 'beterraba cozida verduras, hortalicas e derivados taco'),
('Beterraba crua', NULL, 100, 'g', 49.0, 1.9, 11.1, 0.1, 3.4, 9.7, NULL, NULL, 'taco', 'beterraba crua verduras, hortalicas e derivados taco'),
('Biscoito polvilho doce', NULL, 100, 'g', 438.0, 1.3, 80.5, 12.2, 1.2, 97.8, NULL, 2.4, 'taco', 'biscoito polvilho doce verduras, hortalicas e derivados taco'),
('Brócolis cozido', NULL, 100, 'g', 25.0, 2.1, 4.4, 0.5, 3.4, 2.1, NULL, 0.1, 'taco', 'brocolis cozido verduras, hortalicas e derivados taco'),
('Brócolis cru', NULL, 100, 'g', 25.0, 3.6, 4.0, 0.3, 2.9, 3.3, NULL, 0.1, 'taco', 'brocolis cru verduras, hortalicas e derivados taco'),
('Cará cozido', NULL, 100, 'g', 78.0, 1.5, 18.9, 0.1, 2.6, 1.0, NULL, NULL, 'taco', 'cara cozido verduras, hortalicas e derivados taco'),
('Cará cru', NULL, 100, 'g', 96.0, 2.3, 23.0, 0.1, 7.3, 0.0, NULL, NULL, 'taco', 'cara cru verduras, hortalicas e derivados taco'),
('Caruru cru', NULL, 100, 'g', 34.0, 3.2, 6.0, 0.6, 4.5, 13.7, NULL, 0.1, 'taco', 'caruru cru verduras, hortalicas e derivados taco'),
('Catalonha crua', NULL, 100, 'g', 24.0, 1.9, 4.8, 0.3, 2.0, 9.4, NULL, 0.1, 'taco', 'catalonha crua verduras, hortalicas e derivados taco'),
('Catalonha refogada', NULL, 100, 'g', 63.0, 1.9, 4.8, 4.8, 3.6, 24.7, NULL, 0.7, 'taco', 'catalonha refogada verduras, hortalicas e derivados taco'),
('Cebola crua', NULL, 100, 'g', 39.0, 1.7, 8.9, 0.1, 2.2, 0.6, NULL, NULL, 'taco', 'cebola crua verduras, hortalicas e derivados taco'),
('Cebolinha crua', NULL, 100, 'g', 20.0, 1.9, 3.4, 0.3, 3.5, 1.6, NULL, NULL, 'taco', 'cebolinha crua verduras, hortalicas e derivados taco'),
('Cenoura cozida', NULL, 100, 'g', 30.0, 0.8, 6.7, 0.2, 2.6, 7.9, NULL, 0.0, 'taco', 'cenoura cozida verduras, hortalicas e derivados taco'),
('Cenoura crua', NULL, 100, 'g', 34.0, 1.3, 7.7, 0.2, 3.2, 3.3, NULL, NULL, 'taco', 'cenoura crua verduras, hortalicas e derivados taco'),
('Chicória crua', NULL, 100, 'g', 14.0, 1.1, 2.9, 0.1, 2.2, 13.5, NULL, NULL, 'taco', 'chicoria crua verduras, hortalicas e derivados taco'),
('Chuchu cozido', NULL, 100, 'g', 19.0, 0.4, 4.8, 0.0, 1.0, 1.8, NULL, NULL, 'taco', 'chuchu cozido verduras, hortalicas e derivados taco'),
('Chuchu cru', NULL, 100, 'g', 17.0, 0.7, 4.1, 0.1, 1.3, 0.0, NULL, NULL, 'taco', 'chuchu cru verduras, hortalicas e derivados taco'),
('Coentro folhas desidratadas', NULL, 100, 'g', 309.0, 20.9, 48.0, 10.4, 37.3, 18.3, NULL, NULL, 'taco', 'coentro folhas desidratadas verduras, hortalicas e derivados taco'),
('Couve manteiga crua', NULL, 100, 'g', 27.0, 2.9, 4.3, 0.5, 3.1, 6.2, NULL, 0.1, 'taco', 'couve manteiga crua verduras, hortalicas e derivados taco'),
('Couve manteiga refogada', NULL, 100, 'g', 90.0, 1.7, 8.7, 6.6, 5.7, 11.4, NULL, 1.0, 'taco', 'couve manteiga refogada verduras, hortalicas e derivados taco'),
('Couve-flor crua', NULL, 100, 'g', 23.0, 1.9, 4.5, 0.2, 2.4, 3.4, NULL, NULL, 'taco', 'couve-flor crua verduras, hortalicas e derivados taco'),
('Couve-flor cozida', NULL, 100, 'g', 19.0, 1.2, 3.9, 0.3, 2.1, 1.8, NULL, 0.1, 'taco', 'couve-flor cozida verduras, hortalicas e derivados taco'),
('Espinafre Nova Zelândia cru', NULL, 100, 'g', 16.0, 2.0, 2.6, 0.2, 2.1, 17.1, NULL, NULL, 'taco', 'espinafre nova zelandia cru verduras, hortalicas e derivados taco'),
('Espinafre Nova Zelândia refogado', NULL, 100, 'g', 67.0, 2.7, 4.2, 5.4, 2.5, 47.0, NULL, 0.9, 'taco', 'espinafre nova zelandia refogado verduras, hortalicas e derivados taco'),
('Farinha de mandioca crua', NULL, 100, 'g', 361.0, 1.6, 87.9, 0.3, 6.4, 1.0, NULL, 0.1, 'taco', 'farinha de mandioca crua verduras, hortalicas e derivados taco'),
('Farinha de mandioca torrada', NULL, 100, 'g', 365.0, 1.2, 89.2, 0.3, 6.5, 10.3, NULL, 0.1, 'taco', 'farinha de mandioca torrada verduras, hortalicas e derivados taco'),
('Farinha de puba', NULL, 100, 'g', 360.0, 1.6, 87.3, 0.5, 4.2, 3.6, NULL, 0.2, 'taco', 'farinha de puba verduras, hortalicas e derivados taco'),
('Fécula de mandioca', NULL, 100, 'g', 331.0, 0.5, 81.1, 0.3, 0.6, 2.4, NULL, NULL, 'taco', 'fecula de mandioca verduras, hortalicas e derivados taco'),
('Feijão broto cru', NULL, 100, 'g', 39.0, 4.2, 7.8, 0.1, 2.0, 1.8, NULL, NULL, 'taco', 'feijao broto cru verduras, hortalicas e derivados taco'),
('Inhame cru', NULL, 100, 'g', 97.0, 2.1, 23.2, 0.2, 1.7, 0.0, NULL, 0.1, 'taco', 'inhame cru verduras, hortalicas e derivados taco'),
('Jiló cru', NULL, 100, 'g', 27.0, 1.4, 6.2, 0.2, 4.8, 0.0, NULL, 0.1, 'taco', 'jilo cru verduras, hortalicas e derivados taco'),
('Jurubeba crua', NULL, 100, 'g', 126.0, 4.4, 23.1, 3.9, 23.9, 0.8, NULL, 0.5, 'taco', 'jurubeba crua verduras, hortalicas e derivados taco'),
('Mandioca cozida', NULL, 100, 'g', 125.0, 0.6, 30.1, 0.3, 1.6, 0.9, NULL, 0.1, 'taco', 'mandioca cozida verduras, hortalicas e derivados taco'),
('Mandioca crua', NULL, 100, 'g', 151.0, 1.1, 36.2, 0.3, 1.9, 2.1, NULL, 0.1, 'taco', 'mandioca crua verduras, hortalicas e derivados taco'),
('Mandioca farofa temperada', NULL, 100, 'g', 406.0, 2.1, 80.3, 9.1, 7.8, 574.5, NULL, 1.9, 'taco', 'mandioca farofa temperada verduras, hortalicas e derivados taco'),
('Mandioca frita', NULL, 100, 'g', 300.0, 1.4, 50.3, 11.2, 1.9, 8.9, NULL, 1.7, 'taco', 'mandioca frita verduras, hortalicas e derivados taco'),
('Manjericão cru', NULL, 100, 'g', 21.0, 2.0, 3.6, 0.4, 3.3, 3.9, NULL, 0.1, 'taco', 'manjericao cru verduras, hortalicas e derivados taco'),
('Maxixe cru', NULL, 100, 'g', 14.0, 1.4, 2.7, 0.1, 2.2, 11.0, NULL, NULL, 'taco', 'maxixe cru verduras, hortalicas e derivados taco'),
('Mostarda folha crua', NULL, 100, 'g', 18.0, 2.1, 3.2, 0.2, 1.9, 2.9, NULL, NULL, 'taco', 'mostarda folha crua verduras, hortalicas e derivados taco'),
('Nhoque batata cozido', NULL, 100, 'g', 181.0, 5.9, 36.8, 1.9, 1.8, 7.1, NULL, 0.6, 'taco', 'nhoque batata cozido verduras, hortalicas e derivados taco'),
('Nabo cru', NULL, 100, 'g', 18.0, 1.2, 4.1, 0.1, 2.6, 2.5, NULL, NULL, 'taco', 'nabo cru verduras, hortalicas e derivados taco'),
('Palmito Juçara em conserva', NULL, 100, 'g', 23.0, 1.8, 4.3, 0.4, 3.1, 513.8, NULL, 0.1, 'taco', 'palmito jucara em conserva verduras, hortalicas e derivados taco'),
('Palmito pupunha em conserva', NULL, 100, 'g', 29.0, 2.5, 5.5, 0.5, 2.5, 562.7, NULL, NULL, 'taco', 'palmito pupunha em conserva verduras, hortalicas e derivados taco'),
('Pão de queijo assado', NULL, 100, 'g', 363.0, 5.1, 34.2, 24.6, 0.6, 773.5, NULL, NULL, 'taco', 'pao de queijo assado verduras, hortalicas e derivados taco'),
('Pão de queijo cru', NULL, 100, 'g', 295.0, 3.6, 38.5, 14.0, 1.0, 405.0, NULL, 3.4, 'taco', 'pao de queijo cru verduras, hortalicas e derivados taco'),
('Pepino cru', NULL, 100, 'g', 10.0, 0.9, 2.0, 0.0, 1.1, 0.0, NULL, NULL, 'taco', 'pepino cru verduras, hortalicas e derivados taco'),
('Pimentão amarelo cru', NULL, 100, 'g', 28.0, 1.2, 6.0, 0.4, 1.9, 0.0, NULL, NULL, 'taco', 'pimentao amarelo cru verduras, hortalicas e derivados taco'),
('Pimentão verde cru', NULL, 100, 'g', 21.0, 1.1, 4.9, 0.1, 2.6, 0.0, NULL, NULL, 'taco', 'pimentao verde cru verduras, hortalicas e derivados taco'),
('Pimentão vermelho cru', NULL, 100, 'g', 23.0, 1.0, 5.5, 0.1, 1.6, 0.0, NULL, NULL, 'taco', 'pimentao vermelho cru verduras, hortalicas e derivados taco'),
('Polvilho doce', NULL, 100, 'g', 351.0, 0.4, 86.8, 0.0, 0.2, 1.6, NULL, NULL, 'taco', 'polvilho doce verduras, hortalicas e derivados taco'),
('Quiabo cru', NULL, 100, 'g', 30.0, 1.9, 6.4, 0.3, 4.6, 0.9, NULL, NULL, 'taco', 'quiabo cru verduras, hortalicas e derivados taco'),
('Rabanete cru', NULL, 100, 'g', 14.0, 1.4, 2.7, 0.1, 2.2, 11.0, NULL, NULL, 'taco', 'rabanete cru verduras, hortalicas e derivados taco'),
('Repolho branco cru', NULL, 100, 'g', 17.0, 0.9, 3.9, 0.1, 1.9, 3.6, NULL, NULL, 'taco', 'repolho branco cru verduras, hortalicas e derivados taco'),
('Repolho roxo cru', NULL, 100, 'g', 31.0, 1.9, 7.2, 0.1, 2.0, 2.3, NULL, NULL, 'taco', 'repolho roxo cru verduras, hortalicas e derivados taco'),
('Repolho roxo refogado', NULL, 100, 'g', 42.0, 1.8, 7.6, 1.2, 1.8, 3.4, NULL, 0.2, 'taco', 'repolho roxo refogado verduras, hortalicas e derivados taco'),
('Rúcula crua', NULL, 100, 'g', 13.0, 1.8, 2.2, 0.1, 1.7, 9.4, NULL, NULL, 'taco', 'rucula crua verduras, hortalicas e derivados taco'),
('Salsa crua', NULL, 100, 'g', 33.0, 3.3, 5.7, 0.6, 1.9, 2.3, NULL, 0.1, 'taco', 'salsa crua verduras, hortalicas e derivados taco'),
('Seleta de legumes enlatada', NULL, 100, 'g', 57.0, 3.4, 12.7, 0.4, 3.1, 398.1, NULL, 0.1, 'taco', 'seleta de legumes enlatada verduras, hortalicas e derivados taco'),
('Serralha crua', NULL, 100, 'g', 30.0, 2.7, 4.9, 0.7, 3.5, 19.3, NULL, 0.1, 'taco', 'serralha crua verduras, hortalicas e derivados taco'),
('Taioba crua', NULL, 100, 'g', 34.0, 2.9, 5.4, 0.9, 4.5, 1.2, NULL, 0.2, 'taco', 'taioba crua verduras, hortalicas e derivados taco'),
('Tomate com semente cru', NULL, 100, 'g', 15.0, 1.1, 3.1, 0.2, 1.2, 1.0, NULL, NULL, 'taco', 'tomate com semente cru verduras, hortalicas e derivados taco'),
('Tomate extrato', NULL, 100, 'g', 61.0, 2.4, 15.0, 0.2, 2.8, 497.9, NULL, NULL, 'taco', 'tomate extrato verduras, hortalicas e derivados taco'),
('Tomate molho industrializado', NULL, 100, 'g', 38.0, 1.4, 7.7, 0.9, 3.1, 418.3, NULL, 0.1, 'taco', 'tomate molho industrializado verduras, hortalicas e derivados taco'),
('Tomate purê', NULL, 100, 'g', 28.0, 1.4, 6.9, 0.0, 1.0, 103.9, NULL, NULL, 'taco', 'tomate pure verduras, hortalicas e derivados taco'),
('Tomate salada', NULL, 100, 'g', 21.0, 0.8, 5.1, 0.0, 2.3, 5.2, NULL, NULL, 'taco', 'tomate salada verduras, hortalicas e derivados taco'),
('Vagem crua', NULL, 100, 'g', 25.0, 1.8, 5.3, 0.2, 2.4, 0.0, NULL, NULL, 'taco', 'vagem crua verduras, hortalicas e derivados taco'),
('Abacate cru', NULL, 100, 'g', 96.0, 1.2, 6.0, 8.4, 6.3, 0.0, NULL, 2.3, 'taco', 'abacate cru frutas e derivados taco'),
('Abacaxi cru', NULL, 100, 'g', 48.0, 0.9, 12.3, 0.1, 1.0, 0.0, NULL, NULL, 'taco', 'abacaxi cru frutas e derivados taco'),
('Abacaxi polpa congelada', NULL, 100, 'g', 31.0, 0.5, 7.8, 0.1, 0.3, 1.2, NULL, NULL, 'taco', 'abacaxi polpa congelada frutas e derivados taco'),
('Abiu cru', NULL, 100, 'g', 62.0, 0.8, 14.9, 0.7, 1.7, 0.0, NULL, 0.3, 'taco', 'abiu cru frutas e derivados taco'),
('Açaí polpa com xarope de guaraná e glucose', NULL, 100, 'g', 110.0, 0.7, 21.5, 3.7, 1.7, 15.1, NULL, 0.7, 'taco', 'acai polpa com xarope de guarana e glucose frutas derivados taco'),
('Açaí polpa congelada', NULL, 100, 'g', 58.0, 0.8, 6.2, 3.9, 2.6, 5.2, NULL, 0.7, 'taco', 'acai polpa congelada frutas e derivados taco'),
('Acerola crua', NULL, 100, 'g', 33.0, 0.9, 8.0, 0.2, 1.5, 0.0, NULL, NULL, 'taco', 'acerola crua frutas e derivados taco'),
('Acerola polpa congelada', NULL, 100, 'g', 22.0, 0.6, 5.5, 0.0, 0.7, 1.3, NULL, NULL, 'taco', 'acerola polpa congelada frutas e derivados taco'),
('Ameixa calda enlatada', NULL, 100, 'g', 183.0, 0.4, 46.9, 0.0, 0.5, 2.7, NULL, NULL, 'taco', 'ameixa calda enlatada frutas e derivados taco'),
('Ameixa crua', NULL, 100, 'g', 53.0, 0.8, 13.9, 0.0, 2.4, 0.0, NULL, NULL, 'taco', 'ameixa crua frutas e derivados taco'),
('Ameixa em calda enlatada drenada', NULL, 100, 'g', 177.0, 1.0, 47.7, 0.3, 4.5, 2.8, NULL, 0.1, 'taco', 'ameixa em calda enlatada drenada frutas e derivados taco'),
('Atemóia crua', NULL, 100, 'g', 97.0, 1.0, 25.3, 0.3, 2.1, 0.8, NULL, 0.1, 'taco', 'atemoia crua frutas e derivados taco'),
('Banana da terra crua', NULL, 100, 'g', 128.0, 1.4, 33.7, 0.2, 1.5, 0.0, NULL, NULL, 'taco', 'banana da terra crua frutas e derivados taco'),
('Banana doce em barra', NULL, 100, 'g', 280.0, 2.2, 75.7, 0.1, 3.8, 9.9, NULL, NULL, 'taco', 'banana doce em barra frutas e derivados taco'),
('Banana figo crua', NULL, 100, 'g', 105.0, 1.1, 27.8, 0.1, 2.8, 0.0, NULL, NULL, 'taco', 'banana figo crua frutas e derivados taco'),
('Banana maçã crua', NULL, 100, 'g', 87.0, 1.8, 22.3, 0.1, 2.6, 0.0, NULL, NULL, 'taco', 'banana maca crua frutas e derivados taco'),
('Banana nanica crua', NULL, 100, 'g', 92.0, 1.4, 23.8, 0.1, 1.9, 0.0, NULL, NULL, 'taco', 'banana nanica crua frutas e derivados taco'),
('Banana ouro crua', NULL, 100, 'g', 112.0, 1.5, 29.3, 0.2, 2.0, 0.0, NULL, NULL, 'taco', 'banana ouro crua frutas e derivados taco'),
('Banana pacova crua', NULL, 100, 'g', 78.0, 1.2, 20.3, 0.1, 2.0, 0.9, NULL, NULL, 'taco', 'banana pacova crua frutas e derivados taco'),
('Banana prata crua', NULL, 100, 'g', 98.0, 1.3, 26.0, 0.1, 2.0, 0.0, NULL, NULL, 'taco', 'banana prata crua frutas e derivados taco'),
('Cacau cru', NULL, 100, 'g', 74.0, 1.0, 19.4, 0.1, 2.2, 0.7, NULL, NULL, 'taco', 'cacau cru frutas e derivados taco'),
('Cajá-Manga cru', NULL, 100, 'g', 46.0, 1.3, 11.4, 0.0, 2.6, 1.4, NULL, NULL, 'taco', 'caja-manga cru frutas e derivados taco'),
('Cajá polpa congelada', NULL, 100, 'g', 26.0, 0.6, 6.4, 0.2, 1.4, 6.9, NULL, NULL, 'taco', 'caja polpa congelada frutas e derivados taco'),
('Caju cru', NULL, 100, 'g', 43.0, 1.0, 10.3, 0.3, 1.7, 3.0, NULL, NULL, 'taco', 'caju cru frutas e derivados taco'),
('Caju polpa congelada', NULL, 100, 'g', 37.0, 0.5, 9.4, 0.2, 0.8, 4.2, NULL, NULL, 'taco', 'caju polpa congelada frutas e derivados taco'),
('Caju suco concentrado envasado', NULL, 100, 'g', 45.0, 0.4, 10.7, 0.2, 0.6, 45.0, NULL, NULL, 'taco', 'caju suco concentrado envasado frutas e derivados taco'),
('Caqui chocolate cru', NULL, 100, 'g', 71.0, 0.4, 19.3, 0.1, 6.5, 2.2, NULL, NULL, 'taco', 'caqui chocolate cru frutas e derivados taco'),
('Carambola crua', NULL, 100, 'g', 46.0, 0.9, 11.5, 0.2, 2.0, 4.1, NULL, NULL, 'taco', 'carambola crua frutas e derivados taco'),
('Ciriguela crua', NULL, 100, 'g', 76.0, 1.4, 18.9, 0.4, 3.9, 1.7, NULL, 0.2, 'taco', 'ciriguela crua frutas e derivados taco'),
('Cupuaçu cru', NULL, 100, 'g', 49.0, 1.2, 10.4, 1.0, 3.1, 3.2, NULL, 0.4, 'taco', 'cupuacu cru frutas e derivados taco'),
('Cupuaçu polpa congelada', NULL, 100, 'g', 49.0, 0.8, 11.4, 0.6, 1.6, 0.7, NULL, 0.3, 'taco', 'cupuacu polpa congelada frutas e derivados taco'),
('Figo cru', NULL, 100, 'g', 41.0, 1.0, 10.2, 0.2, 1.8, 0.0, NULL, NULL, 'taco', 'figo cru frutas e derivados taco'),
('Figo enlatado em calda', NULL, 100, 'g', 184.0, 0.6, 50.3, 0.1, 2.0, 6.9, NULL, NULL, 'taco', 'figo enlatado em calda frutas e derivados taco'),
('Fruta-pão crua', NULL, 100, 'g', 67.0, 1.1, 17.2, 0.2, 5.5, 0.8, NULL, 0.1, 'taco', 'fruta-pao crua frutas e derivados taco'),
('Goiaba branca com casca crua', NULL, 100, 'g', 52.0, 0.9, 12.4, 0.5, 6.3, 0.0, NULL, 0.1, 'taco', 'goiaba branca com casca crua frutas e derivados taco')
on conflict (lower(name), lower(coalesce(brand, '')), source) do nothing;

-- ════════════════════════════════════════════════════════════════════════
-- 5. TACO parte 2
-- origem: docs/nutrition/migrations/PROPOSAL_foods_taco_seed_parte2.sql
-- ════════════════════════════════════════════════════════════════════════
-- PROPOSAL_foods_taco_seed — parte 2 de 3 (mesmo conteudo do arquivo unico, dividido para colar no SQL Editor). Idempotente.
insert into public.foods (name, brand, serving_size, serving_unit, calories, protein, carbohydrates, fat, fiber, sodium, sugar, saturated_fat, source, search_terms) values
('Goiaba doce em pasta', NULL, 100, 'g', 269.0, 0.6, 74.1, 0.0, 3.7, 3.7, NULL, NULL, 'taco', 'goiaba doce em pasta frutas e derivados taco'),
('Goiaba doce cascão', NULL, 100, 'g', 286.0, 0.4, 78.7, 0.1, 4.4, 11.0, NULL, NULL, 'taco', 'goiaba doce cascao frutas e derivados taco'),
('Goiaba vermelha com casca crua', NULL, 100, 'g', 54.0, 1.1, 13.0, 0.4, 6.2, 0.0, NULL, 0.1, 'taco', 'goiaba vermelha com casca crua frutas e derivados taco'),
('Graviola crua', NULL, 100, 'g', 62.0, 0.8, 15.8, 0.2, 1.9, 4.2, NULL, 0.0, 'taco', 'graviola crua frutas e derivados taco'),
('Graviola polpa congelada', NULL, 100, 'g', 38.0, 0.6, 9.8, 0.1, 1.2, 3.0, NULL, NULL, 'taco', 'graviola polpa congelada frutas e derivados taco'),
('Jabuticaba crua', NULL, 100, 'g', 58.0, 0.6, 15.3, 0.1, 2.3, 0.0, NULL, NULL, 'taco', 'jabuticaba crua frutas e derivados taco'),
('Jaca crua', NULL, 100, 'g', 88.0, 1.4, 22.5, 0.3, 2.4, 1.8, NULL, 0.1, 'taco', 'jaca crua frutas e derivados taco'),
('Jambo cru', NULL, 100, 'g', 27.0, 0.9, 6.5, 0.1, 5.1, 21.7, NULL, NULL, 'taco', 'jambo cru frutas e derivados taco'),
('Jamelão cru', NULL, 100, 'g', 41.0, 0.5, 10.6, 0.1, 1.8, 1.4, NULL, NULL, 'taco', 'jamelao cru frutas e derivados taco'),
('Kiwi cru', NULL, 100, 'g', 51.0, 1.3, 11.5, 0.6, 2.7, 0.0, NULL, 0.1, 'taco', 'kiwi cru frutas e derivados taco'),
('Laranja baía crua', NULL, 100, 'g', 45.0, 1.0, 11.5, 0.1, 1.1, 0.0, NULL, NULL, 'taco', 'laranja baia crua frutas e derivados taco'),
('Laranja baía suco', NULL, 100, 'g', 37.0, 0.7, 8.7, 0.0, 0.0, 0.0, NULL, NULL, 'taco', 'laranja baia suco frutas e derivados taco'),
('Laranja da terra crua', NULL, 100, 'g', 51.0, 1.1, 12.9, 0.2, 4.0, 0.8, NULL, NULL, 'taco', 'laranja da terra crua frutas e derivados taco'),
('Laranja da terra suco', NULL, 100, 'g', 41.0, 0.7, 9.6, 0.1, 1.0, 0.0, NULL, NULL, 'taco', 'laranja da terra suco frutas e derivados taco'),
('Laranja lima crua', NULL, 100, 'g', 46.0, 1.1, 11.5, 0.1, 1.8, 1.1, NULL, NULL, 'taco', 'laranja lima crua frutas e derivados taco'),
('Laranja lima suco', NULL, 100, 'g', 39.0, 0.7, 9.2, 0.1, 0.4, 0.0, NULL, NULL, 'taco', 'laranja lima suco frutas e derivados taco'),
('Laranja pêra crua', NULL, 100, 'g', 37.0, 1.0, 8.9, 0.1, 0.8, 0.0, NULL, NULL, 'taco', 'laranja pera crua frutas e derivados taco'),
('Laranja pêra suco', NULL, 100, 'g', 33.0, 0.7, 7.6, 0.1, 0.0, 0.0, NULL, NULL, 'taco', 'laranja pera suco frutas e derivados taco'),
('Laranja valência crua', NULL, 100, 'g', 46.0, 0.8, 11.7, 0.2, 1.7, 0.6, NULL, NULL, 'taco', 'laranja valencia crua frutas e derivados taco'),
('Laranja valência suco', NULL, 100, 'g', 36.0, 0.5, 8.6, 0.1, 0.4, 0.0, NULL, NULL, 'taco', 'laranja valencia suco frutas e derivados taco'),
('Limão cravo suco', NULL, 100, 'g', 14.0, 0.3, 5.2, 0.0, 0.0, 0.0, NULL, NULL, 'taco', 'limao cravo suco frutas e derivados taco'),
('Limão galego suco', NULL, 100, 'g', 22.0, 0.6, 7.3, 0.1, 0.0, 0.0, NULL, NULL, 'taco', 'limao galego suco frutas e derivados taco'),
('Limão tahiti cru', NULL, 100, 'g', 32.0, 0.9, 11.1, 0.1, 1.2, 1.2, NULL, NULL, 'taco', 'limao tahiti cru frutas e derivados taco'),
('Maçã Argentina com casca crua', NULL, 100, 'g', 63.0, 0.2, 16.6, 0.2, 2.0, 1.3, NULL, 0.1, 'taco', 'maca argentina com casca crua frutas e derivados taco'),
('Maçã Fuji com casca crua', NULL, 100, 'g', 56.0, 0.3, 15.2, 0.0, 1.3, 0.0, NULL, NULL, 'taco', 'maca fuji com casca crua frutas e derivados taco'),
('Macaúba crua', NULL, 100, 'g', 404.0, 2.1, 13.9, 40.7, 13.4, 0.7, NULL, 7.1, 'taco', 'macauba crua frutas e derivados taco'),
('Mamão doce em calda drenado', NULL, 100, 'g', 196.0, 0.2, 54.0, 0.1, 1.3, 2.9, NULL, NULL, 'taco', 'mamao doce em calda drenado frutas e derivados taco'),
('Mamão Formosa cru', NULL, 100, 'g', 45.0, 0.8, 11.6, 0.1, 1.8, 3.3, NULL, NULL, 'taco', 'mamao formosa cru frutas e derivados taco'),
('Mamão Papaia cru', NULL, 100, 'g', 40.0, 0.5, 10.4, 0.1, 1.0, 1.6, NULL, NULL, 'taco', 'mamao papaia cru frutas e derivados taco'),
('Mamão verde doce em calda drenado', NULL, 100, 'g', 209.0, 0.3, 57.6, 0.1, 1.2, 4.7, NULL, NULL, 'taco', 'mamao verde doce em calda drenado frutas e derivados taco'),
('Manga Haden crua', NULL, 100, 'g', 64.0, 0.4, 16.7, 0.3, 1.6, 0.6, NULL, 0.1, 'taco', 'manga haden crua frutas e derivados taco'),
('Manga Palmer crua', NULL, 100, 'g', 72.0, 0.4, 19.4, 0.2, 1.6, 1.9, NULL, NULL, 'taco', 'manga palmer crua frutas e derivados taco'),
('Manga polpa congelada', NULL, 100, 'g', 48.0, 0.4, 12.5, 0.2, 1.1, 6.7, NULL, 0.1, 'taco', 'manga polpa congelada frutas e derivados taco'),
('Manga Tommy Atkins crua', NULL, 100, 'g', 51.0, 0.9, 12.8, 0.2, 2.1, 0.0, NULL, 0.1, 'taco', 'manga tommy atkins crua frutas e derivados taco'),
('Maracujá cru', NULL, 100, 'g', 68.0, 2.0, 12.3, 2.1, 1.1, 1.6, NULL, 0.2, 'taco', 'maracuja cru frutas e derivados taco'),
('Maracujá polpa congelada', NULL, 100, 'g', 39.0, 0.8, 9.6, 0.2, 0.5, 8.1, NULL, NULL, 'taco', 'maracuja polpa congelada frutas e derivados taco'),
('Maracujá suco concentrado envasado', NULL, 100, 'g', 42.0, 0.8, 9.6, 0.2, 0.4, 21.7, NULL, NULL, 'taco', 'maracuja suco concentrado envasado frutas e derivados taco'),
('Melancia crua', NULL, 100, 'g', 33.0, 0.9, 8.1, 0.0, 0.1, 0.0, NULL, NULL, 'taco', 'melancia crua frutas e derivados taco'),
('Melão cru', NULL, 100, 'g', 29.0, 0.7, 7.5, 0.0, 0.2, 11.2, NULL, NULL, 'taco', 'melao cru frutas e derivados taco'),
('Mexerica Murcote crua', NULL, 100, 'g', 58.0, 0.9, 14.9, 0.1, 3.1, 1.2, NULL, NULL, 'taco', 'mexerica murcote crua frutas e derivados taco'),
('Mexerica Rio crua', NULL, 100, 'g', 37.0, 0.7, 9.3, 0.1, 2.7, 1.8, NULL, NULL, 'taco', 'mexerica rio crua frutas e derivados taco'),
('Morango cru', NULL, 100, 'g', 30.0, 0.9, 6.8, 0.3, 1.7, 0.0, NULL, NULL, 'taco', 'morango cru frutas e derivados taco'),
('Nêspera crua', NULL, 100, 'g', 43.0, 0.3, 11.5, 0.0, 3.0, 0.0, NULL, NULL, 'taco', 'nespera crua frutas e derivados taco'),
('Pequi cru', NULL, 100, 'g', 205.0, 2.3, 13.0, 18.0, 19.0, 0.0, NULL, NULL, 'taco', 'pequi cru frutas e derivados taco'),
('Pêra Park crua', NULL, 100, 'g', 61.0, 0.2, 16.1, 0.2, 3.0, 1.0, NULL, 0.1, 'taco', 'pera park crua frutas e derivados taco'),
('Pêra Williams crua', NULL, 100, 'g', 53.0, 0.6, 14.0, 0.1, 3.0, 0.0, NULL, NULL, 'taco', 'pera williams crua frutas e derivados taco'),
('Pêssego Aurora cru', NULL, 100, 'g', 36.0, 0.8, 9.3, 0.0, 1.4, 0.0, NULL, NULL, 'taco', 'pessego aurora cru frutas e derivados taco'),
('Pêssego enlatado em calda', NULL, 100, 'g', 63.0, 0.7, 16.9, 0.0, 1.0, 3.2, NULL, NULL, 'taco', 'pessego enlatado em calda frutas e derivados taco'),
('Pinha crua', NULL, 100, 'g', 88.0, 1.5, 22.4, 0.3, 3.4, 1.3, NULL, 0.1, 'taco', 'pinha crua frutas e derivados taco'),
('Pitanga crua', NULL, 100, 'g', 41.0, 0.9, 10.2, 0.2, 3.2, 1.7, NULL, NULL, 'taco', 'pitanga crua frutas e derivados taco'),
('Pitanga polpa congelada', NULL, 100, 'g', 19.0, 0.3, 4.8, 0.1, 0.7, 5.0, NULL, NULL, 'taco', 'pitanga polpa congelada frutas e derivados taco'),
('Romã crua', NULL, 100, 'g', 56.0, 0.4, 15.1, 0.0, 0.4, 0.6, NULL, NULL, 'taco', 'roma crua frutas e derivados taco'),
('Tamarindo cru', NULL, 100, 'g', 276.0, 3.2, 72.5, 0.5, 6.4, 0.4, NULL, 0.1, 'taco', 'tamarindo cru frutas e derivados taco'),
('Tangerina Poncã crua', NULL, 100, 'g', 38.0, 0.8, 9.6, 0.1, 0.9, 0.0, NULL, NULL, 'taco', 'tangerina ponca crua frutas e derivados taco'),
('Tangerina Poncã suco', NULL, 100, 'g', 36.0, 0.5, 8.8, 0.0, 0.0, 0.0, NULL, NULL, 'taco', 'tangerina ponca suco frutas e derivados taco'),
('Tucumã cru', NULL, 100, 'g', 262.0, 2.1, 26.5, 19.1, 12.7, 3.9, NULL, 4.7, 'taco', 'tucuma cru frutas e derivados taco'),
('Umbu cru', NULL, 100, 'g', 37.0, 0.8, 9.4, 0.0, 2.0, 0.0, NULL, NULL, 'taco', 'umbu cru frutas e derivados taco'),
('Umbu polpa congelada', NULL, 100, 'g', 34.0, 0.5, 8.8, 0.1, 1.3, 5.8, NULL, NULL, 'taco', 'umbu polpa congelada frutas e derivados taco'),
('Uva Itália crua', NULL, 100, 'g', 53.0, 0.7, 13.6, 0.2, 0.9, 0.0, NULL, NULL, 'taco', 'uva italia crua frutas e derivados taco'),
('Uva Rubi crua', NULL, 100, 'g', 49.0, 0.6, 12.7, 0.2, 0.9, 7.9, NULL, NULL, 'taco', 'uva rubi crua frutas e derivados taco'),
('Uva suco concentrado envasado', NULL, 100, 'g', 58.0, 0.0, 14.7, 0.0, 0.2, 9.6, NULL, NULL, 'taco', 'uva suco concentrado envasado frutas e derivados taco'),
('Azeite de dendê', NULL, 100, 'g', 884.0, NULL, NULL, 100.0, NULL, NULL, NULL, 43.1, 'taco', 'azeite de dende gorduras e oleos taco'),
('Azeite de oliva extra virgem', NULL, 100, 'g', 884.0, NULL, NULL, 100.0, NULL, NULL, NULL, 14.9, 'taco', 'azeite de oliva extra virgem gorduras e oleos taco'),
('Manteiga com sal', NULL, 100, 'g', 726.0, 0.4, 0.1, 82.4, NULL, 578.7, NULL, 49.2, 'taco', 'manteiga com sal gorduras e oleos taco'),
('Manteiga sem sal', NULL, 100, 'g', 758.0, 0.4, 0.0, 86.0, NULL, 3.8, NULL, 51.5, 'taco', 'manteiga sem sal gorduras e oleos taco'),
('Margarina com óleo hidrogenado com sal (65% de lipídeos)', NULL, 100, 'g', 596.0, 0.0, 0.0, 67.4, NULL, 894.0, NULL, 14.9, 'taco', 'margarina com oleo hidrogenado sal (65% de lipideos) gorduras e oleos taco'),
('Margarina com óleo hidrogenado sem sal (80% de lipídeos)', NULL, 100, 'g', 723.0, 0.0, 0.0, 81.7, NULL, 77.9, NULL, NULL, 'taco', 'margarina com oleo hidrogenado sem sal (80% de lipideos) gorduras e oleos taco'),
('Margarina com óleo interesterificado com sal (65%de lipídeos)', NULL, 100, 'g', 594.0, 0.0, 0.0, 67.2, NULL, 560.8, NULL, 21.9, 'taco', 'margarina com oleo interesterificado sal (65%de lipideos) gorduras e oleos taco'),
('Margarina com óleo interesterificado sem sal (65% de lipídeos)', NULL, 100, 'g', 593.0, 0.0, 0.0, 67.1, NULL, 33.2, NULL, 20.9, 'taco', 'margarina com oleo interesterificado sem sal (65% de lipideos) gorduras e oleos taco'),
('Óleo de babaçu', NULL, 100, 'g', 884.0, NULL, NULL, 100.0, NULL, NULL, NULL, 50.9, 'taco', 'oleo de babacu gorduras e oleos taco'),
('Óleo de canola', NULL, 100, 'g', 884.0, NULL, NULL, 100.0, NULL, NULL, NULL, 7.9, 'taco', 'oleo de canola gorduras e oleos taco'),
('Óleo de girassol', NULL, 100, 'g', 884.0, NULL, NULL, 100.0, NULL, NULL, NULL, 10.8, 'taco', 'oleo de girassol gorduras e oleos taco'),
('Óleo de milho', NULL, 100, 'g', 884.0, NULL, NULL, 100.0, NULL, NULL, NULL, 15.2, 'taco', 'oleo de milho gorduras e oleos taco'),
('Óleo de pequi', NULL, 100, 'g', 884.0, NULL, NULL, 100.0, NULL, NULL, NULL, 39.9, 'taco', 'oleo de pequi gorduras e oleos taco'),
('Óleo de soja', NULL, 100, 'g', 884.0, NULL, NULL, 100.0, NULL, NULL, NULL, 15.2, 'taco', 'oleo de soja gorduras e oleos taco'),
('Abadejo filé congelado assado', NULL, 100, 'g', 112.0, 23.5, 0.0, 1.2, NULL, 334.4, NULL, 0.6, 'taco', 'abadejo file congelado assado pescados e frutos do mar taco'),
('Abadejo filé congelado cozido', NULL, 100, 'g', 91.0, 19.3, 0.0, 0.9, NULL, 189.3, NULL, 0.4, 'taco', 'abadejo file congelado cozido pescados e frutos do mar taco'),
('Abadejo filé congelado cru', NULL, 100, 'g', 59.0, 13.1, 0.0, 0.4, NULL, 78.5, NULL, 0.1, 'taco', 'abadejo file congelado cru pescados e frutos do mar taco'),
('Abadejo filé congelado grelhado', NULL, 100, 'g', 130.0, 27.6, 0.0, 1.3, NULL, 305.1, NULL, 0.6, 'taco', 'abadejo file congelado grelhado pescados e frutos do mar taco'),
('Atum conserva em óleo', NULL, 100, 'g', 166.0, 26.2, 0.0, 6.0, NULL, 362.1, NULL, 1.0, 'taco', 'atum conserva em oleo pescados e frutos do mar taco'),
('Atum fresco cru', NULL, 100, 'g', 118.0, 25.7, 0.0, 0.9, NULL, 30.3, NULL, 0.5, 'taco', 'atum fresco cru pescados e frutos do mar taco'),
('Bacalhau salgado cru', NULL, 100, 'g', 136.0, 29.0, 0.0, 1.3, NULL, 13585.1, NULL, 0.6, 'taco', 'bacalhau salgado cru pescados e frutos do mar taco'),
('Bacalhau salgado refogado', NULL, 100, 'g', 140.0, 24.0, 1.2, 3.6, NULL, 1256.3, NULL, 0.9, 'taco', 'bacalhau salgado refogado pescados e frutos do mar taco'),
('Cação posta com farinha de trigo frita', NULL, 100, 'g', 208.0, 25.0, 3.1, 10.0, 0.5, 160.0, NULL, 1.5, 'taco', 'cacao posta com farinha de trigo frita pescados e frutos do mar taco'),
('Cação posta cozida', NULL, 100, 'g', 116.0, 25.6, 0.0, 0.7, NULL, 114.9, NULL, 0.2, 'taco', 'cacao posta cozida pescados e frutos do mar taco'),
('Cação posta crua', NULL, 100, 'g', 83.0, 17.9, 0.0, 0.8, NULL, 176.0, NULL, 0.1, 'taco', 'cacao posta crua pescados e frutos do mar taco'),
('Camarão Rio Grande grande cozido', NULL, 100, 'g', 90.0, 19.0, 0.0, 1.0, NULL, 366.6, NULL, 0.4, 'taco', 'camarao rio grande cozido pescados e frutos do mar taco'),
('Camarão Rio Grande grande cru', NULL, 100, 'g', 47.0, 10.0, 0.0, 0.5, NULL, 201.1, NULL, 0.1, 'taco', 'camarao rio grande cru pescados e frutos do mar taco'),
('Camarão Sete Barbas sem cabeça com casca frito', NULL, 100, 'g', 231.0, 18.4, 2.9, 15.6, NULL, 99.1, NULL, 2.5, 'taco', 'camarao sete barbas sem cabeca com casca frito pescados e frutos do mar taco'),
('Caranguejo cozido', NULL, 100, 'g', 83.0, 18.5, 0.0, 0.4, NULL, 360.1, NULL, 0.2, 'taco', 'caranguejo cozido pescados e frutos do mar taco'),
('Corimba cru', NULL, 100, 'g', 128.0, 17.4, -0.0, 6.0, NULL, 47.0, NULL, 2.5, 'taco', 'corimba cru pescados e frutos do mar taco'),
('Corimbatá assado', NULL, 100, 'g', 261.0, 19.9, 0.0, 19.6, NULL, 40.4, NULL, 4.8, 'taco', 'corimbata assado pescados e frutos do mar taco'),
('Corimbatá cozido', NULL, 100, 'g', 239.0, 20.1, 0.0, 16.9, NULL, 37.2, NULL, 4.5, 'taco', 'corimbata cozido pescados e frutos do mar taco'),
('Corvina de água doce crua', NULL, 100, 'g', 101.0, 18.9, 0.0, 2.2, NULL, 45.1, NULL, 1.2, 'taco', 'corvina de agua doce crua pescados e frutos do mar taco'),
('Corvina do mar crua', NULL, 100, 'g', 94.0, 18.6, 0.0, 1.6, NULL, 68.0, NULL, 0.7, 'taco', 'corvina do mar crua pescados e frutos taco'),
('Corvina grande assada', NULL, 100, 'g', 147.0, 26.8, 0.0, 3.6, NULL, 85.4, NULL, 1.5, 'taco', 'corvina grande assada pescados e frutos do mar taco'),
('Corvina grande cozida', NULL, 100, 'g', 100.0, 23.4, 0.0, 2.6, NULL, 68.4, NULL, 0.7, 'taco', 'corvina grande cozida pescados e frutos do mar taco'),
('Dourada de água doce fresca', NULL, 100, 'g', 131.0, 18.8, 0.0, 5.6, NULL, 40.3, NULL, 3.0, 'taco', 'dourada de agua doce fresca pescados e frutos do mar taco'),
('Lambari congelado cru', NULL, 100, 'g', 131.0, 16.8, 0.0, 6.5, NULL, 47.9, NULL, 2.0, 'taco', 'lambari congelado cru pescados e frutos do mar taco'),
('Lambari congelado frito', NULL, 100, 'g', 327.0, 28.4, 0.0, 22.8, NULL, 64.6, NULL, 5.5, 'taco', 'lambari congelado frito pescados e frutos do mar taco'),
('Lambari fresco cru', NULL, 100, 'g', 152.0, 15.7, 0.0, 9.4, NULL, 41.1, NULL, 3.4, 'taco', 'lambari fresco cru pescados e frutos do mar taco'),
('Manjuba com farinha de trigo frita', NULL, 100, 'g', 344.0, 23.4, 10.2, 22.6, 0.4, 36.5, NULL, 5.5, 'taco', 'manjuba com farinha de trigo frita pescados e frutos do mar taco'),
('Manjuba frita', NULL, 100, 'g', 349.0, 30.1, 0.0, 24.5, NULL, 40.6, NULL, 5.3, 'taco', 'manjuba frita pescados e frutos do mar taco'),
('Merluza filé assado', NULL, 100, 'g', 122.0, 26.6, 0.0, 0.9, NULL, 119.9, NULL, 0.2, 'taco', 'merluza file assado pescados e frutos do mar taco'),
('Merluza filé cru', NULL, 100, 'g', 89.0, 16.6, 0.0, 2.0, NULL, 79.5, NULL, 0.9, 'taco', 'merluza file cru pescados e frutos do mar taco'),
('Merluza filé frito', NULL, 100, 'g', 192.0, 26.9, 0.0, 8.5, NULL, 90.0, NULL, 1.4, 'taco', 'merluza file frito pescados e frutos do mar taco'),
('Pescada branca crua', NULL, 100, 'g', 111.0, 16.3, 0.0, 4.6, NULL, 76.2, NULL, 0.8, 'taco', 'pescada branca crua pescados e frutos do mar taco'),
('Pescada branca frita', NULL, 100, 'g', 223.0, 27.4, 0.0, 11.8, NULL, 107.2, NULL, 2.3, 'taco', 'pescada branca frita pescados e frutos do mar taco'),
('Pescada filé com farinha de trigo frito', NULL, 100, 'g', 283.0, 21.4, 5.0, 19.1, 0.0, 90.5, NULL, 2.2, 'taco', 'pescada file com farinha de trigo frito pescados e frutos do mar taco'),
('Pescada filé cru', NULL, 100, 'g', 107.0, 16.6, 0.0, 4.0, NULL, 77.5, NULL, 0.9, 'taco', 'pescada file cru pescados e frutos do mar taco'),
('Pescada filé frito', NULL, 100, 'g', 154.0, 28.6, 0.0, 3.6, NULL, 114.9, NULL, 1.0, 'taco', 'pescada file frito pescados e frutos do mar taco'),
('Pescada filé molho escabeche', NULL, 100, 'g', 142.0, 11.8, 5.0, 8.0, 0.8, 51.3, NULL, 1.3, 'taco', 'pescada file molho escabeche pescados e frutos do mar taco'),
('Pescadinha crua', NULL, 100, 'g', 76.0, 15.5, 0.0, 1.1, NULL, 120.3, NULL, 0.3, 'taco', 'pescadinha crua pescados e frutos do mar taco'),
('Pintado assado', NULL, 100, 'g', 192.0, 36.5, 0.0, 4.0, NULL, 81.0, NULL, 1.8, 'taco', 'pintado assado pescados e frutos do mar taco'),
('Pintado cru', NULL, 100, 'g', 91.0, 18.6, 0.0, 1.3, NULL, 43.3, NULL, 0.6, 'taco', 'pintado cru pescados e frutos do mar taco'),
('Pintado grelhado', NULL, 100, 'g', 152.0, 30.8, 0.0, 2.3, NULL, 53.1, NULL, 1.1, 'taco', 'pintado grelhado pescados e frutos do mar taco'),
('Porquinho cru', NULL, 100, 'g', 93.0, 20.5, 0.0, 0.6, NULL, 66.7, NULL, 0.4, 'taco', 'porquinho cru pescados e frutos do mar taco'),
('Salmão filé com pele fresco grelhado', NULL, 100, 'g', 229.0, 23.9, 0.0, 14.0, NULL, 85.1, NULL, 3.1, 'taco', 'salmao file com pele fresco grelhado pescados e frutos do mar taco'),
('Salmão sem pele fresco cru', NULL, 100, 'g', 170.0, 19.3, 0.0, 9.7, NULL, 64.2, NULL, 2.5, 'taco', 'salmao sem pele fresco cru pescados e frutos do mar taco'),
('Salmão sem pele fresco grelhado', NULL, 100, 'g', 243.0, 26.1, 0.0, 14.5, NULL, 95.8, NULL, 3.6, 'taco', 'salmao sem pele fresco grelhado pescados e frutos do mar taco'),
('Sardinha assada', NULL, 100, 'g', 164.0, 32.2, 0.0, 3.0, NULL, 74.5, NULL, 1.7, 'taco', 'sardinha assada pescados e frutos do mar taco'),
('Sardinha conserva em óleo', NULL, 100, 'g', 285.0, 15.9, 0.0, 24.0, NULL, 665.8, NULL, 4.1, 'taco', 'sardinha conserva em oleo pescados e frutos do mar taco'),
('Sardinha frita', NULL, 100, 'g', 257.0, 33.4, 0.0, 12.7, NULL, 60.1, NULL, 2.6, 'taco', 'sardinha frita pescados e frutos do mar taco'),
('Sardinha inteira crua', NULL, 100, 'g', 114.0, 21.1, 0.0, 2.6, NULL, 60.4, NULL, 1.7, 'taco', 'sardinha inteira crua pescados e frutos do mar taco'),
('Tucunaré filé congelado cru', NULL, 100, 'g', 88.0, 18.0, -0.0, 1.2, NULL, 56.6, NULL, 0.6, 'taco', 'tucunare file congelado cru pescados e frutos do mar taco'),
('Apresuntado', NULL, 100, 'g', 129.0, 13.4, 2.9, 6.7, NULL, 942.9, NULL, 1.9, 'taco', 'apresuntado carnes e derivados taco'),
('Caldo de carne tablete', NULL, 100, 'g', 241.0, 7.8, 15.1, 16.6, 0.6, 22179.7, NULL, 7.8, 'taco', 'caldo de carne tablete carnes e derivados taco'),
('Caldo de galinha tablete', NULL, 100, 'g', 251.0, 6.3, 10.6, 20.4, 11.8, 22299.9, NULL, 9.4, 'taco', 'caldo de galinha tablete carnes e derivados taco'),
('Carne bovina acém moído cozido', NULL, 100, 'g', 212.0, 26.7, 0.0, 10.9, NULL, 52.4, NULL, 4.8, 'taco', 'carne bovina acem moido cozido carnes e derivados taco'),
('Carne bovina acém moído cru', NULL, 100, 'g', 137.0, 19.4, 0.0, 5.9, NULL, 48.6, NULL, 2.7, 'taco', 'carne bovina acem moido cru carnes e derivados taco'),
('Carne bovina acém sem gordura cozido', NULL, 100, 'g', 215.0, 27.3, 0.0, 10.9, NULL, 56.2, NULL, 5.5, 'taco', 'carne bovina acem sem gordura cozido carnes e derivados taco'),
('Carne bovina acém sem gordura cru', NULL, 100, 'g', 144.0, 20.8, 0.0, 6.1, NULL, 49.8, NULL, 2.8, 'taco', 'carne bovina acem sem gordura cru carnes e derivados taco'),
('Carne bovina almôndegas cruas', NULL, 100, 'g', 189.0, 12.3, 9.8, 11.2, NULL, 621.3, NULL, 3.9, 'taco', 'carne bovina almondegas cruas carnes e derivados taco'),
('Carne bovina almôndegas fritas', NULL, 100, 'g', 272.0, 18.2, 14.3, 15.8, NULL, 1030.3, NULL, 4.2, 'taco', 'carne bovina almondegas fritas carnes e derivados taco'),
('Carne bovina bucho cozido', NULL, 100, 'g', 133.0, 21.6, 0.0, 4.5, NULL, 38.2, NULL, 2.4, 'taco', 'carne bovina bucho cozido carnes e derivados taco'),
('Carne bovina bucho cru', NULL, 100, 'g', 137.0, 20.5, 0.0, 5.5, NULL, 45.0, NULL, 3.3, 'taco', 'carne bovina bucho cru carnes e derivados taco'),
('Carne bovina capa de contra-filé com gordura crua', NULL, 100, 'g', 217.0, 19.2, 0.0, 15.0, NULL, 57.5, NULL, 6.9, 'taco', 'carne bovina capa de contra-file com gordura crua carnes e derivados taco'),
('Carne bovina capa de contra-filé com gordura grelhada', NULL, 100, 'g', 312.0, 30.7, 0.0, 20.0, NULL, 80.5, NULL, 8.8, 'taco', 'carne bovina capa de contra-file com gordura grelhada carnes e derivados taco'),
('Carne bovina capa de contra-filé sem gordura crua', NULL, 100, 'g', 131.0, 21.5, 0.0, 4.3, NULL, 79.2, NULL, 1.9, 'taco', 'carne bovina capa de contra-file sem gordura crua carnes e derivados taco'),
('Carne bovina capa de contra-filé sem gordura grelhada', NULL, 100, 'g', 239.0, 35.1, -0.0, 9.9, NULL, 82.8, NULL, 4.3, 'taco', 'carne bovina capa de contra-file sem gordura grelhada carnes e derivados taco'),
('Carne bovina charque cozido', NULL, 100, 'g', 263.0, 36.4, 0.0, 11.9, NULL, 1442.7, NULL, 4.8, 'taco', 'carne bovina charque cozido carnes e derivados taco'),
('Carne bovina charque cru', NULL, 100, 'g', 249.0, 22.7, 0.0, 16.8, NULL, 5875.0, NULL, 8.7, 'taco', 'carne bovina charque cru carnes e derivados taco'),
('Carne bovina contra-filé à milanesa', NULL, 100, 'g', 352.0, 20.6, 12.2, 24.0, 0.4, 77.1, NULL, 7.2, 'taco', 'carne bovina contra-file a milanesa carnes e derivados taco'),
('Carne bovina contra-filé de costela cru', NULL, 100, 'g', 202.0, 19.8, 0.0, 13.1, NULL, 38.5, NULL, 6.7, 'taco', 'carne bovina contra-file de costela cru carnes e derivados taco'),
('Carne bovina contra-filé de costela grelhado', NULL, 100, 'g', 275.0, 29.9, 0.0, 16.3, NULL, 50.9, NULL, 8.8, 'taco', 'carne bovina contra-file de costela grelhado carnes e derivados taco'),
('Carne bovina contra-filé com gordura cru', NULL, 100, 'g', 206.0, 21.1, 0.0, 12.8, NULL, 44.1, NULL, 5.6, 'taco', 'carne bovina contra-file com gordura cru carnes e derivados taco'),
('Carne bovina contra-filé com gordura grelhado', NULL, 100, 'g', 278.0, 32.4, 0.0, 15.5, NULL, 57.1, NULL, 7.4, 'taco', 'carne bovina contra-file com gordura grelhado carnes e derivados taco'),
('Carne bovina contra-filé sem gordura cru', NULL, 100, 'g', 157.0, 24.0, 0.0, 6.0, NULL, 52.9, NULL, 2.7, 'taco', 'carne bovina contra-file sem gordura cru carnes e derivados taco'),
('Carne bovina contra-filé sem gordura grelhado', NULL, 100, 'g', 194.0, 35.9, 0.0, 4.5, NULL, 57.5, NULL, 2.0, 'taco', 'carne bovina contra-file sem gordura grelhado carnes e derivados taco'),
('Carne bovina costela assada', NULL, 100, 'g', 373.0, 28.8, 0.0, 27.7, NULL, 91.9, NULL, 11.8, 'taco', 'carne bovina costela assada carnes e derivados taco'),
('Carne bovina costela crua', NULL, 100, 'g', 358.0, 16.7, 0.0, 31.8, NULL, 70.0, NULL, 14.9, 'taco', 'carne bovina costela crua carnes e derivados taco'),
('Carne bovina coxão duro sem gordura cozido', NULL, 100, 'g', 217.0, 31.9, 0.0, 8.9, NULL, 41.1, NULL, 3.5, 'taco', 'carne bovina coxao duro sem gordura cozido carnes e derivados taco'),
('Carne bovina coxão duro sem gordura cru', NULL, 100, 'g', 148.0, 21.5, 0.0, 6.2, NULL, 48.5, NULL, 2.9, 'taco', 'carne bovina coxao duro sem gordura cru carnes e derivados taco'),
('Carne bovina coxão mole sem gordura cozido', NULL, 100, 'g', 219.0, 32.4, 0.0, 8.9, NULL, 43.5, NULL, 4.3, 'taco', 'carne bovina coxao mole sem gordura cozido carnes e derivados taco'),
('Carne bovina coxão mole sem gordura cru', NULL, 100, 'g', 169.0, 21.2, 0.0, 8.7, NULL, 60.5, NULL, 3.9, 'taco', 'carne bovina coxao mole sem gordura cru carnes e derivados taco'),
('Carne bovina cupim assado', NULL, 100, 'g', 330.0, 28.6, 0.0, 23.0, NULL, 71.6, NULL, 5.5, 'taco', 'carne bovina cupim assado carnes e derivados taco'),
('Carne bovina cupim cru', NULL, 100, 'g', 221.0, 19.5, 0.0, 15.3, NULL, 46.9, NULL, 6.8, 'taco', 'carne bovina cupim cru carnes e derivados taco'),
('Carne bovina fígado cru', NULL, 100, 'g', 141.0, 20.7, 1.1, 5.4, NULL, 75.9, NULL, 2.8, 'taco', 'carne bovina figado cru carnes e derivados taco'),
('Carne bovina fígado grelhado', NULL, 100, 'g', 225.0, 29.9, 4.2, 9.0, NULL, 82.2, NULL, 4.7, 'taco', 'carne bovina figado grelhado carnes e derivados taco'),
('Carne bovina filé mingnon sem gordura cru', NULL, 100, 'g', 143.0, 21.6, 0.0, 5.6, NULL, 48.9, NULL, 2.9, 'taco', 'carne bovina file mingnon sem gordura cru carnes e derivados taco'),
('Carne bovina filé mingnon sem gordura grelhado', NULL, 100, 'g', 220.0, 32.8, 0.0, 8.8, NULL, 57.9, NULL, 4.5, 'taco', 'carne bovina file mingnon sem gordura grelhado carnes e derivados taco'),
('Carne bovina flanco sem gordura cozido', NULL, 100, 'g', 196.0, 29.4, 0.0, 7.8, NULL, 41.7, NULL, 3.9, 'taco', 'carne bovina flanco sem gordura cozido carnes e derivados taco'),
('Carne bovina flanco sem gordura cru', NULL, 100, 'g', 141.0, 20.0, 0.0, 6.2, NULL, 54.2, NULL, 3.1, 'taco', 'carne bovina flanco sem gordura cru carnes e derivados taco'),
('Carne bovina fraldinha com gordura cozida', NULL, 100, 'g', 338.0, 24.2, 0.0, 26.0, NULL, 38.8, NULL, 12.1, 'taco', 'carne bovina fraldinha com gordura cozida carnes e derivados taco'),
('Carne bovina fraldinha com gordura crua', NULL, 100, 'g', 221.0, 17.6, 0.0, 16.1, NULL, 51.2, NULL, 7.3, 'taco', 'carne bovina fraldinha com gordura crua carnes e derivados taco'),
('Carne bovina lagarto cozido', NULL, 100, 'g', 222.0, 32.9, 0.0, 9.1, NULL, 47.5, NULL, 3.9, 'taco', 'carne bovina lagarto cozido carnes e derivados taco'),
('Carne bovina lagarto cru', NULL, 100, 'g', 135.0, 20.5, 0.0, 5.2, NULL, 53.6, NULL, 2.3, 'taco', 'carne bovina lagarto cru carnes e derivados taco'),
('Carne bovina língua cozida', NULL, 100, 'g', 315.0, 21.4, 0.0, 24.8, NULL, 59.1, NULL, 11.2, 'taco', 'carne bovina lingua cozida carnes e derivados taco'),
('Carne bovina língua crua', NULL, 100, 'g', 215.0, 17.1, 0.0, 15.8, NULL, 73.0, NULL, 6.8, 'taco', 'carne bovina lingua crua carnes e derivados taco'),
('Carne bovina maminha crua', NULL, 100, 'g', 153.0, 20.9, 0.0, 7.0, NULL, 37.4, NULL, 3.1, 'taco', 'carne bovina maminha crua carnes e derivados taco'),
('Carne bovina maminha grelhada', NULL, 100, 'g', 153.0, 30.7, 0.0, 2.4, NULL, 58.1, NULL, 9.7, 'taco', 'carne bovina maminha grelhada carnes e derivados taco'),
('Carne bovina miolo de alcatra sem gordura cru', NULL, 100, 'g', 163.0, 21.6, 0.0, 7.8, NULL, 43.1, NULL, 3.4, 'taco', 'carne bovina miolo de alcatra sem gordura cru carnes e derivados taco'),
('Carne bovina miolo de alcatra sem gordura grelhado', NULL, 100, 'g', 241.0, 31.9, 0.0, 11.6, NULL, 51.6, NULL, 5.1, 'taco', 'carne bovina miolo de alcatra sem gordura grelhado carnes e derivados taco'),
('Carne bovina músculo sem gordura cozido', NULL, 100, 'g', 194.0, 31.2, 0.0, 6.7, NULL, 61.8, NULL, 2.9, 'taco', 'carne bovina musculo sem gordura cozido carnes e derivados taco'),
('Carne bovina músculo sem gordura cru', NULL, 100, 'g', 142.0, 21.6, 0.0, 5.5, NULL, 66.1, NULL, 2.2, 'taco', 'carne bovina musculo sem gordura cru carnes e derivados taco'),
('Carne bovina paleta com gordura crua', NULL, 100, 'g', 159.0, 21.4, 0.0, 7.5, NULL, 64.9, NULL, 3.5, 'taco', 'carne bovina paleta com gordura crua carnes e derivados taco'),
('Carne bovina paleta sem gordura cozida', NULL, 100, 'g', 194.0, 29.7, 0.0, 7.4, NULL, 57.6, NULL, 3.4, 'taco', 'carne bovina paleta sem gordura cozida carnes e derivados taco'),
('Carne bovina paleta sem gordura crua', NULL, 100, 'g', 141.0, 21.0, 0.0, 5.7, NULL, 65.9, NULL, 2.7, 'taco', 'carne bovina paleta sem gordura crua carnes e derivados taco'),
('Carne bovina patinho sem gordura cru', NULL, 100, 'g', 133.0, 21.7, 0.0, 4.5, NULL, 49.1, NULL, 2.0, 'taco', 'carne bovina patinho sem gordura cru carnes e derivados taco'),
('Carne bovina patinho sem gordura grelhado', NULL, 100, 'g', 219.0, 35.9, 0.0, 7.3, NULL, 60.3, NULL, 3.1, 'taco', 'carne bovina patinho sem gordura grelhado carnes e derivados taco'),
('Carne bovina peito sem gordura cozido', NULL, 100, 'g', 338.0, 22.2, 0.0, 27.0, NULL, 55.7, NULL, 11.7, 'taco', 'carne bovina peito sem gordura cozido carnes e derivados taco'),
('Carne bovina peito sem gordura cru', NULL, 100, 'g', 259.0, 17.6, 0.0, 20.4, NULL, 63.8, NULL, 8.2, 'taco', 'carne bovina peito sem gordura cru carnes e derivados taco'),
('Carne bovina picanha com gordura crua', NULL, 100, 'g', 213.0, 18.8, 0.0, 14.7, NULL, 37.6, NULL, 6.1, 'taco', 'carne bovina picanha com gordura crua carnes e derivados taco'),
('Carne bovina picanha com gordura grelhada', NULL, 100, 'g', 289.0, 26.4, 0.0, 19.5, NULL, 60.0, NULL, 7.9, 'taco', 'carne bovina picanha com gordura grelhada carnes e derivados taco'),
('Carne bovina picanha sem gordura crua', NULL, 100, 'g', 134.0, 21.2, 0.0, 4.7, NULL, 61.1, NULL, 2.0, 'taco', 'carne bovina picanha sem gordura crua carnes e derivados taco'),
('Carne bovina picanha sem gordura grelhada', NULL, 100, 'g', 238.0, 31.9, 0.0, 11.3, NULL, 60.7, NULL, 4.5, 'taco', 'carne bovina picanha sem gordura grelhada carnes e derivados taco'),
('Carne bovina seca cozida', NULL, 100, 'g', 313.0, 26.9, 0.0, 21.9, NULL, 1943.2, NULL, 10.5, 'taco', 'carne bovina seca cozida carnes e derivados taco'),
('Carne bovina seca crua', NULL, 100, 'g', 313.0, 19.7, 0.0, 25.4, NULL, 4439.6, NULL, 8.7, 'taco', 'carne bovina seca crua carnes e derivados taco'),
('Coxinha de frango frita', NULL, 100, 'g', 283.0, 9.6, 34.5, 11.8, 5.0, 532.1, NULL, 2.6, 'taco', 'coxinha de frango frita carnes e derivados taco'),
('Croquete de carne cru', NULL, 100, 'g', 246.0, 12.0, 13.9, 15.6, NULL, 710.6, NULL, NULL, 'taco', 'croquete de carne cru carnes e derivados taco'),
('Croquete de carne frito', NULL, 100, 'g', 347.0, 16.9, 18.1, 22.7, NULL, 916.4, NULL, 5.1, 'taco', 'croquete de carne frito carnes e derivados taco'),
('Empada de frango pré-cozida assada', NULL, 100, 'g', 358.0, 6.9, 47.5, 15.6, 2.2, 524.9, NULL, NULL, 'taco', 'empada de frango pre-cozida assada carnes e derivados taco'),
('Empada de frango pré-cozida', NULL, 100, 'g', 377.0, 7.3, 35.5, 22.9, 2.2, 770.7, NULL, 5.4, 'taco', 'empada de frango pre-cozida carnes e derivados taco'),
('Frango asa com pele crua', NULL, 100, 'g', 213.0, 18.1, 0.0, 15.1, NULL, 96.3, NULL, 4.4, 'taco', 'frango asa com pele crua carnes e derivados taco'),
('Frango caipira inteiro com pele cozido', NULL, 100, 'g', 243.0, 23.9, 0.0, 15.6, NULL, 56.1, NULL, 4.4, 'taco', 'frango caipira inteiro com pele cozido carnes e derivados taco'),
('Frango caipira inteiro sem pele cozido', NULL, 100, 'g', 196.0, 29.6, 0.0, 7.7, NULL, 53.2, NULL, 2.2, 'taco', 'frango caipira inteiro sem pele cozido carnes e derivados taco'),
('Frango coração cru', NULL, 100, 'g', 222.0, 12.6, 0.0, 18.6, NULL, 95.1, NULL, 4.9, 'taco', 'frango coracao cru carnes e derivados taco')
on conflict (lower(name), lower(coalesce(brand, '')), source) do nothing;

-- ════════════════════════════════════════════════════════════════════════
-- 6. TACO parte 3
-- origem: docs/nutrition/migrations/PROPOSAL_foods_taco_seed_parte3.sql
-- ════════════════════════════════════════════════════════════════════════
-- PROPOSAL_foods_taco_seed — parte 3 de 3 (mesmo conteudo do arquivo unico, dividido para colar no SQL Editor). Idempotente.
insert into public.foods (name, brand, serving_size, serving_unit, calories, protein, carbohydrates, fat, fiber, sodium, sugar, saturated_fat, source, search_terms) values
('Frango coração grelhado', NULL, 100, 'g', 207.0, 22.4, 0.6, 12.1, NULL, 128.2, NULL, 3.5, 'taco', 'frango coracao grelhado carnes e derivados taco'),
('Frango coxa com pele assada', NULL, 100, 'g', 215.0, 28.5, 0.1, 10.4, NULL, 94.8, NULL, 3.1, 'taco', 'frango coxa com pele assada carnes e derivados taco'),
('Frango coxa com pele crua', NULL, 100, 'g', 161.0, 17.1, 0.0, 9.8, NULL, 95.0, NULL, 3.0, 'taco', 'frango coxa com pele crua carnes e derivados taco'),
('Frango coxa sem pele cozida', NULL, 100, 'g', 167.0, 26.9, 0.0, 5.8, NULL, 64.3, NULL, 2.0, 'taco', 'frango coxa sem pele cozida carnes e derivados taco'),
('Frango coxa sem pele crua', NULL, 100, 'g', 120.0, 17.8, 0.0, 4.9, NULL, 98.4, NULL, 1.6, 'taco', 'frango coxa sem pele crua carnes e derivados taco'),
('Frango fígado cru', NULL, 100, 'g', 106.0, 17.6, -0.0, 3.5, NULL, 82.4, NULL, 1.3, 'taco', 'frango figado cru carnes e derivados taco'),
('Frango filé à milanesa', NULL, 100, 'g', 221.0, 28.5, 7.5, 7.8, 1.1, 122.3, NULL, 1.6, 'taco', 'frango file a milanesa carnes e derivados taco'),
('Frango inteiro com pele cru', NULL, 100, 'g', 226.0, 16.4, 0.0, 17.3, NULL, 62.9, NULL, 5.2, 'taco', 'frango inteiro com pele cru carnes e derivados taco'),
('Frango inteiro sem pele assado', NULL, 100, 'g', 187.0, 28.0, 0.0, 7.5, NULL, 70.3, NULL, 2.1, 'taco', 'frango inteiro sem pele assado carnes e derivados taco'),
('Frango inteiro sem pele cozido', NULL, 100, 'g', 170.0, 25.0, 0.0, 7.1, NULL, 50.9, NULL, 2.2, 'taco', 'frango inteiro sem pele cozido carnes e derivados taco'),
('Frango inteiro sem pele cru', NULL, 100, 'g', 129.0, 20.6, 0.0, 4.6, NULL, 73.0, NULL, 1.4, 'taco', 'frango inteiro sem pele cru carnes e derivados taco'),
('Frango peito com pele assado', NULL, 100, 'g', 212.0, 33.4, 0.0, 7.6, NULL, 55.7, NULL, 2.2, 'taco', 'frango peito com pele assado carnes e derivados taco'),
('Frango peito com pele cru', NULL, 100, 'g', 149.0, 20.8, 0.0, 6.7, NULL, 62.3, NULL, 2.2, 'taco', 'frango peito com pele cru carnes e derivados taco'),
('Frango peito sem pele cozido', NULL, 100, 'g', 163.0, 31.5, 0.0, 3.2, NULL, 36.2, NULL, 1.1, 'taco', 'frango peito sem pele cozido carnes e derivados taco'),
('Frango peito sem pele cru', NULL, 100, 'g', 119.0, 21.5, 0.0, 3.0, NULL, 56.1, NULL, 1.1, 'taco', 'frango peito sem pele cru carnes e derivados taco'),
('Frango peito sem pele grelhado', NULL, 100, 'g', 159.0, 32.0, 0.0, 2.5, NULL, 50.2, NULL, 0.9, 'taco', 'frango peito sem pele grelhado carnes e derivados taco'),
('Frango sobrecoxa com pele assada', NULL, 100, 'g', 260.0, 28.7, 0.0, 15.2, NULL, 95.9, NULL, 4.2, 'taco', 'frango sobrecoxa com pele assada carnes e derivados taco'),
('Frango sobrecoxa com pele crua', NULL, 100, 'g', 255.0, 15.5, 0.0, 20.9, NULL, 68.3, NULL, 6.5, 'taco', 'frango sobrecoxa com pele crua carnes e derivados taco'),
('Frango sobrecoxa sem pele assada', NULL, 100, 'g', 233.0, 29.2, 0.0, 12.0, NULL, 106.1, NULL, 3.3, 'taco', 'frango sobrecoxa sem pele assada carnes e derivados taco'),
('Frango sobrecoxa sem pele crua', NULL, 100, 'g', 162.0, 17.6, 0.0, 9.6, NULL, 79.7, NULL, 3.0, 'taco', 'frango sobrecoxa sem pele crua carnes e derivados taco'),
('Hambúrguer bovino cru', NULL, 100, 'g', 215.0, 13.2, 4.2, 16.2, NULL, 869.5, NULL, 5.7, 'taco', 'hamburguer bovino cru carnes e derivados taco'),
('Hambúrguer bovino frito', NULL, 100, 'g', 258.0, 20.0, 6.3, 17.0, NULL, 1251.8, NULL, 5.9, 'taco', 'hamburguer bovino frito carnes e derivados taco'),
('Hambúrguer bovino grelhado', NULL, 100, 'g', 210.0, 13.2, 11.3, 12.4, NULL, 1090.3, NULL, 5.1, 'taco', 'hamburguer bovino grelhado carnes e derivados taco'),
('Lingüiça frango crua', NULL, 100, 'g', 218.0, 14.2, 0.0, 17.4, NULL, 1125.8, NULL, 5.2, 'taco', 'linguica frango crua carnes e derivados taco'),
('Lingüiça frango frita', NULL, 100, 'g', 245.0, 18.3, 0.0, 18.5, NULL, 1373.9, NULL, 5.0, 'taco', 'linguica frango frita carnes e derivados taco'),
('Lingüiça frango grelhada', NULL, 100, 'g', 244.0, 18.2, 0.0, 18.4, NULL, 1351.5, NULL, 4.7, 'taco', 'linguica frango grelhada carnes e derivados taco'),
('Lingüiça porco crua', NULL, 100, 'g', 227.0, 16.1, 0.0, 17.6, NULL, 1175.7, NULL, 4.0, 'taco', 'linguica porco crua carnes e derivados taco'),
('Lingüiça porco frita', NULL, 100, 'g', 280.0, 20.5, 0.0, 21.3, NULL, 1431.6, NULL, 6.5, 'taco', 'linguica porco frita carnes e derivados taco'),
('Lingüiça porco grelhada', NULL, 100, 'g', 296.0, 23.2, 0.0, 21.9, NULL, 1455.9, NULL, 7.0, 'taco', 'linguica porco grelhada carnes e derivados taco'),
('Mortadela', NULL, 100, 'g', 269.0, 12.0, 5.8, 21.6, NULL, 1212.2, NULL, 6.1, 'taco', 'mortadela carnes e derivados taco'),
('Peru congelado assado', NULL, 100, 'g', 163.0, 26.2, 0.0, 5.7, NULL, 627.9, NULL, 1.6, 'taco', 'peru congelado assado carnes e derivados taco'),
('Peru congelado cru', NULL, 100, 'g', 94.0, 18.1, 0.0, 1.8, NULL, 710.7, NULL, 0.4, 'taco', 'peru congelado cru carnes e derivados taco'),
('Porco bisteca crua', NULL, 100, 'g', 164.0, 21.5, 0.0, 8.0, NULL, 54.3, NULL, 3.5, 'taco', 'porco bisteca crua carnes e derivados taco'),
('Porco bisteca frita', NULL, 100, 'g', 311.0, 33.7, 0.0, 18.5, NULL, 63.0, NULL, 6.0, 'taco', 'porco bisteca frita carnes e derivados taco'),
('Porco bisteca grelhada', NULL, 100, 'g', 280.0, 28.9, 0.0, 17.4, NULL, 51.4, NULL, 7.5, 'taco', 'porco bisteca grelhada carnes e derivados taco'),
('Porco costela assada', NULL, 100, 'g', 402.0, 30.2, 0.0, 30.3, NULL, 62.7, NULL, 11.8, 'taco', 'porco costela assada carnes e derivados taco'),
('Porco costela crua', NULL, 100, 'g', 256.0, 18.0, 0.0, 19.8, NULL, 88.0, NULL, 7.4, 'taco', 'porco costela crua carnes e derivados taco'),
('Porco lombo assado', NULL, 100, 'g', 210.0, 35.7, 0.0, 6.4, NULL, 38.9, NULL, 2.6, 'taco', 'porco lombo assado carnes e derivados taco'),
('Porco lombo cru', NULL, 100, 'g', 176.0, 22.6, 0.0, 8.8, NULL, 53.1, NULL, 3.3, 'taco', 'porco lombo cru carnes e derivados taco'),
('Porco orelha salgada crua', NULL, 100, 'g', 258.0, 18.5, 0.0, 19.9, NULL, 615.6, NULL, 7.3, 'taco', 'porco orelha salgada crua carnes e derivados taco'),
('Porco pernil assado', NULL, 100, 'g', 262.0, 32.1, 0.0, 13.9, NULL, 62.4, NULL, 4.8, 'taco', 'porco pernil assado carnes e derivados taco'),
('Porco pernil cru', NULL, 100, 'g', 186.0, 20.1, 0.0, 11.1, NULL, 101.9, NULL, 4.2, 'taco', 'porco pernil cru carnes e derivados taco'),
('Porco rabo salgado cru', NULL, 100, 'g', 377.0, 15.6, 0.0, 34.5, NULL, 1157.7, NULL, 11.6, 'taco', 'porco rabo salgado cru carnes e derivados taco'),
('Presunto com capa de gordura', NULL, 100, 'g', 128.0, 14.4, 1.4, 6.8, NULL, 1020.8, NULL, 1.9, 'taco', 'presunto com capa de gordura carnes e derivados taco'),
('Presunto sem capa de gordura', NULL, 100, 'g', 94.0, 14.3, 2.1, 2.7, NULL, 1039.2, NULL, 0.9, 'taco', 'presunto sem capa de gordura carnes e derivados taco'),
('Quibe assado', NULL, 100, 'g', 136.0, 14.6, 12.9, 2.7, 1.9, 39.9, NULL, 1.2, 'taco', 'quibe assado carnes e derivados taco'),
('Quibe cru', NULL, 100, 'g', 109.0, 12.4, 10.8, 1.7, 1.6, 38.8, NULL, 0.7, 'taco', 'quibe cru carnes e derivados taco'),
('Quibe frito', NULL, 100, 'g', 254.0, 14.9, 12.3, 15.8, NULL, 835.8, NULL, 4.6, 'taco', 'quibe frito carnes e derivados taco'),
('Salame', NULL, 100, 'g', 398.0, 25.8, 2.9, 30.6, NULL, 1574.2, NULL, 9.6, 'taco', 'salame carnes e derivados taco'),
('Toucinho cru', NULL, 100, 'g', 593.0, 11.5, 0.0, 60.3, NULL, 49.6, NULL, 17.7, 'taco', 'toucinho cru carnes e derivados taco'),
('Toucinho frito', NULL, 100, 'g', 697.0, 27.3, 0.0, 64.3, NULL, 124.9, NULL, 20.0, 'taco', 'toucinho frito carnes e derivados taco'),
('Bebida láctea pêssego', NULL, 100, 'g', 55.0, 2.1, 7.6, 1.9, 0.3, 46.3, NULL, 1.1, 'taco', 'bebida lactea pessego leite e derivados taco'),
('Creme de Leite', NULL, 100, 'g', 221.0, 1.5, 4.5, 22.5, NULL, 51.7, NULL, 11.8, 'taco', 'creme de leite e derivados taco'),
('Iogurte natural', NULL, 100, 'g', 51.0, 4.1, 1.9, 3.0, NULL, 51.6, NULL, 1.8, 'taco', 'iogurte natural leite e derivados taco'),
('Iogurte natural desnatado', NULL, 100, 'g', 41.0, 3.8, 5.8, 0.3, NULL, 59.6, NULL, 0.2, 'taco', 'iogurte natural desnatado leite e derivados taco'),
('Iogurte sabor morango', NULL, 100, 'g', 70.0, 2.7, 9.7, 2.3, 0.2, 37.7, NULL, 1.4, 'taco', 'iogurte sabor morango leite e derivados taco'),
('Iogurte sabor pêssego', NULL, 100, 'g', 68.0, 2.5, 9.4, 2.3, 0.7, 37.0, NULL, 1.4, 'taco', 'iogurte sabor pessego leite e derivados taco'),
('Leite condensado', NULL, 100, 'g', 313.0, 7.7, 57.0, 6.7, NULL, 93.8, NULL, 4.2, 'taco', 'leite condensado e derivados taco'),
('Leite de cabra', NULL, 100, 'g', 66.0, 3.1, 5.2, 3.8, NULL, 73.9, NULL, 2.4, 'taco', 'leite de cabra e derivados taco'),
('Leite de vaca achocolatado', NULL, 100, 'g', 83.0, 2.1, 14.2, 2.2, 0.6, 71.7, NULL, 1.1, 'taco', 'leite de vaca achocolatado e derivados taco'),
('Leite de vaca desnatado pó', NULL, 100, 'g', 362.0, 34.7, 53.0, 0.9, NULL, 431.7, NULL, 0.6, 'taco', 'leite de vaca desnatado po e derivados taco'),
('Leite de vaca integral pó', NULL, 100, 'g', 497.0, 25.4, 39.2, 26.9, NULL, 323.2, NULL, 16.3, 'taco', 'leite de vaca integral po e derivados taco'),
('Leite fermentado', NULL, 100, 'g', 70.0, 1.9, 15.7, 0.1, NULL, 33.4, NULL, NULL, 'taco', 'leite fermentado e derivados taco'),
('Queijo minas frescal', NULL, 100, 'g', 264.0, 17.4, 3.2, 20.2, NULL, 31.2, NULL, 11.4, 'taco', 'queijo minas frescal leite e derivados taco'),
('Queijo minas meia cura', NULL, 100, 'g', 321.0, 21.2, 3.6, 24.6, NULL, 501.2, NULL, 13.2, 'taco', 'queijo minas meia cura leite e derivados taco'),
('Queijo mozarela', NULL, 100, 'g', 330.0, 22.6, 3.0, 25.2, NULL, 581.4, NULL, 14.2, 'taco', 'queijo mozarela leite e derivados taco'),
('Queijo parmesão', NULL, 100, 'g', 453.0, 35.6, 1.7, 33.5, NULL, 1844.1, NULL, 19.7, 'taco', 'queijo parmesao leite e derivados taco'),
('Queijo pasteurizado', NULL, 100, 'g', 303.0, 9.4, 5.7, 27.4, NULL, 780.4, NULL, 15.9, 'taco', 'queijo pasteurizado leite e derivados taco'),
('Queijo petit suisse morango', NULL, 100, 'g', 121.0, 5.8, 18.5, 2.8, NULL, 412.5, NULL, 1.6, 'taco', 'queijo petit suisse morango leite e derivados taco'),
('Queijo prato', NULL, 100, 'g', 360.0, 22.7, 1.9, 29.1, NULL, 579.8, NULL, 16.3, 'taco', 'queijo prato leite e derivados taco'),
('Maria mole', NULL, 100, 'g', 257.0, 9.6, 2.4, 23.4, NULL, 557.9, NULL, 13.7, 'taco', 'maria mole leite e derivados taco'),
('Queijo ricota', NULL, 100, 'g', 140.0, 12.6, 3.8, 8.1, NULL, 282.6, NULL, 4.5, 'taco', 'queijo ricota leite e derivados taco'),
('Bebida isotônica sabores variados', NULL, 100, 'ml', 26.0, 0.0, 6.4, 0.0, NULL, 44.1, NULL, NULL, 'taco', 'bebida isotonica sabores variados bebidas (alcoolicas e nao alcoolicas) taco'),
('Café infusão 10%', NULL, 100, 'ml', 9.0, 0.7, 1.5, 0.1, NULL, 1.0, NULL, NULL, 'taco', 'cafe infusao 10% bebidas (alcoolicas e nao alcoolicas) taco'),
('Cana aguardente 1', NULL, 100, 'ml', 216.0, NULL, NULL, NULL, NULL, 3.1, NULL, NULL, 'taco', 'cana aguardente 1 bebidas (alcoolicas e nao alcoolicas) taco'),
('Cana caldo de', NULL, 100, 'ml', 65.0, 0.0, 18.2, 0.0, 0.1, 0.0, NULL, NULL, 'taco', 'cana caldo de bebidas (alcoolicas e nao alcoolicas) taco'),
('Cerveja pilsen 2', NULL, 100, 'ml', 41.0, 0.6, 3.3, 0.0, NULL, 4.2, NULL, NULL, 'taco', 'cerveja pilsen 2 bebidas (alcoolicas e nao alcoolicas) taco'),
('Chá erva-doce infusão 5%', NULL, 100, 'ml', 1.0, 0.0, 0.4, 0.0, NULL, 0.6, NULL, NULL, 'taco', 'cha erva-doce infusao 5% bebidas (alcoolicas e nao alcoolicas) taco'),
('Chá mate infusão 5%', NULL, 100, 'ml', 3.0, 0.0, 0.6, 0.1, NULL, 0.0, NULL, NULL, 'taco', 'cha mate infusao 5% bebidas (alcoolicas e nao alcoolicas) taco'),
('Chá preto infusão 5%', NULL, 100, 'ml', 2.0, 0.0, 0.6, 0.0, NULL, 0.0, NULL, NULL, 'taco', 'cha preto infusao 5% bebidas (alcoolicas e nao alcoolicas) taco'),
('Coco água de', NULL, 100, 'ml', 22.0, 0.0, 5.3, 0.0, 0.1, 1.8, NULL, NULL, 'taco', 'coco agua de bebidas (alcoolicas e nao alcoolicas) taco'),
('Refrigerante tipo água tônica', NULL, 100, 'ml', 31.0, 0.0, 8.0, 0.0, NULL, 8.3, NULL, NULL, 'taco', 'refrigerante tipo agua tonica bebidas (alcoolicas e nao alcoolicas) taco'),
('Refrigerante tipo cola', NULL, 100, 'ml', 34.0, 0.0, 8.7, 0.0, NULL, 7.1, NULL, NULL, 'taco', 'refrigerante tipo cola bebidas (alcoolicas e nao alcoolicas) taco'),
('Refrigerante tipo guaraná', NULL, 100, 'ml', 39.0, 0.0, 10.0, 0.0, NULL, 9.0, NULL, NULL, 'taco', 'refrigerante tipo guarana bebidas (alcoolicas e nao alcoolicas) taco'),
('Refrigerante tipo laranja', NULL, 100, 'ml', 46.0, 0.0, 11.8, 0.0, NULL, 9.3, NULL, NULL, 'taco', 'refrigerante tipo laranja bebidas (alcoolicas e nao alcoolicas) taco'),
('Refrigerante tipo limão', NULL, 100, 'ml', 40.0, 0.0, 10.3, 0.0, NULL, 8.8, NULL, NULL, 'taco', 'refrigerante tipo limao bebidas (alcoolicas e nao alcoolicas) taco'),
('Omelete de queijo', NULL, 100, 'g', 268.0, 15.6, 0.4, 22.0, NULL, 216.1, NULL, 6.4, 'taco', 'omelete de queijo ovos e derivados taco'),
('Ovo de codorna inteiro cru', NULL, 100, 'g', 177.0, 13.7, 0.8, 12.7, NULL, 129.0, NULL, 8.9, 'taco', 'ovo de codorna inteiro cru ovos e derivados taco'),
('Ovo de galinha clara cozida/10minutos', NULL, 100, 'g', 59.0, 13.4, 0.0, 0.1, NULL, 180.5, NULL, NULL, 'taco', 'ovo de galinha clara cozida/10minutos ovos e derivados taco'),
('Ovo de galinha gema cozida/10minutos', NULL, 100, 'g', 353.0, 15.9, 1.6, 30.8, NULL, 44.9, NULL, 9.2, 'taco', 'ovo de galinha gema cozida/10minutos ovos e derivados taco'),
('Ovo de galinha inteiro cozido/10minutos', NULL, 100, 'g', 146.0, 13.3, 0.6, 9.5, NULL, 145.9, NULL, 2.9, 'taco', 'ovo de galinha inteiro cozido/10minutos ovos e derivados taco'),
('Ovo de galinha inteiro cru', NULL, 100, 'g', 143.0, 13.0, 1.6, 8.9, NULL, 167.9, NULL, 2.6, 'taco', 'ovo de galinha inteiro cru ovos e derivados taco'),
('Ovo de galinha inteiro frito', NULL, 100, 'g', 240.0, 15.6, 1.2, 18.6, NULL, 166.1, NULL, 4.1, 'taco', 'ovo de galinha inteiro frito ovos e derivados taco'),
('Achocolatado pó', NULL, 100, 'g', 401.0, 4.2, 91.2, 2.2, 3.9, 64.8, NULL, 1.1, 'taco', 'achocolatado po produtos acucarados taco'),
('Açúcar cristal', NULL, 100, 'g', 387.0, 0.3, 99.6, 0.0, NULL, 0.0, NULL, NULL, 'taco', 'acucar cristal produtos acucarados taco'),
('Açúcar mascavo', NULL, 100, 'g', 369.0, 0.8, 94.5, 0.1, NULL, 25.2, NULL, NULL, 'taco', 'acucar mascavo produtos acucarados taco'),
('Açúcar refinado', NULL, 100, 'g', 387.0, 0.3, 99.5, 0.0, NULL, 12.2, NULL, NULL, 'taco', 'acucar refinado produtos acucarados taco'),
('Chocolate ao leite', NULL, 100, 'g', 540.0, 7.2, 59.6, 30.3, 2.2, 77.1, NULL, 17.5, 'taco', 'chocolate ao leite produtos acucarados taco'),
('Chocolate ao leite com castanha do Pará', NULL, 100, 'g', 559.0, 7.4, 55.4, 34.2, 2.5, 64.0, NULL, 14.1, 'taco', 'chocolate ao leite com castanha do para produtos acucarados taco'),
('Chocolate ao leite dietético', NULL, 100, 'g', 557.0, 6.9, 56.3, 33.8, 2.8, 84.7, NULL, 19.2, 'taco', 'chocolate ao leite dietetico produtos acucarados taco'),
('Chocolate meio amargo', NULL, 100, 'g', 475.0, 4.9, 62.4, 29.9, 4.9, 8.9, NULL, 13.1, 'taco', 'chocolate meio amargo produtos acucarados taco'),
('Cocada branca', NULL, 100, 'g', 449.0, 1.1, 81.4, 13.6, 3.6, 29.0, NULL, 8.4, 'taco', 'cocada branca produtos acucarados taco'),
('Doce de abóbora cremoso', NULL, 100, 'g', 199.0, 0.9, 54.6, 0.2, 2.3, 0.0, NULL, 0.0, 'taco', 'doce de abobora cremoso produtos acucarados taco'),
('Doce de leite cremoso', NULL, 100, 'g', 306.0, 5.5, 59.5, 6.0, NULL, 120.1, NULL, 1.3, 'taco', 'doce de leite cremoso produtos acucarados taco'),
('Geléia mocotó natural', NULL, 100, 'g', 106.0, 2.1, 24.2, 0.1, NULL, 42.7, NULL, 0.0, 'taco', 'geleia mocoto natural produtos acucarados taco'),
('Glicose de milho', NULL, 100, 'g', 292.0, 0.0, 79.4, 0.0, NULL, 58.9, NULL, NULL, 'taco', 'glicose de milho produtos acucarados taco'),
('Maria mole coco queimado', NULL, 100, 'g', 307.0, 3.9, 75.1, 0.1, 0.6, 14.3, NULL, NULL, 'taco', 'maria mole coco queimado produtos acucarados taco'),
('Marmelada', NULL, 100, 'g', 257.0, 0.4, 70.8, 0.1, 4.1, 10.9, NULL, NULL, 'taco', 'marmelada produtos acucarados taco'),
('Mel de abelha', NULL, 100, 'g', 309.0, 0.0, 84.0, 0.0, NULL, 6.0, NULL, NULL, 'taco', 'mel de abelha produtos acucarados taco'),
('Melado', NULL, 100, 'g', 297.0, 0.0, 76.6, 0.0, NULL, 4.0, NULL, NULL, 'taco', 'melado produtos acucarados taco'),
('Quindim', NULL, 100, 'g', 411.0, 4.7, 46.3, 24.4, 3.2, 27.4, NULL, 11.3, 'taco', 'quindim produtos acucarados taco'),
('Rapadura', NULL, 100, 'g', 352.0, 1.0, 90.8, 0.1, NULL, 21.7, NULL, NULL, 'taco', 'rapadura produtos acucarados taco'),
('Café pó torrado', NULL, 100, 'g', 419.0, 14.7, 65.8, 11.9, 51.2, 1.1, NULL, 5.3, 'taco', 'cafe po torrado miscelaneas taco'),
('Capuccino pó', NULL, 100, 'g', 417.0, 11.3, 73.6, 8.6, 2.4, 382.3, NULL, 4.0, 'taco', 'capuccino po miscelaneas taco'),
('Fermento em pó químico', NULL, 100, 'g', 90.0, 0.5, 43.9, 0.1, NULL, 10052.4, NULL, NULL, 'taco', 'fermento em po quimico miscelaneas taco'),
('Fermento biológico levedura tablete', NULL, 100, 'g', 90.0, 17.0, 7.7, 1.5, 4.2, 39.6, NULL, NULL, 'taco', 'fermento biologico levedura tablete miscelaneas taco'),
('Gelatina sabores variados pó', NULL, 100, 'g', 380.0, 8.9, 89.2, 0.0, NULL, 234.9, NULL, NULL, 'taco', 'gelatina sabores variados po miscelaneas taco'),
('Shoyu', NULL, 100, 'g', 61.0, 3.3, 11.6, 0.3, NULL, 5024.2, NULL, 0.0, 'taco', 'shoyu miscelaneas taco'),
('Tempero a base de sal', NULL, 100, 'g', 21.0, 2.7, 2.1, 0.3, 0.6, 32560.0, NULL, NULL, 'taco', 'tempero a base de sal miscelaneas taco'),
('Azeitona preta conserva', NULL, 100, 'g', 194.0, 1.2, 5.5, 20.3, 4.6, 1566.7, NULL, 3.5, 'taco', 'azeitona preta conserva outros alimentos industrializados taco'),
('Azeitona verde conserva', NULL, 100, 'g', 137.0, 0.9, 4.1, 14.2, 3.8, 1347.2, NULL, 2.3, 'taco', 'azeitona verde conserva outros alimentos industrializados taco'),
('Chantilly spray com gordura vegetal', NULL, 100, 'g', 315.0, 0.5, 16.9, 27.3, NULL, 109.7, NULL, 25.9, 'taco', 'chantilly spray com gordura vegetal outros alimentos industrializados taco'),
('Leite de coco', NULL, 100, 'g', 166.0, 1.0, 2.2, 18.4, 0.7, 44.3, NULL, 15.6, 'taco', 'leite de coco outros alimentos industrializados taco'),
('Maionese tradicional com ovos', NULL, 100, 'g', 302.0, 0.6, 7.9, 30.5, NULL, 786.8, NULL, 4.1, 'taco', 'maionese tradicional com ovos outros alimentos industrializados taco'),
('Acarajé', NULL, 100, 'g', 289.0, 8.3, 19.1, 19.9, 9.4, 304.9, NULL, 9.1, 'taco', 'acaraje alimentos preparados taco'),
('Arroz carreteiro', NULL, 100, 'g', 154.0, 10.8, 11.6, 7.1, 1.5, 1621.7, NULL, 3.2, 'taco', 'arroz carreteiro alimentos preparados taco'),
('Baião de dois arroz e feijão-de-corda', NULL, 100, 'g', 136.0, 6.2, 20.4, 3.2, 5.1, 93.3, NULL, 0.6, 'taco', 'baiao de dois arroz e feijao-de-corda alimentos preparados taco'),
('Barreado', NULL, 100, 'g', 165.0, 18.3, 0.2, 9.5, 0.1, 47.6, NULL, 3.3, 'taco', 'barreado alimentos preparados taco'),
('Bife à cavalo com contra filé', NULL, 100, 'g', 291.0, 23.7, 0.0, 21.1, NULL, 82.9, NULL, 7.9, 'taco', 'bife a cavalo com contra file alimentos preparados taco'),
('Bolinho de arroz', NULL, 100, 'g', 274.0, 8.0, 41.7, 8.3, 2.7, 58.9, NULL, 1.8, 'taco', 'bolinho de arroz alimentos preparados taco'),
('Camarão à baiana', NULL, 100, 'g', 101.0, 7.9, 3.2, 6.0, 0.4, 84.8, NULL, 1.6, 'taco', 'camarao a baiana alimentos preparados taco'),
('Charuto de repolho', NULL, 100, 'g', 78.0, 6.8, 10.1, 1.1, 1.5, 12.1, NULL, 0.5, 'taco', 'charuto de repolho alimentos preparados taco'),
('Cuscuz de milho cozido com sal', NULL, 100, 'g', 113.0, 2.2, 25.3, 0.7, 2.1, 247.7, NULL, 0.2, 'taco', 'cuscuz de milho cozido com sal alimentos preparados taco'),
('Cuscuz paulista', NULL, 100, 'g', 142.0, 2.6, 22.5, 4.6, 2.4, 235.7, NULL, 1.8, 'taco', 'cuscuz paulista alimentos preparados taco'),
('Cuxá molho', NULL, 100, 'g', 80.0, 5.6, 5.7, 3.6, 3.0, 1344.3, NULL, 0.6, 'taco', 'cuxa molho alimentos preparados taco'),
('Dobradinha', NULL, 100, 'g', 125.0, 19.8, 0.0, 4.4, NULL, 28.8, NULL, 2.5, 'taco', 'dobradinha alimentos preparados taco'),
('Estrogonofe de carne', NULL, 100, 'g', 173.0, 15.0, 3.0, 10.8, NULL, 122.8, NULL, 5.3, 'taco', 'estrogonofe de carne alimentos preparados taco'),
('Estrogonofe de frango', NULL, 100, 'g', 157.0, 17.6, 2.6, 8.0, NULL, 99.5, NULL, 3.7, 'taco', 'estrogonofe de frango alimentos preparados taco'),
('Feijão tropeiro mineiro', NULL, 100, 'g', 152.0, 10.2, 19.6, 6.8, 3.6, 365.1, NULL, 2.2, 'taco', 'feijao tropeiro mineiro alimentos preparados taco'),
('Feijoada', NULL, 100, 'g', 117.0, 8.7, 11.6, 6.5, 5.1, 278.2, NULL, 1.9, 'taco', 'feijoada alimentos preparados taco'),
('Frango com açafrão', NULL, 100, 'g', 113.0, 9.7, 4.1, 6.2, 0.2, 28.8, NULL, 1.6, 'taco', 'frango com acafrao alimentos preparados taco'),
('Macarrão molho bolognesa', NULL, 100, 'g', 120.0, 4.9, 22.5, 0.9, 0.8, 8.9, NULL, 0.3, 'taco', 'macarrao molho bolognesa alimentos preparados taco'),
('Maniçoba', NULL, 100, 'g', 134.0, 10.0, 3.4, 8.7, 2.2, 406.7, NULL, 2.9, 'taco', 'manicoba alimentos preparados taco'),
('Quibebe', NULL, 100, 'g', 86.0, 8.6, 6.6, 2.7, 1.7, 246.6, NULL, 1.0, 'taco', 'quibebe alimentos preparados taco'),
('Salada de legumes com maionese', NULL, 100, 'g', 96.0, 1.1, 8.9, 7.0, 2.2, 228.4, NULL, 1.1, 'taco', 'salada de legumes com maionese alimentos preparados taco'),
('Salada de legumes cozida no vapor', NULL, 100, 'g', 35.0, 2.0, 7.1, 0.3, 2.5, 2.5, NULL, 0.1, 'taco', 'salada de legumes cozida no vapor alimentos preparados taco'),
('Salpicão de frango', NULL, 100, 'g', 148.0, 13.9, 4.6, 7.8, 0.4, 248.3, NULL, 1.3, 'taco', 'salpicao de frango alimentos preparados taco'),
('Sarapatel', NULL, 100, 'g', 123.0, 18.5, 1.1, 4.4, NULL, 215.6, NULL, 1.4, 'taco', 'sarapatel alimentos preparados taco'),
('Tabule', NULL, 100, 'g', 57.0, 2.0, 10.6, 1.2, 2.1, 1.2, NULL, 0.2, 'taco', 'tabule alimentos preparados taco'),
('Tacacá', NULL, 100, 'g', 47.0, 7.0, 3.4, 0.4, 0.2, 1349.1, NULL, 0.2, 'taco', 'tacaca alimentos preparados taco'),
('Tapioca com manteiga', NULL, 100, 'g', 348.0, 0.1, 63.6, 10.9, 0.0, 157.5, NULL, 6.0, 'taco', 'tapioca com manteiga alimentos preparados taco'),
('Tucupi com pimenta-de-cheiro', NULL, 100, 'g', 27.0, 2.1, 4.7, 0.3, 0.2, 5.1, NULL, 0.1, 'taco', 'tucupi com pimenta-de-cheiro alimentos preparados taco'),
('Vaca atolada', NULL, 100, 'g', 145.0, 5.1, 10.1, 9.3, 2.3, 25.6, NULL, 4.1, 'taco', 'vaca atolada alimentos preparados taco'),
('Vatapá', NULL, 100, 'g', 255.0, 6.0, 9.7, 23.2, 1.7, 879.9, NULL, 7.5, 'taco', 'vatapa alimentos preparados taco'),
('Virado à paulista', NULL, 100, 'g', 307.0, 10.2, 14.1, 25.6, 2.2, 345.5, NULL, 8.3, 'taco', 'virado a paulista alimentos preparados taco'),
('Yakisoba', NULL, 100, 'g', 113.0, 7.5, 18.3, 2.6, 1.1, 793.8, NULL, 0.6, 'taco', 'yakisoba alimentos preparados taco'),
('Amendoim grão cru', NULL, 100, 'g', 544.0, 27.2, 20.3, 43.9, 8.0, 0.0, NULL, 8.7, 'taco', 'amendoim grao cru leguminosas e derivados taco'),
('Amendoim torrado salgado', NULL, 100, 'g', 606.0, 22.5, 18.7, 54.0, 7.8, 375.7, NULL, 9.7, 'taco', 'amendoim torrado salgado leguminosas e derivados taco'),
('Ervilha em vagem', NULL, 100, 'g', 88.0, 7.5, 14.2, 0.5, 9.7, 0.0, NULL, 0.0, 'taco', 'ervilha em vagem leguminosas e derivados taco'),
('Ervilha enlatada drenada', NULL, 100, 'g', 74.0, 4.6, 13.4, 0.4, 5.1, 372.1, NULL, 0.1, 'taco', 'ervilha enlatada drenada leguminosas e derivados taco'),
('Feijão carioca cozido', NULL, 100, 'g', 76.0, 4.8, 13.6, 0.5, 8.5, 1.8, NULL, 0.1, 'taco', 'feijao carioca cozido leguminosas e derivados taco'),
('Feijão carioca cru', NULL, 100, 'g', 329.0, 20.0, 61.2, 1.3, 18.4, 0.0, NULL, 0.2, 'taco', 'feijao carioca cru leguminosas e derivados taco'),
('Feijão fradinho cozido', NULL, 100, 'g', 78.0, 5.1, 13.5, 0.6, 7.5, 1.0, NULL, 0.2, 'taco', 'feijao fradinho cozido leguminosas e derivados taco'),
('Feijão fradinho cru', NULL, 100, 'g', 339.0, 20.2, 61.2, 2.4, 23.6, 10.3, NULL, 0.7, 'taco', 'feijao fradinho cru leguminosas e derivados taco'),
('Feijão jalo cozido', NULL, 100, 'g', 93.0, 6.1, 16.5, 0.5, 13.9, 0.5, NULL, 0.1, 'taco', 'feijao jalo cozido leguminosas e derivados taco'),
('Feijão jalo cru', NULL, 100, 'g', 328.0, 20.1, 61.5, 0.9, 30.3, 24.6, NULL, 0.3, 'taco', 'feijao jalo cru leguminosas e derivados taco'),
('Feijão preto cozido', NULL, 100, 'g', 77.0, 4.5, 14.0, 0.5, 8.4, 1.9, NULL, 0.1, 'taco', 'feijao preto cozido leguminosas e derivados taco'),
('Feijão preto cru', NULL, 100, 'g', 324.0, 21.3, 58.8, 1.2, 21.8, 0.0, NULL, 0.2, 'taco', 'feijao preto cru leguminosas e derivados taco'),
('Feijão rajado cozido', NULL, 100, 'g', 85.0, 5.5, 15.3, 0.4, 9.3, 0.7, NULL, 0.1, 'taco', 'feijao rajado cozido leguminosas e derivados taco'),
('Feijão rajado cru', NULL, 100, 'g', 326.0, 17.3, 62.9, 1.2, 24.0, 13.7, NULL, 0.4, 'taco', 'feijao rajado cru leguminosas e derivados taco'),
('Feijão rosinha cozido', NULL, 100, 'g', 68.0, 4.5, 11.8, 0.5, 4.8, 2.1, NULL, 0.2, 'taco', 'feijao rosinha cozido leguminosas e derivados taco'),
('Feijão rosinha cru', NULL, 100, 'g', 337.0, 20.9, 62.2, 1.3, 20.6, 24.1, NULL, 0.6, 'taco', 'feijao rosinha cru leguminosas e derivados taco'),
('Feijão roxo cozido', NULL, 100, 'g', 77.0, 5.7, 12.9, 0.5, 11.5, 1.5, NULL, 0.1, 'taco', 'feijao roxo cozido leguminosas e derivados taco'),
('Feijão roxo cru', NULL, 100, 'g', 331.0, 22.2, 60.0, 1.2, 33.8, 9.8, NULL, 0.3, 'taco', 'feijao roxo cru leguminosas e derivados taco'),
('Grão-de-bico cru', NULL, 100, 'g', 355.0, 21.2, 57.9, 5.4, 12.4, 5.2, NULL, 0.9, 'taco', 'grao-de-bico cru leguminosas e derivados taco'),
('Guandu cru', NULL, 100, 'g', 344.0, 19.0, 64.0, 2.1, 21.3, 1.6, NULL, 0.6, 'taco', 'guandu cru leguminosas e derivados taco'),
('Lentilha cozida', NULL, 100, 'g', 93.0, 6.3, 16.3, 0.5, 7.9, 1.2, NULL, 0.1, 'taco', 'lentilha cozida leguminosas e derivados taco'),
('Lentilha crua', NULL, 100, 'g', 339.0, 23.2, 62.0, 0.8, 16.9, 0.0, NULL, 0.1, 'taco', 'lentilha crua leguminosas e derivados taco'),
('Paçoca amendoim', NULL, 100, 'g', 487.0, 16.0, 52.4, 26.1, 7.3, 166.8, NULL, 4.1, 'taco', 'pacoca amendoim leguminosas e derivados taco'),
('Pé-de-moleque amendoim', NULL, 100, 'g', 503.0, 13.2, 54.7, 28.0, 3.4, 16.3, NULL, 5.1, 'taco', 'pe-de-moleque amendoim leguminosas e derivados taco'),
('Soja farinha', NULL, 100, 'g', 404.0, 36.0, 38.4, 14.6, 20.2, 5.8, NULL, NULL, 'taco', 'soja farinha leguminosas e derivados taco'),
('Soja extrato solúvel natural fluido', NULL, 100, 'g', 39.0, 2.4, 4.3, 1.6, 0.4, 56.5, NULL, 0.2, 'taco', 'soja extrato soluvel natural fluido leguminosas e derivados taco'),
('Soja extrato solúvel pó', NULL, 100, 'g', 459.0, 35.7, 28.5, 26.2, 7.3, 83.5, NULL, 3.3, 'taco', 'soja extrato soluvel po leguminosas e derivados taco'),
('Soja queijo (tofu)', NULL, 100, 'g', 64.0, 6.6, 2.1, 4.0, 0.8, 1.2, NULL, 0.4, 'taco', 'soja queijo (tofu) leguminosas e derivados taco'),
('Tremoço cru', NULL, 100, 'g', 381.0, 33.6, 43.8, 10.3, 32.3, 3.3, NULL, 1.2, 'taco', 'tremoco cru leguminosas e derivados taco'),
('Tremoço em conserva', NULL, 100, 'g', 121.0, 11.1, 12.4, 3.8, 14.4, 1808.8, NULL, 0.4, 'taco', 'tremoco em conserva leguminosas e derivados taco'),
('Amêndoa torrada salgada', NULL, 100, 'g', 581.0, 18.6, 29.5, 47.3, 11.6, 278.5, NULL, 4.8, 'taco', 'amendoa torrada salgada nozes e sementes taco'),
('Castanha-de-caju torrada salgada', NULL, 100, 'g', 570.0, 18.5, 29.1, 46.3, 3.7, 125.0, NULL, 7.7, 'taco', 'castanha-de-caju torrada salgada nozes e sementes taco'),
('Castanha-do-Brasil crua', NULL, 100, 'g', 643.0, 14.5, 15.1, 63.5, 7.9, 0.7, NULL, 15.3, 'taco', 'castanha-do-brasil crua nozes e sementes taco'),
('Coco cru', NULL, 100, 'g', 406.0, 3.7, 10.4, 42.0, 5.4, 15.3, NULL, 30.0, 'taco', 'coco cru nozes e sementes taco'),
('Farinha de mesocarpo de babaçu crua', NULL, 100, 'g', 329.0, 1.4, 79.2, 0.2, 17.9, 12.5, NULL, NULL, 'taco', 'farinha de mesocarpo babacu crua nozes e sementes taco'),
('Gergelim semente', NULL, 100, 'g', 584.0, 21.2, 21.6, 50.4, 11.9, 2.6, NULL, 7.8, 'taco', 'gergelim semente nozes e sementes taco'),
('Linhaça semente', NULL, 100, 'g', 495.0, 14.1, 43.3, 32.3, 33.5, 8.7, NULL, 4.2, 'taco', 'linhaca semente nozes e sementes taco'),
('Pinhão cozido', NULL, 100, 'g', 174.0, 3.0, 43.9, 0.7, 15.6, 0.9, NULL, 0.3, 'taco', 'pinhao cozido nozes e sementes taco'),
('Pupunha cozida', NULL, 100, 'g', 219.0, 2.5, 29.6, 12.8, 4.3, 0.9, NULL, 3.1, 'taco', 'pupunha cozida nozes e sementes taco'),
('Noz crua', NULL, 100, 'g', 620.0, 14.0, 18.4, 59.4, 7.2, 4.6, NULL, 5.6, 'taco', 'noz crua nozes e sementes taco')
on conflict (lower(name), lower(coalesce(brand, '')), source) do nothing;

-- ════════════════════════════════════════════════════════════════════════
-- 7. Água, café e chá canônicos (marca verified pois a 01 já rodou acima)
-- origem: docs/nutrition-vision-v3/sql/PROPOSAL_nv3_04_canonical_basics.sql
-- ════════════════════════════════════════════════════════════════════════
-- PROPOSAL_nv3_04_canonical_basics.sql — Nutrition Vision 3.0 · Onda 2
-- Entradas CANÔNICAS da base própria para o que a foto/texto mais cita e o OFF mais erra: água, café e chá.
-- Valores por 100 ml. Fonte: TACO 4ª ed. (NEPA/UNICAMP, 2011) — "Café, infusão 10%" 9 kcal; "Chá, mate, infusão 5%" 3 kcal;
-- "Chá, preto, infusão 5%" 2 kcal (sem açúcar). Água: 0 kcal por definição. Sem açúcar/leite — os adicionais são itens próprios.
-- Aplicar você mesmo (SQL Editor / supabase db push). Idempotente: não duplica se o nome já existir na edn_base.
-- Nada aqui depende das migrações 01–03; se a 01 já estiver aplicada, marca verified=true e state.

insert into public.foods (name, brand, serving_size, serving_unit, calories, protein, carbohydrates, fat, fiber, sodium, sugar, saturated_fat, source, search_terms)
select v.name, null, 100, 'ml', v.kcal, v.p, v.c, v.f, 0, v.na, 0, 0, 'edn_base', v.terms
from (values
  ('Água',                              0,   0,   0,   0, 0,    'agua | agua mineral | agua com gas | agua sem gas | water'),
  ('Água com gás',                      0,   0,   0,   0, 0,    'agua com gas | agua gaseificada | sparkling water'),
  ('Café, infusão, sem açúcar',         9,   0.7, 1.5, 0, 0.3,  'cafe | cafe preto | cafe coado | expresso | espresso | cafe sem acucar | taco: cafe infusao 10%'),
  ('Chá mate, infusão, sem açúcar',     3,   0,   0.6, 0, 0,    'cha mate | mate | cha | taco: cha mate infusao 5%'),
  ('Chá preto, infusão, sem açúcar',    2,   0,   0.4, 0, 0,    'cha preto | cha | black tea | taco: cha preto infusao 5%'),
  ('Chá verde, infusão, sem açúcar',    2,   0,   0.4, 0, 0,    'cha verde | green tea | cha')
) as v(name, kcal, p, c, f, na, terms)
where not exists (select 1 from public.foods x where x.source = 'edn_base' and lower(x.name) = lower(v.name));

-- Se a migração 01 (PROPOSAL_nv3_01_foods_quality.sql) já foi aplicada, marque como verificadas:
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='foods' and column_name='verified') then
    update public.foods set verified = true, state = 'liquid', density_g_ml = 1.0
     where source = 'edn_base' and lower(name) in ('água','água com gás','café, infusão, sem açúcar','chá mate, infusão, sem açúcar','chá preto, infusão, sem açúcar','chá verde, infusão, sem açúcar');
  end if;
end $$;

-- Conferência:
-- select name, serving_unit, calories from public.foods where source='edn_base' and (name ilike 'água%' or name ilike 'café%' or name ilike 'chá%') order by name;

commit;

-- ─── Conferência (rodar depois; só leitura) ──────────────────────────────────
-- select source, coalesce(verified,false) as verified, count(*) from public.foods group by 1,2 order by 1,2;   -- taco deve chegar a 590
-- select policyname from pg_policies where tablename = 'foods';                                                  -- sem foods_insert_off_cache
-- select proname from pg_proc where proname = 'cache_off_food';                                                  -- 1 linha
-- select table_name from information_schema.tables where table_schema='public' and table_name in ('user_utensils','user_recipes','food_portion_corrections');
-- select column_name from information_schema.columns where table_name='food_logs' and column_name in ('food_source','quantity_method','analysis_id');
-- select name, serving_unit, calories from public.foods where source='edn_base' and (name ilike 'água%' or name ilike 'café%' or name ilike 'chá%') order by name;
