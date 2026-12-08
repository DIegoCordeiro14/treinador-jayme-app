# 10 — Food Portion Estimation Engine

## Hoje
`estimated_quantity` vem do modelo como número solto (g), sem faixa, sem método, sem escala. A UI mostra "faixa ±15 %" calculada depois pela confiança média. Medidas caseiras universais (`HOUSEHOLD_GRAMS`). Nada de recipiente, densidade ou parte comestível.

## Arquitetura proposta (módulo puro `src/lib/nutrition/portion-engine.ts`)

Entrada por item:
```ts
{ foodKey, category, preparation, visual: { areaFraction?: number, heightClass?: 'rasa'|'media'|'alta', regionBox? },
  scale: { kind: 'known'|'calibrated'|'approximate'|'unavailable', plateDiameterCm?, containerCapacityMl?, utensilId? },
  modelEstimateG?: number, modelRange?: [number, number],
  userPrior?: { medianG, n, method },           // de food_portion_corrections / user_food_preferences
  household?: { measure: 'concha'|'colher_sopa'|…, fill: 'rasa'|'cheia', count } }
```
Saída:
```ts
{ grams, ml?, range: [low, high], method: 'scale'|'package'|'household'|'volume_geometric'|'visual_ai'|'prior_blend',
  evidence: string[], limitations: string[], confidence: 'alta'|'moderada'|'baixa', needsReview: boolean }
```

### Métodos, do mais ao menos confiável
1. **Pesado / embalagem / receita** → quantidade informada, faixa ±2–5 %, `alta`.
2. **Medida caseira por alimento** (`11-FOOD-DENSITY-MATRIX.csv` + tabela de medidas) → faixa ±15 %, `moderada`.
3. **Volume geométrico** com escala conhecida: área da região × diâmetro do prato → cm²; altura por classe (rasa 1,5 cm · média 3 cm · alta 5 cm) → cm³ ≈ ml → × densidade (`11`) → g. Faixa ±25 %. `moderada` se escala `known/calibrated`, `baixa` se `approximate`.
4. **Estimativa visual do modelo** com faixa declarada → `baixa`; faixa mínima ±30 %; sem escala → ±40 %.
5. **Blend com histórico** (BLOCO 48): se o atleta corrigiu o mesmo alimento ≥ 3 vezes com método ≥ moderado, estimativa = 0,6 × visual + 0,4 × mediana pessoal; faixa = união. Nunca substitui a foto; registra `method:'prior_blend'`.

### Escala (BLOCO 20)
- `known`: utensílio cadastrado ("Meus Utensílios") ou embalagem com volume lido.
- `calibrated`: utensílio medido uma vez com referência (cartão de crédito 85,6 mm; moeda R$ 1 = 27 mm).
- `approximate`: modelo infere "prato raso padrão" — **não** assumir 26 cm; usar faixa 22–28 cm e ampliar a incerteza.
- `unavailable`: nada reconhecível → só método 4 com faixa ampla e `needsReview: true`.

### Parte comestível (BLOCO 31)
Quando a quantidade é bruta (osso, casca, caroço) aplicar fator da base; mostrar "150 g com osso ≈ 105 g de carne (fator 0,70)"; editável.

### Múltiplas fotos (BLOCO 32)
Mesma `analysis_id`; o modelo recebe as fotos **juntas** com rótulo ("vista superior", "vista 45°"); itens são fundidos por nome/região; a estimativa usa a vista superior para área e a lateral para altura. Sobras: fluxo separado "antes × depois" que calcula diferença **sugerida**, confirmada pelo atleta.

## Validação
Nutrition5k (público) para sanidade do método 3/4 em pratos ocidentais; dataset próprio (`21`) para pratos brasileiros pesados em balança. Metas em `22`.
