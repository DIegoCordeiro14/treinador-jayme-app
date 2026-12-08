# 24 — Custo e desempenho

## Medido (2026-12-08)

| Operação | p50 | p95 | n | Fonte |
|---|---|---|---|---|
| Busca textual (OFF, 1–2 variantes em paralelo) | 250 ms (warm) / 254 (cold) | 262 / 683 ms | 24×2 | `bench/food-search-baseline.md` |
| Análise por foto (modelo + resolução sequencial dos itens) | 12 947 ms | 15 874 ms | 6 | `nutrition_vision_events` |
| Análise por texto | 7 649 ms | 10 525 ms | 21 | idem |
| Base Supabase (`ilike` em 446 linhas) | não isolado; incluído no total da rota (~1 s reportado anteriormente) | | | |

Não comparar a busca textual (sub-segundo) com a análise multimodal completa: são operações diferentes (BLOCO 66).

## Decomposição estimada da análise por foto hoje
modelo Haiku (1 imagem, 700 tokens) ~3–5 s · N itens × `/api/nutrition/foods` **em série** (~1 s cada, com OFF) · telemetria. Com 4 itens → ~8–9 s só de busca. **Ganho imediato:** `Promise.all` nos itens (−6 s em p50, estimado) e cache da base por consulta repetida.

## Metas (sujeitas a medição em `22`)
foto p50 ≤ 6 s, p95 ≤ 10 s (nível rápido); modo Precision (2 fotos) p95 ≤ 14 s; busca p95 ≤ 700 ms; OCR por modelo incluído na mesma chamada (0 latência extra); barcode on-device < 500 ms.

## Custo operacional (estimativas de `15`)
≤ US$ 0,005/foto no nível rápido; ≤ US$ 0,01 no avançado; segunda opinião limitada a 2 recortes/análise. 30 fotos/dia/atleta → < US$ 0,30/mês/atleta no pior caso. OFF: gratuito, respeitar 10–15 req/min/IP (fila com `p-limit` no servidor; cache em `foods`).

## Resiliência (BLOCO 67)
- Timeouts: OFF 7 s (já), modelo 30 s, barcode v2 5 s.
- Retry: 1 retry só para erro de schema do modelo; 0 para OFF (cai na base).
- Circuit breaker simples por processo para o OFF: 5 falhas/60 s → 2 min só base; `online.attempted=false` na resposta.
- Cache: `foods` (persistente) + memória por processo 60 s para consultas idênticas.
- Idempotência: `analysis_id` por análise; `food_logs.id` client-side (já).
- Rate limit por usuário nas rotas de IA: 20 análises/10 min (middleware existente? verificar `src/lib/api`).
- Sem rede: rascunho local com fotos comprimidas; "análise precisa de internet"; processar depois (tela 25).
