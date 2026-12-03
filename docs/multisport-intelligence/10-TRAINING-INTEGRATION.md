# 10 — Integração com musculação

## 1. Como uma atividade externa chega ao treino hoje

`cardio-intelligence/route.ts` → `computeFatigueState(fatigueActivities)` com `kind:'running'` fixo → `activity_fatigue_signals` (lower/upper/central) → `generate-workout/route.ts:660-668` lê o sinal e injeta no prompt "FADIGA de membros inferiores ALTA por cardio recente — reduzir volume de pernas"; `pre-workout-check` usa `cardioAcwr` (km). É um caminho correto e **único** — a proposta o alimenta melhor, não cria outro.

## 2. O que muda

| Ponto | Hoje | Proposta |
|---|---|---|
| Entrada da fadiga | `kind:'running'` para tudo | `load.dims.muscular{lower,upper,core,grip}` + `systemic` da atividade (motor `09`), com decaimento por `recoveryBaseH` do perfil |
| Sinal persistido | `activity_fatigue_signals(lower, upper, central)` | **+ `core_fatigue`, `grip_fatigue`, `top_contributors jsonb`** (quais atividades e quanto) — migração aditiva |
| Consumo no gerador | nota textual por região | nota + `fatigueState` para `plan-postprocess`/`trimToDuration`: reduz séries do grupo afetado em vez de só avisar; mantém compostos; nunca abaixo de 2 séries |
| Pré-treino | `cardioAcwr` em km | `acwr.internal` (au) + fadiga por região do dia; `adaptive session` passa a dizer **qual** região e por quê ("Jiu-Jitsu ontem: pegada 78/100 — reduzir volume de puxada/remada hoje, manter perna") |
| Seleção de exercícios | não considera fadiga localizada | `exercise-selector`: penalidade por `gripDemand` quando `grip_fatigue ≥ 55`; por impacto quando `jointImpact` acumulado alto; **nunca remove** — rebaixa prioridade e explica |
| Prescrição de carga | sem fadiga | `prescribeLoads` recebe `fatigueByRegion`; com fadiga local ≥ 55 o `targetRir` sobe 1 nas séries do grupo (mesma regra do pré-treino) |
| Deload / periodização | não vê atividades externas | `blockModulation` + `suggestNextBlock` recebem `weeklyLoad.internal` de **todas** as atividades; recuperação baixa com carga externa alta sugere deload antes |
| Volume planejado | `planMuscleVolume` só vê sets de musculação | adiciona `externalDemand[muscle]` (0–1) da semana: alvo de volume cai até 20 % no grupo com demanda externa alta **se** a prioridade declarada não for esse grupo; nunca converte em séries (BLOCO 15) |

## 3. Cenários do BLOCO 15 (como o sistema responde)

| Cenário | Dados | Resposta |
|---|---|---|
| Natação intensa (FC 85 %) antes de costas/ombros | `upper 70`, `systemic 60` | Pré-treino: "superiores com fadiga alta — RIR +1 em puxadas/desenvolvimento; volume −15 %; compostos mantidos". Sem FC/RPE: aviso de confiança baixa e **sem** redução automática. |
| Jiu-Jitsu (rola, 6 rounds) antes de treino com pegada | `grip 90`, `upper 65` | Seleção: rosca/puxada com pegada livre perdem prioridade para variantes com apoio (máquina, straps) **como sugestão**; RIR +1 em terra/remada; o atleta confirma. |
| Boxe intenso antes de superiores | `upper 75`, `systemic 70` | Igual à natação, com `jointImpact` de punho/ombro citado se houver condição física registrada. |
| Funcional intenso antes de perna | `lower 70`, `systemic 65` (funcional usa `musclesInvolved` quando informado) | Perna: −20 % volume, sem intensificação; se `musclesInvolved` não foi informado, demanda vem do perfil médio e a nota diz isso. |
| Futebol antes de perna | `lower 80`, `jointImpact 65`, `eccentric 60` | Perna leve/técnica; agachamento pesado adiado 24–48 h; proposta de trocar a ordem da semana via `proposeConcurrentSchedule` (já existe) com slots multiesporte. |

Em todos: **sem redução automática baseada só no nome** (BLOCO 15). A redução exige intensidade (FC ou RPE) ou duração + tipo de sessão; sem isso, o app informa "atividade registrada sem intensidade — não ajustei o treino; informe o RPE para eu considerar".

## 4. Motor concorrente (`concurrent-training-engine`)

`SessionSlot.kind` (9 valores) → `SessionSlot` passa a carregar `{ modalityId, demand: dims }`. `hardEndurance()` e `LOAD` deixam de ser tabela por kind e leem `demand`: conflito de perna = `lower ≥ 55` a < 24 h de `strength_legs`; conflito de superiores/pegada = novo (hoje inexistente). Slots vêm de `v_unified_activities` + ocorrências planejadas (`14`), não só de `schedule_config`.

## 5. Invariantes (`19`)

- Nenhuma atividade externa cria `session_sets` nem conta em `weekly_sets` do músculo.
- Atividade sem intensidade e sem RPE nunca reduz volume automaticamente.
- Natação nunca gera fadiga de perna acima da de braço.
- Jiu-Jitsu rola → `grip_fatigue` > 55 → prescrição marca puxadas com RIR +1 e a nota cita a fonte.

## Implementado na Fase 2 (2026-12-02)

activity-impact/fatigue-state por perfil sp-1 (core, pegada, meia-vida, BLOCO 15); prescribeLoads.regionFatigue; exercise-suitability (grip/lower/upper); planMuscleVolume.externalDemand; concurrent com demand e conflito de superiores. Fase 3 ligará os slots a planned_activities.
