# 05 — Qualidade da base nutricional e Food Data Quality Engine

## Estado da base (2026-12-08)

| Fonte | n | Unidade | Porção | Marca | Verificação humana |
|---|---|---|---|---|---|
| `edn_base` | 249 | g 221 · ml 21 · un 7 | 168 por 100; 81 por dose/fatia/unidade | 8 | curadoria interna, sem data |
| `taco` | 197 (de 590) | g | 100 | — | NEPA/UNICAMP 4ª ed. |
| `open_food_facts` | 0 | — | — | — | — |
| **Total** | **446** | | | | |

Checagens executadas (ver `sql/diagnostico-foods.sql`): 0 duplicidades; 0 negativos reais; 0 sem kcal; 1 kcal=0 legítimo; 1 divergência kcal×Atwater (vinho — correto, é álcool).

## Problemas de qualidade encontrados

1. **Convenção de porção mista** no `edn_base` (whey "dose 30 g", "fatia 30 g", "cápsula 1 un", "bombom 15 un"). O motor aceita, mas a UI e a rota prometem "por 100". A rota converte `'un'` → `'g'` ao responder; o atleta vê "Bombom · 15 g" como se fosse por 100 g? Não: `serving_size=15` então "200 kcal/100g" exibido na busca (`{f.calories}kcal/100{f.serving_unit}`) está **errado** para esses 81 itens (mostra por dose como se fosse por 100).
2. **Sem metadados**: código de barras só dentro de `search_terms` (`off:<code>`), sem país, sem data, sem estado cru/cozido, sem fator de parte comestível, sem densidade, sem `updated_at`.
3. **Cache do OFF sem verificação** (`verified` inexistente) e policy aberta (ver `25`).
4. **Dados do OFF inconsistentes** entre registros do mesmo produto (bench: Monster Ultra 0 vs 11 kcal; Zero Sugar 3 vs 11; Heineken 147 kcal/100 ml, implausível). O dedupe atual escolhe por completude, não por consistência.
5. **Água mineral** quase sempre sem `nutriments` no OFF → descartada ("nada inventado") → "água" devolve água tônica 21 kcal. Precisa de entrada canônica na base própria (kcal 0, `verified`).

## Food Data Quality Engine (proposta, puro TypeScript, sem rede)

Módulo `src/lib/nutrition/food-quality.ts` aplicado (a) ao normalizar um hit do OFF antes do cache, (b) em lote sobre a base (script), (c) ao exibir (badge).

Distinções obrigatórias de energia:

| Caso | Entrada | Tratamento |
|---|---|---|
| Energia igual a zero | `energy-kcal_100g: 0` | **válido**; aceito; flag `zero_energy` |
| Energia ausente | sem `energy-kcal_100g` e sem `energy_100g` | **inválido para uso**; não entra; UI "sem informação energética" |
| Energia inválida | < 0, > 950, não numérica | rejeitado; flag `kcal_out_of_range` |
| Energia desconhecida vs. zero | `energy-kcal_100g: 0` **e** `sugars_100g > 2` ou carbo > 5 | aceito com flag `kcal_zero_suspicious` (rótulo "zero" não bate com açúcar) |

Regras adicionais (flags, não rejeição, salvo onde indicado):

| Regra | Condição | Ação |
|---|---|---|
| macros > 105 g/100 g | P+C+G > 105 | **rejeita** |
| fibra > carbo + 1 | | flag `fiber_gt_carbs` |
| Atwater divergente | \|kcal − (4P+4C+9G)\| > max(60, 35 %) | flag `kcal_vs_atwater` (**não corrige**: álcool, polióis, fibra); se há `alcohol_100g` no OFF, usa 7 kcal/g para checar |
| unidade incompatível | líquido por categoria mas `g`, ou sólido mas `ml` | flag `unit_mismatch`; UI pede confirmação |
| sódio vs. sal | OFF traz `salt_100g` e `sodium_100g` divergentes (sal ≈ 2,5 × sódio) | usa sódio; flag |
| nome gigante | > 12 tokens (lista de ingredientes como nome) | penaliza no ranking |
| duplicata inconsistente | mesmo código de barras com kcal divergente > 20 % | escolhe o registro com mais campos **e** mais próximo da mediana; flag `inconsistent_dupes` |
| completude | nenhum macro | flag `macros_missing` (kcal só não basta para o motor: exibe "sem macros") |

Pontuação de qualidade 0–100 (para ranking e badge): completude 40 · coerência energética 25 · unidade 15 · fonte verificada 10 · presença de código 10. Qualitativo na UI: "verificado", "completo", "incompleto", "suspeito".

## Expansão inteligente da base (BLOCO 12)

- Persistir **depois** da validação (hoje é antes: `cacheInBase` grava qualquer `FoodHit`).
- Gravar via RPC `cache_off_food` (`sql/PROPOSAL_nv3_01_foods_quality.sql`): exige código de barras, valida formato e coerência, marca `verified=false`, limita 60/usuário/dia, guarda `uid` e `country`.
- Deduplicar por **código de barras** primeiro, depois por (nome, marca, fonte).
- Nunca gravar `ai_estimate` (já garantido); nunca gravar correções pessoais (quantidade) no catálogo (já garantido — vão para `user_food_preferences`/`food_portion_corrections`).
- Curadoria: itens `open_food_facts` com `quality_score < 60` ficam visíveis só com badge "não verificado" e não são escolhidos por `pickBest` quando houver alternativa TACO/edn_base com score ≥ 0,5.

## Seeds complementares propostos (sem importação massiva antes de validar licença — ver `06`)

- `edn_base`: entradas canônicas de **água** (0 kcal, ml), **café sem açúcar**, **chá**; corrigir exibição "por 100" dos 81 itens por dose.
- TACO: concluir partes 2 e 3 (393 linhas; traz todas as bebidas em ml).
- TBCA: decidido em 2026-12-08 (uso não comercial, ver `06`): subconjunto curado de ~260 preparações/alimentos comuns em `sql/PROPOSAL_nv3_05_tbca_seed.sql` (gerado por `scripts/nutrition/gen-tbca-seed.py` a partir de `docs/nutrition/data/tbca-subset.json`, que guarda também a medida caseira de cada item).
