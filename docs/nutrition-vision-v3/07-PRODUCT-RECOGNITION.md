# 07 — Product Recognition Engine (industrializados)

## Estado atual
O prompt de `analyze-meal` devolve só `candidate_name` em minúsculas. Não há campo para marca, linha, sabor, variante, embalagem, código de barras ou país. "lata de energético" vira `bebida energética` → `pickBest` → o que o OFF devolver (bench: biscoito Monster Cookies). Não atende ao BLOCO 13.

## Proposta

### Contrato do item (ver `14-MULTIMODAL-PROMPTS.md`)
`brand`, `productLine`, `flavor`, `productVariant ∈ {tradicional, zero, light, diet, sem_acucar, integral, desnatado, outro, desconhecido}`, `packageSizeMl|packageSizeG`, `barcode` (só se legível), `countryHint`, `brandConfidence`, `variantConfidence` (qualitativos: alta/moderada/baixa), `evidence[]` (texto lido: "ZERO SUGAR", "473 ml").

### Resolução em cascata
1. **Código de barras** (scanner ou OCR do código) → base por `external_code` → OFF `/api/v2/product/{code}` → valida unidade e kcal → produto + variante definidos.
2. **Marca + variante + sabor** → busca por `brand` e termos; ranking com penalidade de conflito de variante (`12`).
3. **Só categoria** ("energético", "refrigerante") → **nunca** registra genérico automaticamente quando há evidência de marca; mostra "Qual é?" com variantes conhecidas da marca (tabela `brand_variants` derivada do que a base já tem).
4. Variante não identificada → lista alternativas lado a lado com kcal/100 ml de cada (Original 47–48 · Zero Sugar ~0–3 · Ultra ~0–1) e pergunta de alto impacto "É tradicional ou zero?".

### Regras duras
- Foto de **Monster Ultra** nunca cai em Monster Original: conflito de variante bloqueia (`12`).
- Foto que mostra só a lata não registra 473 ml como consumido (`17`/tela "consumo": inteira/metade/um quarto/personalizado).
- Produto com formulação regional: preferir registro com `country='br'`; se só houver US/EU, mostrar "rótulo internacional — pode diferir do brasileiro".
- Dois registros do mesmo código com kcal divergente (OFF): escolher o mais completo **e** mais próximo da mediana, flag `inconsistent_dupes`; UI "valor com divergência na fonte".

### Cenário obrigatório Monster (BLOCO 14) — matriz de regressão

| Entrada | Esperado | Nunca |
|---|---|---|
| foto lata verde "Monster Energy" | Monster Energy, variante tradicional, pergunta de consumo | genérico "energético" |
| foto lata branca "Zero Ultra" | Monster Ultra (0–1 kcal/100 ml) ou pergunta Ultra × Zero Sugar | Original 48 kcal |
| foto lata preta/azul "Zero Sugar" | Monster Zero Sugar | Original |
| texto "monster" | pergunta variante (3 opções) | escolher Original sozinho |
| texto "bebida energética monster" | Monster Energy (bebida) | Monster Cookies |
| lata 269 ml vs 473 ml | tamanho de embalagem detectado por OCR/texto; consumo perguntado | 473 ml fixo |
| código de barras lido | produto exato do código | busca por texto |

Valores de referência por variante ficam em `fixtures/monster-variants.json` após confirmação das fontes (`15`/pesquisa); 48 kcal/100 ml é só o valor reportado para o Original.
