# 12 — Food Matching Engine: do `pickBest` atual ao ranking contextual

## O que existe e deve ser preservado

`rankFoods`/`pickBest` em `src/lib/nutrition/food-search.ts`: bucket (score ≥ 0,5) → origem (edn_base < taco < off < ai_estimate) → score → completude; `pickBest` devolve `null` abaixo de 0,5 em vez de chutar o 1º. Isso evitou o "cola em vez de Monster" e **fica**.

## Falhas comprovadas no bench (`bench/food-search-baseline.md`)

| Caso | Resultado atual | Causa |
|---|---|---|
| "bebida energética monster" | **Monster Cookies 130 kcal** (biscoito) | `GENERIC_WORDS` remove "bebida"/"energética"; empate 1,0 entre cookie e Monster Energy; desempate por completude favorece o sólido (tem P/G/fibra) |
| "monster ultra" com variante ausente no pool (sintético) | **Monster Energy 48 kcal** | 1 de 2 tokens casa pela marca → 0,5 → passa no limiar |
| "água com gás" | unidade **g** | `isLiquid` regex sem `u`; "Água" acentuada no início não casa `\b` |
| "frango grelhado" (sem TACO completa) | Miojo Nissin 325 kcal | OFF só tem industrializados; genérico precisa da base própria |
| "água" | Água tônica 21 kcal | água mineral sem nutriments no OFF é descartada |
| "coca cola" | brand "Coke Zero", 43 kcal | metadado do OFF incoerente; sem checagem variante × kcal |

## Proposta: ranking contextual com evidências (evolução, não substituição)

Entrada do matcher passa a ser um **contexto**, não só uma string:

```ts
interface MatchContext {
  query: string;                 // nome detectado/normalizado
  category?: 'bebida'|'carne'|'cereal'|'leguminosa'|'laticinio'|'fruta'|'industrializado'|'preparacao'|null;
  brand?: string|null; variant?: 'zero'|'light'|'diet'|'tradicional'|'integral'|string|null;
  barcode?: string|null;
  preparation?: 'cru'|'cozido'|'grelhado'|'frito'|'assado'|'empanado'|null;
  liquidHint?: boolean|null;     // vindo da visão/OCR/texto ("lata", "copo", "ml")
  country?: 'br'|string;
  userHistory?: { foodId: string; times: number }[];
}
```

Pontuação = soma ponderada de evidências, cada uma com rastro (para a tela "por que este?"):

| Evidência | Peso | Regra |
|---|---|---|
| código de barras igual | +1,0 e **curto-circuito** (só valida unidade/kcal) | BLOCO 16 |
| casamento de termos (atual `matchScore`) | 0–1,0 | mantém |
| **conflito de variante** | −0,6 | consulta diz "zero/ultra/light/diet" e candidato não; ou candidato diz e consulta não |
| conflito de categoria | −0,5 | consulta é bebida (`liquidHint`/léxico) e candidato é sólido (categoria OFF `snacks/biscuits`, ou `serving_unit g` com P+G > 5) — **resolve o Monster Cookies** |
| preparo compatível | +0,2 / −0,3 | "frango grelhado" prefere "grelhado" a "cru"; "arroz cozido" nunca escolhe "arroz cru" (BLOCO 38) |
| marca igual | +0,15 | só desempate; **não** pode sozinha cruzar o limiar (resolve o Original-por-Ultra) |
| qualidade da fonte | +0,1 verificado · −0,2 `quality_score < 60` | de `05` |
| histórico do atleta | +0,1 | alimento já confirmado antes para nome parecido |
| país | +0,05 `br` | rótulo do mercado certo |

Limiar: `score_total ≥ 0,55` **e** sem conflito de variante/categoria. Quando houver 2 candidatos dentro de 0,1 com variantes diferentes → **não escolhe**: devolve `ambiguous: ['Original','Zero Sugar']` e a UI pergunta (BLOCO 52).

Normalização de texto a acrescentar (todas puras, testáveis):
- `stripAccents` já existe; aplicar **antes** de qualquer regex (corrige "Água").
- plural simples (`-s`, `-ões/-ão`, `-ns/-m`), abreviações ("c/"→"com", "s/"→"sem", "pct", "refri"), sinônimos regionais (mandioca/aipim/macaxeira, tangerina/mexerica/bergamota, abóbora/jerimum, carne moída/moída), sabores e variantes ("sem açúcar"→zero, "diet", "light", "integral", "desnatado").
- erro de digitação: `pg_trgm` já indexado — usar `similarity()` via RPC quando o `ilike` devolver < 3 resultados (sem embeddings; medir antes de qualquer busca semântica, BLOCO 37).

## Fallback (BLOCO 39), ordem fixa

1. base própria (ilike + trigram) → 2. OFF por código (se houver) → 3. OFF por texto nas variantes → 4. sinônimos/plurais → 5. candidatos próximos (≥ 0,35) mostrados como "parecidos" → 6. busca manual → 7. estimativa IA rotulada (`estimate=1`), que **pode** compor o registro confirmado mas grava `food_source='ai_estimate'` e nunca o catálogo.

## Testes de regressão do matcher (fixtures em `fixtures/matching-cases.json`)

monster-cookies-vs-energy · monster-ultra-sem-variante-no-pool · agua-com-gas-ml · coca-zero-nao-vira-regular · frango-grelhado-nao-cru · arroz-cozido-nao-cru · requeijao-light-vs-tradicional · pao-frances-taco-antes-de-off · agua-mineral-0kcal · item-sem-correspondencia-retorna-null · ambiguidade-devolve-duas-variantes.
