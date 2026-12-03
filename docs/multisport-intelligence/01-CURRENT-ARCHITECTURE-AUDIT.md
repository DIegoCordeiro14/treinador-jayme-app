# 01 — Auditoria da arquitetura atual (evidências)

Regra desta auditoria: **nada foi assumido por estar documentado**. Cada achado cita arquivo, função ou tabela; quando a evidência veio do banco de produção, a consulta foi somente leitura.

## 1. Inventário

### 1.1 Camada nativa

| Arquivo | Papel | Estado |
|---|---|---|
| `native/android/CoachEdnHealthPlugin.kt` | Ponte Capacitor `CoachEdnHealth` (isAvailable, permissões, queryWorkouts, queryWorkoutDetails, queryHeartRateSamples, queryWorkoutRoute, live stubs) | Compilado no CI e registrado em `MainActivity.java` (workflow) |
| `native/android/HealthConnectReader.kt` | Lê `ExerciseSessionRecord` com paginação; correlaciona FC/distância/calorias ativas/elevação por janela temporal | **Não lê** `TotalCaloriesBurnedRecord` (permissão pedida, nunca consultada), `SpeedRecord`, `StepsRecord`, `PowerRecord`, cadências, `SwimmingStrokesRecord`; `routeOf()` devolve lista vazia (comentário admite) |
| `native/android/SportMap.kt` | `exerciseType:Int → keyword` | **19 constantes** mapeadas; `else → "other"` |
| `native/android/NativeModels.kt` | `NativeWorkout` (espelha `definitions.ts`) | Não transporta `laps`, `segments`, `title`, `notes`, `device.manufacturer/model`, `lastModifiedTime`, `clientRecordId` |
| `native/android/HealthBackgroundSyncWorker.kt` | WorkManager a cada 3 h | `doWork()` chama `queryWorkouts` e **descarta o resultado**; não persiste, não acorda a WebView. Na prática, no-op. |
| `native/android/WearHealthService.kt` | FC ao vivo via Health Services | Excluído do build (minSdk 26 < 30) |
| `native/ios/*.swift` | HealthKit | Código de referência; `10-WEB-ANDROID-PARITY.md` confirma: sem build iOS |
| `.github/workflows/android-build.yml` | Gera o projeto Android inteiro no CI | Manifesto montado por `sed/python`; permissões `android.permission.health.*` vêm do plugin `capacitor-health@8`; `connect-client:1.1.0-alpha10`; não há `READ_HEALTH_DATA_IN_BACKGROUND` nem `READ_HEALTH_DATA_HISTORY` |

**Projeto Android fora do repositório.** Não existe `android/` nem `AndroidManifest.xml` versionado; tudo é gerado. Consequência: o manifesto final só pode ser auditado baixando um artefato do CI.

### 1.2 Camada TypeScript de importação

| Arquivo | Papel | Achado |
|---|---|---|
| `src/native/health/definitions.ts` | Contrato `NativeWorkout` | Campos genéricos de corrida; sem métricas específicas por modalidade |
| `src/native/health/index.ts` | Escolhe plugin nativo ou adaptador legado `HealthPlugin` | Dois plugins coexistem; contratos de permissão diferentes (`READ_EXERCISE` vs `READ_WORKOUTS`) |
| `src/lib/cardio/sport-types.ts` | `normalizeSportType` (26 categorias por regex) | Regex ambíguo: `/box/` casa "boxing" e "box jump"; `/run|corr/` casa "running" mas também "corrida" dentro de "corrida de rua"; ordem importa |
| `src/lib/wearables/native-normalize.ts` | janela incremental, dedup `provider::externalId`, `classifyNativeWorkout`, `toCardioRow` | Força sem sessão do Coach → `skip` (F7); `toCardioRow` grava `sport_type` |
| `src/lib/wearables/health-sync.ts` | `runHealthSync` (cursor `profiles.last_health_sync_at`, 30 dias, overlap 10 min) | Insere com `intensity: 'moderada'` fixo; sem Changes API; sem `cardio_session_sources` |
| `src/lib/wearables/import-runs.ts` | `fetchWatchRuns` (caminho da tela de Cardio) | Monta a própria linha; **não grava `sport_type`**; dedup por `performed_at` exato |
| `src/lib/cardio/activity-fingerprint.ts` | fingerprint ±2 min/±2 min/100 m/tipo/coordenada | Usa o **rótulo** `activityType` ('Corrida') — labels diferentes entre fontes quebram a dedup; distância no fingerprint penaliza lutas/funcional |
| `src/lib/cardio/import-processing.ts` | FC por zonas, deriva, status da importação | Correto e reaproveitável para qualquer modalidade com FC |
| `src/lib/wearables/enrichment-queue.ts` | backoff 30 s/2 min/5 min/15 min para enriquecer força | 113 itens na fila em produção (muitos `pending` antigos — ver `20`) |

### 1.3 Banco (produção, somente leitura)

Tabelas relacionadas a atividade: `active_cardio_sessions, activity_audit_logs, activity_fatigue_signals, cardio_decisions, cardio_gps_points, cardio_heart_rate_samples, cardio_import_tombstones, cardio_response_profiles, cardio_session_sources, cardio_sessions, pending_wearable_enrichment, session_sets, wearable_metrics, workout_sessions` (+ `activity_feed/comments/reactions`, que são social).

**Não existem** tabelas de atividade planejada, agenda, recorrência ou exceção. O planejamento vive em `workout_plans.schedule_config` (JSON: `start_date, pattern[], day_assignments{}, cardio{training_days, rest_days, frequency_per_week}, nutrition{}`).

`cardio_sessions` (colunas reais): `id, user_id, performed_at, type, duration_min, intensity, calories_burned, notes, created_at, gps_track, distance_km, avg_heart_rate, max_heart_rate, cadence_spm, elevation_gain_m, perceived_effort, avg_hr, coach_analysis, deleted_at, deleted_by, deletion_reason, source_provider, source_transport, external_id, import_status, provider_distance_meters, coach_processed_distance_meters, hr_metrics, sport_type, source_sport_type, cadence, max_hr, uses_gps`.

Constraints: só `perceived_effort between 1 and 10`; **`type` é texto livre sem CHECK**; RLS `auth.uid() = user_id` em `cardio_sessions`, `cardio_session_sources`, `cardio_import_tombstones`. `wearable_metrics.source` tem CHECK com `manual, apple_health, health_connect, garmin, polar, fitbit, coros, suunto, amazfit` — **sem** `samsung_health, zepp, xiaomi, huawei, strava`.

Dados reais (`select ... group by sport_type, type, source_provider`):

| `sport_type` | `type` | provider | n |
|---|---|---|---|
| NULL | Corrida | NULL | 38 |
| NULL | Bicicleta | NULL | 33 |
| NULL | Corrida | health_connect | 11 |
| NULL | Caminhada | health_connect | 9 |
| NULL | Eliptico | NULL | 4 |
| NULL | Outro | NULL | 2 |
| NULL | Esteira | NULL | 1 |
| NULL | Natação | health_connect | 1 |
| NULL | Caminhada | NULL | 1 |

Totais: 100 sessões; 21 importadas; **48 sem distância**; 15 com `hr_metrics`; 22 linhas em `cardio_session_sources`; 2 tombstones; 247 `workout_sessions`; 44 dias em `wearable_metrics` (3 fontes); 113 em `pending_wearable_enrichment`; 38 em `activity_fatigue_signals`.

### 1.4 Motores que consomem atividade

| Motor | Entrada de modalidade | Vocabulário | Como lê `cardio_sessions` |
|---|---|---|---|
| `cardio-energy-engine.ts` | `modality: running\|walking\|cycling\|swimming\|hiit\|rowing\|other` | 7 | via `nutrition-input.ts:normalizeModality(c.type)` (texto livre) |
| `activity-impact-engine.ts` | `ActivityKind` 8 valores | 8 | `cardio-intelligence/route.ts:243-249` passa **`'running'` fixo** |
| `fatigue-state-engine.ts` | `FatigueActivity.kind` | 8 | idem |
| `sport-intelligence-profiles.ts` | `SportKey` 8 | 8 | `getSportProfile(profile.athlete_sport)` — perfil do atleta, não da sessão |
| `concurrent-training-engine.ts` | `SessionSlot.kind` 9 | 9 | `cardio-schedule-slots.ts:cardioKindFromType` — qualquer coisa não reconhecida vira `run_easy` |
| `cardio-safety-planner.ts` | 8 modalidades de cardio | 8 | região da condição × termo da modalidade |
| `cardio-recommendation.ts` (`computeCardioLoad`) | km7/km28/km90 | — | `athlete-360/route.ts:161-163` |
| `athlete-context.ts` (Coach) | km7d/km14d, `cardioGoalKm = 20` fixo | — | linhas 419-481 |
| `nutrition-input.ts` | `type, intensity, duration_min, distance_km, avg_hr, calories_burned` (7 dias) | 7 | `normalizeModality` |
| `physical-condition-engine.ts:evaluateCardioSafety` | `cardioType` string × `REGION_SENSITIVE_CARDIO` | — | — |
| `athlete-metrics-collector.ts:cardioToMetrics` | distância/duração/pace/FC/kcal/elevação | — | Data Hub recebe métricas agregadas, sem modalidade |

Cinco vocabulários distintos para a mesma pergunta ("que esporte foi esse?"), nenhum lendo `sport_type`.

### 1.5 Calendário e planejamento

- `src/app/app/calendario/page.tsx` (J06 APEX): mês/semana; lê `workout_sessions`, `cardio_sessions`, `workout_plans.schedule_config`, `profiles.train_weekends`. Planejado = padrão semanal + `day_assignments` + cardio recomendado (um para dia de treino, um para dia livre). Realizado = sessões.
- Não há: evento individual, recorrência, exceção, status (planejada/realizada/cancelada), prioridade, atividade manual agendada, competição, reconciliação.
- `/api/schedule-workouts` escreve `schedule_config` (IA + `spreadWeekdays`/`orderForRecovery` determinísticos).
- Registro manual (`cardio/page.tsx:saveSession`): 9 tipos fixos (`CARDIO_TYPES`), campos centrados em corrida (distância, cadência, elevação); sem RPE da sessão (há `perceived_effort` na tabela, usado só parcialmente), sem rounds, sem tipo de aula.

### 1.6 Athlete Data Hub / State / Snapshot

- `athlete-metrics-collector.ts` transforma cardio em métricas numéricas (sem modalidade).
- `athlete-state-2.ts` extras: `calendar: { plannedThisWeek, doneThisWeek, nextWorkoutLabel }` — contagem de musculação apenas.
- `event-bus.ts` já tem `SportActivityImported`, `SportActivityEnriched`, `CardioFinished`, `NewWearableSync` — base boa para os novos eventos.

### 1.7 Coach IA

- Agente `performance` = "Endurance Coach EDN": prompt inteiro em corrida (pace, km, Z2, prova). Gatilhos: corrida/cardio/pace/zona/prova.
- Contexto `[CÁRDIO]` em `athlete-context.ts` = km, aderência à meta de 20 km fixos, tendência.
- Ações existentes relacionadas: `set_cardio_recommendation`, `remove_cardio_recommendation`, `soft/restore/permanently_delete_cardio_session`, `create_race_preparation`, `adjust_running_goal`. Nenhuma para registrar/agendar/reclassificar atividade.

### 1.8 Offline

`src/lib/offline-queue.ts`: outbox genérico em `localStorage` por `{table, rows, onConflict}` com id gerado no cliente (idempotente; 23505 = sucesso). Serve para qualquer tabela nova sem fila paralela.

### 1.9 Testes

`test:healthbridge` (classifyNativeWorkout, dedup, matching força), `test:fingerprint`, `test:cardio-os` (plan, diag, hr, gps, energy, resp, adh, concurrent, sportsafety, fatigue), `test:cardioslots`, `test:active-session`. Auditoria metodológica de cardio: 47/47 — **todos os cenários são corrida/caminhada/bike**. Não há teste com natação com métricas, luta, funcional, recorrência, reconciliação ou dupla fonte.

## 2. Achados (F) com evidência e impacto

| ID | Achado | Evidência | Impacto |
|---|---|---|---|
| F1 | HC mapeado para 19 tipos; resto "other" | `SportMap.kt:12-33` | Boxe (`EXERCISE_TYPE_BOXING`), artes marciais, pilates, escada, futsal, handebol, badminton, squash, calistenia, boot camp, dança, escalada, remo em água, surfe, polo aquático → "Outro" |
| F2 | Motores colapsam 26 → 7-9 kinds | tabela 1.4 | Perda de informação logo após normalizar |
| F3 | `sport_type` 100% NULL e sem leitor | consulta 1.3; `grep sport_type src/lib src/app/api` = 0 consumidores | Modalidade canônica não existe na prática |
| F4 | Fadiga: toda sessão de cardio é `'running'` | `cardio-intelligence/route.ts:243,249` | Natação (foco superior) e boxe geram "fadiga de pernas" e reduzem treino de perna errado |
| F5 | Carga/ACWR/score em km | `athlete-360/route.ts:120,161-163,344-345`; `athlete-context.ts:419-433` | 48% das sessões reais contribuem zero; ACWR de um lutador é sempre `null` |
| F6 | Nutrição: modalidade `other` para lutas/funcional; MET genérico | `nutrition-input.ts:15-24`; `cardio-energy-engine.ts:32-66` | Gasto subestimado/superestimado sem rótulo de estimativa |
| F7 | Força externa descartada | `native-normalize.ts:classifyNativeWorkout` (`skip`) | CrossFit, calistenia, musculação fora do app somem; `import-runs.ts` também pula (`skippedStrength`) |
| F8 | Calendário sem planejado/recorrência/status | 1.5 | Impossível agendar funcional ter/qui, reconciliar, marcar competição |
| F9 | Registro manual com 9 tipos e campos de corrida | `cardio/page.tsx:114` | Sem RPE de sessão, rounds, tipo de aula, estilo de nado |
| F10 | Dedup frágil entre fontes | `health-sync.ts` (provider+externalId), `cardio/page.tsx:importRun` (`performed_at` exato), fingerprint por rótulo | Mesma sessão vinda de Strava e HC = duas linhas; `cardio_session_sources` existe mas só a tela grava |
| F11 | HC: sem Changes API, sem background real, TotalCalories não lido, rota vazia no plugin nativo | `HealthConnectReader.kt`, `HealthBackgroundSyncWorker.kt` | Exclusão na origem nunca propaga; "sync em segundo plano" não acontece |
| F12 | Slots de interferência: desconhecido → `run_easy` | `cardio-schedule-slots.ts:cardioKindFromType` | Boxe/Jiu-Jitsu entram como "corrida leve" no motor concorrente |
| F13 | Segurança por modalidade só para 8 cardios | `cardio-safety-planner.ts:27` | Restrição de impacto não alcança lutas/funcional; (a taxonomia de movimento recém-criada cobre texto livre, mas não há perfil de modalidade) |
| F14 | Coach: prompt e contexto só corrida | 1.7 | As oito perguntas do pedido não têm base de dados |
| F15 | `intensity: 'moderada'` fixo no sync automático | `health-sync.ts:63` | Intensidade inventada entra no motor de slots como rótulo |
| F16 | `cardioGoalKm = 20` fixo no contexto do Coach | `athlete-context.ts:432` | Meta de km para quem não corre |
| F17 | Dois plugins/contratos de permissão convivem | `index.ts` (`READ_EXERCISE`) vs `import-runs.ts`/`first-launch-permissions.tsx` (`READ_WORKOUTS`) | Permissão pedida duas vezes com nomes diferentes; diagnóstico confuso |
| F18 | CHECK de `wearable_metrics.source` incompleto | 1.3 | Samsung Health/Zepp/Huawei/Strava não podem ser gravados como fonte |
| F19 | Fila de enriquecimento acumula | 113 linhas | `processEnrichmentQueue` só roda na abertura do app; itens `pending` antigos nunca expiram |
| F20 | `hasRoute` sempre `false` no plugin nativo | `HealthConnectReader.kt:routeOf` | `partial` no `computeSyncState` para toda corrida com distância |

## 3. O que já está certo e será reaproveitado

- Contrato nativo único (`definitions.ts`) com separação transporte × fisiologia.
- Paginação de `ExerciseSessionRecord`, FC por janela com timestamps preservados.
- `import-processing.ts` (zonas, deriva, outliers via `hr-outlier-engine`).
- Fingerprint + tombstones + `cardio_session_sources` (estrutura certa, uso incompleto).
- `fatigue-state-engine` com decaimento (36 h de meia-vida) e `activity-impact-engine` com distribuição por região — só precisam receber o perfil da modalidade.
- `concurrent-training-engine` com proposta de reorganização (`proposeConcurrentSchedule`).
- Portão de confirmação do Coach (`coach-action-preview.ts`) e `coach_proposals` (idempotência).
- Outbox offline genérico.
- Event bus com eventos de esporte já declarados.
- Design system APEX V14 e protótipo com `sheet()`, `prov()`, `callout()`.
