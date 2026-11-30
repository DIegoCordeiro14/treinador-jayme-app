# Coach EDN V9 — Checklist persistente (182 blocos)

> Especificação: `COACH-EDN-V9-PROMPT-CLAUDE-CODE.md` (fornecida pelo dono do projeto).
> **Como retomar numa nova sessão:** leia este arquivo, `docs/V9_AUDIT_01_REPOSITORIO.md` e o último
> `docs/IMPLEMENTATION_REPORT.md`; rode `npx tsc --noEmit` e as suítes da onda; continue pelo primeiro item
> ⬜/🟡 da onda atual. Atualize este arquivo no mesmo commit de cada incremento.
>
> Legenda: ✅ implementado e testado · 🟡 parcial · ⬜ pendente · ⛔ bloqueado (acesso/fonte) ·
> 🔒 pronto, aguardando aprovação (migração em produção, deploy, assinatura) · 📱 exige dispositivo físico.
> "Base existente" = há motor/tela pré-V9 que deve ser consolidado, não reescrito.

**Onda atual: 01 (Fundação).** Últimos incrementos (30/11/2026): auditoria Bloco 01, baseline Bloco 04, P0-04; força real (e1RM), metas de nutrição só com confirmação, deload fora do GET (data local), prompts sem personificar o Jayme, Zod nas rotas de IA.

## Pendências que dependem do dono do projeto
1. 🔒 Aplicar `supabase/migrations/20261201_v9_p0_privacy_rls.sql` **junto** com o deploy do branch `v9/p0-privacy` (P0-01/02/03/05). Aprovado no chat; a ferramenta do Supabase foi **recusada 2x na tela** — aplicar aceitando o aviso de permissão ou colando o SQL no SQL Editor.
2. 🔒 Aprovar troca da assinatura do APK (keystore fora do repo público; usuários reinstalam uma vez) — P1-01.
3. ⛔ Fornecer o material do curso EDN (PDFs/transcrições exportados para uma pasta local) — Bloco 02.
4. 🔒 Autorizar deploy (push para `main`) a cada onda.

## Fase 01 — Auditoria técnica e metodológica (Onda 01)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 01 | Auditoria integral do repositório | ✅ | `docs/V9_AUDIT_01_REPOSITORIO.md` (5 P0, 8 P1, 8 P2, 3 P3) |
| 02 | Auditoria Jayme De Lamadrid | ⛔ | Drive exige login; YouTube/Instagram sem conteúdo via HTML. Ver `EDN_SOURCE_REGISTRY.md` |
| 03 | Methodology Knowledge Base | 🟡 | `src/lib/edn-methodology/` (rest, rir, set-type). Faltam progression/volume/fatigue/exercise/periodization; constantes ainda espalhadas |
| 04 | Baseline e regressões | 🟡 | `docs/V9_BASELINE_TESTES.md` 102/102. Faltam screenshots e fixtures de atletas |

## Fase 02 — Motor central de treinamento (Onda 02)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 05 | Training Methodology Engine | ⬜ | base existente: orchestrator-v3 + workout-builder |
| 06 | Set Taxonomy Engine | 🟡 | `set-type-engine.ts` + `set-type-rules.ts`; integrar à prescrição |
| 07 | Warm-up & Feeder Intelligence | ⬜ | |
| 08 | Effective Set Engine | 🟡 | `computeEffectiveStimulus`; ligar ao muscle-volume-intelligence |
| 09 | RIR Intelligence Engine | 🟡 | `rir-rpe-engine.ts`; execução grava `prescribed_rir` × `rir` (c111ff0) |

## Fase 03 — Adaptive Rest Intelligence (Onda 02)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 10 | Adaptive Rest Engine | ✅ | `adaptive-rest-engine.ts` (18/18) |
| 11 | Rest Demand Model | 🟡 | contrato atual `RestPrescription`; faltam `evidenceIds`, `performanceDropPct` |
| 12 | Rest Response Learning | 🟡 | motor + coleta na execução (26/26); sem tabela de perfil persistido |
| 13 | Rest Timer Integration | 🟡📱 | ligado em `app/treinos/[id]/executar` (c111ff0); falta validar em aparelho e “preferência de iniciar timer” |
| 14 | Rest Adherence & Analytics | 🟡 | recomendado×realizado gravados; sem tela de análise |

## Fase 04 — Progressão e carga (Onda 02)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 15 | Load Intelligence Engine | ⬜ | base existente: load-intelligence, prescribe-loads (GET escreve — P1-02) |
| 16 | Multidimensional Progression | 🟡 | `strength-trend.ts`: força por e1RM/exercício (antes volume era chamado de força) |
| 17 | Equipment-aware Progression | ⬜ | |
| 18 | Performance Plateau Engine | ⬜ | base: stagnation-engine, recomposition-plateau |
| 19 | Progression Safety Guardrails | 🟡 | `training-safety-gate.ts` (13/13), não invocado nas rotas |

## Fase 05 — Volume, frequência, periodização (Onda 02)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 20 | Individual Volume Engine | ⬜ | base: muscle-volume-intelligence, effective-muscle-volume |
| 21 | Muscle Priority Engine | ⬜ | base: priority-allocation/budget |
| 22 | Exercise Order Intelligence | ⬜ | base: exercise-order-engine |
| 23 | Session Fatigue Planner | ⬜ | base: session-fatigue-planner |
| 24 | Adaptive Split Engine | ⬜ | base: split-generation-engine |
| 25 | Mesocycle Intelligence | ⬜ | `profiles.mesocycle_number`; `weeksOnPlan` default 0 (P1-07) |
| 26 | Adaptive Deload Engine | 🟡 | fim do deload em `POST /api/plan-maintenance` com data local (`deload-expiry.ts`, 13/13); motor ainda por semanas |

## Fase 06 — Adaptive Athlete Intelligence (Onda 03)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 27 | Athlete Response Profile | ⬜ | base: training-response-profile |
| 28 | Individual Response Engine | ⬜ | |
| 29 | Decision Outcome Tracking | ⬜ | base: decision-outcome-engine, athlete_decisions |
| 30 | Athlete Limiting Factor Engine | ⬜ | |

## Fase 07 — Athlete Data Hub 3.0 (Onda 01)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 31 | Single Source of Truth | ⬜ | perfil guarda medições dinâmicas (`weight_kg` etc.) |
| 32 | Unified Body Measurement | 🟡 | autopilot passou a usar o peso canônico (mesmo resolvedor do athlete-360); `profiles.weight_kg` ainda é escrito por telas |
| 33 | Canonical Measurement Contract | 🟡 | `athlete_measurements` + `athlete-data/types.ts` |
| 34 | Data Resolution Engine | 🟡 | `data-resolution-engine.ts` |
| 35 | Current Athlete Snapshot | 🟡 | `current-athlete-snapshot.ts` |
| 36 | Event-driven Invalidation | 🟡 | 2 event buses (P2-02) |
| 37 | Data Quality & Provenance | 🟡 | `data-quality-engine.ts` |
| 38 | Deduplication & Idempotency | 🟡 | tombstones de cardio; fila offline idempotente |
| 39 | Athlete State Consolidation | ⬜ | stateV2 composto em paralelo ao snapshot |
| 40 | Data Hub Migration | ⬜ | exige aprovação (backfill) |

## Fase 08 — Nutrição (Onda 04)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 41 | Canonical Nutrition Engine | 🟡 | meta nova só com confirmação (`pendingTargets` + POST); meta vigente coerente nas telas (`withConfirmedTarget`, 10/10) |
| 42 | Energy Expenditure Engine | ⬜ | |
| 43 | Adaptive Calorie Targets | ⬜ | |
| 44 | Macronutrient Consistency | ⬜ | |
| 45 | Training & Nutrition Timing | ⬜ | |
| 46 | Food Intelligence | ⬜ | base: analyze-meal, meal-logger |
| 47 | Nutrition Response Profile | ⬜ | |

## Fase 09 — Cardio (Onda 04)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 48 | Canonical Cardio Plan Engine | ⬜ | 4 motores a consolidar |
| 49 | Cardio Response Profile | 🟡 | cardio-response-profile (upsert em GET — P1-02) |
| 50 | GPS Core | 🟡 | gps-core/filter/anomaly |
| 51 | GPS Quality Engine | ⬜ | |
| 52 | Heart Rate Intelligence | 🟡 | hr-outlier, heart-rate-zone |
| 53 | Cardio Load Engine | 🟡 | km90 corrigido (janela de 90 dias); ACWR ainda por km |
| 54 | Cardio Performance Forecast | 🟡 | performance-forecast-engine |
| 55 | Multisport Intelligence | 🟡 | sport-types, sport-intelligence-profiles |
| 56 | Concurrent Training Engine | 🟡 | concurrent-training-engine |

## Fase 10 — Recuperação e segurança (Onda 04)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 57 | Recovery Intelligence Engine | ⬜ | |
| 58 | Athlete Readiness | ⬜ | |
| 59 | Physical Condition Engine | 🟡 | physical-condition-engine |
| 60 | Training Safety Engine | 🟡 | training-safety-gate não universal |
| 61 | Discomfort Monitoring | 🟡 | workout_discomfort_logs (session_id/exercise_id nulos na execução) |

## Fase 11 — Coach IA (Onda 03)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 62 | Athlete Operating System | ⬜ | `injuryRisk='none'`, `weeksOnPlan=0` defaults (P1-07) |
| 63 | Next Best Action Engine | 🟡 | next-best-action-engine |
| 64 | Coach Agent Architecture | 🟡 | identidade única `ai-coach/identity.ts`; nenhum prompt personifica o Jayme (P1-04 corrigido) |
| 65 | Structured Coach Output | ⬜ | |
| 66 | Coach Action Execution | 🟡 | apply-action sem Zod (P1-05) |
| 67 | Daily Briefing 3.0 | ⬜ | |
| 68 | Coach Memory | ⬜ | athlete_memory existe |

## Fase 12 — Perfil, calendário, dashboard (Onda 04)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 69 | Profile Data Architecture | 🟡 | P0-02 corrigido na migração 🔒 |
| 70 | Schedule Engine | ⬜ | |
| 71 | Unified Calendar | ⬜ | |
| 72 | Today Workout Selector | ⬜ | |
| 73 | Athlete 360 Refactor | 🟡 | bugs `km90`/`volumeTrendPct`/força corrigidos (P1-03); hardcodes de AOS pendentes |
| 74 | EDN 360 Consistency | ⬜ | |

## Fase 13 — Wearables (Onda 04)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 75 | Health Connect Audit | ⬜📱 | |
| 76 | Wearable Provider Registry | ⬜ | |
| 77 | Activity Import Pipeline | 🟡 | import-runs, fingerprint, tombstones |
| 78 | Heart Rate Live Capability | ⬜ | |
| 79 | Sync Observability | 🟡 | diagnóstico no modal de importação |

## Fase 14 — Backend, banco, segurança (Onda 01)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 80 | API Contract Standardization | 🟡 | `lib/api/validate.ts`; Zod em 7 rotas de IA (21/21); faltam as demais |
| 81 | TypeScript Domain Contracts | ⬜ | 566 `any` |
| 82 | Database Integrity | 🟡 | 26 FKs sem índice, 97 initplan, schema não versionado (P1-06) |
| 83 | Privacy & LGPD | 🟡🔒 | migração P0 preparada |
| 84 | Account Deletion | 🟡 | delete-account (service role); validar `profile_cards` cascata |
| 85 | AI Security | 🟡 | P0-04 corrigido; papel `system` vindo do cliente bloqueado; limites de tamanho; falta rate-limit |

## Fase 15 — Offline-first (Onda 06)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 86 | Offline Data Architecture | ⬜ | progresso do treino em localStorage |
| 87 | Offline Mutation Queue | 🟡 | offline-queue.ts (idempotente por id) |
| 88 | Session Recovery | 🟡 | treino retoma; pares de descanso retomam (c111ff0) |
| 89 | Cross-device Consistency | 🟡 | realtime-sync |

## Fases 16–27 — Experiência (Onda 05)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 90 | Frontend Audit | ⬜ | | 
| 91 | Product Experience References | ⬜ | |
| 92 | EDN Design System 3.0 | ⬜ | |
| 93 | Canonical UI Components | ⬜ | |
| 94 | Typography & Hierarchy | ⬜ | |
| 95 | Mobile-first | ⬜ | |
| 96 | Adaptive App Shell | ⬜ | |
| 97 | Quick Actions | ⬜ | |
| 98 | Active Session Bar | ⬜ | |
| 99 | Operational Dashboard | ⬜ | |
| 100 | Athlete Readiness UI | ⬜ | |
| 101 | EDN 360 Experience | ⬜ | |
| 102 | Training Home | ⬜ | |
| 103 | Workout Plan Builder | ⬜ | |
| 104 | Workout Execution Mode | 🟡 | |
| 105 | Exercise Execution Card | ⬜ | |
| 106 | Set Logger 3.0 | 🟡 | séries adicionadas começam vazias (c111ff0) |
| 107 | Load Suggestion UI | 🟡 | |
| 108 | Adaptive Rest Timer UI | 🟡📱 | motivos, ±, som, vibração; falta notificação nativa |
| 109 | In-session Coach | ⬜ | |
| 110 | Muscle Map | ⬜ | |
| 111 | Workout Summary | 🟡 | |
| 112 | Exercise Library | 🟡 | |
| 113 | Exercise Detail | ⬜ | |
| 114 | Exercise Comparison | ⬜ | |
| 115 | Cardio Home | 🟡 | |
| 116 | Running Tracker | 🟡📱 | |
| 117 | Cardio Activity Detail | 🟡 | |
| 118 | Cardio Analytics | ⬜ | |
| 119 | Nutrition Dashboard | 🟡 | |
| 120 | Quick Food Logger | 🟡 | |
| 121 | Food Review | ⬜ | |
| 122 | Nutrition Trend UI | ⬜ | |
| 123 | Athlete Evolution | 🟡 | |
| 124 | Body Composition UI | 🟡 | |
| 125 | Strength Analytics | ⬜ | |
| 126 | Training Response UI | ⬜ | |
| 127 | Athlete Timeline | 🟡 | |
| 128 | Coach Interface | 🟡 | |
| 129 | Contextual Entry Points | ⬜ | |
| 130 | Action Cards | 🟡 | action-card.tsx |
| 131 | Coach Memory UI | ⬜ | |
| 132 | Calendar Experience | 🟡 | |
| 133 | Profile Experience | 🟡 | |
| 134 | Data Hub Experience | 🟡 | tela /app/dados |
| 135 | Data Conflict Resolution | 🟡 | measurements/confirm |
| 136 | Recovery Dashboard | ⬜ | |
| 137 | Safety UI | 🟡 | |
| 138 | Wearable Connection Center | ⬜ | |
| 139 | Sync Experience | 🟡 | |
| 140 | Healthy Gamification | ⬜ | XP manipulável sem login (P0-05) 🔒 |
| 141 | Ranking & Teams | 🟡🔒 | social público p/ anon (P0-01) |
| 142 | Share Experience | ⬜ | |

## Fases 28–29 — Android e offline (Onda 06)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 143 | Capacitor Architecture | ⬜📱 | keystore público (P1-01) 🔒 |
| 144 | Edge-to-edge | ⬜📱 | |
| 145 | Android Back Button | 🟡📱 | bottom sheet da série trata o voltar |
| 146 | Native Haptics | 🟡📱 | `navigator.vibrate` no timer |
| 147 | Native Notifications | ⬜📱 | |
| 148 | Background Reliability | 🟡📱 | timer por timestamp absoluto |
| 149 | Keyboard Experience | ⬜📱 | |
| 150 | App Startup | ⬜📱 | |
| 151 | Offline Workout | 🟡📱 | |
| 152 | Offline Status UI | ⬜ | |
| 153 | Offline Coach Fallback | ⬜ | |

## Fases 30–32 — Qualidade (Onda 07)
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 154 | Performance Audit | ⬜ | |
| 155 | Server & Client Components | ⬜ | |
| 156 | Data Fetching | ⬜ | |
| 157 | Chart Performance | ⬜ | |
| 158 | Performance Budget | ⬜ | |
| 159 | WCAG 2.2 AA | ⬜ | |
| 160 | Touch Targets | ⬜ | |
| 161 | Microinteractions | ⬜ | |
| 162 | Loading, Empty & Error | ⬜ | |
| 163 | Localização PT-BR | ⬜ | telas com texto sem acento ("exercicios", "series") |
| 164 | Observability | ⬜ | |
| 165 | Deterministic Engine Tests | 🟡 | 102 suítes |
| 166 | Data Integration Tests | ⬜ | |
| 167 | Workout End-to-End | ⬜ | |
| 168 | Android Test Matrix | ⬜📱 | |
| 169 | Visual Regression | ⬜ | |
| 170 | Security Tests | 🟡 | testes RLS escritos na migração P0 (rodar após aplicar) |

## Fase 33 — Roadmap
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 171 | Onda 01 Fundação | 🟡 | em andamento |
| 172–177 | Ondas 02–07 | ⬜ | Onda 02 já tem descanso adaptativo integrado (adiantado) |

## Fase 34 — Documentação e entrega
| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 178 | Documentação técnica | 🟡 | `docs/V9_*`, `IMPLEMENTATION_REPORT`, `KNOWN_LIMITATIONS` |
| 179 | Build Validation | 🟡 | tsc/build OK; lint quebrado por configuração |
| 180 | Critérios finais de aceitação | ⬜ | |
| 181 | Relatório de implementação | 🟡 | por onda em `IMPLEMENTATION_REPORT.md` |
| 182 | Diretriz final | — | |
