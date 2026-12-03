// PROPOSTA — não importado por código de produção.
// Contrato do Unified Activity Model (docs/multisport-intelligence/05).
// Reaproveita NativeWorkout (src/native/health/definitions.ts) como entrada de importação.

export type ModalityId = string; // ids estáveis do catálogo (04-SPORT-CATALOG.csv), ex.: 'combat.bjj'

export type ActivityStatus =
  | 'planned' | 'in_progress' | 'completed' | 'partially_completed'
  | 'awaiting_confirmation' | 'not_completed' | 'cancelled' | 'sync_pending';

export type ActivityOrigin = 'imported' | 'manual' | 'gps_tracker' | 'coach_app' | 'planned';
export type EnergyKind = 'measured_active' | 'measured_total' | 'estimated_met' | 'estimated_hr';
export type Confidence = 'high' | 'medium' | 'low';
export type Priority = 'mandatory' | 'priority' | 'flexible' | 'optional' | 'competitive' | 'recreational';
export type Flexibility = 'fixed' | 'movable_same_day' | 'movable_week';

export interface Provenance {
  provider: string;              // health_connect | manual | coach_edn | strava | ...
  transport: string | null;      // health_connect | native | manual
  dataOrigin: string | null;     // package do app de origem (com.sec.android.app.shealth)
  device: { manufacturer: string | null; model: string | null; type: string | null } | null;
  recordingMethod: 'automatic' | 'active' | 'manual' | 'unknown';
  lastModifiedAtSource: string | null;
  importedAt: string | null;
  editedByAthlete: string[];     // campos sobrescritos manualmente (nunca perdem o original)
}

export interface DataQuality {
  completeness: number;          // 0..1 — fração das métricas esperadas pela modalidade que existem
  hrCoveragePct: number | null;  // % da duração coberta por amostras de FC
  hasDistance: boolean; hasRpe: boolean; hasSpecificMetrics: boolean;
  flags: string[];               // 'duration_only', 'calories_total_only', 'modality_unconfirmed', ...
}

export interface MultisportLoad {
  version: 'msl-1';
  method: 'trimp_edwards' | 'trimp_banister' | 'srpe' | 'duration_modality' | 'unknown';
  internal: { value: number; unit: 'au'; confidence: Confidence };
  dims: {
    cardiovascular: number; metabolic: number; neuromuscular: number; systemic: number; jointImpact: number;
    muscular: { lower: number; upper: number; core: number; grip: number };
  };
  recoveryHintH: { min: number; max: number } | null;
  limits: string[];
}

export type SpecificMetrics =
  | { family: 'swim'; poolLengthM?: number; laps?: number; strokeStyle?: string; pace100mSec?: number; strokes?: number; swolf?: number; intervals?: { distanceM: number; sec: number; restSec?: number }[] }
  | { family: 'combat'; sessionType?: 'technical' | 'drilling' | 'positional' | 'sparring' | 'rolling' | 'bag' | 'pads' | 'class' | 'competition'; rounds?: number; roundSec?: number; restSec?: number; sparringRounds?: number; gripDemand?: 'low' | 'moderate' | 'high' }
  | { family: 'functional'; format?: 'amrap' | 'emom' | 'for_time' | 'circuit' | 'tabata' | 'custom'; rounds?: number; workSec?: number; restSec?: number; exercises?: { name: string; reps?: number; loadKg?: number }[]; musclesInvolved?: string[] }
  | { family: 'cycling'; avgSpeedKmh?: number; avgPowerW?: number; normalizedPowerW?: number; cadenceRpm?: number; elevationGainM?: number }
  | { family: 'running'; paceSecPerKm?: number; cadenceSpm?: number; splits?: { km: number; sec: number }[] }
  | { family: 'team' | 'racket'; matchFormat?: 'training' | 'friendly' | 'official'; sets?: number; sprints?: number }
  | { family: 'mobility'; style?: string; regions?: string[] }
  | { family: 'other'; [k: string]: unknown };

export interface UnifiedActivity {
  id: string; userId: string;
  table: 'cardio_sessions' | 'workout_sessions' | 'planned_activities';
  modalityId: ModalityId; modalityConfirmed: boolean;
  sourceTypeRaw: string | null; sourceTitle: string | null;
  origin: ActivityOrigin; status: ActivityStatus;
  startAt: string; endAt: string | null;
  plannedDurationMin: number | null; actualDurationMin: number | null;
  plannedIntensity: 'low' | 'moderate' | 'high' | null; actualIntensity: 'low' | 'moderate' | 'high' | null;
  sessionType: string | null;
  rpe: number | null; rpeSource: 'athlete' | 'estimated' | null;
  hr: { avg: number | null; max: number | null; coveragePct: number | null } | null;
  distanceKm: number | null;
  caloriesActiveKcal: number | null; caloriesTotalKcal: number | null; energyKind: EnergyKind | null;
  load: MultisportLoad | null;
  specificMetrics: SpecificMetrics | null;
  plannedActivityId: string | null; recurrenceId: string | null;
  priority: Priority | null; flexibility: Flexibility | null;
  notes: string | null; discomforts: { region: string; severity: 'mild' | 'moderate' | 'strong' }[] | null;
  dataQuality: DataQuality; confidence: Confidence; provenance: Provenance; calcVersion: string | null;
}

// ── Planejamento ─────────────────────────────────────────────────────────────
export interface PlannedActivity {
  id: string; userId: string; modalityId: ModalityId; customName: string | null;
  startAt: string; tz: string; plannedDurationMin: number | null; plannedIntensity: 'low' | 'moderate' | 'high' | null; plannedRpe: number | null;
  location: string | null; goal: string | null; notes: string | null;
  priority: Priority; flexibility: Flexibility;
  recurrenceId: string | null; occurrenceDate: string | null;
  status: ActivityStatus; completedActivityId: string | null; completedActivityTable: 'cardio_sessions' | 'workout_sessions' | null;
  createdBy: 'athlete' | 'coach_action' | 'generator';
}

export interface ActivityRecurrence {
  id: string; userId: string; modalityId: ModalityId; customName: string | null;
  rrule: string;              // RFC 5545, ex.: 'FREQ=WEEKLY;BYDAY=TU,TH'
  dtstart: string; tz: string; until: string | null; count: number | null;
  plannedDurationMin: number | null; plannedIntensity: 'low' | 'moderate' | 'high' | null;
  priority: Priority; flexibility: Flexibility;
  pausedFrom: string | null; pausedUntil: string | null; active: boolean;
}

export interface OccurrenceOverride {
  recurrenceId: string; originalDate: string;   // YYYY-MM-DD no tz da série
  action: 'cancel' | 'reschedule' | 'edit';
  newStartAt: string | null; patch: Partial<PlannedActivity> | null;
}

// ── Reconciliação ────────────────────────────────────────────────────────────
export interface ReconciliationCandidate {
  plannedId: string; realizedId: string; realizedTable: 'cardio_sessions' | 'workout_sessions';
  score: number;                 // 0..1
  reasons: string[];             // 'mesma família', 'início a 5 min', 'duração 92% da prevista'
  decision: 'auto_link' | 'suggest' | 'no_match';
}
