/**
 * Event Bus + Pipeline reativo — AOS Blocos 3/4
 * Barramento de eventos desacoplado: cada evento dispara automaticamente os
 * motores necessários (pipeline), em vez de cada tela recalcular manualmente.
 */

export type AthleteEvent =
  | 'WorkoutCompleted' | 'WorkoutSkipped' | 'BioUpdated' | 'NewWearableSync'
  | 'GoalChanged' | 'NutritionChanged' | 'CardioFinished' | 'WorkoutGenerated'
  | 'RecoveryUpdated' | 'PlanCreated' | 'PlateauDetected' | 'PRAchieved'
  | 'SleepUpdated' | 'HRVUpdated' | 'RaceScheduled'
  | 'CardioSessionDeleted' | 'CardioSessionRestored'
  | 'WearableWorkoutMetricsImported' | 'SportActivityImported' | 'SportActivityEnriched'
  | 'WorkoutSetConfigurationChanged' | 'WorkoutPlanStructureChanged'
  | 'ExerciseProgressUpdated' | 'MuscleGroupProgressUpdated'
  // Fase 3 (docs/multisport-intelligence/14): calendário esportivo unificado
  | 'ActivityLogged' | 'PlannedActivityChanged' | 'RecurrenceChanged';

// Quais motores/recomputações cada evento aciona (Bloco 4 — pipeline).
export const EVENT_PIPELINE: Record<AthleteEvent, string[]> = {
  WorkoutCompleted: ['progression', 'volume', 'recovery', 'nutrition', 'cardio-intelligence', 'athlete-score', 'aos', 'coach-briefing'],
  WorkoutSkipped: ['recovery', 'athlete-score', 'aos'],
  BioUpdated: ['nutrition', 'progress', 'projections', 'athlete-score', 'aos'],
  NewWearableSync: ['recovery', 'aos', 'coach-briefing'],
  GoalChanged: ['nutrition', 'training', 'cardio', 'aos'],
  NutritionChanged: ['nutrition', 'athlete-score', 'aos'],
  CardioFinished: ['cardio-intelligence', 'recovery', 'nutrition', 'athlete-score', 'aos'],
  WorkoutGenerated: ['calendar', 'nutrition', 'cardio-intelligence', 'aos'],
  RecoveryUpdated: ['aos', 'coach-briefing', 'calendar'],
  PlanCreated: ['calendar', 'nutrition', 'cardio-intelligence', 'aos'],
  PlateauDetected: ['training', 'nutrition', 'aos', 'coach-briefing'],
  PRAchieved: ['progression', 'athlete-score', 'timeline', 'coach-briefing'],
  SleepUpdated: ['recovery', 'aos'],
  HRVUpdated: ['recovery', 'aos', 'coach-briefing'],
  RaceScheduled: ['cardio-intelligence', 'nutrition', 'calendar', 'aos'],
  CardioSessionDeleted: ['cardio-intelligence', 'recovery', 'nutrition', 'athlete-score', 'aos', 'projections', 'coach-briefing'],
  CardioSessionRestored: ['cardio-intelligence', 'recovery', 'nutrition', 'athlete-score', 'aos', 'projections', 'coach-briefing'],
  WearableWorkoutMetricsImported: ['training', 'recovery', 'athlete-score', 'aos'],
  SportActivityImported: ['cardio-intelligence', 'recovery', 'nutrition', 'athlete-score', 'aos', 'feed'],
  SportActivityEnriched: ['cardio-intelligence', 'recovery', 'aos'],
  WorkoutSetConfigurationChanged: ['load-intelligence', 'volume', 'calendar', 'cardio-intelligence', 'aos'],
  WorkoutPlanStructureChanged: ['load-intelligence', 'volume', 'calendar', 'nutrition', 'cardio-intelligence', 'aos'],
  ExerciseProgressUpdated: ['exercise-evolution', 'weak-point', 'aos'],
  MuscleGroupProgressUpdated: ['weak-point', 'volume', 'aos', 'coach-briefing'],
  ActivityLogged: ['cardio-intelligence', 'recovery', 'nutrition', 'athlete-score', 'calendar', 'aos', 'feed'],
  PlannedActivityChanged: ['calendar', 'cardio-intelligence', 'nutrition', 'aos'],
  RecurrenceChanged: ['calendar', 'cardio-intelligence', 'aos'],
};

type Handler = (payload?: unknown) => void;

export class EventBus {
  private handlers = new Map<AthleteEvent, Set<Handler>>();
  on(ev: AthleteEvent, h: Handler): () => void {
    if (!this.handlers.has(ev)) this.handlers.set(ev, new Set());
    this.handlers.get(ev)!.add(h);
    return () => this.handlers.get(ev)?.delete(h);
  }
  emit(ev: AthleteEvent, payload?: unknown): string[] {
    this.handlers.get(ev)?.forEach((h) => { try { h(payload); } catch { /* isolado */ } });
    return EVENT_PIPELINE[ev] ?? [];
  }
  pipeline(ev: AthleteEvent): string[] { return EVENT_PIPELINE[ev] ?? []; }
}

// Instância global (singleton) para uso no cliente.
export const athleteBus = new EventBus();
