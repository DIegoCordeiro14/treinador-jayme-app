# 17 — Confidence Engine e calibração

## Hoje
`confidence` numérico (0–1) vindo do modelo por item; `confidenceLabel` (≥ 0,8 alta, ≥ 0,55 moderada); faixa ±15/25 % pela média. Não há dado para saber se "0,8" significa 80 % de acerto. `MetricCell.confidence` de nutrição é sempre `'high'`.

## Proposta: dimensões separadas, qualitativas até calibrar

| Dimensão | Fonte | Valores |
|---|---|---|
| identificação | modelo + casamento com a base (`score`) + histórico | alta/moderada/baixa |
| marca | evidência textual (OCR/rótulo) > visual | |
| variante | OCR "ZERO" > cor da lata > nada → `desconhecido` | |
| preparo | visual + nome da base (`grelhado` na descrição) | |
| quantidade | método (`10`): pesado > embalagem > medida caseira > volume c/ escala > visual | |
| escala | known/calibrated/approximate/unavailable | |
| fonte nutricional | verificado (edn/taco) > OFF com código e qualidade ≥ 60 > OFF sem código > estimativa | |

Confiança do item = **mínimo** entre identificação, quantidade e fonte (uma dimensão fraca derruba o conjunto). Confiança da refeição = mínimo ponderado por kcal dos itens.

## Calibração (quando houver dados)
- A cada confirmação, gravar (dimensão, nível previsto, acerto observado): identificação acerta se o atleta não trocou o alimento; quantidade "acerta" se |corrigido − estimado| ≤ 20 % **quando o método de correção é balança/embalagem**.
- Após ≥ 200 itens com verificação forte, montar tabela de confiabilidade por nível (reliability diagram) e só então mapear níveis para percentuais exibíveis. Até lá, a UI mostra só os rótulos qualitativos com ícone e texto (regra do design system).
- Recalibrar por `model` + `prompt_version`.

## Perguntas de alto impacto (BLOCO 52)
Ordenar `clarificationQuestions` por `impacto = |kcal(opção A) − kcal(opção B)| × quantidade / kcal total da refeição`; mostrar no máximo 2 por análise, só se impacto ≥ 8 % do total ou se a dimensão "variante" de um industrializado estiver `desconhecido`. O fluxo deve continuar mais rápido que o registro manual: alvo ≤ 2 toques extras por refeição em p50.
