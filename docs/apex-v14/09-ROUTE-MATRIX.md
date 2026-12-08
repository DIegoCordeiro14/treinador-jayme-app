# 09 — Matriz de rotas

Commit `524ccd3` (main, 2026-12-01). São 25 rotas de página vivas: 1 pública, 3 de acesso e 21 autenticadas. Numeração V13 = posição exibida no protótipo. Jornadas V14 conforme `03-FUNCTIONAL-GAPS.md`, seção 5.

## Rotas vivas

| Rota | Tipo | Página/componente raiz | Jornadas V13 | Jornadas V14 | APIs | Estados (tratados no código) |
|---|---|---|---|---|---|---|
| `/` | pública | `src/app/page.tsx` (server; redireciona logado) | — | J-01 | — | anônimo; logado → `/app/dashboard` |
| `/login` | pública (acesso) | `src/app/(auth)/login/page.tsx` | V13-01 | J-01 | — (Supabase Auth) | carregando, erro de credencial, OAuth com erro, modal de recuperação (enviado) |
| `/register` | pública (acesso) | `src/app/(auth)/register/page.tsx` + `registerAction` | V13-01 | J-01 | — | validação zod, erro do servidor, OAuth |
| `/auth/reset-password` | pública (acesso) | `src/app/auth/reset-password/page.tsx` | — | J-02 | — | verificando, link inválido/expirado, formulário, sucesso → dashboard |
| `/app/dashboard` | autenticada | `DashboardPage` (server) + AthleteCentral, DailyBriefingPanel, ThreeLayerPanel, WorkoutTodayClient, WeeklyCalendarStrip, SafetyStatusCard, StatsCard | V13-03, 31, 32, 33, 34 | J-06 | athlete-360, daily-briefing, decisions/evaluate, athlete-state, physical-conditions | usuário novo (primeiros passos), sem plano, sem bio, carregando; erros silenciosos; realtime |
| `/app/treinos` | autenticada | `TreinosPage` + Dialog Novo Plano | V13-04, 05 | J-07 | — (Supabase direto) | skeleton, vazio, bloqueado (<80% do perfil), erro ao criar |
| `/app/treinos/[id]` | autenticada | `PlanDetailPage` + AutoProgressionBanner, ExercisePreferenceToggle, GenerationExplanationCard, 3 Dialogs | V13-04, 05, 38, 41, 42, 46, 48 | J-08, J-09 | plan-maintenance, generate-workout | skeleton, plano inexistente, dia vazio, gerando, prévia, confirmar, excluir |
| `/app/treinos/[id]/executar?day=` | autenticada (imersiva no celular) | `ExecutarPage` + RestTimer | V13-06, 07, 08, 39, 40, 112 | J-10, J-11, J-12, J-13 | pre-workout-check, plan-maintenance, prescribe-loads, workout-coach | fases warmup/active/summary; pausado; retomado do localStorage; IA indisponível; salvando; salvo offline; erro |
| `/app/calendario` | autenticada | `CalendarioPage` | V13-11, 35, 36, 52 | J-16 | athlete-360, athlete-timeline, schedule-workouts | sem plano, dia vazio, programando, erro, interferência |
| `/app/cardio` | autenticada | `CardioPage` (ErrorBoundary) + RunningTracker, RunDetailModal, CardioIntelligenceCards, AutopilotCard | V13-12, 13, 14, 52–56, 104, 105, 106 | J-17, J-18, J-19, J-20 | cardio-intelligence, autopilot, analyze-cardio, run-briefing | vazio, importando, já importada, excluída (tombstone), desfazer, lixeira, GPS adquirindo/desligado, corrida interrompida, salvo offline |
| `/app/exercicios` | autenticada | `ExerciciosPage` + ExerciseCard (Dialog) | V13-09, 10, 49 | J-14 | — | skeleton, sem resultados (limpar filtros), favoritos |
| `/app/historico` | autenticada | `HistoricoPage` | V13-25, 48 | J-15 | — | vazio, expandido, carregar mais |
| `/app/evolucao` | autenticada | `EvolucaoPage` (8 abas) + EvolutionIntelligencePanel/Tab, ProjectionCompare, TwinScenariosCard, SafetyStatusCard, 2 Dialogs | V13-17, 18, 19, 44, 45, 65–70, 72, 91–93, 101, 102 | J-24, J-25, J-26 | exercise-evolution, extract-bioimpedance, generate-nutrition, generate-weekly-report, nutrition-score-history, progress-intelligence, volume-analysis, evolution-intelligence, plan-response, twin-scenarios, apply-action, athlete-state | vazios por aba, extração para revisão, salvo offline, gerando relatório |
| `/app/nutricao` | autenticada | `NutricaoPage` (4 abas) + MealLogger, NutritionDecisionCard, FoodConsistencyCard, MetabolicCalibrationCard | V13-15, 16, 58–64, 95–99, 111 | J-21, J-22, J-23 | autopilot, generate-nutrition, nutrition-coach, nutrition/analyze-meal, nutrition/foods, nutrition/consistency, nutrition/calibration, wearable-sync (autoSync no APK) | nada registrado, sem plano, analisando, falha de reconhecimento, voz indisponível, salvo offline |
| `/app/condicoes` | autenticada | `CondicoesPage` | V13-24, 75, 86–89 | J-27 | physical-conditions (GET/POST/DELETE), physical-condition/analyze-document | carregando, sem restrições, analisando, revisar e confirmar, remover (confirm) |
| `/app/dados` | autenticada | `DadosPage` | V13-22, 73, 74 | J-28 | current-snapshot, measurements/confirm | carregando, dados insuficientes, divergência, resolvido |
| `/app/ia` (`?ask=`) | autenticada | `IAPage` + MarkdownText | V13-21, 37, 71, 112 | J-30, J-31 | ai-coach, athlete-360, daily-briefing, extract-workout | conversa nova, streaming, erro, histórico (drawer), importando ficha, arquivo >8 MB |
| `/app/feed` | autenticada | `FeedPage` | V13-29, 107 | J-32 | — | vazio, carregar mais, curtida revertida em erro |
| `/app/ranking` | autenticada | `RankingPage` (abas) | V13-26 | J-33 | — (rpc `refresh_leaderboards_now`) | carregando, vazio |
| `/app/equipes` | autenticada | `EquipesPage` + 2 Dialogs | V13-27 | J-33 | — | membro/não membro, código inválido, copiado |
| `/app/desafios` | autenticada | `DesafiosPage` | V13-28 | J-33 | generate-challenges | gerando, concluído (+XP) |
| `/app/conquistas` | autenticada | `ConquistasPage` | V13-29 | J-33 | — | sem conquistas |
| `/app/perfil` | autenticada | `PerfilPage` (5 abas) + AvatarUploader, CanonicalBodyCard | V13-02, 30, 46, 76, 108 | J-03, J-04 | body-state, delete-account (rpc `evaluate_athlete`) | salvando, % de completude, confirmação de exclusão, exclusão parcial |
| `/app/atualizacoes` | autenticada | `UpdateManager` | V13-77 | J-35 | — (api.github.com) | Web: indisponível; nativo: verificando, atualizado, disponível, baixando, baixado, instalando, erro |
| `/app/debug/health` | autenticada (oculta: não está em `nav-config.ts`) | `DebugHealthPage` | V13-57, 78 | J-29 | athlete-360 | log textual; sem plugin no Web |

## Componentes globais (todas as rotas `/app/*`)

| Componente | Jornadas V13 | Jornada V14 | Observação |
|---|---|---|---|
| Sidebar / MobileNav (Header, BottomNav, MobileDrawer) | shell V13 | J-05 | MobileNav oculto em `/executar` |
| ActiveSessionBar | — | J-05 | oculto em `/executar` |
| OfflineQueueFlusher | V13-79 | J-05 | banner offline/enviando |
| ApkUpdateBanner | V13-77 | J-35 | só no APK |
| FirstLaunchPermissions | V13-80 | J-34 | só no APK, uma vez |

## Rotas não vivas e de sistema

| Rota | Tipo | Situação |
|---|---|---|
| `/dashboard`, `/treinos`, `/treinos/[id]`, `/treinos/[id]/executar`, `/treinos/records`, `/calendario`, `/cardio`, `/conquistas`, `/desafios`, `/equipes`, `/evolucao`, `/exercicios`, `/feed`, `/historico`, `/ia`, `/perfil`, `/ranking` | legado `src/app/(app)` (17) | Compiladas (aparecem no manifest local `.next`), fora do middleware, com layout próprio que exige login. Sem jornada V14. **Recomendação**: remover ou redirecionar para `/app/*`. |
| `/api/cron/plan-response` | cron (Vercel, seg 09:00) | Sem UI; alimenta J-26 |
| `/api/generate-cardio-plan`, `/api/nutrition/log-meal`, `/api/nutrition-diagnosis`, `/api/post-activity` | API órfã | Sem chamador; fora do V14 até haver decisão |

> Numeração: as colunas "Jornadas V14" acima usam a numeração preliminar J-xx. A correspondência com a numeração final do protótipo (J01…J51) está em `03-FUNCTIONAL-GAPS.md`, seção 6.
