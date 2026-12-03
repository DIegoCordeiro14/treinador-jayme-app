# Coach EDN · Multisport Intelligence Engine — Sumário executivo

**Status desta entrega:** auditoria + proposta. Nenhum motor de produção, migração, APK, OTA ou deploy foi alterado. Tudo o que está em `docs/multisport-intelligence/` é proposta aguardando aprovação; o único código produzido é o protótipo HTML navegável (`prototype/`) e contratos/migrações como *arquivos de proposta* (não aplicados).

Data da auditoria: 2026-12-02 · commit base `8522faa` (main) · banco `udetswmnejfqtetvjpjz` (leitura apenas).

---

## 1. A pergunta que o pedido fez — e a resposta curta

> "Identifique se atualmente existe uma limitação que permite importar somente corrida, caminhada ou musculação."

**Existe, mas não onde se esperaria.** A camada nativa já lê *qualquer* `ExerciseSessionRecord` do Health Connect, e o normalizador TypeScript já conhece 26 modalidades (`src/lib/cardio/sport-types.ts`). O estrangulamento acontece **depois da importação**:

| Etapa | Estado real (evidência) | Efeito |
|---|---|---|
| Leitura HC (Kotlin) | `SportMap.kt` mapeia **19** dos ~60 `exerciseType`; o resto vira `"other"` | Boxe, artes marciais, pilates, escada, futsal etc. chegam como "Outro" |
| Normalização TS | 26 categorias em `sport-types.ts`, mas os motores que decidem usam **7–8 kinds** (`ActivityKind`, `CardioEnergyInput.modality`, `SportKey`, `SessionSlot.kind`) | Jiu-Jitsu, funcional, lutas → `other`/`run_easy` |
| Persistência | `cardio_sessions.sport_type` é gravado só pelo `health-sync.ts`; o caminho de importação da tela (`cardio/page.tsx:importRun`) **não grava**; no banco de produção **100 de 100 linhas têm `sport_type = NULL`** e **nenhum motor lê a coluna** | A modalidade efetiva do app é o texto livre `type` ('Corrida', 'Bicicleta', 'Natação'…) |
| Fadiga/recuperação | `cardio-intelligence/route.ts:243` → `kind: 'running' as const` para **toda** sessão | Natação e boxe contam como fadiga de **membros inferiores** |
| Carga/ACWR/score | `athlete-360`, `athlete-context`, `cardio-recommendation` somam **km** | 48 das 100 sessões não têm distância: contribuem **zero** para carga, ACWR e score de cardio |
| Musculação externa | `classifyNativeWorkout` → força sem `workout_session` do Coach = **skip** | CrossFit, calistenia e musculação feitas fora do app são descartadas |
| Calendário | Só `schedule_config` (padrão semanal + rótulo + recomendação de cardio) + sessões realizadas | Não há atividade planejada, recorrência, status, registro manual retroativo nem reconciliação |

Em uma frase: **o app importa quase tudo e entende quase nada além de corrida.**

## 2. O que a proposta muda (sem criar uma solução por modalidade)

1. **Catálogo canônico de modalidades** (`04-SPORT-CATALOG.csv`): 78 modalidades com id estável, **cobrindo os 159 modos de treino do Xiaomi Watch S4** (relógio de referência; mapa em `23-XIAOMI-S4-WORKOUT-MAP.csv`) (`combat.bjj`, `swim.pool`), hierarquia categoria → subcategoria → modalidade, mapeamento HC/HealthKit/provedores e "classificação a confirmar" quando a origem só dá a categoria. Substitui os **cinco** vocabulários hoje divergentes (`SportMap.kt`, `sport-types.ts`, `normalizeModality`, `ActivityKind`, `SportKey`).
2. **Perfil fisiológico por modalidade** (`06`): 12 dimensões, versionado, com **modulação por sessão** (aula técnica ≠ sparring) e fonte metodológica declarada. Nada entra como verdade fisiológica: tudo é `EDN_ENGINEERING` até validação de Jayme, com faixas, não números mágicos.
3. **Unified Activity Model** (`05`): `cardio_sessions` evolui para *a* tabela de atividade realizada (modalidade canônica, status, RPE, métricas específicas em JSONB tipado, carga multidimensional, qualidade/confiança/proveniência/versão). `workout_sessions` continua para musculação do Coach. Planejamento entra em `planned_activities` + `activity_recurrences` (RRULE). Uma **view** `v_unified_activities` unifica a leitura. **Nenhuma segunda fonte de verdade**.
4. **Multisport Load Engine** (`09`): carga em dimensões (cardiovascular, metabólica, neuromuscular, muscular localizada, sistêmica, impacto articular), métodos sRPE / TRIMP (Edwards/Banister) / duração escolhidos pela **disponibilidade de dados**, cada um com unidade, confiança e limitação. Fim da equivalência "minutos = séries" e do "tudo é km".
5. **Integrações** (`10`–`13`): o `fatigue-state-engine` recebe o perfil da modalidade (não `'running'` fixo); nutrição distingue gasto planejado / registrado / estimado / consolidado e nunca soma sessão + calorias diárias do relógio; cardio diferencia estímulo cardiovascular de meta específica de corrida; recuperação usa fadiga localizada por região muscular real.
6. **Calendário esportivo unificado** (`14`–`16`): planejado, realizado, importado, manual, recorrente, competição, cancelado — em uma só grade, com estados, prioridade/flexibilidade e **reconciliação** planejado ↔ realizado por correspondência com confiança e confirmação quando ambígua.
7. **Coach IA** (`17`): bloco `[ATIVIDADES]` canônico, seis ações novas pelo portão de confirmação existente, respostas às oito perguntas do pedido consultando motores.
8. **Web + Android** (`18`, protótipo): 18 telas novas/evoluídas sobre o design system APEX V14, protótipo navegável em `prototype/index.html`.

## 3. Achados que exigem decisão sua antes da implementação

| # | Decisão | Recomendação |
|---|---|---|
| D1 | Renomear `cardio_sessions` → `sport_activities`? | **Não** agora. 20+ consumidores; evoluir in place com `modality_id` e uma view. Renome fica para uma fase posterior, se quiser. |
| D2 | Materializar recorrências? | Janela rolante de 8 semanas + expansão on-the-fly por RRULE; exceções em tabela própria. Nunca infinito. |
| D3 | Health Connect: pedir `READ_HEALTH_DATA_IN_BACKGROUND` e `READ_HEALTH_DATA_HISTORY`? | **Sim** para background (hoje o worker lê e descarta — é no-op); histórico >30 dias só se você quiser importação retroativa. |
| D4 | Adotar Changes API do HC (exclusões/atualizações na origem)? | **Sim** — hoje uma atividade apagada no relógio continua no app para sempre. |
| D5 | Peso do sRPE na carga quando há FC | Propomos: FC manda quando há ≥60% de cobertura de amostras; sRPE complementa; nunca somam. Validar com Jayme. |
| D6 | Conversão de outras modalidades em "séries efetivas" de hipertrofia | **Nunca.** Apenas fadiga localizada e carga; a seleção de exercícios reage à fadiga, não a uma equivalência. |
| D7 | Modos do S4 sem carga física (xadrez, e-sports, pebolim…) e de lazer (boliche, pesca, dardos…) | Importar para o histórico com `other.sedentary` (carga 0) e `other.leisure` (fator 0,2); nunca contar como treino nem gerar calorias de treino. |
| D8 | Triatlo do S4 (sessão composta) | Uma atividade-pai para o calendário + 3 filhas (nado, bike, corrida) para carga e fadiga; transições não geram carga. |

## 4. Números da auditoria

- 6 arquivos Kotlin, 4 Swift (iOS é código de referência; não há build iOS).
- Health Connect `connect-client 1.1.0-alpha10` (injetado no CI), minSdk 26, compileSdk 36. O projeto Android **não está no repositório**: é gerado em `.github/workflows/android-build.yml`.
- Tabelas de atividade no banco: 18 (lista em `01`); nenhuma de agenda/recorrência.
- Produção: 100 sessões de cardio (21 importadas, 48 sem distância, 15 com `hr_metrics`), 247 sessões de força, 44 dias de wearable (3 fontes), 113 itens na fila de enriquecimento, 38 sinais de fadiga.
- Testes relacionados: 15 scripts `test:cardio*`/`test:healthbridge`/`test:fingerprint`; a auditoria de cardio (47 checks) é **centrada em corrida**.

## 5. Ordem de execução proposta (detalhe em `21`)

Fase 0 (sem risco): catálogo + perfis como módulo puro, com testes — nenhum motor muda.
Fase 1: normalização única (HC/HK/providers → catálogo) e `modality_id` em `cardio_sessions` (migração aditiva); back-fill dos 100 registros.
Fase 2: load engine + fadiga por perfil + nutrição sem dupla contagem.
Fase 3: calendário unificado (planejado/recorrência/reconciliação) + registro manual.
Fase 4: Coach IA + Android (permissões background/histórico, Changes API, bottom sheets).
Cada fase tem critérios de aceitação, cenários sintéticos e plano de rollback.

**Fase 0 aprovada em 2026-12-02 e implementada** (`src/lib/sports/`: catalog, profiles, normalize, derive-metrics, load-engine, recurrence, reconcile, dedup — puros; `npm run test:multisport` e `npm run audit:multisport`, 46 verificações). Nenhum arquivo de `src/app`, `src/lib/edn` ou `native` alterado. **Fase 1 implementada em 2026-12-02** (modalidade canônica na importação, proveniência, força externa importada, tela de classificação/enriquecimento, Kotlin transportando os campos novos). **Fase 2 implementada em 2026-12-02** (fadiga/carga/recuperação/nutrição/segurança pelo perfil da modalidade; flag `MULTISPORT_FATIGUE`). **Fase 3 implementada em 2026-12-02** (calendário unificado: planejadas, séries RRULE, reconciliação, registrar/agendar na aba Calendário). **Fase 4 implementada em 2026-12-02** (Coach IA com 7 ações pelo portão e agente de atividades; Android com Changes API, leitura em background e lotes do worker — APK a gerar no CI). **Fase 5 em 2026-12-03** (Strava OAuth, rota GPS no plugin próprio sem `capacitor-health`, agendar offline, arrastar para reagendar, Playwright, `[ATIVIDADES]` com próximas e conflitos). **Depende de você:** credenciais do Strava e `PROPOSAL_multisport_phase5_strava.sql`; migrações das Fases 1–3 já aplicadas em 2026-12-02 — antes: aplicar `migrations/PROPOSAL_multisport_phase1.sql`, `BACKFILL_modality_phase1.sql`, `PROPOSAL_multisport_phase2.sql` e `PROPOSAL_multisport_phase3.sql`; até lá o app grava só as colunas antigas e deriva a modalidade do rótulo `type`.
