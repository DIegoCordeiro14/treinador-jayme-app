// Tipos das ações do Coach (sem dependências — usados também por coach-action-preview e testes).
export type WorkoutActionType =
  | 'substitute_exercise'
  | 'add_exercise'
  | 'remove_exercise'
  | 'set_day_exercises'
  | 'reschedule_workouts'
  | 'set_goal'
  | 'adjust_volume'
  | 'create_deload'
  | 'remember'
  | 'create_workout_plan'
  | 'replace_workout_day'
  | 'increase_muscle_volume'
  | 'upgrade_training_level'
  | 'create_race_preparation'
  | 'adjust_running_goal'
  | 'set_cardio_recommendation'
  | 'remove_cardio_recommendation'
  | 'soft_delete_cardio_session'
  | 'restore_cardio_session'
  | 'permanently_delete_cardio_session'
  | 'add_physical_condition'
  | 'update_physical_condition'
  | 'remove_physical_condition'
  | 'set_training_restriction'
  | 'remove_training_restriction'
  // TR-27: iniciar um bloco de periodização (fase com início, duração e foco).
  | 'start_training_block'
  // Fase 4 (docs/multisport-intelligence/17 §4): calendário esportivo unificado — todas pelo portão de confirmação.
  | 'log_activity' | 'schedule_activity' | 'update_planned_activity' | 'cancel_planned_activity' | 'reclassify_activity' | 'link_activities' | 'unlink_activities'
  // UX Onda 6 (17 CO-07): peso e meta de nutrição pelo MESMO portão de confirmação.
  | 'log_weight' | 'adjust_nutrition_target';

export interface WorkoutAction {
  type: WorkoutActionType;
  planId?: string;
  dayId?: string;
  /** exercício atual (a ser trocado/removido) */
  exerciseId?: string;
  /** novo exercício (substituição/adição) */
  newExerciseId?: string;
  sets?: number;
  repsMin?: number;
  repsMax?: number;
  restSeconds?: number;
  /** montar um dia inteiro: lista completa de exercícios */
  exercises?: Array<{ exerciseId: string; sets?: number; repsMin?: number; repsMax?: number; restSeconds?: number }>;
  /** TR-27: bloco de periodização a iniciar. */
  blockPhase?: 'base' | 'volume' | 'intensificacao' | 'deload';
  blockWeeks?: number;
  blockFocusMuscles?: string[];
  /** reprogramação de calendário */
  pattern?: number[];                       // dias da semana 1=Seg ... 7=Dom
  dayAssignments?: Record<string, string>;  // weekday -> rótulo (ex: "legs/abs")
  /** mudança de objetivo/fase nutricional (ajuste recomendado pelos sinais) */
  goal?: string;                            // fat_loss | definition | hypertrophy | mass_gain | recomposition | performance | maintenance
  /** motivo registrado no histórico de decisões da IA */
  reason?: string;
  /** ajuste de volume: nº de séries (valor absoluto) ou delta */
  setsDelta?: number;
  /** memória do atleta */
  memoryKind?: string;
  memoryContent?: string;
  /** criação de plano inteiro pelo chat */
  planName?: string;
  daysPerWeek?: number;
  setActive?: boolean;
  description?: string;
  days?: Array<{ name: string; dayOfWeek?: number; exercises?: Array<{ exerciseId: string; sets?: number; repsMin?: number; repsMax?: number; restSeconds?: number }> }>;
  /** grupo muscular alvo (increase_muscle_volume): chave da biblioteca (chest, back, legs...) */
  muscleGroup?: string;
  /** preparação de prova / meta de corrida */
  raceDate?: string;
  raceName?: string;
  goalText?: string;
  sessionId?: string;
  /** condição física (Physical Condition Engine) */
  conditionId?: string;
  conditionType?: string;      // injury|surgery|fracture|pain|orthopedic|other
  bodyRegion?: string;         // shoulder|elbow|wrist|spine|hip|knee|ankle|foot|other
  side?: string;               // right|left|bilateral|na
  conditionStatus?: string;    // recovering|rehab|cleared|partial|unknown
  restrictedMovements?: string[];
  allowedMovements?: string[];
  conditionTitle?: string;
  /** recomendação de cardio visível no calendário (schedule_config.cardio) */
  cardioType?: string;              // ex.: "Z2 LISS", "HIIT", "nenhum"
  cardioDurationMin?: number;
  cardioIntensity?: string;         // ex.: "leve", "moderada"
  cardioRestType?: string;
  cardioRestDurationMin?: number;
  cardioRestIntensity?: string;
  removeCardio?: boolean;           // true = remove toda recomendação de cardio
  /** Fase 4 — atividades multiesporte (ids do catálogo src/lib/sports/catalog.ts) */
  modalityId?: string;              // ex.: combat.bjj
  activityId?: string;              // cardio_sessions.id (reclassify/link)
  activityTable?: 'cardio_sessions' | 'workout_sessions';
  otherId?: string;                 // link/unlink: planejada ↔ realizada
  plannedId?: string;
  recurrenceId?: string;
  occurrenceDate?: string;          // 'YYYY-MM-DD' (ocorrência de série)
  scope?: 'this' | 'following' | 'all';
  startAt?: string;                 // ISO
  durationMin?: number;
  plannedDurationMin?: number;
  plannedIntensity?: 'low' | 'moderate' | 'high';
  priority?: 'mandatory' | 'priority' | 'flexible' | 'optional' | 'competitive' | 'recreational';
  flexibility?: 'fixed' | 'movable_same_day' | 'movable_week';
  rpe?: number;                     // 1–10
  sessionType?: string;
  specificMetrics?: Record<string, number | string>;
  notes?: string;
  customName?: string;
  recurrence?: { rrule: string; until?: string | null; count?: number | null };
  patch?: Record<string, unknown>;
  /** UX Onda 6 · CO-07 — log_weight: peso em kg e, opcionalmente, data/hora ISO da pesagem. */
  weightKg?: number;
  measuredAt?: string;
  bodyFatPct?: number;
  /** UX Onda 6 · CO-07 — adjust_nutrition_target: meta de calorias e/ou proteína (valores absolutos). */
  calorieTarget?: number;
  proteinG?: number;
}
