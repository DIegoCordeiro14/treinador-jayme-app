# 05 — Unified Activity Model

## 1. Princípio

**Uma atividade realizada tem uma linha.** Musculação registrada no Coach continua em `workout_sessions` (tem séries, RIR, descanso — modelo próprio). Toda outra atividade realizada (importada, manual, GPS) vive em `cardio_sessions`, que **evolui** para ser a tabela canônica de atividade esportiva realizada. Planejamento vive em `planned_activities` + `activity_recurrences` + `activity_occurrence_overrides`. A leitura unificada (calendário, Data Hub, Coach) sai de uma **view**, não de uma cópia.

Decisão D1 (sumário): **não renomear** `cardio_sessions` agora. Há 20+ consumidores (rotas, páginas, testes, auditoria); um `alter table rename` + view de compatibilidade é possível, mas é risco sem ganho funcional nesta fase. O nome fica como dívida registrada.

## 2. Estados de uma atividade (BLOCO 11 e 26)

```
planned ──► in_progress ──► completed
   │              │             ▲
   │              └──► partially_completed
   ├──► awaiting_confirmation (importada/realizada que PODE ser esta planejada)
   ├──► not_completed (data passou, nada realizado, não cancelada)
   └──► cancelled
imported (sem planejada) ──► completed (status final de atividade realizada)
qualquer ──► sync_pending (gravada offline, ainda não no servidor)
```

Atividade **realizada** (`cardio_sessions`, `workout_sessions`): `status ∈ {completed, partially_completed, sync_pending}`.
Atividade **planejada** (`planned_activities` / ocorrência): `status ∈ {planned, in_progress, completed, partially_completed, awaiting_confirmation, not_completed, cancelled}`. Quando reconciliada, `completed_activity_id` aponta para a linha realizada — **não** se cria uma segunda realizada.

## 3. `cardio_sessions` — colunas novas (aditivas, nullable)

| Coluna | Tipo | Para quê |
|---|---|---|
| `modality_id` | text (FK lógica ao catálogo) | modalidade canônica (`combat.bjj`) |
| `modality_confirmed` | boolean | o atleta confirmou/reclassificou (vs inferida da origem) |
| `source_type_raw` | text | tipo original da origem (já existe `source_sport_type`; manter e usar) |
| `source_title` | text | `title`/`notes` do HC (pista para classificar) |
| `session_type` | text | technical / sparring / drilling / class / race / easy / interval / long… (lista por família no `06`) |
| `rpe_session` | smallint 1–10 | sRPE informado pelo atleta (`perceived_effort` existe — **reutilizar**, padronizando significado = sRPE pós-sessão) |
| `rpe_source` | text | `athlete` / `estimated` / null |
| `status` | text | `completed` (default) / `partially_completed` / `sync_pending` |
| `planned_activity_id` | uuid | ocorrência planejada reconciliada |
| `recurrence_id` | uuid | série de origem (denormalizado para consulta) |
| `specific_metrics` | jsonb | métricas por modalidade (schema em §5), **só o que existe** |
| `load` | jsonb | saída do Multisport Load Engine (§6) |
| `load_version` | text | versão do cálculo (`msl-1`) |
| `data_quality` | jsonb | `{ completeness: 0..1, hrCoveragePct, hasDistance, hasRpe, flags[] }` |
| `confidence` | text | `high` / `medium` / `low` |
| `provenance` | jsonb | `{ provider, transport, device: {manufacturer, model}, dataOrigin, recordingMethod, lastModifiedAtSource, importedAt, editedByAthlete: [campos] }` |
| `started_at` / `ended_at` | timestamptz | hoje só `performed_at` + `duration_min`; `ended_at` explícito evita reconstrução |
| `calories_active_kcal` / `calories_total_kcal` | numeric | separar (hoje `calories_burned` mistura) |
| `energy_kind` | text | `measured_active` / `measured_total` / `estimated_met` / `estimated_hr` |

Mantidos como estão: `type` (rótulo legível, derivado do catálogo a partir de agora), `distance_km`, `duration_min`, `avg_hr`, `max_hr`, `hr_metrics`, `gps_track`, `source_provider`, `source_transport`, `external_id`, tombstones, soft delete.

Back-fill proposto (Fase 1): `modality_id = catalog.fromLegacyType(type, source_sport_type)` nas 100 linhas; `status = 'completed'`; `provenance.provider = source_provider`.

## 4. Tabelas novas

```
planned_activities
  id uuid pk · user_id · modality_id · custom_name · start_at timestamptz · tz text
  planned_duration_min int · planned_intensity text(low|moderate|high) · planned_rpe smallint
  location text · goal text · notes text
  priority text (mandatory|priority|flexible|optional|competitive|recreational)
  flexibility text (fixed|movable_same_day|movable_week)
  recurrence_id uuid null · occurrence_date date null   -- preenchidos quando materializada de uma série
  status text · completed_activity_id uuid null (→ cardio_sessions.id ou workout_sessions.id) · completed_activity_table text
  created_by text (athlete|coach_action|generator) · created_at · updated_at

activity_recurrences
  id · user_id · modality_id · custom_name · rrule text (RFC 5545) · dtstart timestamptz · tz text
  until timestamptz null · count int null · planned_duration_min · planned_intensity · priority · flexibility
  paused_from date null · paused_until date null · active boolean · created_at · updated_at

activity_occurrence_overrides
  id · recurrence_id · user_id · original_date date · action text (cancel|reschedule|edit)
  new_start_at timestamptz null · patch jsonb null · created_at
  unique (recurrence_id, original_date)

activity_source_links           -- evolução de cardio_session_sources (manter nome? ver §7)
  id · user_id · activity_id · activity_table · provider · transport · external_id · fingerprint
  match_confidence numeric · match_status text (auto|confirmed|rejected|suggested) · created_at
```

RLS em todas: `auth.uid() = user_id`. Índices: `(user_id, start_at)`, `(user_id, recurrence_id, occurrence_date)`, `(user_id, fingerprint)`.

## 5. `specific_metrics` por família (JSON Schema resumido)

Regra: **campo ausente = desconhecido**. Nenhum default numérico.

```jsonc
// swim.*
{ "poolLengthM": 25, "laps": 40, "strokeStyle": "freestyle|backstroke|breaststroke|butterfly|mixed",
  "pace100mSec": 112, "strokes": 820, "swolf": 38, "intervals": [{"distanceM":100,"sec":105,"restSec":20}] }
// combat.*
{ "sessionType": "technical|drilling|positional|sparring|rolling|bag|pads|class|competition",
  "rounds": 6, "roundSec": 300, "restSec": 60, "sparringRounds": 3, "gripDemand": "low|moderate|high" }
// functional.*, cardio.hiit
{ "format": "amrap|emom|for_time|circuit|tabata|custom", "rounds": 5, "workSec": 40, "restSec": 20,
  "exercises": [{"name":"burpee","reps":15}], "musclesInvolved": ["legs","shoulders","core"], "loadKg": 20 }
// cardio.cycling / spinning
{ "avgSpeedKmh": 28.4, "avgPowerW": 180, "normalizedPowerW": 195, "cadenceRpm": 88, "elevationGainM": 420 }
// cardio.running / walking / trail  (já existe hr_metrics/gps_track)
{ "paceSecPerKm": 330, "cadenceSpm": 172, "splits": [...] }
// team.*, racket.*
{ "matchFormat": "training|friendly|official", "sets": 3, "sprints": 24 }
// mobility.*
{ "style": "vinyasa|hatha|...", "regions": ["hip","thoracic"] }
```

Validação com zod em `src/lib/sports/specific-metrics.ts`; o formulário manual e o enriquecimento (BLOCO 09) só mostram campos da família.

## 6. `load` (saída do motor, `09`)

```jsonc
{ "version": "msl-1",
  "method": "trimp_edwards|trimp_banister|srpe|duration_modality|unknown",
  "internal": { "value": 212, "unit": "au", "confidence": "high" },
  "dims": { "cardiovascular": 71, "metabolic": 44, "neuromuscular": 23, "systemic": 55, "jointImpact": 18,
            "muscular": { "lower": 12, "upper": 61, "core": 30, "grip": 70 } },   // 0..100
  "recoveryHintH": { "min": 24, "max": 48 },
  "limits": ["sem FC: TRIMP indisponível", "sessionType ausente: perfil médio da modalidade"] }
```

## 7. Compatibilidade

- `cardio_session_sources` já tem `(session_id, provider, transport, external_id)`. Proposta: **estender** com `fingerprint, match_confidence, match_status` em vez de criar `activity_source_links` (menos migração, mesmo papel). Mantido o nome.
- `type` continua preenchido (rótulo PT do catálogo) para as 12 telas que o leem; nenhum consumidor quebra na Fase 1.
- `workout_sessions` ganha só `planned_activity_id` (opcional) para reconciliação de musculação agendada.
- View `v_unified_activities` (leitura):

```sql
select id, user_id, 'realized' as kind, 'cardio_sessions' as src, modality_id, started_at, ended_at, duration_min,
       status, planned_activity_id, load, confidence from public.cardio_sessions where deleted_at is null
union all
select id, user_id, 'realized', 'workout_sessions', 'strength.gym', started_at, finished_at,
       duration_seconds/60, 'completed', planned_activity_id, null, 'high' from public.workout_sessions
union all
select id, user_id, 'planned', 'planned_activities', modality_id, start_at,
       start_at + (planned_duration_min||' minutes')::interval, planned_duration_min, status,
       null, null, null from public.planned_activities where status not in ('cancelled');
```
Ocorrências de recorrência **não** entram na view: são expandidas em memória na janela consultada (`15`).

## 8. Contrato TypeScript

Arquivo de proposta: `contracts/unified-activity.ts` (não importado por nada em produção). Resumo:

```ts
export type ActivityStatus = 'planned'|'in_progress'|'completed'|'partially_completed'|'awaiting_confirmation'|'not_completed'|'cancelled'|'sync_pending';
export type ActivityOrigin = 'imported'|'manual'|'gps_tracker'|'coach_app'|'planned';
export interface UnifiedActivity {
  id: string; userId: string; table: 'cardio_sessions'|'workout_sessions'|'planned_activities';
  modalityId: ModalityId; modalityConfirmed: boolean; sourceTypeRaw: string|null; sourceTitle: string|null;
  origin: ActivityOrigin; status: ActivityStatus;
  startAt: string; endAt: string|null; plannedDurationMin: number|null; actualDurationMin: number|null;
  plannedIntensity: 'low'|'moderate'|'high'|null; sessionType: string|null;
  rpe: number|null; rpeSource: 'athlete'|'estimated'|null;
  hr: { avg: number|null; max: number|null; coveragePct: number|null } | null;
  distanceKm: number|null; caloriesActiveKcal: number|null; caloriesTotalKcal: number|null; energyKind: EnergyKind|null;
  load: MultisportLoad|null; specificMetrics: SpecificMetrics|null;
  plannedActivityId: string|null; recurrenceId: string|null;
  dataQuality: DataQuality; confidence: 'high'|'medium'|'low'; provenance: Provenance; calcVersion: string|null;
}
```

## 9. Migração (proposta, NÃO aplicada)

`migrations/PROPOSAL_multisport_phase1.sql` e `PROPOSAL_multisport_phase3.sql` neste diretório. Aditivas, idempotentes, com `comment on column` citando o bloco do pedido. Rollback em `21`.
