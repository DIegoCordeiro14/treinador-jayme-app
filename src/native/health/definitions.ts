/**
 * Contrato normalizado do plugin nativo de saúde (Coach EDN Native Data Bridge).
 *
 * TODA fonte nativa (Health Connect / HealthKit / Strava) DEVE devolver este mesmo
 * contrato. A camada nativa NÃO calcula fisiologia — apenas transporta dados reais
 * (timestamps preservados) para os motores determinísticos existentes.
 */

export type SyncState =
  | 'not_connected' | 'permission_required' | 'connected'
  | 'syncing' | 'synced' | 'partial' | 'error';

export interface NativeGpsPoint {
  timestamp: string; // ISO
  latitude: number;
  longitude: number;
  altitude?: number | null;
  accuracyHorizontal?: number | null;
  accuracyVertical?: number | null;
}

export interface NativeHeartRateSample {
  timestamp: string; // ISO — preservado individualmente (série temporal)
  bpm: number;
}

/** Segmento da sessão (Health Connect `ExerciseSegment`): rounds, séries, intervalos. Transporte puro. */
export interface NativeSegment { type: string; startedAt: string; endedAt: string; repetitions?: number | null }
/** Volta/piscina (Health Connect `ExerciseLap`). */
export interface NativeLap { startedAt: string; endedAt: string; lengthMeters?: number | null }
export interface NativeDevice { manufacturer?: string | null; model?: string | null; type?: string | null }
export type NativeRecordingMethod = 'automatic' | 'active' | 'manual' | 'unknown';

/** Resumo de uma atividade (sem amostras pesadas). */
export interface NativeWorkout {
  externalId: string;
  provider: string;            // 'health_connect' | 'healthkit' | 'strava' | 'wear_os'
  /** Pacote/app de origem (ex.: com.xiaomi.wearable). Mantido por compatibilidade; `dataOrigin` é o nome novo. */
  deviceName?: string | null;

  sportType: string;           // categoria normalizada (normalizeSportType)
  sourceSportType?: string | null; // exerciseType original (auditoria), ex.: EXERCISE_TYPE_44
  /** Int do Health Connect quando a origem é HC (0 = OTHER_WORKOUT). */
  exerciseType?: number | null;

  startedAt: string;           // ISO
  endedAt: string;             // ISO
  durationSeconds: number;

  distanceMeters?: number | null;
  caloriesActive?: number | null;
  caloriesTotal?: number | null;

  avgHeartRate?: number | null;
  maxHeartRate?: number | null;

  cadence?: number | null;
  elevationGainMeters?: number | null;

  hasRoute: boolean;
  hasHeartRateSamples: boolean;

  // ── Fase 1 (docs/multisport-intelligence/07 §4) — tudo opcional; a camada nativa continua sem fisiologia ──
  /** Título/notas dados pelo app de origem (ex.: nome do modo do relógio). Pista de classificação. */
  title?: string | null;
  notes?: string | null;
  device?: NativeDevice | null;
  dataOrigin?: string | null;
  recordingMethod?: NativeRecordingMethod | null;
  lastModifiedAt?: string | null;
  segments?: NativeSegment[] | null;
  laps?: NativeLap[] | null;
  /** Média de velocidade (m/s) quando a origem traz SpeedRecord. */
  avgSpeedMps?: number | null;
  steps?: number | null;
  powerAvgW?: number | null;
  strokes?: number | null;
  strokeStyle?: string | null;
}

/** Detalhe completo (com rota e FC temporal). */
export interface NativeWorkoutDetails extends NativeWorkout {
  route: NativeGpsPoint[];
  heartRateSamples: NativeHeartRateSample[];
}

export interface QueryWorkoutOptions { startTime: string; endTime: string }
export interface QueryWorkoutResult { workouts: NativeWorkout[] }

export interface WorkoutDetailsOptions { externalId: string; startTime: string; endTime: string }

export interface TimeRangeOptions { startTime: string; endTime: string }
export interface HeartRateSampleResult { samples: NativeHeartRateSample[] }

export interface WorkoutRouteOptions { externalId: string; startTime: string; endTime: string }
export interface WorkoutRouteResult { route: NativeGpsPoint[] }

export interface LiveMetricsOptions { sportType?: string }
export interface LiveMetricEvent {
  timestamp: string;
  heartRate?: number | null;
  calories?: number | null;
  distanceMeters?: number | null;
  speedMps?: number | null;
  source: 'wear_os' | 'watchos';
}

export interface HealthPermissionStatus {
  available: boolean;
  granted: boolean;
  missing: string[];
}

// Compat mínimo com o tipo de handle do Capacitor sem depender do pacote em build web.
export interface PluginListenerHandle { remove: () => Promise<void> }

/** Fase 4 (docs/multisport-intelligence/21): Changes API, lotes do worker em background e diagnóstico. */
export interface ChangesPage { nextToken: string; upserted: NativeWorkout[]; deletedIds: string[]; tokenExpired: boolean }
export interface PendingBatch { capturedAt: string; workouts: NativeWorkout[]; deletedIds: string[] }
export interface SyncDiagnostics {
  lastWorkerRunAt: string | null; pendingBatches: number; grantedPermissions: string[]; missingPermissions: string[];
  backgroundReadGranted: boolean; changesTokenPresent: boolean; dataOriginsSeen: string[];
}

export interface CoachEdnHealthPlugin {
  isAvailable(): Promise<{ available: boolean; platform: string }>;
  // Fase 4 — opcionais: o adaptador legado (capacitor-health) não os tem; health-sync testa a presença.
  getChangesToken?(): Promise<{ token: string }>;
  getChanges?(options: { token: string }): Promise<ChangesPage>;
  drainPendingBatches?(): Promise<{ batches: PendingBatch[] }>;
  getSyncDiagnostics?(): Promise<SyncDiagnostics>;
  scheduleBackgroundSync?(options?: { runNow?: boolean }): Promise<{ scheduled: boolean }>;
  getHealthPermissionsStatus(): Promise<HealthPermissionStatus>;
  requestHealthPermissions(): Promise<HealthPermissionStatus>;

  queryWorkouts(options: QueryWorkoutOptions): Promise<QueryWorkoutResult>;
  queryWorkoutDetails(options: WorkoutDetailsOptions): Promise<NativeWorkoutDetails>;
  queryHeartRateSamples(options: TimeRangeOptions): Promise<HeartRateSampleResult>;
  queryWorkoutRoute(options: WorkoutRouteOptions): Promise<WorkoutRouteResult>;

  startLiveMetrics(options: LiveMetricsOptions): Promise<void>;
  stopLiveMetrics(): Promise<void>;
  addListener(eventName: 'liveMetrics', listener: (event: LiveMetricEvent) => void): Promise<PluginListenerHandle>;
}
