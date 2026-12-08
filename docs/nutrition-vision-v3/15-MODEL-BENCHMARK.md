# 15 — Benchmark de modelos multimodais (plano + estado dos providers)

## Estado dos providers no repositório (verificado)

| Provider | Modelo no código | Situação (pesquisa 2026-12-08) | Ação |
|---|---|---|---|
| Anthropic | `claude-haiku-4-5-20251001` (15 ocorrências) | ativo; data de aposentadoria anunciada ("não antes de 15/10/2026") já passou — migração a planejar ([deprecations](https://platform.claude.com/docs/en/about-claude/model-deprecations)) | candidato: `claude-haiku-5-5` (nível rápido), `claude-sonnet-5-5` (nível avançado); **confirmar IDs e preços na página oficial antes de trocar** |
| Google | `gemini-1.5-flash` (`providers/gemini.ts`) | **desligado em 29/09/2025** ([deprecations](https://aistudio.google.com/docs/deprecations)) — o provider está quebrado se alguém selecionar `AI_PROVIDER=gemini` | corrigir ou remover; se mantido, usar modelo Flash atual e testar no benchmark |
| OpenAI | `gpt-4o-mini` (`providers/openai.ts`) | deprecado, desliga 14/01/2027 ([deprecations](https://developers.openai.com/api/docs/deprecations)) | idem |

Nenhum provider além do Anthropic é usado em nutrição; `ai-coach` é texto. **Não há benchmark de visão hoje.**

## Custo por imagem (estimativa a partir das fórmulas oficiais; confirmar na página de preços no dia da decisão)

Foto 1 000×1 000 px (o app já reduz a ≤ 1 280 px) + ~500 tokens de prompt + ~600 de saída estruturada:

| Modelo | Tokens da imagem | Custo aprox./análise (US$) | Fonte da fórmula |
|---|---|---|---|
| Claude Haiku 4.5 | ⌈1000/28⌉² ≈ 1 296 | ≈ 0,005 (1,00/5,00 por MTok) | [vision](https://platform.claude.com/docs/en/build-with-claude/vision), [pricing](https://platform.claude.com/docs/en/about-claude/pricing) |
| Claude Haiku 5.5 | 1 296 | ≈ 0,0005 (0,10/0,50) | idem |
| Claude Sonnet 5.5 | 1 296 | ≈ 0,010 (2,00/10,00) | idem |
| Gemini 3.8 Flash | ~1 032 (tiles 768 px × 258) | ≈ 0,003 (0,75/3,75; dobra em 01/2027) | [pricing](https://aistudio.google.com/docs/pricing) |
| GPT-5.4-mini | ~1 229 (patches 32 px × 1,2) | ≈ 0,004 (0,75/4,50) | [pricing](https://developers.openai.com/api/docs/pricing) |

Em R$ (câmbio a confirmar no dia): todas as opções de nível rápido ficam **abaixo de R$ 0,10 por foto**; o nível avançado ~R$ 0,05–0,10. Custo não é o gargalo; precisão e latência são.

## APIs especializadas (avaliadas, não recomendadas agora)
LogMeal (créditos, preço não público, porção em g não confirmada), Passio Nutrition-AI (US$ 99/1M tokens, cobertura PT não confirmada), Foodvisor (venda direta), Calorie Mama (sem API). Nenhuma com evidência de cobertura brasileira; só reconsiderar se o benchmark próprio falhar em pratos brasileiros.

## Modelos abertos para o benchmark offline (não para o app)
SAM 2 (Apache 2.0), SAM 3 (licença Meta própria, revisar), Depth Anything 3 (Small/Base e **DA3METRIC-Large Apache 2.0**), FoodSAM (Apache 2.0, 46 mIoU FoodSeg103), Nutrition5k (CC BY 4.0, 5 006 pratos com massa e kcal por ingrediente) como sanidade de método de porção.

## Protocolo do benchmark (executar na onda 3, após aprovação e com o dataset de `21`)
1. Mesmo conjunto `dev` (60 refeições) para todos os modelos; mesmo prompt `nv3-p1` e schema; temperatura mínima.
2. Métricas de `22`: F1 de reconhecimento, omissões, MAE g e kcal, acerto de marca/variante, OCR de rótulo (campos certos/legíveis), consistência (3 repetições), latência p50/p95, custo real medido, falhas de schema.
3. Decisão por **custo × erro**: nível rápido = menor MAE kcal entre os ≤ US$ 0,003; nível avançado = menor MAE entre todos, se reduzir MAE ≥ 15 % relativo ao rápido.
4. Nunca escolher por reputação; registrar resultado em `bench/vision-<modelo>-<data>.md`.
5. Repetir no conjunto `test` só uma vez, no fim, para o número reportado.

## O que já dá para afirmar sem benchmark
- Paralelizar a resolução dos itens (hoje sequencial) derruba o p50 da foto de ~13 s para a soma de 1 chamada de modelo + 1 rodada de busca (~3–5 s). Independente do modelo.
- Structured outputs (JSON schema no SDK) eliminam o `regex {…}` + `JSON.parse` e as falhas de parsing.
- Múltiplas imagens por chamada são suportadas por todos os providers listados (modo Precision viável sem nova infraestrutura).
