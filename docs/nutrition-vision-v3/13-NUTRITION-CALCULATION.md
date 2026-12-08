# 13 — Cálculo nutricional determinístico: o que preservar e o que corrigir

Motor: `src/lib/edn/nutrition-calculation-engine.ts` (`calculateItem`, `calculateMeal`, `compareToTargets`). Único para foto/voz/texto/manual, roda no cliente e na API. **Preservar.**

## Probe real (2026-12-08, `scripts/nutrition/test-nutrition-invariants.ts`)

| Entrada | Saída atual | Esperado | Diagnóstico |
|---|---|---|---|
| Vinho tinto 85 kcal/100 ml (base), 150 ml | **16 kcal** | ~128 kcal | NU-22 substitui kcal oficial por 4·P+4·C+9·G quando divergem > 25 %. Álcool (7 kcal/g) não está nos macros → energia some. Viola BLOCO 41 |
| Coca-Cola Zero 0 kcal, 350 ml | 0 kcal | 0 | OK (zero legítimo não é rejeitado) |
| Arroz cozido, "2 colher" | 38 kcal (30 g) | ~50–63 kcal (colher de servir cheia 25–30 g; colher de sopa 20 g) | `HOUSEHOLD_GRAMS` universal 15 g; sem rasa/cheia; sem alimento |
| Feijão cozido, "1 concha" | 61 kcal (80 g) | ~65–105 kcal (concha média 86–140 g) | idem |
| Frango à milanesa (base já empanado) + preparo "empanado" | 332 kcal (sem dupla contagem) | ✔ | `alreadyFried` funciona |
| Arroz cozido (g), **150 ml** | 192 kcal (= 150 g) | g ≠ ml sem densidade | `toBaseAmount` aceita `ml` como `g` (fator 1). Viola BLOCO 40 |

## Correções propostas (mantendo a API pública do motor)

### C1 — Energia oficial é a da fonte; Atwater é **verificação**, não substituição
```
energia_base = calories (da fonte)
if |calories − atwater| > max(60, 35 %):
    flag 'kcal_vs_atwater' no item (UI: "energia da fonte difere do cálculo por macros — álcool/fibra/polióis?")
    NÃO substitui.
exceção explícita: fonte 'ai_estimate' ou 'open_food_facts' com quality_score < 60 E macros completos → pode usar Atwater, com flag 'kcal_reconciled'.
```
Resultado: vinho 150 ml → 128 kcal. Rótulos brasileiros (RDC 429/2020) e TACO usam fatores específicos; respeitar a fonte.

### C2 — Conversão g ↔ ml só com densidade
`toBaseAmount(quantity, unit, food)`:
- `unit === food.serving_unit` → direto.
- `ml` para alimento em `g` (ou vice-versa): usa `food.density_g_ml` (coluna proposta) ou `DENSITY_MATRIX[categoria]` (`11-FOOD-DENSITY-MATRIX.csv`); se não houver → `known=false`, confiança ≤ 0,5, UI pede unidade. **Nunca** fator 1 silencioso. Água/bebidas aquosas: 1,0 explícito.

### C3 — Medidas caseiras por alimento
Tabela `HOUSEHOLD_PORTIONS[foodKey|categoria][medida][rasa|cheia] = gramas` versionada (fonte: IBGE POF "Tabela de Medidas Referidas" quando a licença permitir; senão TACO/edn curadoria), com fallback por categoria e, por último, o genérico atual **marcado** `known=false`. UI mostra a equivalência usada ("1 concha média de feijão = 86 g").

### C4 — Parte comestível
`edible_portion_factor` (coluna proposta) aplicado quando a quantidade vem como **peso bruto** (`quantity_basis: 'gross'`): coxa de frango com osso 0,67–0,75; banana com casca 0,65; ovo com casca 0,88. Padrão é `'edible'` (sem fator). Sempre revisável na UI.

### C5 — Preparo
Manter `preparationFactor` (frito +35 % gordura·9, empanado +50 %, refogado +10 %) e `alreadyFried`. Acrescentar: **cru → cozido** não é fator de óleo mas de rendimento/água; quando o atleta pesou cru e a base é cozida (ou vice-versa), aplicar fator de rendimento por categoria (arroz 1:2,5–3; macarrão 1:2,2; carne 0,7; frango 0,75) com flag `yield_converted`. Sem fator conhecido → perguntar "pesou cru ou cozido?" (BLOCO 52).

### C6 — Dupla contagem
Já: `alreadyFried`. Acrescentar no agregador (`calculateMeal`): preparação completa × seus ingredientes (ex.: "feijoada" + "feijão preto" + "linguiça" na mesma análise com `composite:true`) → aviso "parece contado duas vezes"; bebida + embalagem (dois itens líquidos com mesmo nome/marca); mesma refeição registrada por voz e foto em < 20 min (checagem no `save()` por `meal`+`log_date`+assinatura).

### C7 — Faixa de incerteza
Hoje: ±15 % / ±25 % pela confiança média. Proposta: faixa por item = quantidade `[low, high]` da estimativa (quando houver) × composição; soma das faixas; **rotulada "faixa plausível, não intervalo estatístico"** (BLOCO 43). Persistir `quantity_low/high` (migração 02).

### C8 — Teto e validação no backend
Manter 1 500 g/item. Validar no `/log-meal` e numa RPC de inserção (ou trigger) que `calories_kcal ≈ f(quantity, food)` quando `food_id` existe — hoje o cliente envia os totais e nada confere.

## Invariantes (testes em `scripts/nutrition/test-nutrition-invariants.ts`)
I1 kcal da fonte preservada (vinho) · I2 zero legítimo mantido · I3 g≠ml sem densidade → `known=false` · I4 sem dupla fritura · I5 medida caseira por alimento ≠ universal · I6 faixa cresce com menor confiança · I7 quantidade negativa → 0 · I8 teto 1 500 g · I9 estimativa IA nunca com `food_id` de catálogo.
