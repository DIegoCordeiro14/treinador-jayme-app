# 04 — Auditoria do pipeline alimentar atual (como está em `64dab82`)

## Fluxo real, da captura ao estado do atleta

```
[Foto | Voz (Web Speech API) | Texto | Busca manual | Template]      meal-logger.tsx (cliente)
        │ foto: canvas → JPEG ≤1280 px q0,82 (HEIC ok) · consentimento 1ª vez
        ▼
POST /api/nutrition/analyze-meal  ── Claude Haiku 4.5 (claude-haiku-4-5-20251001), 1 imagem, max_tokens 700
        │ saída: items[{candidate_name, estimated_quantity, unit, preparation, confidence}], description, notes
        │ (sem kcal, sem marca, sem variante, sem alternativas, sem faixa, sem código de barras, sem região)
        ▼
para cada item, SEQUENCIAL:  GET /api/nutrition/foods?q=candidate_name  → pickBest(score ≥ 0,5) | null
        │ (base Supabase ilike + OFF search-a-licious em paralelo; cache do OFF em public.foods)
        ▼
Revisão na tela: quantidade (número + unidade g/ml/un/colher/…), preparo (4 opções), trocar por alternativa,
"sem base — buscar online" (+ estimativa IA rotulada), "+ azeite / molho / bebida" fixos
        ▼
calculateMeal() no CLIENTE (mesmo motor da API)  → insertOrQueue('food_logs') com id client-side (fila offline)
        │ side effects: user_food_preferences (quantidade habitual = a confirmada, mesmo se só estimada),
        │ user_meal_templates (assinatura), nutrition_vision_events, foto no bucket privado se consentiu
        ▼
Consumidores: nutricao/page, dashboard, today-meals, athlete-metrics-collector → CurrentAthleteSnapshot,
athlete-360 → AthleteState V2 (nutritionToday, adherence.nutrition), autopilot (aderência/decisão),
consistency, calibration, athlete-context → Coach IA, evolution/progress intelligence
```

## Componentes efetivamente usados (verificados)

| Capacidade do briefing | Existe? | Onde | Observação |
|---|---|---|---|
| Reconhecimento por fotografia | sim | `analyze-meal/route.ts`, `meal-logger.tsx` | 1 foto; `<input type=file capture=environment>` (sem plugin Capacitor Camera) |
| Voz | sim | `onVoice()` Web Speech API pt-BR | depende do WebView; sem fallback nativo |
| Texto | sim | mesmo endpoint com `text` | |
| Busca manual | sim | `/api/nutrition/foods` | debounce 300 ms |
| Upload / câmera Android | parcial | input file do WebView | sem EXIF handling explícito (canvas descarta orientação em alguns WebViews), sem multi-captura |
| Processamento multimodal | mínimo | 1 chamada Haiku | sem validação de qualidade da imagem, sem schema zod na resposta (regex `{…}` + `JSON.parse`) |
| Open Food Facts | sim | `searchOpenFoodFacts` | sem consulta por código de barras |
| TACO | parcial | 197/590 no banco | |
| Catálogo interno | sim | `edn_base` 249 | convenção de porção mista |
| Correspondência | sim | `pickBest` | ver `12` para falhas (Monster Cookies) |
| Cálculo | sim | `nutrition-calculation-engine.ts` | determinístico; falhas em `13` |
| Registro | sim | client-side `insertOrQueue`; `/log-meal` existe mas não é usado pela UI | |
| Nutrition Autopilot | sim | `nutrition-autopilot.ts`, `/api/autopilot` | ingestão só **bloqueia** ajustes (NU-09), nunca os dirige |
| Calibração metabólica | sim, só exibição | `/api/nutrition/calibration` | `runNutritionDailyCycle` só em testes/simulação |
| Athlete Data Hub | sim | `athlete-metrics-collector.ts`, `current-athlete-snapshot.ts`, `metric-catalog.ts` | nutrição entra como soma do dia com `confidence:'high'` fixa |
| AthleteState V2 | sim | `athlete-os/athlete-state-2.ts` | `nutritionToday` sem proveniência; `adherence.nutrition` é score de dias registrados |
| CurrentAthleteSnapshot | sim | `MetricCell {value, unit, source, measuredAt, confidence, ageDays, isStale}` | estrutura certa, valor de confiança errado para nutrição |
| Coach IA | sim | `athlete-context.ts` `[NUTRIÇÃO]` | só médias; sem itens, confiança ou foto; nenhuma ação escreve `food_logs`/metas |
| Receitas | não | `user_meal_templates` é só "refeição habitual" por assinatura de nomes | |
| Utensílios / escala | não | — | |
| Código de barras / OCR | não | — | |
| Densidade / parte comestível | não | `HOUSEHOLD_GRAMS` universal | |

## Problemas encontrados no pipeline (além dos de `02`)

| # | Onde | Problema | Impacto |
|---|---|---|---|
| P1 | `meal-logger.tsx` `analyze()` | resolução de itens em série | p50 12,9 s por foto (telemetria real); paralelizar derruba para ~3–5 s |
| P2 | `meal-logger.tsx:119` | item da IA sem correspondência fica `calories: 0`; o botão "Confirmar" é desabilitado, mas o atleta pode **remover** o item e salvar a refeição incompleta sem aviso | subnotificação silenciosa |
| P3 | `athlete-context.ts:424` | `daysLogged = new Set(logged_at)` conta **timestamps**, não dias → aderência inflada, média kcal por lote | Coach vê "14/14 dias" com 3 dias reais |
| P4 | `metric-catalog.ts:100-107` | `sourceConfidenceFor('calories','nutrition') = 'high'` sempre | foto estimada vira dado de alta confiança no Hub |
| P5 | `today-meals.tsx:38` | editar quantidade escala macros linearmente sem teto de 1500 g, sem rever `confidence`/`source`, sem refazer preparo | provêniencia perdida após edição |
| P6 | `today-meals.tsx:47` | excluir item não remove a foto do bucket | fotos órfãs (privadas, mas retidas) |
| P7 | `athlete-metrics-collector.ts:95`, `athlete-360` | "hoje" pela data **UTC**; `nutricao/page` e `dashboard` pela data local | após 21h (BRT) o Hub e a tela divergem |
| P8 | `autopilot/route.ts` | dia com 1 refeição conta como dia registrado e como dia "fora da meta" → 3–4 dias assim disparam `low_adherence` e bloqueiam ajuste legítimo | estimativa parcial muda decisão |
| P9 | `meal-logger.tsx` `save()` | toda refeição chama `/api/autopilot`, que persiste a **primeira** meta sem confirmação (`autopilot:397-403`) | não é dirigido pela refeição, mas é escrita sem portão |
| P10 | `analyze-meal/route.ts` | resposta do modelo sem validação zod; `confidence` numérica arbitrária do modelo (percentual não calibrado) | viola BLOCO 51 |
| P11 | `food-search.ts` `isLiquid` | regex `\b[aá]gua` sem `u`/sem `stripAccents` → "Água Com Gás" sai em **g** | unidade errada em líquidos acentuados |
| P12 | `food-search.ts` `rankFoods` | desempate por `completeness` favorece sólido com proteína/gordura: "bebida energética monster" → **Monster Cookies 130 kcal** vence Monster Energy (bench ao vivo) | correspondência errada no cenário canônico |
| P13 | `food-search.ts` `pickBest` | limiar 0,5 aceita casamento só pela marca em consultas de 2 tokens: se a variante Zero/Ultra faltar no pool, o **Original 48 kcal** passa | viola BLOCO 14 |
| P14 | `nutrition_vision_events` | `items_corrected` nunca gravado; sem `model`, `prompt_version`, `mode` | sem observabilidade de correções |
| P15 | `offline-queue` + `/log-meal` | caminho cliente é idempotente (id + 23505); o endpoint `/log-meal` não tem id de cliente | duplicidade possível se alguém usar a API |
| P16 | `delete-account/route.ts:48-67` | `list(limit:1000)` sem paginação | > 1000 fotos ficam órfãs |

Observação: o agente de auditoria levantou a hipótese de `target_protein_g` não existir em `food_logs` (select em `athlete-context.ts:263`). **Verificado no esquema real: a coluna existe** (`food_logs.target_protein_g numeric`). Não é bug.

## O que está certo e deve ser preservado

- IA não dá kcal; motor determinístico único para todos os canais (foto/voz/texto/manual) — a arquitetura certa já existe.
- Consentimento antes da 1ª foto; bucket privado; RLS própria em todas as tabelas de usuário.
- Fila offline com id client-side e tolerância a `23505`.
- `pickBest` não chuta o 1º resultado; estimativa IA nunca entra no catálogo.
- Portão de confirmação do Coach: nenhuma ação altera `food_logs` ou metas.
- Estabilidade de metas (deadband 75 kcal/3 %, intervalo 14 d, passo limitado, piso TMB) — uma refeição não move meta.
