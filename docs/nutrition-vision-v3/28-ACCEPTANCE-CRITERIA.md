# 28 — Critérios de aceite (BLOCO 72) — como cada um será comprovado

| # | Critério | Evidência exigida | Estado em 64dab82 |
|---|---|---|---|
| 1 | Preservação das melhorias de `ebe3568` | `test:food-search` verde; `02` sem regressão; bench de busca p95 ≤ 700 ms | ✔ |
| 2 | Migrações validadas | `sql/diagnostico-foods.sql`: taco = 590; policy antiga ausente; RPC presente; 0 duplicidades | ✖ (taco 197; policy aberta) |
| 3 | Sem regressão na busca online | 24 consultas do bench com best válido; OFF 503 simulado → base responde | ✔ (24/24) |
| 4 | Melhoria comprovada da identificação | F1 no conjunto `test` > baseline; omissões ↓ | sem baseline (dataset) |
| 5 | Melhoria comprovada das quantidades | MAE g −30 % rel. | sem baseline |
| 6 | Melhoria comprovada das calorias | MAE kcal/refeição −30 % rel.; viés ≤ 5 % | sem baseline |
| 7 | Marcas e variantes | `monster-variants.json` 5/5; `matching-cases.json` 13/13 | ✖ (2 falhas comprovadas) |
| 8 | Produtos zero | I2, I2b, I2c verdes; "coca cola zero" → 0 kcal | ✔ |
| 9 | Peso × volume | I3 verde; UI pede unidade sem densidade | ✖ |
| 10 | Preparo | M4 verde; cru↔cozido com flag | parcial |
| 11 | Ingredientes ocultos | pergunta sem quantidade inventada; sem óleo duplo (I4) | parcial (I4 ✔) |
| 12 | Correspondência confiável | M1, M2, M3 verdes; ambiguidade devolve 2 | ✖ |
| 13 | Cálculo determinístico | I1 verde; motor único; backend valida | ✖ (I1) |
| 14 | Aprendizado personalizado | correções gravadas com método; aceitar ≠ corrigir; `foods` intacto | ✖ |
| 15 | Revisão simples | ≤ 2 toques extras p50; 2 perguntas máx. | — |
| 16 | Integração com motores EDN | confiança real no Snapshot; dias parciais fora; Coach explica; nenhum novo caminho de escrita | ✖ |
| 17 | Web e Android | e2e em 360/390/412/768/1280; aparelho físico: câmera, barcode, offline | — |
| 18 | Privacidade | bucket privado; fotos removíveis; sem imagens em logs; RLS testada | ✔ (base) |
| 19 | Custo aceitável | ≤ US$ 0,01/análise medido; OFF dentro do limite | estimado ✔ |

Aprovação final só com todas as linhas em ✔ **com evidência anexada** (arquivo em `bench/` ou saída de teste).
