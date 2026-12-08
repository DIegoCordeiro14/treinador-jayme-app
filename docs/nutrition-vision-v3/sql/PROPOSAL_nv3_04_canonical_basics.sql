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
