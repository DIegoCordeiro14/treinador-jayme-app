# 11 — Auditoria de Integração entre Domínios e Orquestração

Commit `afdae17`. Testes: `scripts/methodology-audit/integration/01..08` (50 verificações; saída em `_parts/integration-tests-output.txt`).
Classe: **EDN_ENGINEERING**. Princípios de interferência treino concorrente e disponibilidade energética são **SCIENTIFIC_COMPLEMENT** (ex.: interferência do treino concorrente — Wilson et al., 2012, meta-análise; baixa disponibilidade energética/RED-S — Mountjoy et al., 2018, consenso COI). A hierarquia de decisão pedida (segurança > disponibilidade > objetivo > recuperação > estímulo > energia > secundários > preferências > conveniência) é **EDN_ENGINEERING** (proposta da auditoria), não regra do Jayme.

## 1. Resultado dos cenários sintéticos (motores reais)

| Cenário | Verificações | Coordenadas | Não coordenadas | Achado principal |
|---|---|---|---|---|
| 01 Déficit + volume alto + cardio alto + sono ruim | 7 | 2 | 5 | `decide()` manda **descanso + reduzir calorias + reduzir cardio** com recuperação crítica (35/100) — aprofunda o déficit na pior hora (IN-01c). AOS não emite decisão nutricional (IN-01d). Nenhuma saída nomeia a carga combinada (IN-01g). |
| 02 Restrição de joelho com corrida/agachamento no plano | 10 | 1 | 9 | Coach aplica agachamento com joelho em reabilitação; 3 rotinas de segurança dão 3 respostas para corrida (restricted/caution/allow); NBA = "Treino de hoje". |
| 03 Bioimpedância inconsistente | 7 | 0 | 7 | Leitura incoerente aceita; salto 25→8 %G "valid"; uma medição troca o objetivo do treino. |
| 04 Wearable ausente | 5 | 1 | 4 | Sem dado → recuperação "good" (75); mesma pessoa = 52 "low" no pré-treino × 79 "good" na Central (IN-04d). |
| 05 Conflito de fontes de peso | 3 | 0 | 3 | 2 pesos (81,4 e 85) entre 7 consumidores. |
| 06 Retorno após 45 dias | 5 | 0 | 5 | recovery-engine = 98 "excellent", "totalmente recuperado" → `increase_load` e pré-treino `progress`; o contexto do Coach diz 40 (baixa) para o mesmo atleta. |
| 07 Mudança de objetivo | 4 | 0 | 4 | 4 normalizadores divergentes; `set_goal` não propaga e a mensagem afirma recálculo. |
| 08 Portão do Coach / idempotência | 9 | 1 | 8 | Portão ok; `create_deload` duas vezes perde as séries originais (5→3→2, `pre_deload_sets` 5→3). |
| **Total** | **50** | **5** | **45** | 13 das 45 são verificações estruturais (ausência de campo/ligação constatada por leitura, marcadas como tal no script); 32 são saídas medidas dos motores. |

## 2. Fluxos entre domínios

Legenda: **Dado** = o que é compartilhado; **Evento** = gatilho de reavaliação; **Decisão** = quem decide com o dado.

| Fluxo | Dado compartilhado (real) | Evento de reavaliação | Coordenação | Lacuna |
|---|---|---|---|---|
| Perfil → Treino | `profiles` lido direto em `generate-workout` (objetivo com override por %G, experiência, sono/estresse **declarados**, `cardio_frequency` declarada) | Nenhum — só ao gerar | Parcial | Recuperação fixa `'good'` (`generate-workout:212,461`); `recoveryScore/acwr/avgRir: null` no orçamento v3 (`:529`); peso da bio antiga. |
| Perfil → Nutrição | `computeNutritionTargets` com peso canônico (`measurement-resolver`), bio, sessões e km reais | `autopilot` ao abrir telas; recálculo só aplicado na 1ª meta ou com `applyConfirmed` | Boa | Objetivo normalizado por outro normalizador; meta pendente não chega ao Coach (`athlete-context` lê `calorie_target`). |
| Perfil → Cardio | `cardio-intelligence`: idade, prova, FC, condições (via planner defeituoso) | Ao abrir a tela | Parcial | Segurança por região quebrada (SF-02d/e). |
| Perfil → Recuperação | anamnese (sono/estresse/trabalho) + wearable mais recente | Nenhum | Parcial | Wearable sem data na Central/Coach (SF-04c). |
| Treino → Nutrição | sessões 7 d e km → TDEE (`nutrition-autopilot`), `nutrition-training-demand` | Nenhum servidor | Parcial | Volume/RIR não entram no TDEE; ok como estimativa. |
| Nutrição → Treino | **Nenhum** | — | **Ausente** | Gerador, pré-treino e progressão ignoram déficit, fase e aderência. Deload/volume não consideram déficit (IN-01). |
| Treino ↔ Cardio | cardio → `activity_fatigue_signals` (≤ 2 d) vira texto no prompt do gerador; `analyzeConcurrent` na tela de cardio | Nenhum | Parcial | Sinal só como texto livre para a IA; orçamento v3 usa `cardio_frequency` declarada. |
| Nutrição ↔ Cardio | km → TDEE; cardio não lê fase nutricional | Nenhum | Parcial | Em corte, cardio não é limitado pela disponibilidade energética. |
| Recuperação → todos | 3+ cálculos diferentes: `performance-engine` (pré-treino), `athlete-360` (dias=1 fixo), `autopilot` (dias reais), `athlete-context` (fórmula própria), gerador (`'good'` fixo) | Nenhum | **Incorreto** | IN-04d, IN-06d. |
| Evolução → todos | `plan-response` hint no gerador; `decision-outcome` e `recovery-evolution` só exibidos | Nenhum | Parcial | Desfecho de decisões não volta para os motores de decisão. |

## 3. Eventos de ponta a ponta

Há **dois** "barramentos", nenhum reavalia nada no servidor:

1. `src/lib/athlete-os/event-bus.ts` — `EventBus` + `EVENT_PIPELINE` (24 eventos → motores). **Código morto**: zero chamadas a `athleteBus`, `.emit` ou `EVENT_PIPELINE` em `src/` (só `test-aos-extras.js`).
2. `src/lib/athlete-data/athlete-events.ts` — `emitAthleteEvent` dispara `CustomEvent('athlete-event')` no navegador. Emitido por `evolucao/page.tsx` (peso/bio), `nutricao/page.tsx` (peso), `dados/page.tsx`, `action-proposals.tsx` (`COACH_ACTION_APPLIED`). Ouvido por `athlete-central`, `calendario`, `dados` e `fetch-cache` (limpa cache HTTP do cliente). Efeito: **refetch de tela**. `targetsFor()` (mapa de invalidação) não é chamado por ninguém.

Consequências:
- O cache do `AthleteContext` (20 min, memória do processo, `athlete-context.ts:675`) só é invalidado por ações do Coach e por `/api/apply-action`. Peso/bio/condição nova não invalidam → o Coach pode responder com o estado de até 20 min atrás (e de outro processo serverless, indefinidamente até expirar).
- Nenhuma mudança relevante (condição física nova, objetivo, bio) dispara reavaliação do plano de treino, da meta calórica ou do cardio. Só a próxima abertura de tela recalcula o que aquela tela mostra.

## 4. Orquestração

| Requisito | Estado | Evidência |
|---|---|---|
| Existe orquestrador usado para decidir | **Parcial** | AOS `orchestrate()` (`athlete-os/index.ts:125`) só roda em `/api/athlete-360` e o resultado é exibido; gerador, autopilot, pré-treino e Coach não o consultam. `workout-generation-orchestrator-v3` orquestra só a geração. |
| Hierarquia respeitada | **Parcial** | AOS: safety 110 > recovery 100 > injury 95 > overreaching 85 > plateau 70 > training 55 > nutrition 45 > cardio 35. Supressão só de `kind==='increase'`; decisões nutricionais de "reduzir calorias" nunca são suprimidas por recuperação. `decide()` (pré-treino) não tem hierarquia entre recuperação e energia (IN-01c). `detectLimiter` tem a ordem certa, mas só gera texto. |
| Score agregado não esconde violação | **Incorreto** | EDN 360 sem pilar de segurança: 85/100 com `safetyLevel='block'` (SF-02g). Dois scores gerais diferentes: `ctx.scores.overall` (pesos 30/25/20/15/10, inclui meta fixa de 20 km) no Coach × `edn360.overall` (34/24/16/26) na Central. |
| Versão de estado / consistência entre planos | **Ausente** | `stateVersion` é hash de 12 campos sem condições físicas (`athlete-state.ts:62`); planos de treino, metas e cardio não registram de qual estado derivaram. |
| Idempotência | **Incorreto** | `create_deload` e `adjust_volume` acumulam a cada toque (PR-08c/d); o id da proposta (`stamp-i`) não é verificado no servidor. |
| Condições de corrida | **Ausente** | `set_day_exercises` faz `delete` + `insert` sem transação (`workout-actions.ts:157-158`); `autopilot` e `apply-action` escrevem `calorie_target` em paralelo sem versão. |
| Offline | **Parcial** | `insertOrQueue` com id gerado no cliente para bio/peso (idempotente); ações do Coach e metas não. |
| Anti-reprocessamento / histerese | **Ausente** | Nenhum limiar de histerese; cada GET recalcula do zero. `plan-change-budget-engine` (limita trocas a 30%) existe e **não é chamado** (só teste). |
| Dependências circulares | **Não verificável** (busca parcial não encontrou ciclo) | — |

### Caminho paralelo que escreve metas fora do motor
`/api/apply-action` (`ReduceCaloriesCard`/`ApplyDeloadCard` em `evolucao/projection-compare.tsx`) grava `calorie_target = atual − 150` (piso 1200, default 2000) e cria registro em `deloads` (tabela diferente do deload do Coach, `workout_plans.deload_until`). Na próxima abertura, o `autopilot` vê `calorie_target ≠ calculado` e cria pendência para voltar ao valor do motor. Dois donos da mesma meta.

## 5. "Cada motor certo, conjunto excessivo"

Cenário 01 com os motores reais:
- Recuperação: 35 (crítica) — correto isoladamente.
- `goalCalorieAdjustment('fat_loss', 2600)` = −468 kcal — independe de recuperação/cardio.
- `decide()`: descanso **e** reduzir calorias **e** reduzir cardio.
- AOS: reduzir volume hoje; especialização suprimida; **nenhuma** decisão sobre o déficit.
- `decideNutrition`: `recovery_risk → review_recovery` (porque recovery < 45). Com sono ruim mas score 50, cairia em outro ramo: o autopilot passa `hrvTrend`/`sleepTrend` = `'unknown'` fixos (`autopilot/route.ts:286`), e "baixa disponibilidade energética" exige 5 condições simultâneas.
- Gerador de treino: não recebe déficit, recuperação (fixa `'good'`) nem ACWR → pode gerar volume alto.

Nenhum ponto soma déficit + volume + cardio + sono num orçamento único.

## 6. Placar (integração + orquestração)

| Status | Integração (11) | Orquestração (9) | Total (20) |
|---|---|---|---|
| Implementado-validado | 0 | 0 | 0 |
| Parcial | 4 | 3 | 7 |
| Incorreto | 4 | 2 | 6 |
| Ausente | 3 | 3 | 6 |
| Não verificável | 0 | 1 | 1 |

Integração: I1 peso único (incorreto) · I2 recuperação única (incorreto) · I3 treino lê nutrição (ausente) · I4 treino lê cardio real (parcial) · I5 nutrição lê treino/cardio (parcial) · I6 cardio lê musculação/recuperação (parcial) · I7 recuperação → gerador (incorreto) · I8 evolução → motores (parcial) · I9 evento → reavaliação (ausente) · I10 cache invalidado por dado novo (incorreto) · I11 conjunto excessivo detectado (ausente).
