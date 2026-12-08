-- diagnostico-foods.sql — consultas SOMENTE LEITURA para auditar a base nutricional e o pipeline de refeicoes.
-- Cole no SQL Editor do Supabase. Nenhuma linha altera dados.

-- 1) alimentos por fonte e unidade (esperado apos o seed completo: taco = 590)
select source, serving_unit, count(*) n,
       count(*) filter (where calories = 0) kcal_zero,
       count(*) filter (where serving_size <> 100) nao_100,
       count(*) filter (where brand is not null) com_marca
from public.foods group by 1,2 order by 1,2;

-- 2) duplicidades na chave de deduplicacao (esperado: 0 linhas)
select lower(name) n, lower(coalesce(brand,'')) b, source, count(*)
from public.foods group by 1,2,3 having count(*) > 1;

-- 3) energia declarada x Atwater 4-4-9 (divergencia grande NAO e erro: alcool, poliois, fibra; serve para revisar)
select name, source, calories, protein, carbohydrates, fat,
       round(4*protein + 4*carbohydrates + 9*fat, 0) atwater,
       round(calories - (4*protein + 4*carbohydrates + 9*fat), 0) delta
from public.foods
where abs(calories - (4*protein + 4*carbohydrates + 9*fat)) > greatest(60, 0.35*calories)
order by abs(calories - (4*protein + 4*carbohydrates + 9*fat)) desc;

-- 4) valores impossiveis (esperado: 0)
select name, source, calories, protein, carbohydrates, fat, fiber, sodium from public.foods
where calories < 0 or calories > 950 or protein < 0 or carbohydrates < 0 or fat < 0
   or protein + carbohydrates + fat > 105 or coalesce(fiber,0) > coalesce(carbohydrates,0) + 1;

-- 5) cache do Open Food Facts: volume, codigo de barras presente, idade
select count(*) n,
       count(*) filter (where search_terms like '%off:%') com_codigo,
       min(created_at) primeiro, max(created_at) ultimo
from public.foods where source = 'open_food_facts';

-- 6) politicas e indices da tabela foods
select policyname, cmd, roles, qual, with_check from pg_policies where schemaname='public' and tablename='foods';
select indexname, indexdef from pg_indexes where schemaname='public' and tablename='foods';

-- 7) registros de refeicao: canal, confianca, ligacao com a base, foto
select source canal, count(*) n, round(avg(confidence)::numeric,2) conf_media,
       count(*) filter (where food_id is null) sem_food_id,
       count(*) filter (where photo_path is not null) com_foto,
       count(*) filter (where calories_kcal = 0) kcal_zero
from public.food_logs group by 1 order by 1;

-- 8) unidades usadas nos registros (ml em alimento solido indica conversao sem densidade)
select unit, count(*) from public.food_logs group by 1 order by 2 desc;

-- 9) telemetria do reconhecimento: latencia e confianca por canal
select kind, source, count(*) n, round(avg(avg_confidence)::numeric,2) conf,
       percentile_cont(0.5) within group (order by latency_ms) p50_ms,
       percentile_cont(0.95) within group (order by latency_ms) p95_ms,
       sum(items_detected) detectados, sum(items_confirmed) confirmados, sum(items_corrected) corrigidos
from public.nutrition_vision_events group by 1,2 order by 1,2;

-- 10) preferencias aprendidas (quantidades habituais) — hoje sem distincao entre corrigido e estimado
select food_name, usual_quantity, usual_unit, usual_preparation, times_used, updated_at
from public.user_food_preferences order by updated_at desc limit 30;

-- 11) bucket de fotos: privado e policies proprias
select id, public from storage.buckets where id = 'meal-photos';
select policyname, cmd from pg_policies where schemaname='storage' and tablename='objects' and policyname ilike 'meal%';
