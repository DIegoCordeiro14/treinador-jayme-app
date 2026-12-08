# 13 — Proposta de Planejamento Integrado (evoluir antes de criar)

Status: **proposta para aprovação do dono** — nada foi implementado. Classe: **EDN_ENGINEERING**.
Premissa: o app já tem as peças (resolvedor de dados com proveniência, AOS com hierarquia, portão de confirmação do Coach, safety engine, decision log). O problema é que elas não estão ligadas entre si nem às rotas que decidem. "Integrated Athlete Planning Engine" aqui é **só o nome do conceito** que resulta de ligar o que existe; não é um módulo novo a escrever do zero.

## 1. Princípios

1. **Um estado, muitas leituras.** Toda rota que decide lê o mesmo `AthleteSnapshot` versionado.
2. **Decisão só com dado conhecido.** Campo ausente = `unknown`, nunca default numérico; decisões de progressão exigem confiança mínima.
3. **Segurança é filtro, não pontuação.** Restrição confirmada bloqueia antes de qualquer score.
4. **Toda escrita passa por um portão** (segurança + orçamento + idempotência), venha da IA, de cartão ou de job.
5. **Reavaliação por evento, com histerese.** Nada recalcula a cada GET; nada muda plano por oscilação de um dia.

## 2. Evolução da arquitetura existente (passo a passo)

| Passo | O que já existe | Evolução proposta | Remove/aposenta |
|---|---|---|---|
| E1 Estado canônico | `data-resolution-engine` + `CurrentAthleteSnapshot` (fonte, data, confiança, stale, conflito) | Virar `AthleteSnapshot` servidor: acrescentar blocos `goals {primary, secondary[], confirmedAt}`, `conditions` (só `user_confirmed===true`), `recovery` (saída única do `recovery-engine` com `asOf` e `confidence`), `energy` (meta vigente, fase, tendência), `version` | `canonical-body-state`, `measurement-resolver`, `AthleteState` v1, partes de `athlete-context` que recalculam (recuperação, TDEE, proteína, PR) |
| E2 Contexto do Coach | `serializeAthleteContext` | Serializar **o snapshot** (com fonte/data/"estimado"/"desconhecido" por campo) + saídas de AOS e safety; manter só planos/biblioteca do `athlete-context` | heurísticas de `athlete-context.ts:346-450` |
| E3 Orquestração | AOS `orchestrate()` (hierarquia + supressão) | Tornar AOS a **única** fonte de "o que fazer agora": `decide()` do pré-treino, NBA e `detectLimiter` viram adaptadores de saída; supressão passa a cobrir `reduce_calories`/`increase_cardio` quando recuperação/segurança bloqueiam | `decision-engine.decide` como decisor independente; `next-best-action-engine` como ranking paralelo |
| E4 Portão de escrita | `coach-action-preview` (confirmação) + `applyWorkoutActions` (posse) | `applyOne` chama `training-safety-gate.evaluateSafety` (reativado/unificado com `evaluateExerciseSafety`), `plan-change-budget-engine` (já pronto, hoje morto) e checagem de idempotência por `proposalId` | `/api/apply-action` (migrar cartões para ações do portão) |
| E5 Eventos | `athlete-events` (cliente) + `EVENT_PIPELINE` (morto) | Tabela `athlete_events` no servidor (inserida pelas rotas de escrita) + job/rota de reavaliação que consome o `EVENT_PIPELINE` real | `event-bus.ts` em memória |
| E6 Planos com origem | `workout_plan_versions`, `athlete_decisions` | Cada plano/meta/cardio grava `derived_from_snapshot_version` e `inputs_hash`; reavaliação compara | — |

## 3. Hierarquia de decisão (aplicada no AOS)

| Nível | Domínio | Regra de bloqueio sobre os níveis abaixo |
|---|---|---|
| 1 | Segurança (condição confirmada, desconforto recorrente, sinal de alerta clínico → encaminhar) | Bloqueia exercício/modalidade/progressão na região; nada abaixo pode reintroduzir |
| 2 | Disponibilidade (dias, tempo, equipamento, pausa/retorno) | Define o teto de sessões e o modo "reintrodução" após pausa ≥ 14 d |
| 3 | Objetivo principal (confirmado) | Define fase; objetivos secundários só entram se não violarem 1–2 |
| 4 | Recuperação (score único com confiança) | Baixa/crítica: proíbe `increase` de carga/volume/cardio **e** aprofundamento de déficit |
| 5 | Estímulo (volume/intensidade/progressão) | Limitado pelo orçamento de recuperação + carga de cardio |
| 6 | Energia (meta kcal/macros) | Déficit máximo condicionado a 4 e à carga total (treino + cardio) |
| 7 | Objetivos secundários (ex.: 10 km junto com hipertrofia) | Só com folga em 4–6 |
| 8 | Preferências (exercício favorito/odiado) | Desempate |
| 9 | Conveniência (ordem, horário) | Desempate final |

Regra de score: nenhum score agregado (EDN 360, liga) é exibido sem o selo do nível mais alto violado; com nível 1 ativo, o score mostra "bloqueado por segurança" no lugar do número principal.

## 4. Eventos de reavaliação (com anti-reprocessamento)

| Evento | Reavalia | Critério para gerar mudança (histerese) | Idempotência |
|---|---|---|---|
| `ConditionConfirmed/Updated/Removed` | segurança → plano de treino, cardio, calendário, metas | Sempre (nível 1); remoção exige confirmação + mostra o que a restrição protegia | chave: `condition_id + status + restricted_hash` |
| `GoalChanged` (confirmado) | fase nutricional, plano, cardio | Sempre; propõe (não aplica) novo plano/meta | `goal_version` |
| `BodyMeasurementAdded` | tendência, metas | Meta só muda se tendência de ≥ 2 medições comparáveis (mesmo aparelho, ≥ 7 d) passar limiar (ex.: ritmo fora da faixa por 2 semanas) | `measurement_id` |
| `BioimpedanceImported` | composição | Nunca muda objetivo com uma medição; exige revisão OCR e coerência interna | `measurement_id` |
| `WorkoutCompleted` | progressão, volume, recuperação | Ajuste de volume só após 2 microciclos consistentes (sinal do `feedback-loop-engine`) | `session_id` |
| `WearableSynced` | recuperação do dia | Usa só leitura ≤ 48 h; mudança de categoria só se persistir 2 dias ou queda ≥ limiar | `recorded_at` |
| `CardioCompleted` | ACWR, fadiga regional, energia | ACWR com janela mínima de 28 d de dado | `session_id/fingerprint` |
| `NoActivity(≥14 d)` | modo reintrodução | Liga reintrodução; desliga após N sessões | `user_id + gap_start` |

Mecânica: (a) evento inserido na mesma transação da escrita; (b) consumidor processa por `user_id` em ordem, com `event_id` único (reentrega = no-op); (c) resultado vira **proposta** (portão de confirmação) quando altera plano/meta, ou atualização silenciosa quando só muda exibição; (d) `snapshot.version` incrementa (monotônico, não hash) e cada plano guarda a versão de origem; plano com versão de origem anterior a um evento de nível 1 é marcado "precisa revisão".

## 5. Consistência e idempotência

- **Propostas**: `proposalId` gerado no servidor e persistido (`coach_proposals`), aplicação faz `UPDATE … WHERE status='pending'` → segundo toque = 409.
- **Ações relativas** (`adjust_volume`, `increase_muscle_volume`, `create_deload`): converter para absolutas no momento da proposta (ex.: "de 3 para 5 séries") e aplicar com verificação de valor anterior (compare-and-set). `create_deload` não reaplica se `deload_active=true` e nunca sobrescreve `pre_deload_sets` já preenchido.
- **Escritas compostas** (`set_day_exercises`, `create_workout_plan`): função SQL/RPC transacional.
- **Metas** (`calorie_target`): dono único = motor de nutrição; outras rotas só criam proposta.
- **Offline**: manter `insertOrQueue` com id do cliente; estender a propostas (id do servidor).
- **Cache**: `AthleteContext`/snapshot invalidado pelo evento, não por TTL; TTL só como teto.

## 6. Ordem sugerida (dependências)

1. P0 segurança (sem nova arquitetura): portão de segurança em `applyOne`, pré-treino e cardio; `user_confirmed===true`; `planCardioSafety` com regiões do banco; idempotência de `create_deload`/`adjust_volume`.
2. P1 estado único: E1 + E2 (Coach lê snapshot) + normalizador único de objetivo.
3. P1 orquestração: E3 (AOS decide; hierarquia cobre energia).
4. P2 eventos e versão: E5 + E6.
5. P3 objetivos secundários, taxonomia de movimentos, comparabilidade de bioimpedância.

## 7. Critérios de aceitação (para os testes de `scripts/methodology-audit/integration`)

Os 45 itens "NÃO-COORDENADO" de `_parts/integration-tests-output.txt` viram asserts; a proposta está entregue quando os 8 cenários passam sem alterar as fixtures, em especial: AI-02i/j (Coach bloqueado), SF-02d (três rotinas → uma, `restricted`), IN-05a (um peso), IN-04d (uma recuperação), IN-01c/d (energia coordenada), PR-08c/d (idempotência), IN-07a (um normalizador).
