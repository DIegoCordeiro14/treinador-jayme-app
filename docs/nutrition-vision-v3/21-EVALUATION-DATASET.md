# 21 — Dataset de avaliação (autorizado, pesado em balança)

## Princípios
Fotos só do atleta/equipe com autorização explícita por refeição; cópia para pasta própria fora do bucket do app; nenhuma foto de terceiros; nenhum uso para treinamento externo. Separação **por refeição** entre `dev` (ajuste de prompt), `calib` (confiança) e `test` (resultado final) — a mesma refeição nunca aparece em dois conjuntos.

## Estrutura em disco (fora do repositório; o repositório guarda só o esquema e exemplos sintéticos)
```
nv3-dataset/
  manifest.json                      # lista de refeições e conjunto (dev|calib|test)
  meals/<meal_id>/
    top.jpg  side.jpg  label.jpg?    # fotos (vista superior obrigatória)
    truth.json                       # verdade: itens pesados
```
`truth.json` (esquema em `fixtures/eval-truth.schema.json`):
```json
{ "meal_id": "m0001", "date": "2026-12-10", "context": "prato", "container": {"kind":"prato","diameter_cm":24},
  "scale_reference": "known", "consumed_fraction": 1.0,
  "items": [
    { "name": "arroz branco cozido", "food_source": "taco", "food_id": null, "edible_weight_g": 162, "preparation": "cozido",
      "household": {"measure":"colher_servir","fill":"cheia","count":4}, "brand": null, "variant": null, "hidden": ["azeite 5 g"] }
  ],
  "totals_truth": { "kcal": 612, "protein_g": 41.2, "carbs_g": 70.5, "fat_g": 14.9 },   // calculados pelo motor a partir dos pesos reais
  "notes": "arroz pesado após servir; frango pesado grelhado" }
```

## Composição alvo (mín. 150 refeições; 60 dev / 30 calib / 60 test)
| Categoria | n | Observações |
|---|---|---|
| prato arroz+feijão+proteína+salada | 30 | 3 recipientes, 3 iluminações |
| marmita | 20 | fitness e caseira |
| preparações compostas (feijoada, tropeiro, estrogonofe, lasanha) | 15 | |
| café da manhã (pão, ovo, fruta, café) | 15 | |
| bebidas e industrializados | 25 | Monster Original/Zero/Ultra, refrigerante zero/regular, whey, barra; latas 269/350/473 ml; consumo parcial |
| frutas e lanches | 15 | banana com/sem casca |
| carne com osso | 10 | peso bruto e comestível |
| cenários difíceis | 20 | foto escura, longe, sem escala, 2 fotos, sobras |

Cada refeição: peso comestível por item (balança 1 g), preparo, ingredientes ocultos **medidos**, fração consumida, recipiente e sua medida.

## Protocolo de coleta
1. Zerar balança com o prato vazio; adicionar item a item anotando o peso.
2. Fotografar vista superior (~40 cm) e 45°; se embalagem, foto do rótulo.
3. Preencher `truth.json`; `totals_truth` é recalculado pelo motor (`scripts/nutrition/eval-truth-totals.ts`) a partir de pesos reais + base, para que o erro medido seja **só** do reconhecimento/porção, não da base.
4. Revisão por segunda pessoa em 20 % das refeições.

## Harness
`scripts/nutrition/bench-vision.ts` (incluído): lê o manifesto, chama o pipeline (modo e modelo parametrizáveis), casa itens previstos × verdade (nome normalizado + sinônimos), calcula as métricas de `22` e grava `bench/vision-<run>.json|md`. Sem dataset ainda, o harness roda em modo `--dry` com as fixtures sintéticas.
