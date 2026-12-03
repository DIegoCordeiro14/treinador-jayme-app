# 21 — Roadmap de implementação, critérios de aceitação e rollback

Princípio: **evoluir, não duplicar**. Cada fase é entregável sozinha, com testes, auditoria e rollback. Nada sobe sem sua aprovação por fase.

## Fase 0 — Fundação pura (sem tocar em produção) · ~2 dias · **ENTREGUE 2026-12-02**

Estado: `src/lib/sports/{catalog,profiles,normalize,derive-metrics,load-engine,recurrence,reconcile,dedup}.ts`; testes `scripts/test-multisport-{catalog,load,calendar}.js` (`npm run test:multisport`); auditoria `scripts/methodology-audit/multisport/` (`npm run audit:multisport`, 46 checks: MS-01..MS-55). `catalog.ts` é gerado do `04-SPORT-CATALOG.csv` + `23-XIAOMI-S4-WORKOUT-MAP.csv` (o CSV continua sendo a fonte). Nenhum consumidor de produção importa `src/lib/sports` ainda.

Entregas: `src/lib/sports/catalog.ts` (78 modalidades; `xiaomiS4` como vocabulário de origem com os 159 modos de `23`), `profiles.ts` (sp-1), `normalize.ts` (HC/HK/provider/legacy), `derive-metrics.ts`, `load-engine.ts` (msl-1), `recurrence.ts`, `reconcile.ts`, `dedup.ts` — todos puros, com `test:multisport-*` e `scripts/methodology-audit/multisport/` (cenários 02, 03, 08, 09 + invariantes 3, 4, 5, 9, 10).
Aceitação: 100 % dos `EXERCISE_TYPE_*` mapeados; 159/159 modos do Xiaomi Watch S4 mapeados (teste contra `23-XIAOMI-S4-WORKOUT-MAP.csv`), com os 17 do núcleo preservando suas métricas (ritmo, cadência, SPM, SWOLF, elevação); invariantes verdes; nenhum arquivo em `src/app`, `src/lib/edn` ou `native` alterado.
Rollback: apagar a pasta.

## Fase 1 — Modalidade canônica e proveniência · ~3 dias · **ENTREGUE 2026-12-02 (código); migração aguarda você**

Estado do código: `src/lib/sports/{to-activity,persist,legacy-map,backfill,enrich}.ts` (puros) + `native-normalize.ts`, `health-sync.ts`, `import-runs.ts`, `native/health/index.ts` evoluídos; `sport-types.ts`, `nutrition-input.ts:normalizeModality`, `sport-intelligence-profiles.ts:getSportProfile`, `cardio-schedule-slots.ts:cardioKindFromType` derivam do catálogo (regra 3); `activity-impact-engine.ts:ActivityKind` ganha `legacy-map.ts:activityKindOf` (troca pelo perfil sp-1 é a Fase 2). Força externa sem sessão do Coach vira atividade `strength.*` (F7). Intensidade medida por FC; sem FC, flag `intensity_estimated` (F15). Tela `components/cardio/activity-enrich-sheet.tsx` (M15 classificação + M08 enriquecimento) na aba Cardio ("Completar"); importação manual mostra "a confirmar"/"fora do app". Kotlin: `NativeModels.kt`/`HealthConnectReader.kt` transportam título, notas, dispositivo, método de registro, segmentos, voltas, velocidade, passos, cadências, potência, braçadas, calorias totais (ver `20 §4` para os símbolos a confirmar no build do CI).

**Migração (você aplica, nesta ordem):** `migrations/PROPOSAL_multisport_phase1.sql` → `migrations/BACKFILL_modality_phase1.sql` (gerado por `npm run multisport:backfill-sql`; 98 de 100 linhas classificadas, 2 "Outro" ficam a confirmar). Até lá o código grava só as colunas legadas e tenta as novas em update separado com try/catch (`persist.ts:probeMultisportSchema`), e a tela não mostra "Completar" (não há colunas para ler).

Testes: `npm run test:multisport-import` (56 asserções) + `test:healthbridge`/`test:qasim`/`test:sporttypes` atualizados (3 asserções antigas codificavam o comportamento antigo: força externa = skip; "Hiking" = caminhada; rótulo "Natação" — explicado nos próprios testes). Auditoria: `scripts/methodology-audit/multisport/04-importacao.ts` (MS-60..MS-69).
Aceitação: cenários 02/03/09 ponta a ponta (MS-60/62/64) ✔; back-fill com 0 `other.unknown` entre os 98 reconhecíveis (MS-68) ✔; `test:healthbridge` estendido ✔; auditoria de cardio 47/47 ✔; suíte 100 % ✔.
Rollback: colunas novas ignoradas pelo código antigo (`git revert`); dados permanecem (aditivos).
Risco: regex de normalização — mitigado por tabela de equivalência testada (três regex ampliadas nesta fase: `bik(e|ing)`, `interval`, `weightlift`).

## Fase 2 — Carga, fadiga, nutrição, recuperação · ~4 dias · **ENTREGUE 2026-12-02 (código); migração pequena aguarda você**

Estado do código: `activity-impact-engine` e `fatigue-state-engine` recebem `modalityId` e usam o perfil sp-1 (distribuição por região inclui core e pegada; meia-vida pelo `recoveryBaseH`; só atividades com FC/RPE/tipo de sessão disparam redução — BLOCO 15; legado por `kind` mantido quando não há modalidade). `cardio-intelligence` passa a modalidade real de cada sessão (fim do `'running'` fixo — F4), grava `core/grip/top_contributors/confidence/engine_version` em update separado e expõe `multisport` (carga semanal em au, ACWR interno, segurança por modalidade). `concurrent-training-engine`: slots com `modalityId`/`demand` (F12) e novo conflito de superiores/pegada. `recovery-engine`: `acwrInternal` sem dupla contagem com o ACWR em km; fadiga localizada só em `factors`. `prescribeLoads`: `regionFatigue` ≥ 55 → RIR +1 (rota lê o sinal via `src/lib/sports/fatigue-signal.ts`). `exercise-suitability-score`: pegada/pernas/superiores fatigados rebaixam sem remover. `planMuscleVolume`: `externalDemand` (≤ 20 %, nunca em prioridade declarada). `cardio-safety-planner.planActivitySafety`: dimensões do perfil × condição confirmada para qualquer modalidade. Nutrição: `normalizeModality(type, modality_id)`, MET do perfil (`metFromProfile`), kcal TOTAL do relógio desconta a basal, `pickWeeklyEnergySources` (dia = relógio OU sessões; `energySources` na entrada do autopilot). `athlete-360`: `cardioState.stimulus` (au por família, ACWR interno). Coach: bloco `[ATIVIDADES]` e meta em km só para objetivo de corrida (F16). Pré-treino: `fatigueByRegion`, `regionAdvice`, `todayRegionFatigue`. Gerador: notas de superiores e pegada; sem intensidade conhecida, nenhuma nota reduz o treino. Flag `MULTISPORT_FATIGUE=off` volta ao comportamento anterior.

**Migração (você aplica):** `migrations/PROPOSAL_multisport_phase2.sql` (5 colunas em `activity_fatigue_signals`). Sem ela, o sinal continua com lower/upper/central e as rotas tratam core/pegada como ausentes.

Testes: `npm run test:multisport-engines` (35 asserções); `test:fatigue`/`test:concurrent` continuam verdes (caminhos de compilação atualizados). Auditorias: cardio ganhou `05-multisport.ts` (CA-20..CA-26 → 54/54) sem remover os 47; multisport ganhou `05-integracao.ts` (MS-70..MS-78 → 65/65).
Antes/depois dos 38 sinais: `scripts/multisport/fatigue-before-after.ts --in <export.json>` recalcula os dois motores sobre as sessões reais (os dados de produção não ficam no repositório; `24-FASE2-FADIGA-ANTES-DEPOIS.md` mostra o formato do relatório com um cenário sintético). Leitura em produção em 2026-12-02: 38 sinais, 100 sessões, nenhum `modality_id` ainda (migração da Fase 1 pendente).
Aceitação: cenário 04 (MS-70/71) ✔, cenário 10 parcial (MS-72/73, CA-26) ✔, invariantes 2, 5, 6, 7, 8 (MS-74..78) ✔; flag de desligamento ✔.
Rollback: `MULTISPORT_FATIGUE=off` → `kind:'running'` como antes; sem migração reversa.

## Fase 3 — Calendário unificado · ~5 dias · **ENTREGUE 2026-12-02 (código); migração aguarda você**

Estado do código: `src/lib/sports/calendar.ts` (puro: `scheduleConfigToOccurrences`, `buildCalendarWindow` — legado + planejadas + séries expandidas + realizadas, reconciliação em UMA atividade lógica, fechamento do dia, carga por semana só com realizadas) e `calendar-io.ts` (leitura com try/catch das tabelas da Fase 3, materialização de ocorrência só quando alguém mexe nela, link/unlink, `reconcileRealized` na importação, `completePlannedManually`, `closePastPlanned`). Rotas: `GET/POST /api/activities` (janela ≤ 93 dias; reconciliar uma realizada) e `GET/POST/PATCH/DELETE /api/planned-activities` (avulsa, série RRULE, escopo só esta/esta e próximas/toda a série via override/`splitSeries`/update, concluir, confirmar/rejeitar associação; `503 MIGRATION_PENDING` sem a migração). Telas na aba Calendário (`components/calendar/activity-sheets.tsx`): M04 Registrar (multiesporte, retroativa, offline pela fila existente, reconcilia ao enviar), M05/M06 Agendar (prioridade com explicação, flexibilidade, recorrência com prévia e "nada é criado em massa"), M07 escopo de edição com consequência escrita, M13 "É a mesma? / São diferentes"; grade mês/semana mostra agendadas tracejadas na cor da família com estado em texto; semana mostra a carga esportiva por família (só realizadas). `health-sync` e a importação da tela chamam `reconcileRealized`. Eventos `ActivityLogged`, `PlannedActivityChanged`, `RecurrenceChanged` no event-bus. `schedule_config` continua sendo a fonte da musculação programada (camada legado).

**Migração (você aplica):** `migrations/PROPOSAL_multisport_phase3.sql`. Sem ela: a janela devolve legado + realizadas (`tablesAvailable=false`), Registrar funciona, Agendar avisa que depende da atualização do banco.

Testes: `npm run test:multisport-unified-calendar` (16 asserções) + os 16 de `03-calendário` (recorrência/reconciliação puras). Auditoria: `06-calendario-unificado.ts` (MS-80..85 → multisport 71/71).
Aceitação: cenários 01 (expansão 6/3 sem), 06 (auto-link, uma linha, carga 1×), 07 (ambiguidade → confirmação), 08 (15 ocorrências com cancel; "esta e próximas" por `splitSeries`/UNTIL) ✔; invariantes 1, 9, 10 ✔; `schedule_config` continua funcionando ✔. Fora: Playwright M01–M18 (não há suíte Playwright multiesporte ainda); outbox para as tabelas novas (agendar exige rede; registrar realizada usa a fila existente); arrastar para reagendar (Web) — ficou o botão Reagendar.
Rollback: sem a migração nada muda; com ela, `git revert` deixa as tabelas sem leitores.

## Fase 4 — Coach IA e Android · ~4 dias · **ENTREGUE 2026-12-02 (código; APK depende do build do CI)**

Coach IA: 7 ações novas pelo portão de confirmação (`log_activity`, `schedule_activity`, `update_planned_activity`, `cancel_planned_activity`, `reclassify_activity`, `link_activities`, `unlink_activities` — `ALL_ACTION_TYPES` = 33; `isDestructive` para cancelar/separar), aplicadas em `workout-actions.ts` pelos helpers de `calendar-io.ts` (registrar reconcilia com a agenda e diz o que NÃO mudou; agendar cria avulsa ou série sem inserts em massa; cancelar/alterar respeitam escopo e nunca tocam ocorrência realizada; reclassificar usa `enrich.applyAthleteEdits` e grava a preferência). Agente `performance` virou **Coach de atividades e condicionamento** (gatilhos de luta, natação, bike, funcional, esportes, agenda; prompt com as oito perguntas → motor → ação; corrida preservada como seção); `treinador`, `recovery` e `nutricionista` recebem as regras de `[ATIVIDADES]`/`FADIGA HOJE`. Bloco `[ATIVIDADES]` extraído para `src/lib/sports/coach-context.ts` (puro) com `blockNumbersTraceable` (invariante 12).

Android (Kotlin, `native/android/*` + workflow): Changes API (`getChangesToken`/`getChanges`; token em `SharedPreferences` e em `health_sync_cursors`), permissão `READ_HEALTH_DATA_IN_BACKGROUND` no plugin e no manifesto (histórico só com `REQUEST_HISTORY=true` — D3), worker persistindo lotes em `filesDir/coachedn_health_pending` e `drainPendingBatches` ao abrir, `getSyncDiagnostics` (última execução, lotes, permissões faltantes, apps de origem vistos), `scheduleBackgroundSync`. TS: `health-sync.ts` usa Changes API quando o plugin a oferece (exclusão na origem → lixeira restaurável + tombstone — D4), drena os lotes do worker, cai para a janela completa sem suporte/token expirado; `/app/debug/health` mostra o diagnóstico (M18 sync). `capacitor-health` **não** foi removido (unificação adiada: a rota GPS ainda vem por ele); bottom sheets de registro rápido no Android usam as mesmas folhas Web (Capacitor), sem tela nativa adicional.

Testes: `test-multisport-coach.ts` (19 asserções) e `test:coach-actions` (33 tipos). Auditoria `07-coach.ts` (MS-90..95 → multisport 77/77).
Aceitação: cenário 11 (ações pendentes de confirmação, MS-94) ✔; oito perguntas rastreáveis aos motores (MS-92, teste de string) ✔; `test:coach-actions` = 33 tipos (o plano dizia 32; `unlink_activities` ficou separado de `link`) ✔; **APK em aparelho real: depende de você** (roteiro em `20 §3`; símbolos do Health Connect a confirmar no build em `20 §4`).
Rollback: APK anterior via OTA; ações novas saem de `ALL_ACTION_TYPES`; `MULTISPORT_FATIGUE=off` continua valendo para a Fase 2.

## Fase 5 (opcional) · **ENTREGUE em parte 2026-12-03**

Feito: **Strava via OAuth** (`src/lib/strava/strava.ts` puro + `/api/strava/connect|callback|sync`; tokens em `strava_connections` — `migrations/PROPOSAL_multisport_phase5_strava.sql`; segredos `STRAVA_CLIENT_ID`/`STRAVA_CLIENT_SECRET` só no ambiente; importação pelo normalizador único com dedup L0/L2 do `08` — identidade quase certa registra a fonte na linha existente, dúvida vira `duplicateSuggestion` na proveniência, nunca mescla sozinho — e reconciliação do `16`; botão Conectar/Sincronizar no "Importar do relógio"). **Rota GPS pelo plugin próprio** (`ExerciseRouteResult.Data`, permissão `READ_EXERCISE_ROUTE`) e **`capacitor-health` removido do CI**. **`[ATIVIDADES]`** com próximas ocorrências (7 dias) e CONFLITOS do motor concorrente. **Agendar offline** (fila existente, direto nas tabelas com RLS). **Arrastar para reagendar** na visão de semana (só esta ocorrência; fixas não movem). **Playwright** (`playwright.config.ts`, `e2e/multisport.spec.ts`, `npm run e2e:multisport` com `E2E_EMAIL`/`E2E_PASSWORD`; sem credenciais, pula).

Não feito, com motivo: migração da musculação para `planned_activities` e renome `cardio_sessions → sport_activities` dependem da decisão D1 (hoje "não"); build iOS (sem Mac/conta); braçadas/SWOLF via Health Connect — **nenhuma versão do SDK (alpha10, 1.1.0, 1.2.0-alpha06) expõe `SwimmingStrokesRecord`**, confirmado nos `.aar`.

## Critérios de aprovação (BLOCO 42) × fase

| Critério | Fase |
|---|---|
| Importação de múltiplas modalidades · classificação correta | 1 |
| Integração com calendário · registro manual · agendamento · recorrência · associação planejado/realizado · ausência de duplicidades | 3 |
| Integração com treino · nutrição · cardio · recuperação · respeito a objetivos e restrições | 2 |
| Web e Android · offline | 3–4 |
| Coach IA | 4 |
| Metodologia EDN preservada · testes e evidências | todas (auditoria metodológica verde a cada fase) |

## Geração dos mockups estáticos
`node docs/apex-v14/tools/capture-v14.mjs --src docs/multisport-intelligence/prototype/index.html --out docs/multisport-intelligence/mockups` (parametrizar `--src/--out` no script existente; hoje ele tem o caminho fixo do APEX).

## Pendências que dependem de você
- **Aplicar a migração da Fase 1** (`PROPOSAL_multisport_phase1.sql` e depois `BACKFILL_modality_phase1.sql`) e confirmar: só então as telas passam a mostrar modalidade/"Completar" e os motores da Fase 2 leem `modality_id`.
- Confirmar no primeiro build do CI os símbolos do Health Connect listados em `20 §4`.
- Validar no seu Xiaomi Watch S4 como o Mi Fitness exporta ao Health Connect os modos marcados `OTHER_WORKOUT` em `23` (coluna *a confirmar*): se o `title` vier com o nome do modo, a classificação é direta; se não, cai na tela M15. Roteiro em `20 §3`.
- D1–D6 do sumário.
- Validação dos perfis `EDN_ENGINEERING` com Jayme (podem ir em paralelo à Fase 0; o motor aceita nova versão `sp-2` sem mudança estrutural).
- Decidir se aceita o custo de permissão de histórico (>30 dias) na loja/revisão do Health Connect.
