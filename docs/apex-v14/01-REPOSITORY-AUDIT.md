# 01 — Auditoria do repositório Coach EDN (base para o APEX V14)

## Referência

| Item | Valor |
|---|---|
| Repositório | `C:\Coach-EDN` |
| Branch | `main` |
| Commit | `524ccd3953d2219544e325b4f74f983a9d28b7c2` |
| Data do commit | 2026-12-01 11:25 (-03:00) — "fix(v10): reativa weak_point após migração das colunas do perfil" |
| Data da auditoria | 2026-12-01 |
| Escopo | Somente leitura. Nada fora de `docs/apex-v14/` foi alterado; nenhum banco foi acessado. |
| Protótipo comparado | `apex-v13.html` (array `D`, 112 jornadas) + `COACH-EDN-APEX-V13-CLAUDE-CODE.md` |

## Método

1. Inventário de arquivos com `find`: páginas (`page.tsx`), layouts, rotas de API (`route.ts`), componentes, hooks, stores e libs.
2. Para cada página viva (`src/app/app/*`, `(auth)`, `auth/reset-password`, `/`): leitura dos handlers (`onClick`, funções `async`), diálogos, abas, `<details>`, sheets, `confirm()`, `toast`, chamadas `supabase.from(...)` e `fetch('/api/...')`.
3. Mapa API → chamadores: busca por `'/api/<rota>'` em `src/` e `public/`, ignorando a árvore legada `src/app/(app)`.
4. Supabase: busca por `.from('<tabela>')`, `storage.from(...)`, `.channel(...)`/`postgres_changes` e `.rpc(...)`.
5. Nativo: busca por `Capacitor`, `Plugins`, `CoachEdnHealth`, `BackgroundGeolocation` em `src/`, e leitura de `.github/workflows/android-build.yml` e `native/`.
6. O briefing antigo e os `docs/*.md` foram usados só como pista. Nenhum item foi marcado como existente sem arquivo e função citados.
7. Protótipo V13: o array `D` foi extraído e executado em Node (sem rede) para listar as 112 jornadas. Numeração usada nestes documentos: **V13-01 … V13-112 = posição exibida no protótipo (índice do array + 1)**. V13-01 a V13-30 têm widgets específicos; V13-31 a V13-80 usam o template `detail`; V13-81 a V13-112 usam o template `form` (painel `v13panel`). Todas as ações do protótipo terminam em toast "demonstrativa".

## Números (contagens reais)

| Indicador | Valor |
|---|---|
| Páginas vivas | 21 em `src/app/app/*` (inclui `debug/health`, fora da navegação, e `atualizacoes`) |
| Páginas de acesso | 3 (`/login`, `/register`, `/auth/reset-password`) + landing `/` = **25 rotas de página vivas** |
| Árvore legada `src/app/(app)` | 17 páginas + 1 layout — **não contadas**, mas são compiladas e respondem em `/dashboard`, `/treinos` etc. (ver Riscos) |
| Layouts | 3 vivos (`src/app/layout.tsx` raiz, `(auth)/layout.tsx`, `app/app/layout.tsx`) + `providers.tsx`; 1 legado |
| Server actions | 1 (`src/app/actions/auth.ts` → `registerAction`) |
| Rotas de API | **46** (`src/app/api/**/route.ts`) — 41 chamadas pela UI, 1 por cron, **4 órfãs** |
| Componentes | **68** `.tsx` em `src/components` (+ `nav-config.ts`); **54 usados na árvore viva**, 14 sem uso |
| Hooks | 5 (1 usado: `useAthleteState`) |
| Stores Zustand | 3 (nenhum usado na árvore viva) |
| Libs | `edn` 133 `.ts` (+1 teste), `athlete-data` 12, `athlete-os` 11, `cardio` 11, `ai-coach` 9 (3 provedores), `edn-methodology` 8, `wearables` 8, `supabase` 3, `ui` 3, `api` 1, `integrations` 1, `offline-queue.ts` |
| Bridges nativos JS | `src/native/health` (2 arquivos), `src/native/location` (1) |
| Tabelas Supabase tocadas pelo código vivo | **59** |
| Buckets de storage | 3 (`avatars`, `meal-photos`, `medical-docs`) |
| Canais realtime | 1 (`athlete-body:{userId}`) |
| RPCs | 3 (`evaluate_athlete`, `refresh_leaderboards_now`, `ingest_wearable_metrics`) |
| Migrações versionadas | 6 em `supabase/migrations` |
| Scripts `test:*` no package.json | **109** (+ `test` = jest) |
| Testes jest | 1 arquivo (`src/lib/edn/__tests__/progression.test.ts`) |
| `scripts/v10` | 14 arquivos: 5 E2E Playwright (`e2e-calendario`, `e2e-cardio-nutricao`, `e2e-execucao`, `e2e-offline`, `e2e-shell`), `check-routes`, `check-selects` (+`schema-columns.json`), `audit-screens`, `capture`, `diff-shots`, `perf`, `shots-treino`, `check-dashboard-text` |
| Workflows CI | 1 (`.github/workflows/android-build.yml`, 269 linhas) |

O briefing antigo diz "21 telas e 45 APIs". O código tem 21 páginas em `/app` (confere), mas **46** rotas de API.

## Rotas de página

### Públicas
| Rota | Arquivo | Observação |
|---|---|---|
| `/` | `src/app/page.tsx` | Landing; usuário logado é redirecionado para `/app/dashboard` |

### Acesso
| Rota | Arquivo | Funções |
|---|---|---|
| `/login` | `src/app/(auth)/login/page.tsx` | `handleSubmit` (senha), `handleGoogleLogin` (OAuth), modal de recuperação (`resetPasswordForEmail`) |
| `/register` | `src/app/(auth)/register/page.tsx` | zod + `registerAction`; `handleGoogleRegister` |
| `/auth/reset-password` | `src/app/auth/reset-password/page.tsx` | Estados `verifying`/inválido/formulário/sucesso; `exchangeCodeForSession`, `updateUser` |

### Autenticadas (`/app/*`, protegidas por `src/middleware.ts` + `app/app/layout.tsx`)
`dashboard`, `treinos`, `treinos/[id]`, `treinos/[id]/executar`, `calendario`, `cardio`, `exercicios`, `historico`, `evolucao`, `nutricao`, `condicoes`, `dados`, `ia`, `feed`, `ranking`, `equipes`, `desafios`, `conquistas`, `perfil`, `atualizacoes`, `debug/health` (oculta). Detalhe completo em `09-ROUTE-MATRIX.md`.

## Layouts e shell

- `src/app/layout.tsx`: fontes, `<PwaRegister/>`, `<Providers>` (React Query, tema, sonner).
- `src/app/app/layout.tsx`: busca o perfil no servidor; monta `Sidebar` (desktop), `MobileNav` (Header + MobileDrawer + BottomNav), `ApkUpdateBanner`, `FirstLaunchPermissions`, `OfflineQueueFlusher` e `ActiveSessionBar`.
- `MobileNav` retorna `null` em `/executar` (modo imersivo; a `Sidebar` desktop continua).
- `BottomNav`: Início, Treinos, Coach, Evolução + "Mais" (abre `MobileDrawer`).
- `MobileDrawer`: empilha `history.pushState({sheet:'menu'})` e fecha no `popstate` (botão voltar do Android).
- `nav-config.ts`: 6 grupos (Visão geral, Treinamento, Atleta, Inteligência, Comunidade, Conta). `/app/debug/health` não está no menu.

## Componentes por área (68)

| Área | Usados na árvore viva | Sem uso na árvore viva |
|---|---|---|
| layout (6) | active-session-bar, bottom-nav, header, mobile-drawer, mobile-nav, sidebar | — |
| dashboard (9) | athlete-central, daily-briefing-panel, stats-card, three-layer-panel, weekly-calendar-strip, workout-today-card, workout-today-client | athlete-intelligence-panel (só legado), wearable-metrics-card |
| workout (7) | auto-progression-banner, exercise-card, exercise-preference-toggle, generation-explanation-card, rest-timer | deload-banner (só legado), workout-session-timer |
| cardio (4) | cardio-intelligence-cards, run-detail-modal, running-tracker | gps-map (o mapa é feito dentro do tracker/modal) |
| edn (14) | apk-update-banner, autopilot-card, avatar-uploader, canonical-body-card, first-launch-permissions, food-consistency-card, meal-logger, metabolic-calibration-card, nutrition-decision-card, offline-queue-flusher, safety-status-card, twin-scenarios-card, update-manager | wearable-auto-sync |
| evolucao (4) | evolution-intelligence-panel, evolution-intelligence-tab, plan-response-card, projection-compare | — |
| ai (3) | markdown-text | chat-input, chat-message |
| charts (2) | — | volume-chart, weight-chart |
| gamification (2) | — | achievement-card, edn-score-card (só legado) |
| ui (15) | action-card, avatar, badge, button, card, dialog, input, label, progress, select, separator, skeleton, tabs | scroll-area, tooltip |
| raiz (2) | error-boundary (cardio), pwa-register | — |

## Modais, drawers, abas, `<details>` e sheets (árvore viva)

| Tela | Elemento | Função |
|---|---|---|
| treinos | Dialog "Novo Plano de Treino" | criar plano (gate de 80% do perfil) |
| treinos/[id] | Dialog "Adicionar Exercício"; Dialog "Excluir plano"; Dialog de prévia do Coach com `<details>` "Por que este treino foi criado?" | `addExercise`, `deletePlan`, `confirmAutoPopulate` |
| executar | `<details>` "Coach EDN diz" (dica + vídeo); bottom sheet "Adicionar série" (fecha com voltar); overlay `RestTimer` (`role=dialog`); `window.confirm` em descartar, remover série e série extra não recomendada | — |
| cardio | Tabs (Visão geral, Evolução, Histórico, Projeção); modal "Registrar Atividade"; modal "Importar do relógio"; modal de confirmação de exclusão; seção recolhível "Atividades excluídas"; overlay `RunningTracker`; modal `RunDetailModal` | — |
| nutricao | Tabs (Coach IA, Plano, Evolução, Timing); `<details>`; sheet `MealLogger`; modal peso; modal refeição do plano; "Como chegamos nos números"; "Simulador de ajustes" | — |
| evolucao | Tabs (Bioimpedância, Peso, Volume, Medidas, Performance, Relatório, Inteligência, Projeções); Dialog "Registrar Medidas"; Dialog "Registrar Bioimpedância" (com upload) | — |
| perfil | 5 abas internas (Básico, Objetivos, Experiência, Rotina, Saúde); confirmação inline de exclusão de conta | — |
| ia | Drawer de histórico (celular); input de arquivo oculto (importar ficha) | — |
| condicoes | Formulário "Nova condição" / "Revisar e confirmar"; `confirm()` ao remover | — |
| equipes | Dialog "Criar Equipe"; Dialog "Entrar com Código" | — |
| ranking | Tabs Semana/Mês | — |
| calendario | Dialog "Programar treinos"; abas Cardio/Nutrição do plano | — |
| dashboard | `<details>` análise detalhada; ThreeLayerPanel recolhível | — |
| layout | MobileDrawer; FirstLaunchPermissions (overlay em tela cheia); ApkUpdateBanner | — |

## Hooks e stores

| Arquivo | Uso na árvore viva |
|---|---|
| `src/hooks/useAthleteState.ts` | evolucao, three-layer-panel, daily-briefing-panel (+ athlete-intelligence-panel sem uso) → `GET/POST /api/athlete-state` |
| `useLatestMetrics.ts` | só legado |
| `useProfile.ts`, `useSupabase.ts`, `useWorkoutSession.ts` | sem uso |
| `src/store/gamification.ts`, `ui.ts`, `workout.ts` | sem uso (o estado da execução vive em `useState` + `localStorage`) |

## Rotas de API (46)

| Rota | Métodos | Propósito | Chamada por |
|---|---|---|---|
| `/api/ai-coach` | POST | Chat do Coach (SSE, multiagente, aplica diretiva `@@EDN_ACTIONS@@`) | `ia` |
| `/api/analyze-cardio` | POST | Análise IA do histórico de cardio | `cardio` |
| `/api/apply-action` | POST | Aplica ação recomendada (7 tipos) | `ActionCard` (via `projection-compare`) |
| `/api/athlete-360` | GET, POST | Central do Atleta / snapshot diário | `athlete-central`, `calendario`, `ia`, `debug/health` |
| `/api/athlete-state` | GET, POST | Estado do atleta (cache 30 min) | `useAthleteState` |
| `/api/athlete-timeline` | GET | Linha do tempo multi-domínio | `calendario` |
| `/api/autopilot` | GET, POST | Metas automáticas (nutrição/cardio) | `nutricao`, `cardio`, `autopilot-card`, `meal-logger` |
| `/api/body-state` | GET | Estado corporal canônico | `perfil`, `canonical-body-card` |
| `/api/cardio-intelligence` | GET | Inteligência de endurance | `cardio` |
| `/api/cron/plan-response` | GET | Avaliação semanal do bloco | Vercel Cron (`vercel.json`, seg 09:00) |
| `/api/current-snapshot` | GET | Snapshot canônico + qualidade | `dados` |
| `/api/daily-briefing` | GET, POST | Briefing diário | `athlete-central`, `daily-briefing-panel`, `ia` |
| `/api/decisions/evaluate` | GET | Preenche resultado de decisões | `athlete-central` |
| `/api/delete-account` | POST | Exclusão de conta e dados | `perfil` |
| `/api/evolution-intelligence` | GET | Inteligência da evolução | `evolution-intelligence-panel/tab` |
| `/api/exercise-evolution` | GET | Evolução por exercício | `evolucao` |
| `/api/extract-bioimpedance` | POST | Extração IA de laudo de bioimpedância | `evolucao` |
| `/api/extract-workout` | POST | Extração IA de ficha de treino | `ia` |
| `/api/generate-cardio-plan` | POST | Plano de cardio | **nenhum chamador (órfã)** |
| `/api/generate-challenges` | POST | Desafios pessoais por IA | `desafios` |
| `/api/generate-nutrition` | POST | Plano nutricional | `nutricao`, `evolucao` |
| `/api/generate-weekly-report` | POST | Relatório semanal IA | `evolucao` |
| `/api/generate-workout` | POST | Geração de treino (motor V3) | `treinos/[id]` |
| `/api/measurements/confirm` | POST | Resolve conflito de medição | `dados` |
| `/api/nutrition-coach` | POST | Nutricionista IA | `nutricao` |
| `/api/nutrition-diagnosis` | GET | Diagnóstico nutricional | **órfã** |
| `/api/nutrition-score-history` | GET | Histórico do score | `evolucao` |
| `/api/nutrition/analyze-meal` | POST | Visão/texto → itens | `meal-logger` |
| `/api/nutrition/calibration` | GET | TDEE observado | `metabolic-calibration-card` |
| `/api/nutrition/consistency` | GET | Consistência alimentar | `food-consistency-card` |
| `/api/nutrition/foods` | GET | Busca na base de alimentos | `meal-logger` |
| `/api/nutrition/log-meal` | POST | Cálculo + gravação de refeição (com foto) | **órfã** (o MealLogger grava direto no Supabase) |
| `/api/physical-condition/analyze-document` | POST | IA lê documento médico | `condicoes` |
| `/api/physical-conditions` | GET, POST, PATCH, DELETE | CRUD de condições + arquivo no `medical-docs` | `condicoes`, `safety-status-card` (PATCH sem chamador) |
| `/api/plan-maintenance` | POST | Manutenção do plano (ex.: encerra deload vencido) | `treinos/[id]`, `executar` |
| `/api/plan-response` | GET, POST | Avaliação do bloco | `plan-response-card` |
| `/api/post-activity` | POST | Pós-atividade | **órfã** |
| `/api/pre-workout-check` | GET | Prontidão e ajuste pré-treino | `executar` |
| `/api/prescribe-loads` | GET | Cargas sugeridas do dia | `executar` |
| `/api/progress-intelligence` | GET | Estado atual (Evolução) | `evolucao` |
| `/api/run-briefing` | POST | Análise IA pós-corrida | `running-tracker` |
| `/api/schedule-workouts` | POST | Programação do plano completo (IA) | `calendario` |
| `/api/twin-scenarios` | GET | Digital Twin | `twin-scenarios-card` |
| `/api/volume-analysis` | GET | Veredictos de volume | `evolucao` |
| `/api/wearable-sync` | GET, POST | Ingestão de métricas do relógio | `lib/integrations/wearable-hub.ts` (autoSync na nutrição) |
| `/api/workout-coach` | POST | Dica e feedback por exercício | `executar` |

IA usada por 13 rotas (ai-coach, analyze-cardio, extract-bioimpedance, extract-workout, generate-challenges, generate-nutrition, generate-weekly-report, nutrition-coach, nutrition/analyze-meal, physical-condition/analyze-document, run-briefing, schedule-workouts, workout-coach) (Anthropic/OpenAI/Gemini via `src/lib/ai-coach/providers`).

## Engines (agrupadas)

- **Treino (`lib/edn`)**: geração V3 (`workout-generation-orchestrator-v3`, prioridades, orçamento, equilíbrio, validador de qualidade, pós-processamento, explicação), progressão (`progression-engine`, `double-progression-engine`, `load-intelligence`, `set-progression-engine`, `additional-set-engine`, `reps-range`), descanso V9 (`adaptive-rest-engine`, `rest-response-profile`, `session-rest-integration`, `rest-history-repo`), segurança (`training-safety-gate`), deload (`deload-engine`, `deload-expiry`), periodização, estagnação, volume.
- **Ações do Coach**: `workout-actions.ts` (25 tipos) e `/api/apply-action` (7 tipos).
- **Cardio**: `lib/cardio` (GPS core/filtro/anomalias/auditoria, fingerprint, import-processing, delete-actions, run-classifier, sport-types, strava-compare sem UI) + `lib/edn/cardio-*` (plano, autopilot, diagnóstico, zonas de FC, energia, aderência, recomendação).
- **Nutrição**: autopilot, goal map, decisão, aderência, confiança, energia adaptativa, calibração metabólica, fueling, simulação, consistência, ajuste por condição.
- **Evolução**: unificador de métricas, sinais, platô de recomposição, progresso de meta, antes/depois, matriz performance×composição, score muscular, timeline, correlação, cenários, memória de evolução, decision-outcome.
- **Estado do atleta**: `athlete-os` (state v1/v2, digital twin, event-bus, memória longitudinal, notificações in-app, especializações, telemetria) e `athlete-data` (catálogo de métricas, resolução, qualidade, snapshot, timeline, eventos, realtime).
- **Metodologia**: `edn-methodology` (registro de regras com proveniência; números marcados como provisórios segundo `docs/KNOWN_LIMITATIONS.md`).

## Supabase

- **Tabelas (59)**: achievements, active_cardio_sessions, activity_audit_logs, activity_comments, activity_fatigue_signals, activity_feed, activity_reactions, ai_conversations, athlete_daily_snapshots, athlete_decisions, athlete_measurements, athlete_memory, athlete_state_snapshots, athlete_timeline, bioimpedance_data, body_measurements, body_weight_logs, cardio_gps_points, cardio_heart_rate_samples, cardio_import_tombstones, cardio_response_profiles, cardio_session_sources, cardio_sessions, challenge_participants, challenges, coach_decisions, deloads, exercise_preferences, exercises, food_logs, foods, leaderboard, nutrition_decisions, nutrition_telemetry, nutrition_vision_events, pending_wearable_enrichment, personal_records, physical_condition_documents, physical_conditions, profiles, progressions, recovery_logs, rest_prescription_history, session_sets, team_members, teams, training_response_profiles, user_food_preferences, user_meal_templates, user_xp, wearable_metrics, workout_days, workout_discomfort_logs, workout_exercise_sets, workout_exercises, workout_plan_versions, workout_plans, workout_sessions, xp_logs.
- **Storage**: `avatars` (avatar-uploader, URL pública), `meal-photos` (meal-logger e `/api/nutrition/log-meal`; nenhuma leitura na UI), `medical-docs` (privado, via `/api/physical-conditions`; nenhuma URL assinada gerada, sem visualização).
- **Realtime**: `subscribeAthleteRealtime` (`src/lib/athlete-data/realtime-sync.ts`) — canal `athlete-body:{userId}`, `INSERT` em `body_weight_logs`, `bioimpedance_data`, `athlete_measurements`, reemitido como `athlete-event`. Assinado só por `AthleteCentral` (dashboard). `calendario` e `dados` escutam o evento local `athlete-event`.
- **Cron**: `vercel.json` → `/api/cron/plan-response` toda segunda 09:00.

## Autenticação

Supabase Auth (`@supabase/ssr`): e-mail/senha, Google OAuth, recuperação por e-mail (PKCE e hash). `src/middleware.ts` protege `/app/*` com `redirectTo` e tira logados de `/login` e `/register`. Não há tela de "sessão expirada"; os fluxos mostram toasts genéricos ("Sessão expirada" só no MealLogger e no AvatarUploader).

## PWA e service worker

- `public/manifest.json`: `start_url /app/dashboard`, standalone, retrato, 3 atalhos (Dashboard, Iniciar Treino, IA Coach). Nome ainda é "Treinador Jayme — EDN".
- `public/sw.js` (cache `treinador-jayme-v3`): pré-cache de `/`, `/app/dashboard`, ícones; API sempre rede; navegação rede-primeiro com fallback; `_next/static` cache-first; resto rede-primeiro. Sem push, sem background sync.
- Registrado por `src/components/pwa-register.tsx`.

## Fila offline

`src/lib/offline-queue.ts`: fila em `localStorage` (`QueuedTx`), `insertOrQueue` (tenta gravar; erro de rede → enfileira; outro erro → `'error'`), `flushQueue` (idempotente por PK; **erros não-rede são descartados com `console.warn`, sem aviso ao usuário**), `startQueueAutoFlush` (ao carregar, no evento `online` e a cada 30 s). Fluxos que usam: treino, corrida, atividade manual, refeição, peso, medidas, bioimpedância. UI: `OfflineQueueFlusher` (banner e toast de enviados). Não há lista dos itens pendentes nem descarte manual.

## Capacitor e plugins usados pelo JS

| Plugin (acesso via `window.Capacitor.Plugins`) | Onde | Instalado no CI? |
|---|---|---|
| `App` (`getInfo`, `addListener('backButton')`, `minimizeApp`) | update-manager, apk-update-banner, running-tracker | sim (`@capacitor/app@8`) |
| `BackgroundGeolocation` | `src/native/location` (corrida) | sim (`@capacitor-community/background-geolocation`) |
| `Geolocation` | first-launch-permissions | sim |
| `HealthPlugin` (capacitor-health) | first-launch-permissions, workout-metrics, avg-hr, import-runs, wearable-hub | sim (`capacitor-health@8`) |
| `CoachEdnHealth` (plugin próprio Kotlin) | `src/native/health`, health-sync, enrichment-queue, debug | sim (arquivos copiados de `native/android`) |
| `Filesystem` | update-manager (baixar APK), run-detail-modal | sim |
| `FileOpener` | update-manager (instalar APK), run-detail-modal | sim |
| `Share` | run-detail-modal | **não** (cai no FileOpener/Web Share) |
| `LocalNotifications` | first-launch-permissions (só pede permissão) | **não** (chamada vira no-op) |
| `CapacitorHealthkit` | wearable-hub (iOS) | não (sem build iOS) |

## Nativo

- `native/android`: `CoachEdnHealthPlugin.kt` (isAvailable, permissões, queryWorkouts, queryWorkoutDetails, queryHeartRateSamples, queryWorkoutRoute; `start/stopLiveMetrics` vazios), `HealthConnectReader.kt`, `NativeModels.kt`, `SportMap.kt`, `HealthBackgroundSyncWorker.kt`, `WearHealthService.kt` (**não copiado** pelo CI: exige minSdk 30), `AndroidManifest.reference.xml`.
- `native/ios`: `CoachEdnHealthPlugin.swift`, `HealthKitReader.swift`, `LiveWorkoutManager.swift`, `Info.reference.plist` — referência, sem build.
- O projeto Android é gerado no CI (`npx cap add android`), não fica no repositório.

## CI e OTA

`.github/workflows/android-build.yml` (gatilho: `workflow_dispatch` ou push que altere `.ci-build-apk`): Node 22, Java 21, Capacitor 8, `capacitor.config.ts` com `server.url = https://treinador-jayme-app.vercel.app` (o APK é um WebView do site publicado), compileSdk 36 / minSdk 26, injeta permissões (localização fina/grossa/segundo plano, foreground service de localização, POST_NOTIFICATIONS, REQUEST_INSTALL_PACKAGES, isenção de bateria), keystore de debug fixo, APK debug publicado como Release `apk-vN`. O app detecta a release via API do GitHub (`ApkUpdateBanner`, `UpdateManager`) e instala com FileOpener.

## Testes

- 109 scripts `test:*` (motores puros compilados com `tsc` e executados com Node; agregadores `test:nutrition-os` e `test:cardio-os`).
- 1 teste jest.
- `scripts/v10`: 5 E2E Playwright + verificações de rotas, selects × schema, capturas e performance.
- Não há teste em aparelho Android (confirmado em `docs/KNOWN_LIMITATIONS.md`: "Validação em dispositivo físico … não executada").

## Itens citados em docs ou no briefing que não existem (ou não estão ligados) no código

| Item | Situação real |
|---|---|
| "45 APIs" (briefing) | São 46 |
| Notificações nativas (`docs/V9_CHECKLIST.md` item 147) | Não implementadas; só preferências e pedido de permissão (plugin nem é instalado) |
| Adapters Garmin/Fitbit/Polar (`docs/CAPACITOR-ANDROID.md`) | Inexistentes; só Health Connect (e HealthKit de referência) |
| Comparação com Strava | `lib/cardio/strava-compare.ts` + `runStravaCompare` no tracker sem nenhum campo na UI |
| Meta de prova na nutrição | `saveRace` em `nutricao/page.tsx` nunca é chamado |
| FC ao vivo pelo relógio Wear | `WearHealthService.kt` não entra no build; `startLiveMetrics` é vazio |
| DeloadBanner, WearableMetricsCard, WearableAutoSync, ChatInput/ChatMessage, gráficos de volume/peso, EdnScoreCard, AchievementCard, WorkoutSessionTimer, GpsMap | Componentes existem, sem uso na árvore viva |
| `/api/generate-cardio-plan`, `/api/nutrition/log-meal`, `/api/nutrition-diagnosis`, `/api/post-activity` | Rotas sem chamador |
| PATCH de condições | Existe na API; a UI só cria e remove (edição só via Coach) |
| Versões do plano | `workout_plan_versions` é gravado, nunca exibido |

## Riscos encontrados durante a auditoria (fora do escopo de UI, registrados para decisão)

1. **Árvore legada viva**: `src/app/(app)/*` gera rotas `/dashboard`, `/treinos`, `/cardio`… (confirmado no `.next/app-path-routes-manifest.json` local, que pode estar desatualizado). Ficam fora do middleware (que só protege `/app*`), mas o layout legado redireciona para `/login`. Duplicam telas antigas.
2. **Ações do Coach sem portão de UI**: `/api/ai-coach` aplica as ações ao fim do stream; a confirmação depende só da instrução ao modelo (`src/lib/ai-coach/agents.ts`). Não há desfazer.
3. **Fila offline descarta erros permanentes em silêncio** (ex.: sessão expirada, RLS), com perda de registro sem aviso.
4. **Preferências de notificação sem efeito**.
5. **"Limpar histórico" do Coach sem confirmação**; remover exercício do plano sem confirmação; sair de equipe sem confirmação.
6. **Três mecanismos de preferência de exercício** (perfil, `exercise_preferences`, favoritos em `localStorage`).
