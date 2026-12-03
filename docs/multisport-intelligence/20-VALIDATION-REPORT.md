# 20 — Relatório de validação (desta entrega)

Esta entrega é **auditoria + proposta**. O que foi validado é o estado atual; a proposta ainda não tem código de produção e, portanto, não tem testes executados. Tudo abaixo foi rodado em 2026-12-02 sobre `main @ 8522faa`.

## 1. Executado

| Item | Resultado |
|---|---|
| `npm run test:healthbridge` | OK (27 asserções) — classificação nativa, dedup, matching força |
| `npm run test:fingerprint` | OK |
| `npm run test:cardio-os` (plan, diag, hr, gps, energy, resp, adh, concurrent, sportsafety, fatigue) | OK |
| `npm run test:cardioslots`, `test:active-session`, `test:coach-actions` | OK |
| Auditoria metodológica de cardio | 47/47 OK (01-prescrição 12, 02-zonas 8, 03-interferência 12, 04-restrição/progressão 15) — **todos centrados em corrida** |
| Suíte completa do projeto (rodada na sessão anterior, mesmo commit) | 122/122 |
| Consultas ao banco de produção (somente leitura) | 5 consultas (distribuição por tipo/provedor, tabelas, constraints, RLS, contagens) — resultados em `01 §1.3` |

## 2. Confirmado por evidência (negativo)

- `sport_type` nulo em 100 % das sessões; nenhum leitor.
- `kind: 'running'` fixo na fadiga (`cardio-intelligence/route.ts:243,249`).
- Worker Android não persiste nada; `TotalCaloriesBurned` nunca lido; rota do plugin próprio vazia.
- Sem tabelas de agenda/recorrência; `schedule_config` é a única fonte de planejamento.
- Sem Changes API; sem permissões de background/histórico.
- `wearable_metrics.source` CHECK rejeita `samsung_health`, `zepp`, `xiaomi`, `huawei`, `strava`.

## 3. Não validado (e por quê)

| Item | Motivo | Como validar |
|---|---|---|
| Manifesto Android final | projeto gerado no CI, não versionado | baixar artefato do workflow e inspecionar `AndroidManifest.xml` mesclado |
| Comportamento real do Health Connect (Samsung/Zepp/Garmin) | exige aparelho | roteiro: conceder permissões → treinar 10 min em 3 modalidades → verificar `exerciseType`, `title`, `laps`, `segments` via `debug/health` |
| `HealthBackgroundSyncWorker` em segundo plano | exige aparelho + `adb` | `adb shell dumpsys jobscheduler` + log do worker |
| iOS | sem build | fora do escopo |
| Exportação Mi Fitness → Health Connect por modo do Xiaomi Watch S4 (159 modos, `23`) | exige o relógio; só a lista oficial foi verificada (FAQ Xiaomi, PDF) | iniciar 1 modo de cada família no S4 (≥ 2 min), sincronizar, ler `exerciseType` + `title` em `debug/health`; preencher a coluna *a confirmar* |
| Fila `pending_wearable_enrichment` (113 itens) | leitura mostrou acúmulo; não inspecionei por item (dados do usuário) | consulta agregada por `status`/idade na Fase 1; propor expurgo de `pending` > 7 dias |

## 4. Risco de regressão da proposta (estimativa)

| Área | Risco | Mitigação |
|---|---|---|
| `cardio_sessions` colunas novas | baixo (aditivas) | migração idempotente; `type` continua |
| Troca dos 5 normalizadores pelo catálogo | médio (regex ordenado) | tabela de equivalência testada contra os 9 `type` reais + 60 `exerciseType` + títulos vistos |
| Fadiga por perfil em vez de `'running'` | médio (muda números do pré-treino) | comparar antes/depois nos 38 sinais existentes; fase com flag `MULTISPORT_FATIGUE=off` por 1 semana |
| Calendário unificado | baixo-médio (UI) | camada `legacy` lê `schedule_config` igual a hoje; novas tabelas vazias não mudam nada |
| Changes API | médio (nativo) | fallback por janela quando token expira; rollback = manter leitura por tempo |

## 4. Fase 1 — o que exige o build do CI (Kotlin não compila local; projeto Android é gerado no workflow)

`HealthConnectReader.kt` passou a ler `TotalCaloriesBurnedRecord`, `SpeedRecord`, `StepsRecord`, `StepsCadenceRecord`, `CyclingPedalingCadenceRecord`, `PowerRecord`, `SwimmingStrokesRecord` e a transportar `title/notes/segments/laps/metadata.device/recordingMethod/lastModifiedTime`. Cada leitura nova está em `try/catch → null`, então um tipo de registro ausente em runtime não quebra a sessão. Só um **símbolo** ausente quebraria a compilação — confirmar no primeiro build com `connect-client:1.1.0-alpha10`:

| Símbolo | Se faltar |
|---|---|
| `Metadata.recordingMethod` + `RECORDING_METHOD_{ACTIVELY_RECORDED,AUTOMATICALLY_RECORDED,MANUAL_ENTRY}` | remover `recordingMethodName`, gravar `recordingMethod = null` |
| `Device.TYPE_{HEAD_MOUNTED,SCALE,FITNESS_BAND}` | apagar o ramo (o `else → "unknown"` cobre) |
| `SwimmingStrokesRecord` | **confirmado ausente em alpha10, em 1.1.0 estável e em 1.2.0-alpha06** (inspeção dos `.aar`): o Health Connect não expõe braçadas por este SDK; braçadas/estilo/SWOLF só virão de outra fonte (Strava/arquivo do fabricante) e ficam nulos por ora; os demais símbolos da tabela existem e viraram literais inteiros por segurança |

As seis permissões novas (`android.permission.health.READ_{SPEED,STEPS,…}`) aparecem no prompt do Health Connect; o manifesto gerado pelo workflow deriva do conjunto do plugin, sem edição manual.

## 5. Fase 4 — símbolos do Health Connect a confirmar no build do CI

`HealthConnectReader.kt` passou a usar `ChangesTokenRequest(recordTypes = setOf(ExerciseSessionRecord::class))`, `client.getChangesToken(...)`, `client.getChanges(token)` (`changes`, `nextChangesToken`, `hasMore`, `changesTokenExpired`), `UpsertionChange.record`, `DeletionChange.recordId` e `permissionController.getGrantedPermissions()`. A permissão de leitura em background entra como string literal (`android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND`) para não depender de uma constante que pode faltar em alpha10. Dúvida só de runtime: se `getChanges` exige a permissão de background com o app fechado — o worker captura e faz `retry()`.

Roteiro no aparelho (Xiaomi Watch S4 + Mi Fitness): 1) instalar o APK do CI; 2) conceder as permissões (deve aparecer "ler em segundo plano"); 3) fazer uma atividade no relógio com um modo estendido (ex.: "Jujutsu") e sincronizar o Mi Fitness; 4) abrir `/app/debug/health` → Sincronizar: conferir `(Changes API)`, `a classificar`, apps de origem vistos; 5) apagar a atividade no Mi Fitness, sincronizar de novo: deve aparecer `removidas na origem=1` e a atividade ir para a lixeira; 6) fechar o app por > 3 h e reabrir: `lotes pendentes` > 0 antes do sync e 0 depois.

## 6. Strava (Fase 5) — configuração que depende de você

1. Em https://www.strava.com/settings/api crie o app: *Authorization Callback Domain* = o domínio da Vercel (ex.: `treinador-jayme-app.vercel.app`).
2. Na Vercel, variáveis de ambiente `STRAVA_CLIENT_ID` e `STRAVA_CLIENT_SECRET` (e `NEXT_PUBLIC_APP_URL` com o domínio). Sem elas o botão não aparece e as rotas respondem 503 "não configurado".
3. Aplicar `migrations/PROPOSAL_multisport_phase5_strava.sql`.
4. No app: Cardio → Importar do relógio → Strava → Conectar → autorizar → Sincronizar Strava. Primeira importação: 30 dias; depois, incremental. Atividades que já existem pelo relógio (mesma família, ±2 h, score ≥ 0,85) não duplicam: a fonte Strava é anexada à linha existente.

