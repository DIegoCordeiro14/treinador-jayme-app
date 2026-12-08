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
