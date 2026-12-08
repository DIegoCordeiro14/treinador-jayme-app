# Bench Vision — dry (fixture sintetica — NAO e resultado real)

```json
{
  "mode": "dry (fixture sintetica — NAO e resultado real)",
  "meals": 1,
  "tp": 3,
  "fp": 0,
  "fn": 1,
  "precision": 1,
  "recall": 0.75,
  "f1": 0.857,
  "mae_g": 25.666666666666668,
  "median_abs_err_g": 27,
  "bias_g": 13.666666666666666,
  "latency_p50_ms": 4200,
  "latency_p95_ms": 4200,
  "generatedAt": "2026-12-08T15:02:19.184Z"
}
```

| refeicao | previsto | verdade | status | peso |
|---|---|---|---|---|
| sample-0001 | arroz branco cozido | arroz branco cozido | ok | 194 vs 162 g |
| sample-0001 | feijão carioca cozido | feijão carioca cozido | ok | 102 vs 120 g |
| sample-0001 | frango peito grelhado | frango peito grelhado | ok | 162 vs 135 g |
| sample-0001 | — | salada de alface e tomate | omitido | — |
