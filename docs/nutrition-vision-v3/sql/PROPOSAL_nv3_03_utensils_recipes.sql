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
