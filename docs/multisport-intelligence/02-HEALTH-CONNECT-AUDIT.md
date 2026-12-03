# 02 — Auditoria do Health Connect

## 1. Versão efetivamente usada

- Biblioteca: `androidx.health.connect:connect-client:1.1.0-alpha10` — injetada por `python3` em `android/app/build.gradle` no workflow (`.github/workflows/android-build.yml`, passo "Plugin nativo CoachEdnHealth"). Não há `build.gradle` versionado.
- SDKs: `compileSdk 36`, `targetSdk 35`, `minSdk 26`, AGP 8.9.1, Kotlin 2.1.0, coroutines 1.10.2, WorkManager 2.9.1.
- Plugin paralelo: `capacitor-health@8` (JS: `HealthPlugin`), também instalado no CI. É ele que declara as permissões `android.permission.health.*` no manifesto mesclado; o workflow só adiciona localização, notificações, instalação e a `<queries>` do pacote `com.google.android.apps.healthdata` + `activity-alias` de `VIEW_PERMISSION_USAGE`.
- Observação: `1.1.0-alpha10` é pré-release. A API estável 1.1.0 trouxe mudanças em `ExerciseRouteResult` e nas permissões de background/histórico; recomenda-se fixar `1.1.0` (ou a última estável no momento da implementação) e revalidar compilação.

## 2. Registros e permissões

### 2.1 O que o app pede e o que de fato lê

| Permissão (HealthConnectReader.permissions) | Lida? | Onde |
|---|---|---|
| `READ_EXERCISE` (`ExerciseSessionRecord`) | Sim, paginado | `queryWorkouts` |
| `READ_HEART_RATE` | Sim, por janela da sessão, amostras individuais | `heartRateWindow` |
| `READ_DISTANCE` | Sim, somatório na janela | `sumDistanceMeters` |
| `READ_ACTIVE_CALORIES_BURNED` | Sim | `sumActiveCalories` |
| `READ_TOTAL_CALORIES_BURNED` | **Não** — pedida e nunca consultada; `caloriesTotal = null` sempre | — |
| `READ_ELEVATION_GAINED` | Sim (try/catch) | `sumElevationMeters` |
| `READ_EXERCISE_ROUTE` | Pedida pelo `capacitor-health`, não pelo plugin próprio; `routeOf()` retorna `emptyList()` | — |
| `READ_HEALTH_DATA_IN_BACKGROUND` | **Não pedida** | Necessária para o `HealthBackgroundSyncWorker` ler com o app fechado (Android 14+/HC 1.1) |
| `READ_HEALTH_DATA_HISTORY` | **Não pedida** | Sem ela, leitura limitada a 30 dias antes da primeira concessão; coincide com `incrementalWindow(maxDaysBack = 30)` — a importação "90 dias" do `fetchWatchRuns` pode devolver menos do que promete |

### 2.2 Campos de `ExerciseSessionRecord` disponíveis × transportados

| Campo HC | Disponível na lib | Transportado em `NativeWorkout` |
|---|---|---|
| `exerciseType` (Int) | Sim (~60 constantes) | Sim, mapeado por `SportMap` (19) + `sourceSportType` = `"EXERCISE_TYPE_<int>"` |
| `title`, `notes` | Sim | **Não** (útil: Zepp/Samsung escrevem o nome da aula) |
| `startTime`/`endTime` + `zoneOffset` | Sim | Sim (sem zone offset) |
| `segments[]` (`ExerciseSegment`: `segmentType`, tempos, `repetitions`) | Sim | **Não** — é daqui que vêm rounds de luta, tiros de HIIT, intervalos de natação, exercícios de funcional em alguns apps |
| `laps[]` (`ExerciseLap`: tempos, `length`) | Sim | **Não** — voltas de piscina |
| `exerciseRouteResult` | Sim (`Data`/`NoData`/`ConsentRequired`) | **Não** (stub) |
| `metadata.id` | Sim | Sim (`externalId`) |
| `metadata.dataOrigin.packageName` | Sim | Sim (como `deviceName`, nome enganoso) |
| `metadata.device` (`manufacturer`, `model`, `type`) | Sim | **Não** |
| `metadata.lastModifiedTime` | Sim | **Não** (necessário para detectar atualização na origem) |
| `metadata.clientRecordId`/`clientRecordVersion` | Sim | **Não** |
| `metadata.recordingMethod` (manual/automático/ativo) | Sim (1.1) | **Não** — distingue "digitado no app" de "medido pelo relógio" |

### 2.3 Registros associados por janela temporal (não vêm "dentro" da sessão)

| Registro | Uso | Estado |
|---|---|---|
| `HeartRateRecord` | FC média/máx/amostras | lido |
| `DistanceRecord` | distância | lido |
| `ActiveCaloriesBurnedRecord` / `TotalCaloriesBurnedRecord` | energia | ativo lido; total não |
| `ElevationGainedRecord` | elevação | lido |
| `SpeedRecord` | velocidade (ciclismo, corrida) | não |
| `StepsCadenceRecord` / `CyclingPedalingCadenceRecord` | cadência | não (`cadence = null` sempre) |
| `PowerRecord` | potência (ciclismo) | não |
| `SwimmingStrokesRecord` | braçadas (+ tipo de nado) | não |
| `StepsRecord` | passos da sessão | não |
| `Vo2MaxRecord`, `RestingHeartRateRecord`, `HeartRateVariabilityRmssdRecord`, `SleepSessionRecord` | recuperação | não lidos pelo plugin próprio (hoje chegam por Atalho/Tasker em `/api/wearable-sync`) |

Importante: HC **não** expõe RPE, "tipo de aula", rounds de luta nem SWOLF como campos nativos. Rounds e intervalos só existem quando o app de origem grava `segments`/`laps`. Natação em piscina: `laps` + `SwimmingStrokesRecord` + distância permitem derivar ritmo/100 m e SWOLF aproximado; sem `laps` não há como inventar.

### 2.4 Sincronização

- Atual: janela por cursor (`profiles.last_health_sync_at`), overlap 10 min, teto 30 dias, dedup por `provider::externalId`.
- Ausente: **Changes API** (`getChangesToken` / `getChanges`) — única forma de saber que um registro foi **excluído** ou **alterado** na origem. Hoje: atividade apagada no Mi Fitness/Samsung Health fica no Coach; atividade editada (duração corrigida) não atualiza.
- Background: `HealthBackgroundSyncWorker` roda a cada 3 h com rede, chama `queryWorkouts(últimas 6 h)` e descarta. Sem persistência nativa (Room/arquivo) nem sinal para a WebView. Com o app fechado a WebView não existe, logo o `runHealthSync()` JS não roda. Resultado: **sync em segundo plano não acontece**; tudo depende de abrir o app ou terminar um treino.

## 3. Mapeamento de `exerciseType` hoje × necessário

Mapeados (19): RUNNING, RUNNING_TREADMILL, WALKING, HIKING, BIKING, BIKING_STATIONARY, SWIMMING_POOL, SWIMMING_OPEN_WATER, ROWING_MACHINE, ELLIPTICAL, STRENGTH_TRAINING, WEIGHTLIFTING, HIGH_INTENSITY_INTERVAL_TRAINING, YOGA, STRETCHING, BASKETBALL, VOLLEYBALL, TENNIS, SOCCER.

Não mapeados e relevantes ao pedido (vão para "other"): BOXING, MARTIAL_ARTS, CALISTHENICS, BOOT_CAMP, EXERCISE_CLASS, PILATES, STAIR_CLIMBING, STAIR_CLIMBING_MACHINE, ROWING (água), PADDLING, WATER_POLO, BADMINTON, SQUASH, RACQUETBALL, TABLE_TENNIS, HANDBALL, RUGBY, FOOTBALL_AMERICAN, FOOTBALL_AUSTRALIAN, BASEBALL, SOFTBALL, CRICKET, DANCING, GYMNASTICS, ROCK_CLIMBING, SKATING, ICE_SKATING, ROLLER_HOCKEY, ICE_HOCKEY, SKIING, SNOWBOARDING, SNOWSHOEING, SURFING, SAILING, SCUBA_DIVING, GOLF, FRISBEE_DISC, FENCING, GUIDED_BREATHING, WHEELCHAIR, OTHER_WORKOUT.

Lacuna estrutural: HC tem `MARTIAL_ARTS` mas não tem Jiu-Jitsu/Muay Thai/Karatê/Judô; tem `BOXING`; tem `EXERCISE_CLASS`/`BOOT_CAMP` mas não "funcional"/"CrossFit". **É impossível identificar a modalidade específica a partir do HC** nesses casos — daí a "classificação a confirmar" do catálogo (`04`), preservando o tipo original.

## 4. Riscos e recomendações (para a Fase 1/4)

1. Fixar versão estável do `connect-client`; mapear **todos** os `EXERCISE_TYPE_*` para o catálogo (tabela em `07`), com fallback `other.unknown` e `sourceSportType` preservado.
2. Transportar `title`, `notes`, `segments`, `laps`, `device`, `lastModifiedTime`, `recordingMethod` no contrato nativo (campos opcionais; nunca sintetizados).
3. Ler `TotalCaloriesBurned`, `Speed`, cadências, `Power`, `SwimmingStrokes` por janela; expor em `specificMetrics` só quando houver registro.
4. Adotar Changes API com token persistido por usuário/dispositivo; traduzir `DeletionChange` em soft-delete + tombstone, `UpsertionChange` em atualização por `externalId` (respeitando edições manuais do atleta — ver `08`).
5. Pedir `READ_HEALTH_DATA_IN_BACKGROUND` e fazer o worker **persistir** (Room ou arquivo JSON no `filesDir`) e enfileirar para o `runHealthSync` ao abrir; ou, alternativa menor, remover o worker e dizer honestamente na UI "sincroniza ao abrir o app".
6. `READ_HEALTH_DATA_HISTORY` só se a importação retroativa > 30 dias for desejada.
7. Unificar em um plugin: `CoachEdnHealth` assume as permissões; `capacitor-health` sai do build (hoje dois pedidos de permissão com nomes diferentes).
8. Tela de diagnóstico: última sincronização, permissões faltantes, pacotes de origem vistos (`dataOrigin`), contagem por tipo original, e "o que o Health Connect não entrega" (sem RPE, sem rounds).
