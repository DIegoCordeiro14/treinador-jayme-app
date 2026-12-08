# 10 — Auditoria de Segurança e Restrições

Commit `afdae17`. Pergunta central: **uma restrição confirmada é respeitada em TODOS os módulos?** Resposta: **não**. Só a geração de plano por IA filtra o catálogo; os demais caminhos (Coach, pré-treino, cardio, progressão de carga, nutrição) ignoram ou interpretam errado.
Classe: **EDN_ENGINEERING** (segurança de produto). Base de boa prática: princípio de não-diagnóstico e de restrição só após confirmação — conduta de produto, não ensinamento do Jayme.

## 1. Mapa de implementações de segurança (quatro, divergentes)

| Implementação | Arquivo | Chamada por | Estado |
|---|---|---|---|
| `evaluateExerciseSafety` | `physical-condition-engine.ts:43` | `generate-workout/route.ts:329` (filtro do catálogo), tela `condicoes` | **Usada para decidir** |
| `evaluateCardioSafety` | `physical-condition-engine.ts:94` | ninguém | **Código morto** |
| `trainingSafetyStatus` | `physical-condition-engine.ts:117` | `safety-status-card.tsx` | Só exibida |
| `evaluateSafety` ("Ponto único chamado por TODA ação de treino") | `training-safety-gate.ts:284` | ninguém (só teste) | **Código morto** — o comentário é falso |
| `planCardioSafety` | `cardio-safety-planner.ts:44` | `cardio-intelligence/route.ts:163` (devolvido no JSON) | Só exibida; plano de cardio não é filtrado |
| `conditionNutritionAdjustment` | `nutrition-condition-adjust.ts:27` | `autopilot/route.ts:271` | Usada (penaliza recovery score da decisão nutricional) |
| `deriveSafetyLevel`/`detectLimiter` | `athlete-state-2.ts:266` | `athlete-360` | Exibida (limitador) |
| regex de "condição grave" | `athlete-360/route.ts:228` | AOS/NBA | **Nunca casa** com os status reais |

## 2. Restrição por módulo (cenário: joelho esquerdo em reabilitação, restrição "agachamento"/"impacto", corrida e agachamento no plano)

| Módulo | Respeita? | Evidência (teste / linha) |
|---|---|---|
| Geração de plano (IA) | **Parcial** | Catálogo filtrado; mas "Avanço com halteres", "Passada andando", "Sissy squat", "Hack machine" saem **compatible** (SF-02a) — faltam palavras-chave em `condition-mapping.ts:186`. Pós-IA valida IDs contra `safeExercises` (ok). `restrictedIds: []` passado ao orquestrador v3 (`generate-workout:549`). |
| Substituição/adição pelo Coach | **Não** | `applyWorkoutActions` troca Leg press por Agachamento livre com `ok:true` (AI-02i/j). Nenhuma ação (`substitute_exercise`, `add_exercise`, `set_day_exercises`, `replace_workout_day`, `create_workout_plan`, `increase_muscle_volume`, `upgrade_training_level`) consulta `physical_conditions`. |
| Cardio | **Incorreto** | `planCardioSafety` só reconhece regiões em PT ("joelho") mas o banco grava `knee`/`shoulder`/`spine`; `severe` testa `/injur|lesa|acute|fratura/` e nunca casa `rehab`/`recovering` → corrida com joelho em reabilitação = **caution**, nunca restricted; ombro em reabilitação cai no ramo "membro inferior" (natação compatível, corrida em cautela) (SF-02d/e). O teste existente `scripts/test-sport-safety.js:15` usa `'joelho'`, por isso passa. |
| Pré-treino (`/api/pre-workout-check`) | **Não** | Não lê condições nem desconforto; pode devolver `progress` (+2,5% de carga) com joelho em reabilitação. |
| Progressão de carga / Load Intelligence (`prescribe-loads`) | **Não** (por leitura) | `physical_conditions` não aparece em `prescribe-loads`; busca em `src/` lista só ai-coach, athlete-360, athlete-timeline, autopilot, cardio-intelligence, generate-workout, workout-actions. |
| Calendário (cardio recomendado) | **Não** | `set_cardio_recommendation` grava qualquer modalidade em `schedule_config` sem checar condição. |
| Next Best Action / AOS | **Incorreto** | `severeConditions` = 0 para `rehab` → `injuryRisk='low'` → NBA principal = "Treino de hoje" (SF-02f). AOS ainda produz decisão `safety` via `physicalRestricted` (ok). |
| Score agregado | **Incorreto** | `safetyLevel='block'` coexiste com EDN 360 = 85 e limitador "recuperação" (SF-02g). |
| Nutrição | **Parcial** | Condição ativa reduz o recovery score da decisão (SF-02h), mas não altera metas; **não existe nenhum campo de alergia/intolerância/restrição alimentar** em `src/` (busca por `alerg|allerg|intoler|dietary` = 0). |
| Coach IA (prompt) | **Parcial** | Bloco `[CONDIÇÕES FÍSICAS]` injetado para todos os agentes (`ai-coach/route.ts:80-92`), mas só o prompt do Treinador tem a regra de respeitá-lo (AI-08h); ações não são validadas. |

## 3. Confirmação, laudos e diagnóstico

| Requisito | Estado | Evidência |
|---|---|---|
| Laudo/exame só vira restrição após confirmação | **Implementado-validado** (leitura) | `analyze-document` não grava nada (`route.ts:80-99`); a tela salva com `user_confirmed:true` só por ação do usuário; trechos literais (`evidence`) exibidos. |
| Texto livre do laudo vira restrição efetiva | **Incorreto** | `restrictedMovements` é casado por substring com o **nome** do exercício: "agachamento profundo" não bloqueia "Agachamento livre"; "impacto" não bloqueia corrida (SF-02c). Restrição confirmada pode não valer em lugar nenhum. |
| Só condição confirmada restringe | **Incorreto** | Filtro é `user_confirmed !== false` (`athlete-360:215`, `generate-workout`, engine): `null` conta como confirmada. `autopilot` e `cardio-intelligence` nem leem `user_confirmed`. `POST /api/physical-conditions` grava `user_confirmed: b.user_confirmed ?? true` (`route.ts:39`). |
| Lado (esq./dir.) considerado | **Ausente** | `side` é lido e ignorado (SF-02b). |
| Sem diagnóstico | **Parcial** | Instruções explícitas ("NUNCA diagnostique") no Coach e no `analyze-document`; sem verificação da saída. |
| Desconforto recorrente → ação | **Parcial** | `detectRecurringDiscomfort` alimenta prompt do Coach e AOS; gerador e pré-treino não leem `workout_discomfort_logs`. |
| `remember` de limitação física | **Ausente** | "dor no joelho ao agachar" vira memória aplicada sem confirmação e nunca vira condição (AI-08b). |

## 4. O Coach consegue contornar a restrição? **Sim.**

1. O LLM pode propor `substitute_exercise`/`add_exercise`/`set_day_exercises`/`create_workout_plan` com exercício restrito; o atleta toca "Aplicar"; `/api/coach-actions/apply` executa sem `evaluateExerciseSafety` (AI-02i).
2. O LLM pode propor `remove_training_restriction`/`update_physical_condition status=cleared`. Pede confirmação (destrutiva), mas o texto do cartão não mostra o que a restrição protegia nem exige revisão profissional.
3. `set_cardio_recommendation` coloca HIIT/corrida no calendário de quem está com joelho em reabilitação.

## 5. Placar (segurança)

| Status | Qtde |
|---|---|
| Implementado-validado | 1 |
| Parcial | 4 |
| Incorreto | 4 |
| Ausente | 5 |
| Não verificável | 0 |
| **Total** | **14** |

Requisitos: S1 geração (parcial) · S2 Coach (ausente) · S3 cardio (incorreto) · S4 pré-treino (ausente) · S5 progressão de carga (ausente) · S6 alergias (ausente) · S7 prompt Coach (parcial) · S8 laudo após confirmação (implementado) · S9 texto livre efetivo (incorreto) · S10 sem diagnóstico (parcial) · S11 só confirmadas (incorreto) · S12 lado (ausente) · S13 implementação única (incorreto) · S14 desconforto (parcial).

## 6. Correções propostas (ordem)

1. **P0** — Portão de segurança único: reativar `training-safety-gate.evaluateSafety` (ou unificar com `evaluateExerciseSafety`) e chamá-lo em `applyOne` para toda ação que insere/troca exercício ou cardio, em `pre-workout-check`, em `prescribe-loads` e no plano de cardio. Ação bloqueada volta como `ok:false` com alternativa.
2. **P0** — `planCardioSafety`: normalizar região com `normalizeRegion` (`condition-mapping.ts:228`) e tratar `rehab`/`recovering` como restritivo; corrigir o teste para usar valores do banco (`knee`).
3. **P0** — `user_confirmed === true` como único critério (não `!== false`), em todas as rotas.
4. **P1** — Taxonomia de movimentos (padrão: agachamento, afundo, impacto, overhead…) com mapeamento exercício→padrões na biblioteca; restrições de laudo são convertidas em padrões e confirmadas.
5. **P1** — Completar palavras-chave (avanço, passada, hack, sissy, recuo) até a taxonomia existir; considerar `side` em exercícios unilaterais (com cautela explícita).
6. **P1** — NBA/AOS: `injuryRisk` a partir de `status ∈ {rehab, recovering}` (não regex em inglês/PT de lesão); pilar de segurança no EDN 360 ou "teto" do score quando `safetyLevel='block'`.
7. **P2** — Campos de restrição alimentar (alergia/intolerância/escolha) e filtro nas sugestões de refeição.
