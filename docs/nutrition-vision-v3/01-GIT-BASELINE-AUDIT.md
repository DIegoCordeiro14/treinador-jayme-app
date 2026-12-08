# 01 — Auditoria do Git e baseline efetiva

**Data da auditoria:** 2026-12-08 · **Repositório:** `C:\Coach-EDN` (`DIegoCordeiro14/treinador-jayme-app`) · **Branch:** `main`

## Estado encontrado

| Item | Valor |
|---|---|
| HEAD | `64dab82` — docs(nutrition): seed TACO dividido em 3 partes para colar no SQL Editor |
| Baseline reportada | `ebe3568` — feat(nutrition): busca online (OFF novo endpoint), base amplia sozinha, seed TACO |
| Commits após `ebe3568` | 1 (`64dab82`, só documentação: 3 arquivos `PROPOSAL_foods_taco_seed_parte{1,2,3}.sql`) |
| Alterações não commitadas | nenhuma em `src/`. Pastas não rastreadas: `docs/apex-v14/` e `docs/methodology-audit/` (documentação de auditorias anteriores; preservadas, não tocadas) |
| Comandos destrutivos | nenhum executado (sem reset, force push, exclusão) |

**Baseline efetiva = `64dab82`**, idêntica a `ebe3568` em código. Toda comparação "antes × depois" deste trabalho usa este commit.

## O que `ebe3568` entregou (verificado no diff, 8 arquivos, +962/−46)

| Arquivo | Papel verificado |
|---|---|
| `src/lib/nutrition/food-search.ts` (novo, 149 linhas, puro) | `queryVariants`, `isLiquid`, `normalizeOffHit` (kJ→kcal, marca sem prefixo `xx:`, sódio g→mg, descarta sem kcal), `matchScore`, `rankFoods` (bucket score ≥ 0,5 → origem → score → completude; dedupe), `pickBest` (≥ 0,5 ou `null`), `offSearchUrl`, `toFoodsRow` |
| `src/app/api/nutrition/foods/route.ts` (reescrito) | base + preferências + OFF em paralelo (`Promise.all`); `online=1` força online; `estimate=1` permite estimativa Haiku só com zero resultados; `cacheInBase` grava até 6 produtos novos do OFF |
| `src/components/edn/meal-logger.tsx` | `resolveCandidate` usa `pickBest`; botão "sem base — buscar online"; rótulos `online` / `TACO` / `estimativa`; unidade padrão por `serving_unit` |
| `docs/nutrition/migrations/PROPOSAL_foods_online.sql` | índice único `(lower(name), lower(coalesce(brand,'')), source)`, policy de INSERT `foods_insert_off_cache`, `pg_trgm` + 2 índices GIN |
| `docs/nutrition/migrations/PROPOSAL_foods_taco_seed.sql` | 590 linhas `source='taco'`, bebidas em `ml` |
| `scripts/nutrition/gen-taco-seed.py` | gerador do seed a partir do JSON de `isaquetdiniz/taco-api` |
| `scripts/test-food-search.ts` + `package.json` | `npm run test:food-search` (14 asserções) |

## Histórico relevante anterior (contexto para não regredir)

- `5ba4b15` cardio: importação do relógio, kcal/bpm inteiros, ligação com atividade agendada (multisport Fase 5).
- `f9ece5d`…`4432ce5` multisport Fases 0–5 (catálogo, perfis, reconciliação, Strava).
- `8701206`, `6f96641` nutrição: metas estáveis (NU-03..NU-14), proteína/cardio/aderência.
- `67952ee` auditoria de 282 verificações + migração das pendências.

## Contratos efetivamente encontrados (nomes reais)

| Endpoint | Método | Entrada | Saída |
|---|---|---|---|
| `/api/nutrition/analyze-meal` | POST | `{ image?: base64, mediaType?, text? }` (zod `imageOrTextBody`, imagem ≤ 7 MB b64) | `{ items:[{candidate_name, estimated_quantity, unit, preparation, confidence}], description, notes, disclaimer }` — **sem kcal/macros** |
| `/api/nutrition/foods` | GET | `q`, `online=1`, `estimate=1` | `{ foods: FoodHit[], preferences, online:{attempted,found} }` |
| `/api/nutrition/log-meal` | POST | `{ meal, source, photoBase64?, items:[{name, serving_size, serving_unit, calories, protein, carbohydrates, fat, fiber, quantity, unit, preparation, confidence, food_id}], localDate }` | `{ ok, totals, confidenceLevel, event:'MEAL_LOGGED' }` |
| `/api/nutrition/consistency` | GET | — | `{ consistency }` (7 dias, `food-consistency-engine`) |
| `/api/nutrition/calibration` | GET | — | `{ calibration, predictedTdee }` (28 d ingestão × tendência de peso 90 d) |

Observação: o app grava a refeição **pelo cliente** (`insertOrQueue` em `meal-logger.tsx`, fila offline), não pelo `/log-meal`. O endpoint existe e calcula igual, mas o caminho principal é client-side com RLS. Os dois usam o mesmo `calculateMeal`.

## Regressões identificadas (nenhuma introduzida por `ebe3568`; ver `02`)

Nenhuma funcionalidade anterior foi removida. Os problemas listados em `02-RECENT-CHANGES-VALIDATION.md` e `05-FOOD-DATABASE-QUALITY.md` são lacunas pré-existentes ou efeitos colaterais do desenho (ex.: policy de INSERT aberta a qualquer usuário autenticado).
