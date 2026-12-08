# 26 — Roteiro de implementação (após sua aprovação)

Nada começa sem autorização explícita. Cada onda: diff pequeno, `tsc`, lint, `npm run test:*` (incl. `test-nutrition-invariants`), e2e `scripts/v10/*`, capturas, plano de volta (`29`). Deploy e APK só com autorização por onda. Migrações SQL sempre coladas por você no SQL Editor (regra 1 do doc 22), com o código tolerando colunas ausentes.

## Onda 0 — Decisões suas (sem código)
1. Colar TACO partes 2 e 3 (393 linhas) — restabelece 590.
2. Aprovar `sql/PROPOSAL_nv3_01_foods_quality.sql` (fecha a policy aberta; é a correção de segurança S1).
3. TBCA: decidido (2026-12-08) — usar sem fins comerciais, subconjunto curado; autorização formal só se o app passar a cobrar.
4. Modelo do nível rápido/avançado (`15`): confirmar IDs/preços na página oficial no dia; ou manter Haiku 4.5 até o benchmark.
5. Dataset: quem fotografa/pesa e quando (`21`); metas de `22`.

## Onda 1 — Correções sem dependência de UI (≈ 3–4 dias) — **feita em `d331947`**
- Motor: C1 (energia oficial; vinho), C2 (g↔ml só com densidade), C6 parcial (dupla contagem voz+foto), C7 (faixa por item). Testes de invariantes passam de GAP → ok.
- Matcher: conflito de variante/categoria, `stripAccents` no `isLiquid`, marca não cruza limiar sozinha, ambiguidade devolve 2 variantes. Fixtures `matching-cases.json` como teste.
- Rota `/foods`: `cacheInBase` via RPC `cache_off_food` quando existir (fallback: não grava); Food Quality antes de gravar; dedupe por código.
- `meal-logger`: resolução dos itens em **paralelo** (p50 13 s → ~5 s); `items_corrected` gravado; preferências só aprendem quantidade quando o atleta corrigiu.
- Bugs de integração: `daysLogged` por dia local; "hoje" unificado; edição em `today-meals` recalcula pelo motor; exclusão remove foto; paginação no delete-account.
- Risco: baixo. Volta: revert do commit da onda.

## Onda 2 — Qualidade nutricional e proveniência (≈ 1 semana) — **feita em `835ebdb`**
- Migrações 01 e 02 (você aplica); `food_logs` com `food_source`, `quantity_method`, faixa, `analysis_id`; `nutrition_vision_events` com `model`, `prompt_version`, `mode`.
- Food Quality Engine (`05`) + script de lote sobre a base; badges "verificado/não verificado"; tela "Fontes" com créditos TACO/OFF.
- Coletor e Snapshot com confiança real; Autopilot/calibração ignorando dias parciais (`20`).
- Entradas canônicas: água, café, chá; correção de exibição "por dose" dos 81 itens.

## Onda 3 — Reconhecimento visual (≈ 1,5 semana) — **feita em `f659edf`**
- Contrato zod `VisionResult` + prompt `nv3-p1` com structured outputs; compatibilidade com o formato antigo.
- Regiões (`boundingRegion`), marca/variante/embalagem, `labelText` (OCR pelo modelo), perguntas de alto impacto (máx. 2), qualidade da imagem com orientação de recaptura.
- Inferência adaptativa rápida/avançada (sem segunda opinião ainda).
- Benchmark `15` no conjunto `dev` → escolha de modelos com evidência.

## Onda 4 — Quantidades (≈ 1,5 semana) — **feita em `8495e2d`**
- `portion-engine` (`10`): métodos, escala, faixa; `11` densidades e medidas por alimento (transcrição revisada; IBGE só após confirmar termos); parte comestível; rendimento cru↔cozido.
- Migração 03: Meus Utensílios, receitas, correções de porção; PFI (`16`) com pesos por método.
- Código de barras: `BarcodeDetector` + `@capacitor-mlkit/barcode-scanning`; OFF v2 por código com limite de taxa.

## Onda 5 — Experiência (≈ 1,5 semana) — **feita em `cea7e8d`**
- Telas do protótipo (`18`/`19`): modos, câmera com orientação, multiângulo, recipiente, segmentação na revisão, alternativas, porção/medidas, produto/consumo, ingredientes, revisão com "Coach explica", fontes, receita, utensílios, histórico, correções, erros, offline.
- Android: `@capacitor/camera` (EXIF, compressão), voltar fecha folhas, rascunho offline.

## Onda 6 — Integração (≈ 4 dias) — **feita em `bda063c`**
- `[NUTRIÇÃO]` do Coach com itens recentes, método e incertezas; `dataQuality.nutrition` no AthleteState; aderência à meta ≠ aderência de registro; nenhum novo caminho de escrita.

## Onda 7 — Homologação (≈ 1 semana) — **parcial**: tsc/lint/build/testes/bench --dry feitos; dataset real, e2e em aparelho e rollback ensaiado pendentes
- Dataset `test` uma vez; 35 cenários (`23`); segurança (`25` testes); p50/p95; custo real; documentação; `28` conferido item a item; rollback testado.

## Fora de escopo nesta etapa
Segmentação com modelo especializado (SAM/FoodSAM) em produção; profundidade; APIs especializadas; embeddings — só se o benchmark comprovar ganho (`09`, `12`).
