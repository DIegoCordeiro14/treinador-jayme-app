# 02 — Validação das últimas alterações (os 14 pontos do briefing)

Método: leitura do código em `64dab82`, execução de `npm run test:food-search`, consultas somente leitura no Supabase (projeto `udetswmnejfqtetvjpjz`), chamadas reais ao Open Food Facts (ver `bench/`).

| # | Afirmação do briefing | Status | Evidência |
|---|---|---|---|
| 1 | Endpoint antigo do OFF (503) substituído | **Confirmado** | `OFF_SEARCH_URL = https://search.openfoodfacts.org/search`; `cgi/search.pl` responde 503 (ver `bench/food-search-baseline.md`) |
| 2 | Consulta paralela base × OFF | **Confirmado** | `Promise.all([foods, user_food_preferences, searchOpenFoodFacts])` em `foods/route.ts:30` |
| 3 | Busca pela descrição completa e pelos termos específicos | **Confirmado** | `queryVariants('bebida energética monster') → ['bebida energética monster','monster']` |
| 4 | Bebidas por 100 ml | **Confirmado com ressalva** | `isLiquid` por unidade do OFF, quantidade, categoria e léxico; **ressalva:** o léxico (`LIQUID_WORDS`) trata "monster", "coca", "cola" como líquido por nome — um "bolo de coca-cola" viraria ml |
| 5 | Sólidos por 100 g | **Confirmado** | `serving_size: 100` fixo em `normalizeOffHit` |
| 6 | Exclui produto sem energia válida | **Confirmado** | `kcal == null` → `null`; kcal 0 é aceito (produto zero legítimo não é descartado) |
| 7 | Persistência `open_food_facts` | **Confirmado, com risco** | `cacheInBase` + policy `foods_insert_off_cache`. **Risco:** a policy só checa `source`, `serving_size`, unidade e faixa de kcal — qualquer usuário autenticado pode inserir nome/macros arbitrários visíveis a todos (ver `25`) |
| 8 | Correspondência mais criteriosa | **Confirmado** | `pickBest` exige `score ≥ 0,5`; sem casamento → linha fica para o atleta escolher, não chuta o 1º |
| 9 | Busca online complementar | **Confirmado** | `useOnline = forceOnline || base.length < 4`; botão "sem base — buscar online" |
| 10 | Estimativas rotuladas | **Confirmado** | `origin:'ai_estimate'`, rótulo "estimativa — confira" na UI |
| 11 | Estimativa nunca gravada no catálogo | **Confirmado** | `aiEstimate` não chama `cacheInBase`; policy só aceita `source='open_food_facts'` |
| 12 | Identificação visual da origem | **Parcial** | só na linha e na lista de busca (`online`/`TACO`/`estimativa`); o `food_logs` **não guarda a origem** (perda de proveniência após confirmar) |
| 13 | Expansão TACO (~590) | **Parcial — não concluída no banco** | banco em 2026-12-08: `edn_base` 249 + `taco` **197** (= só a parte 1 de 3). Faltam partes 2 e 3 (393 linhas) |
| 14 | Testes aprovados | **Confirmado** | `test:food-search` 14/14 OK; `test:nutrition` OK (saída em `bench/`) |

## Diferenças entre o relatório anterior e a base real

- Relatório dizia "249 → ~840 alimentos". Real: **446** (249 + 197). A migração do seed está pela metade.
- Nenhum produto `open_food_facts` foi gravado ainda (0 linhas) — o cache online só funciona a partir da policy aplicada, e ninguém buscou desde então.

## Pontos que o briefing não cobriu e que a validação revelou

1. **NU-22 anula a energia oficial.** `nutrition-calculation-engine.ts` substitui `calories` por 4·P + 4·C + 9·G quando divergem > 25 %. Probe real: *Vinho tinto* (85 kcal/100 ml na base) → 150 ml saem com **16 kcal** (deveria ~128). Afeta álcool, polióis, fibra, e qualquer rótulo com fatores específicos. Viola o BLOCO 41.
2. **ml tratado como g sem densidade.** `toBaseAmount` aceita `ml` para alimento em `g` (e vice-versa) com fator 1. Probe: 150 "ml" de arroz cozido = 192 kcal (igual a 150 g). Viola o BLOCO 40.
3. **Medidas caseiras universais.** `HOUSEHOLD_GRAMS` fixa colher 15 g, concha 80 g, unidade 50 g para qualquer alimento. Viola o BLOCO 30.
4. **Aprendizado contamina-se com estimativas.** `user_food_preferences.usual_quantity` é atualizado com a quantidade **estimada pela foto** mesmo sem correção do atleta (`meal-logger.tsx` e `log-meal/route.ts`). Viola o BLOCO 49.
5. **Latência real da foto.** `nutrition_vision_events`: `photo_analysis_success` p50 **12,9 s**, p95 15,9 s (n=6); texto p50 7,6 s (n=21). O tempo inclui a resolução **sequencial** de cada item na base (`for … await resolveCandidate`). Paralelizar é ganho imediato sem tocar no modelo.
6. **`nutrition_vision_events.items_corrected` nunca é preenchido** — a métrica "quantidade de correções manuais" do BLOCO 07 não existe hoje.
7. **Provider Gemini aponta para `gemini-1.5-flash`** (descontinuado; ver `15`) e OpenAI para `gpt-4o-mini`; só o Anthropic é usado em nutrição (`claude-haiku-4-5-20251001`, 15 ocorrências no repo).
