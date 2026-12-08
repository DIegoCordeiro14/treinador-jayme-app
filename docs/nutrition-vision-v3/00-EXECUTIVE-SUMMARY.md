# 00 — Sumário executivo · Nutrition Vision 3.0 (Etapa 1: auditoria, lacunas, arquitetura, mockups, plano)

**Data:** 2026-12-08 · **Baseline efetiva:** `64dab82` (= `ebe3568` em código) · **Nada foi alterado em `src/`, nenhuma migração aplicada, nenhum push.** Esta pasta contém só documentação, SQL de diagnóstico/proposta, fixtures, scripts de benchmark/teste e o protótipo.

## O que está confirmado (e fica)
Busca paralela base × Open Food Facts no endpoint novo; variantes de consulta; líquidos por 100 ml; produto sem energia descartado; cache `open_food_facts`; `pickBest` que não chuta; estimativa IA rotulada e nunca gravada; motor determinístico único (a IA não dá kcal); consentimento de foto e bucket privado; fila offline idempotente; portão do Coach; metas estáveis. Testes atuais verdes (`test:food-search`, `test:nutrition`).

## O que a auditoria encontrou (evidência em cada doc)
| Achado | Gravidade | Doc |
|---|---|---|
| Seed TACO entrou **só a parte 1**: banco com 446 alimentos (249 `edn_base` + 197 `taco`), não 840. Partes 2 e 3 pendentes (você cola) | alta (dados) | `03` |
| Policy `foods_insert_off_cache` deixa **qualquer usuário autenticado** gravar nome/macros arbitrários visíveis a todos | **alta (segurança)** | `25`, `sql/PROPOSAL_nv3_01` |
| Motor troca a kcal oficial por 4-4-9 quando divergem (NU-22): **vinho 150 ml = 16 kcal** em vez de ~128; viola a regra "não substituir energia oficial" | alta (precisão) | `13`, teste I1 |
| `ml` tratado como `g` sem densidade (150 ml de arroz = 150 g) | média | `13`, I3 |
| Medidas caseiras universais (colher 15 g para arroz e para azeite) | média | `13`, I5 |
| Matcher: "bebida energética monster" → **Monster Cookies** (biscoito) vence a bebida; sem a variante no pool, "monster ultra" → **Monster Original 48 kcal**; "Água Com Gás" sai em g | alta (cenário canônico) | `12`, `bench/`, M1–M3 |
| Latência real da foto: p50 **12,9 s**, p95 15,9 s — resolução dos itens em série (ganho imediato ao paralelizar) | média | `04`, `24` |
| Proveniência perdida: `food_logs` não guarda fonte nutricional nem método da quantidade; todo consumidor dos motores soma totais como fato; Snapshot marca nutrição como `high` sempre; preferências aprendem a própria estimativa da foto | média | `04`, `16`, `20` |
| Coach: `daysLogged` conta timestamps, não dias; "hoje" em UTC no Hub e local na tela | baixa–média | `20` |
| Providers Gemini (`gemini-1.5-flash`, desligado 09/2025) e OpenAI (`gpt-4o-mini`, deprecado) desatualizados; Haiku 4.5 com aposentadoria anunciada | média | `15` |
| Não existem: código de barras, OCR, multi-foto, escala/utensílios, receitas, densidade, parte comestível, perguntas de alto impacto, confiança por dimensão | lacunas de produto | `07`–`11`, `17` |

## Baseline objetiva medida
Busca OFF: p50 250 ms, p95 262 ms (warm), 24/24 consultas com candidato. Foto: p50 12,9 s. Casos: 6 falhas documentadas em `scripts/nutrition/test-nutrition-invariants.ts` (marcadas GAP, suíte não quebra). Reconhecimento/peso/kcal: **sem baseline** até existir o dataset pesado (`21`); harness pronto (`bench-vision.ts --dry`).

## Arquitetura proposta (resumo)
1. **Catálogo com qualidade e proveniência** (`05`, `06`): colunas de código de barras/país/data/verificação/estado/parte comestível/densidade; Food Quality Engine antes de gravar; RPC validada substitui a policy aberta; hierarquia de fontes por tipo de alimento (TACO/TBCA naturais · código de barras/marca/variante industrializados · receita pessoal · estimativa por último); TBCA só com autorização; OFF com atribuição e cache identificado.
2. **Matcher contextual** (`12`): evidências ponderadas (código, termos, variante, categoria, preparo, marca, qualidade, histórico); conflito de variante/categoria bloqueia; ambiguidade devolve 2 opções.
3. **Contrato multimodal + prompt `nv3-p1`** (`14`): schema zod com marca/variante/embalagem/regiões/faixa/método/confianças qualitativas/perguntas/limitações/`labelText`; IA interpreta, motor calcula; inferência adaptativa rápida/avançada; benchmark antes de escolher modelo (`15`).
4. **Portion engine** (`10`, `11`): métodos pesado > embalagem > medida caseira por alimento > volume com escala > visual; escala known/calibrated/approximate/unavailable; Meus Utensílios; parte comestível; rendimento cru↔cozido; faixa plausível rotulada.
5. **Cálculo** (`13`): energia da fonte preservada (Atwater só verifica), g↔ml só com densidade, dupla contagem detectada, validação no backend.
6. **Aprendizado sem contaminação** (`16`): correções com método e peso; aceitar ≠ corrigir; catálogo intocado.
7. **Integração EDN** (`20`): confiança real no Snapshot/StateV2; dias parciais fora de aderência e calibração; Coach explica sem alterar valores.
8. **Experiência APEX** (`18`, `19`, `prototype/index.html`): 25 telas navegáveis, celular e web, tokens do design system, PT-BR direto.

## Entregáveis desta etapa
`00–29` + `11` (CSV densidades) + `22` (CSV baseline × meta) · `prototype/index.html` (85 KB, 25 rotas) · `sql/diagnostico-foods.sql` + 3 `PROPOSAL_nv3_*.sql` · `fixtures/` (casos de matching, variantes Monster, esquema e exemplo do dataset) · `scripts/nutrition/bench-food-search.ts`, `bench-vision.ts`, `test-nutrition-invariants.ts` · `bench/` com resultados.

## Decisões que só você toma (Onda 0 do `26`)
1. Colar TACO partes 2 e 3. 2. Aprovar a migração 01 (fecha a brecha de segurança). 3. TBCA: decidido — uso não comercial com citação (seed `nv3_05`). 4. Modelo rápido/avançado (confirmar IDs/preços oficiais no dia). 5. Quem produz o dataset pesado e quando.

Nenhuma onda de implementação começa sem sua aprovação explícita.
