# Diagramas de integração (Mermaid)

## 1. Fluxo de uma atividade — da origem aos motores

```mermaid
flowchart LR
  subgraph Origens
    HC[Health Connect<br/>ExerciseSessionRecord + HR/Dist/Cal/Laps/Segments]
    HK[HealthKit<br/>(sem build)]
    MAN[Registro manual<br/>M04]
    GPS[GPS Coach EDN]
    STR[Strava OAuth<br/>(fase 5)]
  end
  HC --> N[normalize.ts<br/>catálogo · confiança · candidatas]
  HK --> N
  STR --> N
  MAN --> U
  GPS --> U
  N --> D[dedup.ts<br/>L0 id · L1 fingerprint · L2 score]
  D -->|nova| U[(cardio_sessions<br/>modality_id · specific_metrics · provenance)]
  D -->|mesma| U
  D -->|incerta| REV[M14 revisão]
  U --> L[load-engine msl-1<br/>TRIMP/sRPE/duração → dims]
  L --> U
  U --> R[reconcile.ts] --> P[(planned_activities)]
  L --> F[fatigue-state<br/>por região + decaimento sp-1]
  F --> PW[pre-workout-check · prescribeLoads · exercise-selector]
  L --> NU[nutrition-input<br/>planejado/registrado/estimado/consolidado]
  L --> RC[recovery-engine<br/>acwrInternal · fatigueByRegion]
  L --> CC[concurrent-training<br/>âncoras fixas]
  U --> V[(v_unified_activities)] --> CAL[Calendário M01–M03] & HUB[Data Hub · AthleteState V2] & AI[Coach IA [ATIVIDADES]]
```

## 2. Estados da atividade planejada

```mermaid
stateDiagram-v2
  [*] --> planned
  planned --> in_progress : início (timer/registro)
  planned --> awaiting_confirmation : candidata 0,55–0,80 ou ambígua
  planned --> completed : auto-link ≥ 0,80 / marcar feita
  planned --> partially_completed : realizada < 60 % da duração
  planned --> not_completed : data passou sem par
  planned --> cancelled : atleta / override da série
  awaiting_confirmation --> completed : "é a mesma"
  awaiting_confirmation --> not_completed : "são diferentes" e nada mais
  in_progress --> completed
  completed --> [*]
```

## 3. Sincronização Health Connect (proposta)

```mermaid
sequenceDiagram
  participant W as Worker (Android)
  participant HCl as Health Connect
  participant FS as filesDir (lote JSON)
  participant JS as runHealthSync (WebView)
  participant DB as Supabase
  W->>HCl: getChanges(token)
  HCl-->>W: upserts + deletions + nextToken
  W->>FS: grava lote + token
  Note over W,JS: app fechado: para aqui
  JS->>FS: ao abrir, lê lotes pendentes
  JS->>JS: normalize → dedup → load
  JS->>DB: upsert cardio_sessions / tombstones / health_sync_cursors
  JS->>DB: reconcile com planned_activities
```

## 4. Reconciliação e dedup — onde cada decisão acontece

```mermaid
flowchart TD
  A[atividade realizada chega] --> B{L0: provider+externalId existe?}
  B -->|sim| U1[upsert campos medidos<br/>preserva editados]
  B -->|não| C{tombstone?}
  C -->|sim| X[ignora]
  C -->|não| E{L1 fingerprint igual?}
  E -->|sim| M[link em cardio_session_sources]
  E -->|não| F{L2 score}
  F -->|≥0,85| M
  F -->|0,60–0,85| S[cria + suggested → M14]
  F -->|<0,60| N[cria nova]
  M & S & N --> R{planejada candidata?}
  R -->|≥0,80 e única| LK[auto-link]
  R -->|0,55–0,80 ou ≥2| AC[awaiting_confirmation → M13]
  R -->|não| END[fim]
```
