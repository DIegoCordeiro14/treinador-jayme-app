# 29 — Plano de volta

## Princípios
Uma onda = um commit (ou poucos, sequenciais) em `main`; cada migração é aditiva e idempotente; o código tolera a ausência do que a migração cria. Assim, **reverter o código nunca depende de reverter o banco**, e reverter o banco nunca quebra o código antigo.

## Código
`git revert <commit da onda>` → `tsc`, `npm run test:*`, deploy Vercel do commit anterior (ou "Promote" do deployment anterior no painel). APK: manter o release anterior (`apk-v2040`) publicado; nenhuma OTA sem autorização.

## Banco (por migração)
| Migração | Volta |
|---|---|
| `PROPOSAL_nv3_01` | colunas novas podem ficar (ignoradas pelo código antigo). Para restaurar o comportamento anterior do cache: `drop function public.cache_off_food(...)` e recriar `foods_insert_off_cache` **somente se aceitar o risco S1**; recomendado não recriar |
| `PROPOSAL_nv3_02` | colunas em `food_logs`/eventos/preferências permanecem nulas; sem efeito no código antigo |
| `PROPOSAL_nv3_03` | `drop table user_utensils, user_recipes, food_portion_corrections` só se não houver dados do atleta; senão manter |
| Seed TACO | `delete from public.foods where source='taco'` (reversível; `food_logs.food_id` que apontar para elas fica órfão — manter nome/kcal já gravados no log) |

## Dados do atleta
Nenhuma onda altera `food_logs` existentes; novas colunas são nulas para o histórico. Fotos: nenhuma migração move/apaga objetos.

## Modelo/prompt
`prompt_version` e `model` gravados por análise permitem comparar e voltar ao `nv3-p0` (prompt atual) por variável de ambiente (`NUTRITION_VISION_PROMPT=p0`), sem deploy.

## Gatilhos de volta
MAE kcal pior que a baseline no `calib`; p95 da foto > 15 s por 24 h; taxa de falha de schema > 5 %; qualquer inserção indevida em `foods`; regressão em e2e.
