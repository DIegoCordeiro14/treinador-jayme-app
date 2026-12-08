# 03 — Auditoria das migrações nutricionais (Supabase)

Projeto: `udetswmnejfqtetvjpjz` · consultas somente leitura em 2026-12-08 (via conector MCP). Nenhuma migração foi executada neste trabalho. Scripts de diagnóstico reproduzíveis em `sql/diagnostico-foods.sql`.

## `PROPOSAL_foods_online.sql` — **aplicada**

| Objeto | Encontrado |
|---|---|
| `foods_name_brand_source_uidx` | `UNIQUE (lower(name), lower(coalesce(brand,'')), source)` ✔ |
| RLS em `public.foods` | habilitado ✔ |
| `Authenticated read foods` | SELECT para `auth.role() = 'authenticated'` (já existia) |
| `foods_insert_off_cache` | INSERT para `authenticated` com check `source='open_food_facts' and serving_size=100 and serving_unit in ('g','ml') and calories between 0 and 950` ✔ |
| `pg_trgm` + `foods_name_trgm_idx`, `foods_terms_trgm_idx` | ✔ (GIN sobre `lower(name)` e `lower(coalesce(search_terms,''))`) |
| `idx_foods_name` | btree `lower(name)` (pré-existente) |

## `PROPOSAL_foods_taco_seed.sql` — **aplicada parcialmente (1/3)**

```
source    | unit | n
edn_base  | g    | 221
edn_base  | ml   |  21
edn_base  | un   |   7
taco      | g    | 197   ← só a parte 1; partes 2 e 3 (393 linhas, incluindo todas as bebidas 'ml') não entraram
```

Total: **446** alimentos (não 840). Ação pendente do responsável: colar `PROPOSAL_foods_taco_seed_parte2.sql` e `parte3.sql` no SQL Editor (idempotentes, `ON CONFLICT DO NOTHING`).

## Esquema real de `public.foods`

`id uuid`, `name text NN`, `brand text`, `serving_size numeric NN default 100`, `serving_unit text NN default 'g'`, `calories numeric NN`, `protein/carbohydrates/fat numeric NN default 0`, `fiber/sodium/sugar/saturated_fat numeric`, `source text default 'edn_base'`, `search_terms text`, `created_at timestamptz`.

**Faltam colunas para o que o Vision 3.0 precisa:** código de barras/identificador externo, país, data de atualização da fonte, estado (cru/cozido), fator de parte comestível, densidade, flag de verificação, `updated_at`. Proposta em `sql/PROPOSAL_nv3_01_foods_quality.sql`.

## Integridade dos dados (446 linhas)

| Verificação | Resultado |
|---|---|
| Duplicidades na chave (nome, marca, fonte) | 0 |
| Alimentos sem kcal | 0 (`calories` é NOT NULL) |
| kcal = 0 | 1 (`edn_base`, legítimo) |
| Valores negativos | 0 (há `-0.0` em "Frango fígado cru" carbo, cosmético) |
| `serving_size ≠ 100` | 81 em `edn_base` (whey "dose 30 g", "Pão integral (fatia) 30 g", creatina 3 g, 7 itens em `un`) — convenção mista, válida no motor (`baseRatio = amount/serving_size`) mas quebra a promessa "tudo por 100" do briefing |
| kcal × Atwater divergente (> 35 % e > 60 kcal) | 1 — **Vinho tinto 85 kcal, P 0,1 / C 2,6 / G 0** (álcool) — correto na base, errado no motor (ver `02` e `13`) |
| `serving_unit = 'un'` | 7 itens; a rota `/foods` converte `'un'` em `'g'` na resposta (`serving_unit === 'ml' ? 'ml' : 'g'`) — o nome carrega "(unidade)" mas o rótulo de unidade some |

## Tabelas vizinhas (RLS)

| Tabela | Linhas | Policy |
|---|---|---|
| `food_logs` (21 col.) | 44 (photo 18, manual 14, text 12; 31 com `food_id`; 5 com foto; 17 sem `confidence`) | `Users manage own food logs` ALL `auth.uid()=user_id` ✔ |
| `nutrition_vision_events` | 40 | ALL próprio ✔ |
| `user_food_preferences` | 22 | ALL próprio ✔ |
| `user_meal_templates` | 12 | ALL próprio ✔ |
| `nutrition_logs` (15 col.) | agregados diários (metas × real) | — |
| Bucket `meal-photos` | `public=false`; policies `meal photos own read/insert/delete` ✔ |

## Riscos encontrados

1. **Catálogo compartilhado gravável por qualquer usuário** (`foods_insert_off_cache`). O check não exige código de barras, não limita volume, não marca a linha como não verificada e aceita qualquer `name`/macros. Um usuário mal-intencionado (ou um bug) pode inserir "Arroz branco cozido · 900 kcal" com `source='open_food_facts'` e ele aparece para todos. Mitigação proposta em `25-SECURITY-AUDIT.md` e `sql/PROPOSAL_nv3_01_foods_quality.sql` (RPC `SECURITY DEFINER` com validação, exigência de `off:<código>`, limite por usuário/dia, coluna `verified=false`).
2. **Sem `updated_at`/`source_date`** — impossível saber se um produto OFF em cache está defasado.
3. **`food_logs` não guarda proveniência por item** (`source` é o canal: photo/text/manual; não a fonte nutricional). Proposta: `food_source`, `food_origin_ref`, `quantity_method`, `estimated_quantity`, `analysis_id` em `sql/PROPOSAL_nv3_02_food_logs_provenance.sql`.

## Consultas de diagnóstico para o responsável

Ver `sql/diagnostico-foods.sql` (contagem por fonte, duplicidades, Atwater, unidades, OFF em cache, eventos de visão, latência).
