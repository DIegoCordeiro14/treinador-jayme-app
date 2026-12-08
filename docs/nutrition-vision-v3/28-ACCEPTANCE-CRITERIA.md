# 28 — Critérios de aceite (BLOCO 72) — como cada um será comprovado

| # | Critério | Evidência exigida | Estado em 64dab82 | Estado em bda063c (Ondas 1–6) |
|---|---|---|---|---|
| 1 | Preservação das melhorias de `ebe3568` | `test:food-search` verde; `02` sem regressão; bench de busca p95 ≤ 700 ms | ✔ | ✔ (`test:food-search` verde; busca intacta) |
| 2 | Migrações validadas | `sql/diagnostico-foods.sql`: taco = 590; policy antiga ausente; RPC presente; 0 duplicidades | ✖ (taco 197; policy aberta) | ✔ aplicado em 2026-12-08 via `sql/APPLY_nv3_tudo.sql` (taco 590; policy aberta removida; RPC e 3 tabelas presentes) |
| 3 | Sem regressão na busca online | 24 consultas do bench com best válido; OFF 503 simulado → base responde | ✔ (24/24) | ✔ |
| 4 | Melhoria comprovada da identificação | F1 no conjunto `test` > baseline; omissões ↓ | sem baseline (dataset) | harness `bench-vision.ts` + contrato `nv3-p1`; dataset real pendente (`21`) |
| 5 | Melhoria comprovada das quantidades | MAE g −30 % rel. | sem baseline | motor de porcao + faixa por metodo (`test:portion-engine` 24 ✔); MAE depende do dataset |
| 6 | Melhoria comprovada das calorias | MAE kcal/refeição −30 % rel.; viés ≤ 5 % | sem baseline | faixa real nos totais (soma por item); MAE depende do dataset |
| 7 | Marcas e variantes | `monster-variants.json` 5/5; `matching-cases.json` 13/13 | ✖ (2 falhas comprovadas) | ✔ (M2, M3 verdes; `test:nv3-invariants` 0 GAP) |
| 8 | Produtos zero | I2, I2b, I2c verdes; "coca cola zero" → 0 kcal | ✔ | ✔ |
| 9 | Peso × volume | I3 verde; UI pede unidade sem densidade | ✖ | ✔ (I3; `unit_mismatch_no_density` exibido via FLAG_LABEL) |
| 10 | Preparo | M4 verde; cru↔cozido com flag | parcial | ✔ preparo no motor; cru↔cozido `yieldConvert` + `density_converted`/`household_generic` sinalizados |
| 11 | Ingredientes ocultos | pergunta sem quantidade inventada; sem óleo duplo (I4) | parcial (I4 ✔) | ✔ (sim/não/não sei por ingrediente; óleo não repete em frito/empanado; nada somado sem confirmação) |
| 12 | Correspondência confiável | M1, M2, M3 verdes; ambiguidade devolve 2 | ✖ | ✔ (M1–M3; `pickBestDetailed` devolve ambiguidade → atleta escolhe) |
| 13 | Cálculo determinístico | I1 verde; motor único; backend valida | ✖ (I1) | ✔ (I1; Atwater só sinaliza; `calculateMeal` único no cliente e na API) |
| 14 | Aprendizado personalizado | correções gravadas com método; aceitar ≠ corrigir; `foods` intacto | ✖ | ✔ código (correções com método/escala/utensílio em `food_portion_corrections`; aceitar ≠ corrigir; `foods` intacto) — tabela via migração 03 |
| 15 | Revisão simples | ≤ 2 toques extras p50; 2 perguntas máx. | — | ✔ UI (≤ 2 perguntas de alto impacto; chips 1 toque); p50 de toques a medir em e2e |
| 16 | Integração com motores EDN | confiança real no Snapshot; dias parciais fora; Coach explica; nenhum novo caminho de escrita | ✖ | ✔ (confiança do dia no Snapshot/coletor; dias parciais fora das médias; Coach explica; `[NUTRIÇÃO]` com proveniência; sem novo caminho de escrita) |
| 17 | Web e Android | e2e em 360/390/412/768/1280; aparelho físico: câmera, barcode, offline | — | web: `next build` ✔; e2e viewports e aparelho físico (câmera nativa/mlkit, offline) pendentes — Capacitor não está neste repo |
| 18 | Privacidade | bucket privado; fotos removíveis; sem imagens em logs; RLS testada | ✔ (base) | ✔ (fotos removidas do bucket ao apagar refeição e na exclusão da conta; paginação) |
| 19 | Custo aceitável | ≤ US$ 0,01/análise medido; OFF dentro do limite | estimado ✔ | fast por padrão; custo real a medir com `analysis.model` na telemetria |

Aprovação final só com todas as linhas em ✔ **com evidência anexada** (arquivo em `bench/` ou saída de teste).

## Estado após as Ondas 1–6 (2026-12-08, `bda063c`)

Commits: `d331947` (Onda 1), `835ebdb` (2), `f659edf` (3), `8495e2d` (4), `cea7e8d` (5), `bda063c` (6). `tsc` limpo, `next build` ✔, `test:nv3-invariants` 0 falhas · 0 GAP, `test:db-selects` 0 problemas (schema real + proposto). Lint: só o erro pré-existente de configuração da regra `@typescript-eslint/no-explicit-any`.

Migrações aplicadas em 2026-12-08 (`sql/APPLY_nv3_tudo.sql`; 393 linhas TACO novas precisam de `update public.foods set verified=true where source='taco'`). TBCA decidida em 2026-12-08 (uso não comercial): seed `sql/PROPOSAL_nv3_05_tbca_seed.sql` entregue para colar. Pendentes do lado do usuário: opcionalmente `NUTRITION_VISION_MODEL_FAST/ADVANCED/ESCALATE` na Vercel; APK com `@capacitor-mlkit/barcode-scanning` (shell Capacitor fora deste repo). Itens 4–6 e 17 só fecham com o dataset `test` (`21`) e e2e em aparelho.
