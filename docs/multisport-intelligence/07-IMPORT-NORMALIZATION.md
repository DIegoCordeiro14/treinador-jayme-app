# 07 — Normalização de importação

## 0. Vocabulário de origem de referência: Xiaomi Watch S4

O relógio do usuário é o Xiaomi Watch S4 (Mi Fitness → Health Connect). A FAQ oficial lista 159 modos (17 com dados profissionais + extensos só com FC/calorias/duração). `23-XIAOMI-S4-WORKOUT-MAP.csv` leva cada modo a um `modality_id`; o normalizador trata `(provider='mi_fitness', title=<modo>)` como pista de **confiança alta** antes de olhar o `exerciseType` do HC — porque o Mi Fitness tende a exportar os modos estendidos como `OTHER_WORKOUT`. Modos repetidos na lista oficial (Stepper, Shuttlecock) e "Skiing" (citado entre os 17, ausente da lista completa) estão anotados no CSV.

## 1. Um normalizador, cinco hoje

Hoje existem cinco traduções independentes da mesma pergunta: `SportMap.kt`, `sport-types.ts:normalizeSportType`, `nutrition-input.ts:normalizeModality`, `activity-impact-engine.ts:ActivityKind`, `sport-intelligence-profiles.ts:getSportProfile` (e `cardio-schedule-slots.ts:cardioKindFromType` como sexto, para slots). Proposta: **`src/lib/sports/catalog.ts`** é a única tabela; os demais passam a derivar dela (mesmo padrão aplicado ao objetivo em `goal.ts/GOAL_VOCABULARY`).

```ts
export interface ModalityDef { id: ModalityId; category: Category; subcategory: string; labelPt: string;
  effort: 'aerobic'|'anaerobic'|'neuromuscular'|'metabolic'|'mixed'|'recovery'|'unknown';
  hc: number[]; hk: string[]; keywords: RegExp[]; needsConfirmation: boolean; usesGps: boolean;
  metricsFamily: 'swim'|'combat'|'functional'|'cycling'|'running'|'team'|'racket'|'mobility'|'other'; }

export function fromHealthConnect(exerciseType: number, title?: string|null): Normalized
export function fromHealthKit(activityType: string): Normalized
export function fromProviderString(raw: string, provider?: string): Normalized   // Strava sport_type, texto manual, legado
export function fromLegacyType(type: string, sourceSportType?: string|null): Normalized  // back-fill dos 100 registros

export interface Normalized { modalityId: ModalityId; confidence: 'exact'|'category'|'guess'|'unknown';
  needsConfirmation: boolean; candidates: ModalityId[]; sourceTypeRaw: string; sourceTitle: string|null }
```

## 2. Regras

1. **Preservar sempre o original**: `sourceTypeRaw` (ex.: `EXERCISE_TYPE_44`, `HKWorkoutActivityTypeMartialArts`, `"Crossfit"`), `sourceTitle` (`title`/`notes` do HC, nome da atividade no Strava).
2. **Confiança por origem**:
   - `exact`: o tipo da origem identifica uma modalidade (RUNNING → `cardio.running`, BOXING → `combat.boxing`, SWIMMING_POOL → `swim.pool`).
   - `category`: a origem só dá a família (MARTIAL_ARTS → `combat.other`, EXERCISE_CLASS/BOOT_CAMP → `functional.general`, OTHER_WORKOUT → `other.unknown`). `needsConfirmation = true`, `candidates` = modalidades da família.
   - `guess`: pista textual em `title` ("Jiu Jitsu", "BJJ", "Muay") → candidata preferida, ainda a confirmar.
   - `unknown`: nada reconhecido → `other.unknown`.
3. **Nunca inventar especificidade**: MARTIAL_ARTS nunca vira `combat.bjj` sem título ou confirmação. A tela mostra "Artes marciais — qual?" com chips das candidatas (BLOCO 08).
4. **Confirmação do atleta é memória**: ao reclassificar MARTIAL_ARTS do pacote `com.huami.watch` (Zepp) como `combat.bjj`, grava-se preferência `(user, provider, sourceTypeRaw, title?) → modalityId` em `profiles.modality_preferences` (jsonb) e as próximas importações iguais já vêm classificadas com `confidence: 'category'` + `modalityConfirmed: false` **mas** pré-selecionadas. O atleta continua podendo trocar.
5. **Força externa não é descartada** (F7): `STRENGTH_TRAINING/WEIGHTLIFTING/CALISTHENICS` sem `workout_session` do Coach na janela → atividade `strength.general` (ou `strength.calisthenics`) em `cardio_sessions`... **não**: vai para `cardio_sessions` com `modality_id = strength.*` e status `completed`, participando de fadiga/recuperação/energia, **sem** gerar séries nem volume por músculo (BLOCO 15/39). Quando há sessão do Coach correspondente, mantém-se o enriquecimento atual.
6. **Regex ordenado e ancorado**: substituir `/box/` por `/\bbox(e|ing)?\b/` (não casar "box jump"); `/run|corr/` por `/\b(run|running|corrida|jog)\b/`; testar com os títulos reais vistos em produção.

## 3. Mapeamento HC completo (resumo; a tabela completa está no catálogo)

| exerciseType (const) | modality_id | confiança |
|---|---|---|
| RUNNING / RUNNING_TREADMILL | cardio.running / cardio.treadmill | exact |
| WALKING / HIKING | cardio.walking / cardio.trail | exact |
| BIKING / BIKING_STATIONARY | cardio.cycling / cardio.spinning | exact (mtb a confirmar) |
| SWIMMING_POOL / SWIMMING_OPEN_WATER | swim.pool / swim.open_water | exact |
| ROWING_MACHINE / ROWING / PADDLING | cardio.rowing / cardio.rowing_water / aquatic.other | exact / category |
| ELLIPTICAL / STAIR_CLIMBING(_MACHINE) | cardio.elliptical / cardio.stairs | exact |
| HIGH_INTENSITY_INTERVAL_TRAINING | cardio.hiit | exact |
| STRENGTH_TRAINING / WEIGHTLIFTING / CALISTHENICS | strength.general / strength.general / strength.calisthenics | exact (powerlifting/olympic a confirmar) |
| BOOT_CAMP / EXERCISE_CLASS | functional.general | category (crossfit/circuit a confirmar) |
| BOXING | combat.boxing | exact (kickboxing a confirmar se título) |
| MARTIAL_ARTS | combat.other | category → bjj, judo, muay_thai, karate, taekwondo, mma, capoeira |
| WRESTLING | combat.wrestling | exact |
| YOGA / PILATES / STRETCHING / GUIDED_BREATHING | mobility.* | exact |
| SOCCER | team.soccer | exact (futsal a confirmar) |
| BASKETBALL / VOLLEYBALL / HANDBALL / RUGBY | team.* | exact |
| TENNIS / BADMINTON / SQUASH / RACQUETBALL / TABLE_TENNIS | racket.* | exact (padel/beach tennis a confirmar) |
| WATER_POLO / SURFING / SAILING / SCUBA_DIVING | aquatic.* | exact / category |
| DANCING / ROCK_CLIMBING / SKATING / GOLF / GYMNASTICS / FENCING / FRISBEE_DISC / BASEBALL / SOFTBALL / CRICKET / FOOTBALL_* / SKIING / SNOWBOARDING / SNOWSHOEING / ICE_SKATING / ICE_HOCKEY / ROLLER_HOCKEY / WHEELCHAIR | other.* | exact |
| OTHER_WORKOUT | other.unknown (ou `guess` por título) | unknown/guess |
| qualquer outro int | other.unknown | unknown |

HealthKit (`native/ios/HealthKitReader.swift` usa `SportMap.normalize`): mesma tabela com `HKWorkoutActivityType` (tem `kickboxing`, `martialArts`, `functionalStrengthTraining`, `crossTraining`, `jumpRope`, `swimming` + `swimmingStrokeStyle` nos eventos).

## 4. Contrato nativo — campos a adicionar (`definitions.ts` + `NativeModels.kt` + Swift)

```ts
title?: string|null; notes?: string|null;
device?: { manufacturer?: string|null; model?: string|null; type?: string|null } | null;
dataOrigin?: string|null;              // já vem em deviceName hoje — renomear
recordingMethod?: 'automatic'|'active'|'manual'|'unknown';
lastModifiedAt?: string|null;
segments?: { type: string; startedAt: string; endedAt: string; repetitions?: number|null }[];
laps?: { startedAt: string; endedAt: string; lengthMeters?: number|null }[];
speedSamples?: { timestamp: string; mps: number }[];          // opcional, só sob demanda
cadence?: number|null;   // já existe; passar a preencher de StepsCadence/CyclingPedalingCadence
powerAvgW?: number|null; strokes?: number|null; strokeStyle?: string|null;
```

Tudo opcional; a camada nativa continua sem fisiologia. Derivações (ritmo/100 m, SWOLF, rounds a partir de `segments`) ficam em `src/lib/sports/derive-metrics.ts` (puro, testável).

## 5. Enriquecimento (BLOCO 09)

Após importar, a atividade entra em `awaiting_review` **visual** (não bloqueia motores) quando `needsConfirmation` ou `dataQuality.flags` contém `duration_only`. A folha "Completar atividade" oferece só o que a família permite: modalidade específica, tipo de sessão, RPE, rounds/tempo/descanso (luta), formato/exercícios/músculos (funcional), estilo/piscina (natação), observações, desconfortos. Cada campo informado é gravado com `rpe_source='athlete'` / `provenance.editedByAthlete[]`; o valor medido original nunca é sobrescrito (fica em `provenance.original`).

## 6. Back-fill dos dados existentes

`fromLegacyType(type, source_sport_type)` sobre as 100 linhas: 'Corrida'→`cardio.running` (49), 'Bicicleta'→`cardio.cycling` (33), 'Caminhada'→`cardio.walking` (10), 'Eliptico'→`cardio.elliptical` (4), 'Esteira'→`cardio.treadmill` (1), 'Natação'→`swim.pool` (1, a confirmar piscina/águas abertas), 'Outro'→`other.unknown` (2, fila de classificação). Script `scripts/multisport/backfill-modality.ts` com `--dry-run` e relatório; roda **depois** da migração da Fase 1 e **antes** de qualquer motor ler `modality_id`.

## 7. Implementado na Fase 1 (2026-12-02)

- `src/lib/sports/to-activity.ts:buildActivity` monta a linha (legada + colunas novas) a partir do contrato nativo; `normalizeNative` escolhe a entrada do normalizador por provider (HC int > HK > texto).
- `src/lib/sports/persist.ts`: sondagem do schema (`probeMultisportSchema`), update separado com try/catch (`applyMultisportColumns`), preferências em `profiles.modality_preferences` (`loadModalityPreferences`/`saveModalityPreference`).
- `src/lib/sports/legacy-map.ts`: os vocabulários antigos (26 tipos, modalidade de energia, `ActivityKind`, `SportKey`) viram derivações do `modalityId`.
- `src/lib/sports/enrich.ts:applyAthleteEdits` (§5): reclassificação e enriquecimento com `editedByAthlete`/`original`, carga recalculada (sRPE entra; TRIMP já gravado é preservado como método principal).
- `src/lib/sports/backfill.ts` + `scripts/multisport/backfill-modality.ts` (§6): plano puro, SQL idempotente, `--dry-run`/`--apply` com service role.

