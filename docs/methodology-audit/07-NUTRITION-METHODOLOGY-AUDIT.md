# 07 — Auditoria metodológica: NUTRIÇÃO

Commit auditado: `afdae17` (main). Escopo: motores `src/lib/edn/nutrition-*`, energia (adaptive, metabolic-calibration, fueling, cardio-energy, activity-impact), peso/composição (weight-intelligence, recomposition-plateau), comportamento alimentar (food-behavior, food-consistency), `athlete-os/nutrition-state`, rotas `/api/autopilot`, `/api/nutrition/**`, `/api/generate-nutrition`, `/api/nutrition-coach`, `meal-logger.tsx` e a tela `/app/nutricao`.
Lacunas detalhadas: `_parts/gaps-nutrition.csv` (NU-01 a NU-31).

## 1. Fontes e classificação

| Fonte | Status | Uso aqui |
|---|---|---|
| Curso EDN (Drive), Instagram | INACESSÍVEL | nenhum número pôde ser confirmado como JAYME_EXPLICIT |
| Fonte secundária (resumo para assistente, sem aula/timestamp) | disponível | proteína 1,6–2,2 g/kg; carbo 40–50%; gordura 15–30%; superávit controlado para naturais → **JAYME_INFERRED (a confirmar)** |
| `edn-methodology` registry | sem nenhuma regra de nutrição | NU-31 |
| `docs/EDN_METHODOLOGY_AUDIT.md:15` | classifica `nutrition-autopilot` como "COMPLIANT (fonte única)" | **contestado** — 4 rotas montam entradas diferentes (NU-02/NU-03) |

Todos os demais parâmetros (fator de atividade, −18%/−15%/+10%/+12%, 25% de gordura, 2,4 g/kg na definição, 40 ml/kg de água, 7700 kcal/kg, limiares de kg/semana) são **EDN_ENGINEERING** — números de engenharia, não "números do Jayme".

## 2. Mapa de motores: decide × exibe × morto

| Motor | Quem chama | Papel real |
|---|---|---|
| `nutrition-autopilot.computeNutritionTargets` | autopilot, generate-nutrition, nutrition-coach, calibration, athlete-360, score-history | **decide** a meta (único cálculo de kcal/macros) — mas cada rota monta a entrada de um jeito |
| `nutrition-decision-engine` | autopilot (+ nutrition-state) | **só exibe** + telemetria; nunca altera a meta |
| `metabolic-calibration-engine` | `/api/nutrition/calibration` → `MetabolicCalibrationCard` | **só exibe**; `suggestedTdee` nunca é aplicado |
| `nutrition-intelligence` (ciclo, demanda, recuperação, endurance, simulação, momento) | autopilot, nutrition-coach | exibe |
| `nutrition-condition-adjust` | autopilot | `reduceDeficit`/`prioritizeRecovery` só exibidos; só a penalidade de recuperação entra na decisão |
| `nutrition-confidence-system` | autopilot | exibe + entra na confiança da decisão |
| `nutrition-calculation-engine` | `meal-logger.tsx` (cliente) | **decide** os valores gravados em `food_logs` |
| `weight-intelligence` | tela nutrição | exibe |
| `food-consistency-engine` | `/api/nutrition/consistency` | exibe |
| `recomposition-plateau-engine` | evolution-intelligence | exibe (outra frente) |
| `cardio-energy-engine` | running-tracker | exibe kcal da corrida; não entra na meta |
| `adaptive-energy-engine`, `fueling-engine`, `food-behavior-engine`, `nutrition-adherence-engine`, `nutrition-simulation-engine`, `nutrition-training-demand` | **ninguém em `src/`** (só `scripts/test-*`) | **código morto** |
| `/api/nutrition/log-meal` | ninguém (o cliente grava direto) | **rota morta** |

## 3. Cálculo energético

| Item | Implementação | Veredito |
|---|---|---|
| TMB | bio.TMB do aparelho → Katch-McArdle (370 + 21,6·MM) → Mifflin-St Jeor | Katch e Mifflin corretos (testes P1, P2). TMB da balança rotulada como "medida" (NU-25). Sem altura/idade, usa 175 cm/30 anos em silêncio (NU-26) |
| Massa magra com bioimpedância | `lean_mass_kg` ou peso·(1−BF) | implementado e validado (P2: TMB 1765 = Katch com 64,6 kg) |
| Fator de atividade / NEAT | 1,2 + min(0,25; 0,04·treinos) + trabalho (0,05/0,12) | NEAT só via `work_type`; sem passos/wearable |
| Cardio | +min(0,12; km/100) **ou** frequência do perfil (exclusivos) | **sem dupla contagem** (P4: AF 1,40 com e sem frequência). Mas subestima volume alto: 40 km/sem → +199 kcal/dia vs ≈364 líquidos (55%) (NU-13). Semana-calendário faz a meta **cair** após a 1ª corrida (2284 → 2251) (NU-14) |
| TEF | não modelado à parte (embutido no fator) | parcial |
| Wearable (kcal ativas) | não usado no TDEE | sem dupla contagem hoje; sem individualização. `cardio-energy` usa MET **bruto** (inclui repouso) — se for somado a TMB×AF no futuro, conta repouso 2× (NU-17) |
| Ativas × totais × estimadas | só `cardio-energy` rotula a origem; nada disso entra na meta | parcial |
| Consistência entre rotas | autopilot (km semana + peso canônico), coach (km de **14 dias** como semanal), generate-nutrition e calibration (sem treino) | **incorreto**: 231 kcal de amplitude para o mesmo atleta; generate-nutrition grava no perfil sem confirmação (NU-02, NU-03) |

## 4. Macros e metas (teste `nutrition-invariants.ts`)

| Perfil | Meta (kcal) | P g/kg | Gord. % | Carbo % | 4/4/9 | Observação |
|---|---|---|---|---|---|---|
| P1 hipertrofia 70 kg | 2504 (+10%) | 2,00 | 25,2 | **52,6** | 0,1% | superávit controlado OK |
| P2 corte 95 kg BF 32% (Katch) | 1911 (−18%) | 2,00 | 25,0 | **35,4** | 0,1% | 2,94 g/kg de massa magra |
| P2b definição 95 kg BF 18% | 2303 (−15%) | **2,40** | 25,0 | **35,4** | 0,0% | acima da faixa |
| P3 recomposição c/ bio | 2094 (−150) | 2,20 | 24,9 | 41,5 | 0,0% | TMB do aparelho 1650 vs Katch 1752 |
| P4 corredor 40 km/sem | 2317 (manut.) | 1,80 | 22,1 | **56,1** | 0,0% | 4,6 g/kg carbo; cardio 55% coberto |
| PX 150 kg fem. definição | 2131 | **2,40** | 24,9 (0,39 g/kg) | **7,5** | 0,0% | proteína = 67,6% das kcal |
| PY 48 kg fem. corte | **996 < TMB 1013** | 2,21 | 25,3 | **32,1** | 0,0% | sem piso calórico (NU-01) |
| PX + meta confirmada 1500 | 1500 | 2,40 | — | 0 | **+21%** | `withConfirmedTarget` não fecha (NU-12) |

- **Fecha 4/4/9 ±5%**: sim em `computeNutritionTargets` e nos 3 day types (21/21); **não** em `withConfirmedTarget` quando o carbo zera.
- **Negativos**: nenhum nas metas (carbo tem clamp em 0 — que é justamente o que quebra o fechamento).
- **Proteína**: sempre sobre peso total; 2,4 g/kg na definição (fora de 1,6–2,2) e sem ajuste para obesidade (NU-10).
- **Carbo 40–50%**: 5 de 7 perfis fora; carbo é o resto da conta (NU-11). A faixa vem de fonte secundária — confirmar antes de virar regra.
- **Gordura 15–30%**: sempre 25% (22% performance); sem piso em g/kg (0,39 g/kg em PX).
- **Superávit para naturais**: +10% (máx. 350) hipertrofia, +12% (máx. 400) lean bulk; alerta de bulk > 0,6 kg/sem. Coerente com "superávit controlado" (JAYME_INFERRED); limiares em kg absolutos, não % do peso (NU-28).

## 5. Autopilot e calibração (teste `nutrition-autopilot-sim.ts`)

Simulação reproduzindo as rotas (peso canônico = última pesagem; tendência = última − primeira em 30 dias; `periodDays` fixo 30; calibração 28 dias). Atleta 95 kg, objetivo emagrecimento, pesagem diária.

| Cenário (90 dias) | Mudanças de meta | Faixa da meta | Trocas de diagnóstico | Dias com ação ≠ manter | TDEE calibrado (ingestão constante) | `applyAdjustment` alterna |
|---|---|---|---|---|---|---|
| Favorável −0,5 kg/sem, ruído ±0,4 | 78 | 1927–2001 | 0 | 0 | 2280–2638 | 31× |
| Estagnação, ruído ±0,4 | 81 | 2017–2025 | 33 | 67 (plateau) | 2110–2468 | 37× |
| Oscilação hídrica ±1,2 | 84 | 2008–2034 | 43 | 34 | 1670–2770 | 38× |

Leitura:
1. **O autopilot não fecha o ciclo** (NU-04): 67 dias em "platô → recalcular metas" e a meta continua 2017–2025 kcal. Recalcular a fórmula devolve o mesmo número; calibração e decisão nunca alteram a meta.
2. **A meta muda quase todo dia** por ruído de pesagem (saltos de 7–23 kcal) e cada mudança vira "pendente de confirmação" porque a comparação é por igualdade estrita (NU-05). Não há histerese, intervalo mínimo nem histórico de ajustes.
3. **1 ponto isolado muda a leitura** (NU-06): +2,2 kg no último dia → `progressing` → `plateau` com `adjustmentAllowed=true`; +1,8 kg → TDEE observado 2500 → 2005 kcal e `applyAdjustment` false → true.
4. **A calibração tem os mínimos certos** (≥10 dias registrados, ≥14 de janela, aderência ≥60%; recusa no perfil de baixa aderência), mas usa só as pontas da janela: amplitude de 358 a 1100 kcal só por ruído (NU-07).
5. **Período fixo de 30 dias**: −1,2 kg em 3 dias reais é lido como −0,28 kg/sem → "progredindo" (NU-08).
6. **Aderência**: registro baixo → `low_adherence` (OK). Mas `targetAdherence` é sempre `null` na rota e o motor por macro está morto, então quem registra tudo e come acima recebe "recalcular metas" (NU-09).

Entradas efetivamente usadas pela decisão: objetivo ✔, tendência de peso ✔ (frágil), BF (2 bioimpedâncias, sem n mínimo) ✔, massa magra ✘ (sempre null), força/volume ✔, cardio ✔ (só no ramo de baixa disponibilidade energética), recuperação ✔ (HRV/sono sempre `unknown`), aderência de registro ✔, ingestão real ✘, histórico de ajustes ✘, qualidade dos dados ✔ (confiança). Condição física e "baixa recuperação" geram texto ("suba para manutenção calórica"), mas não mudam o número (NU-15).

## 6. Registro multimodal (teste `meal-calc-checks.ts`)

| Requisito | Situação |
|---|---|
| IA só identifica e estima porção; o motor calcula | **OK** — o prompt de `analyze-meal` proíbe kcal/macros; o cliente busca o alimento na base e calcula com `calculateMeal` |
| Confirmação/correção antes de gravar | **OK** (leitura do código) — lista editável (alimento, quantidade, unidade, preparo); bloqueia salvar item sem base (kcal 0) |
| Foto nunca exata nem usada sozinha para decidir | **OK** — faixa ±15% exibida para foto; nenhum motor consome a foto. Mas a incerteza não chega aos totais gravados nem à calibração (NU-21) |
| Cálculo de preparo | **Incorreto** — "frito" multiplica proteína (48 → 64,8 g); alimento já frito + preparo frito conta 2× (312 → 421 kcal) (NU-18) |
| Unidades | "colher"/"colher de sopa" (texto livre da IA/voz) viram gramas: 2 colheres de sopa de arroz = 3 kcal (NU-19) |
| Validação | quantidade negativa (−256 kcal), 5 kg de arroz e item do Open Food Facts com kcal incoerente com 4/4/9 são aceitos (NU-20) |
| Persistência | o cliente calcula e grava direto em `food_logs`; `/api/nutrition/log-meal` é rota morta; servidor não revalida (NU-22). Calibração/consistência agrupam por `logged_at` UTC, não `log_date` (NU-23) |
| Atualização de metas após registro | não altera metas (correto); comparação ±15% com a meta vigente. Heatmap usa proteína = kcal×0,075, não a meta do autopilot (NU-24) |
| Restrição alimentar | **ausente** em motores, perfil e prompts (NU-27) |

## 7. Placar de requisitos (44)

| Status | Qtde | Requisitos |
|---|---|---|
| Implementado e validado | 11 | Mifflin; Katch com massa magra; cardio sem dupla contagem (km × frequência); gordura 15–30%; metas sem negativos; superávit controlado; usa objetivo; baixa aderência de registro bloqueia ajuste; IA não fornece macros; confirmação antes de gravar; foto não usada sozinha para decidir |
| Parcial | 15 | TMB do aparelho; fator de atividade/NEAT; TEF; ativa×total×estimada; mínimos da calibração; proteína na faixa; fechamento 4/4/9 (falha em `withConfirmedTarget`); detecção de corte agressivo; uso de composição; uso de força; uso de cardio; uso de recuperação; qualidade dos dados; incerteza do registro; persistência |
| Incorreto | 9 | defaults silenciosos; cardio em volume alto; fonte única entre rotas; robustez a ruído; carbo 40–50%; aderência × meta inadequada; 1 ponto de peso; preparo/unidades; datas UTC |
| Ausente | 8 | kcal ativas do wearable; calibração aplicada; proteína por massa magra/obesidade; piso calórico e de gordura; ajuste da meta pela tendência; histerese/intervalo/histórico; ajustes graduais; restrição alimentar |
| Não verificável | 1 | origem EDN (curso) dos parâmetros de nutrição |

## 8. Testes executados (`npx tsx`, sem banco/rede)

| Arquivo | Resultado |
|---|---|
| `scripts/methodology-audit/nutrition/nutrition-invariants.ts` | 71 PASS · 16 FAIL · 18 INFO (87 verificações) |
| `scripts/methodology-audit/nutrition/nutrition-autopilot-sim.ts` | 2 PASS · 13 FAIL · 11 INFO (15 verificações) |
| `scripts/methodology-audit/nutrition/meal-calc-checks.ts` | 1 PASS · 7 FAIL · 6 INFO (8 verificações) |

Os FAIL são os achados (comportamento atual ≠ esperado); nenhum teste falhou por erro de execução.

## 9. Prioridades

| P | IDs |
|---|---|
| P0 | NU-01 (meta abaixo da TMB, sem piso), NU-02 (generate-nutrition sobrescreve a meta sem confirmação e com outro TDEE) |
| P1 | NU-03, NU-04, NU-05, NU-06, NU-07, NU-08, NU-09, NU-10, NU-12, NU-13, NU-15, NU-18 |
| P2 | NU-11, NU-14, NU-16, NU-17, NU-19 a NU-29 |
| P3 | NU-30, NU-31 |

Ordem sugerida: (1) builder único de entrada + piso calórico (NU-02/03/01); (2) série de peso robusta com span real (NU-06/08) → histerese/cooldown (NU-05) → ajuste gradual a partir do TDEE calibrado (NU-04/07); (3) aderência por macro na decisão (NU-09); (4) proteína/carbo (NU-10/11/12) depois de confirmar a regra com o dono; (5) cálculo de refeição (NU-18/19/20/22).

## 10. Não verificado

- Origem EDN de qualquer número (curso/Instagram inacessíveis).
- Comportamento em runtime das telas, do fluxo de confirmação e do modo offline (sem rodar o app); dados reais do banco.
- Deduplicação de corridas importadas do wearable em `cardio_sessions` (afeta `cardioKmWeek`; fora do código desta frente).
- Qualidade da base `foods` e da identificação por IA (precisão de porção/alimento).
