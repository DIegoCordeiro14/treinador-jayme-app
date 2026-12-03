package com.coachedn.health

import android.content.Context
import android.util.Log
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.CyclingPedalingCadenceRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ElevationGainedRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.ExerciseRouteResult
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.PowerRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SpeedRecord
import androidx.health.connect.client.records.StepsCadenceRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.records.metadata.Device
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.ChangesTokenRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.changes.DeletionChange
import androidx.health.connect.client.changes.UpsertionChange
import androidx.health.connect.client.time.TimeRangeFilter
import android.content.SharedPreferences
import java.time.Instant

/** Preferências compartilhadas do plugin (token da Changes API, diagnóstico do worker). */
object HealthPrefs {
  const val NAME = "coachedn_health"
  const val KEY_CHANGES_TOKEN = "changes_token"
  const val KEY_LAST_WORKER_RUN = "last_worker_run_at"
  const val KEY_DATA_ORIGINS = "data_origins_seen"
  fun of(ctx: Context): SharedPreferences = ctx.getSharedPreferences(NAME, Context.MODE_PRIVATE)
  fun rememberOrigin(ctx: Context, pkg: String?) {
    if (pkg.isNullOrBlank()) return
    try {
      val p = of(ctx); val set = HashSet(p.getStringSet(KEY_DATA_ORIGINS, emptySet()) ?: emptySet())
      if (set.add(pkg)) p.edit().putStringSet(KEY_DATA_ORIGINS, set).apply()
    } catch (_: Exception) { }
  }
}

/** Página da Changes API (D4): registros novos/alterados já normalizados e ids apagados na origem. */
data class ChangesPage(val nextToken: String, val upserted: List<NativeWorkout>, val deletedIds: List<String>, val tokenExpired: Boolean)

/**
 * Leitura de histórico via Health Connect. Correlaciona a sessão de exercício com
 * FC/distância/calorias/elevação/velocidade/cadência/braçadas/potência e a Exercise
 * Route pela janela temporal. Preserva timestamps individuais de FC. Não sintetiza
 * dados ausentes: cada leitura auxiliar devolve null quando não há registro ou quando
 * o tipo não está disponível no aparelho (try/catch por leitura).
 *
 * Fase 1 (docs/multisport-intelligence/07 §4): transporta título, notas, dispositivo,
 * método de registro, última modificação, segmentos e voltas. A modalidade canônica
 * é resolvida no TS (src/lib/sports/catalog.ts) a partir de exerciseType + title.
 */
class HealthConnectReader(private val context: Context) {

  private val client: HealthConnectClient get() = HealthConnectClient.getOrCreate(context)

  companion object {
    // D3 (docs/multisport-intelligence/00): leitura em background SIM (o worker lia e descartava — era no-op);
    // histórico > 30 dias só se o usuário aceitar o custo de revisão na loja. Mantido desligado.
    const val REQUEST_HISTORY = false
    const val PERM_BACKGROUND = "android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND"
    const val PERM_HISTORY = "android.permission.health.READ_HEALTH_DATA_HISTORY"
    // Rota de exercício: só PERMISSION_WRITE_EXERCISE_ROUTE é constante em alpha10; a de leitura vai pelo literal.
    const val PERM_ROUTE = "android.permission.health.READ_EXERCISE_ROUTE"
  }

  // Permissão de leitura em background pelo literal do manifesto: a constante
  // HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND pode não existir em alpha10 e um símbolo
  // ausente quebraria a compilação (try/catch não cobre erro de compilação). O valor é o mesmo string.
  private val backgroundPermission: String = PERM_BACKGROUND

  val permissions: Set<String> = setOf(
    HealthPermission.getReadPermission(ExerciseSessionRecord::class),
    HealthPermission.getReadPermission(HeartRateRecord::class),
    HealthPermission.getReadPermission(DistanceRecord::class),
    HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
    HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class),
    HealthPermission.getReadPermission(ElevationGainedRecord::class),
    HealthPermission.getReadPermission(SpeedRecord::class),
    HealthPermission.getReadPermission(StepsRecord::class),
    HealthPermission.getReadPermission(StepsCadenceRecord::class),
    HealthPermission.getReadPermission(CyclingPedalingCadenceRecord::class),
    HealthPermission.getReadPermission(PowerRecord::class),
    HealthPermission.getReadPermission(RestingHeartRateRecord::class),
    backgroundPermission,
    PERM_ROUTE,
  ) + (if (REQUEST_HISTORY) setOf(PERM_HISTORY) else emptySet())

  /** Permissões concedidas (vazio sem Health Connect). */
  suspend fun grantedPermissions(): Set<String> = try {
    if (!isAvailable()) emptySet() else client.permissionController.getGrantedPermissions()
  } catch (_: Exception) { emptySet() }

  // ── Changes API (D4, docs/multisport-intelligence/08 §4): exclusões e alterações na origem propagam ──
  suspend fun changesToken(): String =
    client.getChangesToken(ChangesTokenRequest(recordTypes = setOf(ExerciseSessionRecord::class)))

  suspend fun changes(token: String): ChangesPage {
    val upserted = ArrayList<NativeWorkout>()
    val deleted = ArrayList<String>()
    var next = token
    var guard = 0
    do {
      val resp = client.getChanges(next)
      if (resp.changesTokenExpired) return ChangesPage(next, upserted, deleted, true)
      for (c in resp.changes) {
        try {
          when (c) {
            is UpsertionChange -> { val r = c.record; if (r is ExerciseSessionRecord) upserted.add(mapSession(r)) }
            is DeletionChange -> deleted.add(c.recordId)
            else -> { }
          }
        } catch (_: Exception) { }
      }
      next = resp.nextChangesToken
      guard++
    } while (resp.hasMore && guard < 50)
    return ChangesPage(next, upserted, deleted, false)
  }

  fun isAvailable(): Boolean =
    HealthConnectClient.getSdkStatus(context) == HealthConnectClient.SDK_AVAILABLE

  fun permissionRequestContract() = PermissionController.createRequestPermissionResultContract()

  suspend fun permissionStatus(): PermStatus {
    if (!isAvailable()) return PermStatus(false, false, permissions.toList())
    val granted = client.permissionController.getGrantedPermissions()
    val missing = permissions.filter { it !in granted }
    return PermStatus(true, missing.isEmpty(), missing)
  }

  // Cada leitura auxiliar é isolada: permissão ausente (SecurityException) ou tipo indisponível
  // devolve vazio/null e NUNCA derruba a lista de sessões (bug apk-v2038: "HEALTH_QUERY_WORKOUTS").
  private suspend fun heartRateWindow(start: Instant, end: Instant): List<HrSample> = try {
    val recs = client.readRecords(
      ReadRecordsRequest(HeartRateRecord::class, TimeRangeFilter.between(start, end))
    ).records
    recs.flatMap { r -> r.samples.map { HrSample(it.time.toString(), it.beatsPerMinute.toInt()) } }
      .sortedBy { it.timestamp }
  } catch (_: Exception) { emptyList() }

  private suspend fun sumDistanceMeters(start: Instant, end: Instant): Double? = try {
    val recs = client.readRecords(
      ReadRecordsRequest(DistanceRecord::class, TimeRangeFilter.between(start, end))
    ).records
    if (recs.isEmpty()) null else recs.sumOf { it.distance.inMeters }
  } catch (_: Exception) { null }

  private suspend fun sumActiveCalories(start: Instant, end: Instant): Double? = try {
    val recs = client.readRecords(
      ReadRecordsRequest(ActiveCaloriesBurnedRecord::class, TimeRangeFilter.between(start, end))
    ).records
    if (recs.isEmpty()) null else recs.sumOf { it.energy.inKilocalories }
  } catch (_: Exception) { null }

  private suspend fun sumTotalCalories(start: Instant, end: Instant): Double? = try {
    val recs = client.readRecords(
      ReadRecordsRequest(TotalCaloriesBurnedRecord::class, TimeRangeFilter.between(start, end))
    ).records
    if (recs.isEmpty()) null else recs.sumOf { it.energy.inKilocalories }
  } catch (_: Exception) { null }

  private suspend fun sumElevationMeters(start: Instant, end: Instant): Double? {
    return try {
      val recs = client.readRecords(
        ReadRecordsRequest(ElevationGainedRecord::class, TimeRangeFilter.between(start, end))
      ).records
      if (recs.isEmpty()) null else recs.sumOf { it.elevation.inMeters }
    } catch (_: Exception) { null }
  }

  private suspend fun avgSpeedMps(start: Instant, end: Instant): Double? = try {
    val samples = client.readRecords(
      ReadRecordsRequest(SpeedRecord::class, TimeRangeFilter.between(start, end))
    ).records.flatMap { it.samples }
    if (samples.isEmpty()) null else samples.map { it.speed.inMetersPerSecond }.average()
  } catch (_: Exception) { null }

  private suspend fun sumSteps(start: Instant, end: Instant): Long? = try {
    val recs = client.readRecords(
      ReadRecordsRequest(StepsRecord::class, TimeRangeFilter.between(start, end))
    ).records
    if (recs.isEmpty()) null else recs.sumOf { it.count }
  } catch (_: Exception) { null }

  private suspend fun avgStepsCadence(start: Instant, end: Instant): Double? = try {
    val samples = client.readRecords(
      ReadRecordsRequest(StepsCadenceRecord::class, TimeRangeFilter.between(start, end))
    ).records.flatMap { it.samples }
    if (samples.isEmpty()) null else samples.map { it.rate }.average()
  } catch (_: Exception) { null }

  private suspend fun avgCyclingCadence(start: Instant, end: Instant): Double? = try {
    val samples = client.readRecords(
      ReadRecordsRequest(CyclingPedalingCadenceRecord::class, TimeRangeFilter.between(start, end))
    ).records.flatMap { it.samples }
    if (samples.isEmpty()) null else samples.map { it.revolutionsPerMinute }.average()
  } catch (_: Exception) { null }

  private suspend fun avgPowerWatts(start: Instant, end: Instant): Double? = try {
    val samples = client.readRecords(
      ReadRecordsRequest(PowerRecord::class, TimeRangeFilter.between(start, end))
    ).records.flatMap { it.samples }
    if (samples.isEmpty()) null else samples.map { it.power.inWatts }.average()
  } catch (_: Exception) { null }

  // Braçadas: SwimmingStrokesRecord NÃO existe em connect-client 1.1.0-alpha10 (verificado no .aar — 20 §4).
  // Até subir a versão da lib, strokes/strokeStyle ficam nulos (nunca inventados); SWOLF segue nulo no TS.
  private fun swimmingStrokes(@Suppress("UNUSED_PARAMETER") start: Instant, @Suppress("UNUSED_PARAMETER") end: Instant): Pair<Long?, String?> = Pair(null, null)

  private fun deviceTypeName(type: Int): String = when (type) {
    1 -> "watch"          // Device.TYPE_WATCH
    2 -> "phone"          // Device.TYPE_PHONE
    4 -> "ring"           // Device.TYPE_RING
    7 -> "chest_strap"    // Device.TYPE_CHEST_STRAP
    5 -> "head_mounted"   // Device.TYPE_HEAD_MOUNTED
    3 -> "scale"          // Device.TYPE_SCALE
    6 -> "fitness_band"   // Device.TYPE_FITNESS_BAND
    else -> "unknown"
  }

  private fun recordingMethodName(method: Int): String = when (method) {
    1 -> "active"         // Metadata.RECORDING_METHOD_ACTIVELY_RECORDED
    2 -> "automatic"      // RECORDING_METHOD_AUTOMATICALLY_RECORDED
    3 -> "manual"         // RECORDING_METHOD_MANUAL_ENTRY
    else -> "unknown"
  }

  private fun deviceOf(s: ExerciseSessionRecord): NativeDevice? = try {
    val d = s.metadata.device ?: return null
    NativeDevice(d.manufacturer, d.model, deviceTypeName(d.type))
  } catch (_: Exception) { null }

  private fun segmentsOf(s: ExerciseSessionRecord): List<NativeSegment> = try {
    s.segments.map { NativeSegment("SEGMENT_TYPE_${it.segmentType}", it.startTime.toString(), it.endTime.toString(), it.repetitions) }
  } catch (_: Exception) { emptyList() }

  private fun lapsOf(s: ExerciseSessionRecord): List<NativeLap> = try {
    s.laps.map { NativeLap(it.startTime.toString(), it.endTime.toString(), it.length?.inMeters) }
  } catch (_: Exception) { emptyList() }

  // Tipos em que a cadência faz sentido como passos/min (demais: pedaladas/min).
  private fun isStepCadenceType(t: Int): Boolean = t == ExerciseSessionRecord.EXERCISE_TYPE_RUNNING ||
    t == ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL || t == ExerciseSessionRecord.EXERCISE_TYPE_WALKING ||
    t == ExerciseSessionRecord.EXERCISE_TYPE_HIKING

  private fun isCyclingType(t: Int): Boolean = t == ExerciseSessionRecord.EXERCISE_TYPE_BIKING ||
    t == ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY

  // Rota via ExerciseRouteResult (verificado em connect-client 1.1.0-alpha10): Data → pontos; NoData/ConsentRequired → vazio.
  // Com READ_EXERCISE_ROUTE concedida a rota vem direto; sem consentimento o resultado é ConsentRequired e a rota
  // continua vindo pelo caminho legado (tela de importação) ou fica vazia — nunca sintetizada.
  private fun routeOf(session: ExerciseSessionRecord): List<GpsPoint> = try {
    when (val r = session.exerciseRouteResult) {
      is ExerciseRouteResult.Data -> r.exerciseRoute.route.map { l ->
        GpsPoint(l.time.toString(), l.latitude, l.longitude, l.altitude?.inMeters, l.horizontalAccuracy?.inMeters, l.verticalAccuracy?.inMeters)
      }
      else -> emptyList()
    }
  } catch (_: Throwable) { emptyList() }

  private fun hasRouteData(session: ExerciseSessionRecord): Boolean = try { session.exerciseRouteResult is ExerciseRouteResult.Data } catch (_: Throwable) { false }

  private suspend fun mapSession(s: ExerciseSessionRecord): NativeWorkout {
    val hr = heartRateWindow(s.startTime, s.endTime)
    val dist = sumDistanceMeters(s.startTime, s.endTime)
    val cal = sumActiveCalories(s.startTime, s.endTime)
    val calTotal = sumTotalCalories(s.startTime, s.endTime)
    val elev = sumElevationMeters(s.startTime, s.endTime)
    val speed = avgSpeedMps(s.startTime, s.endTime)
    val steps = sumSteps(s.startTime, s.endTime)
    val cadence = when {
      isStepCadenceType(s.exerciseType) -> avgStepsCadence(s.startTime, s.endTime)
      isCyclingType(s.exerciseType) -> avgCyclingCadence(s.startTime, s.endTime)
      else -> avgStepsCadence(s.startTime, s.endTime) ?: avgCyclingCadence(s.startTime, s.endTime)
    }
    val power = avgPowerWatts(s.startTime, s.endTime)
    val (strokes, strokeStyle) = swimmingStrokes(s.startTime, s.endTime)
    val bpms = hr.map { it.bpm }
    val hasRoute = hasRouteData(s)
    val origin = try { s.metadata.dataOrigin.packageName } catch (_: Exception) { null }
    HealthPrefs.rememberOrigin(context, origin)
    return NativeWorkout(
      externalId = s.metadata.id,
      provider = "health_connect",
      deviceName = origin,
      sportType = SportMap.keyword(s.exerciseType),
      sourceSportType = SportMap.rawName(s.exerciseType),
      startedAt = s.startTime.toString(),
      endedAt = s.endTime.toString(),
      durationSeconds = (s.endTime.epochSecond - s.startTime.epochSecond),
      distanceMeters = dist,
      caloriesActive = cal,
      caloriesTotal = calTotal,
      avgHeartRate = if (bpms.isNotEmpty()) bpms.average().toInt() else null,
      maxHeartRate = bpms.maxOrNull(),
      cadence = cadence,
      elevationGainMeters = elev,
      hasRoute = hasRoute,
      hasHeartRateSamples = hr.isNotEmpty(),
      exerciseType = s.exerciseType,
      title = try { s.title } catch (_: Exception) { null },
      notes = try { s.notes } catch (_: Exception) { null },
      device = deviceOf(s),
      dataOrigin = origin,
      recordingMethod = try { (Metadata::class.java.getMethod("getRecordingMethod").invoke(s.metadata) as? Int)?.let { recordingMethodName(it) } } catch (_: Throwable) { null },
      lastModifiedAt = try { s.metadata.lastModifiedTime.toString() } catch (_: Exception) { null },
      segments = segmentsOf(s).ifEmpty { null },
      laps = lapsOf(s).ifEmpty { null },
      avgSpeedMps = speed,
      steps = steps,
      powerAvgW = power,
      strokes = strokes,
      strokeStyle = strokeStyle,
    )
  }

  /**
   * Agregados do dia para o Wearable Hub (substitui `queryAggregated` do capacitor-health, removido na Fase 5).
   * dataType: steps | active-calories | total-calories | distance | resting-heart-rate. Devolve uma lista de valores
   * (um por registro) — a soma/média fica no TS, como antes. Sem registros: lista vazia (nunca zero inventado).
   */
  suspend fun aggregated(dataType: String, startIso: String, endIso: String): List<Double> {
    val range = TimeRangeFilter.between(Instant.parse(startIso), Instant.parse(endIso))
    return try {
      when (dataType) {
        "steps" -> client.readRecords(ReadRecordsRequest(StepsRecord::class, range)).records.map { it.count.toDouble() }
        "active-calories" -> client.readRecords(ReadRecordsRequest(ActiveCaloriesBurnedRecord::class, range)).records.map { it.energy.inKilocalories }
        "total-calories" -> client.readRecords(ReadRecordsRequest(TotalCaloriesBurnedRecord::class, range)).records.map { it.energy.inKilocalories }
        "distance" -> client.readRecords(ReadRecordsRequest(DistanceRecord::class, range)).records.map { it.distance.inMeters }
        "resting-heart-rate" -> client.readRecords(ReadRecordsRequest(RestingHeartRateRecord::class, range)).records.map { it.beatsPerMinute.toDouble() }
        else -> emptyList()
      }
    } catch (_: Exception) { emptyList() }
  }

  suspend fun queryWorkouts(startIso: String, endIso: String): List<NativeWorkout> {
    val range = TimeRangeFilter.between(Instant.parse(startIso), Instant.parse(endIso))
    // Paginação: o Health Connect retorna páginas; sem seguir o pageToken,
    // janelas longas perdem registros. Acumula todas as páginas.
    val all = ArrayList<ExerciseSessionRecord>()
    var pageToken: String? = null
    do {
      val resp = try {
        client.readRecords(
          ReadRecordsRequest(ExerciseSessionRecord::class, timeRangeFilter = range, pageSize = 1000, pageToken = pageToken)
        )
      } catch (e: SecurityException) {
        // Causa real exposta ao app (antes chegava só o código): a leitura das sessões exige READ_EXERCISE.
        val missing = try { permissionStatus().missing.joinToString(", ") } catch (_: Exception) { "?" }
        throw SecurityException("Sem permissão no Health Connect para ler sessões de exercício. Faltando: $missing", e)
      }
      all.addAll(resp.records)
      pageToken = resp.pageToken
    } while (pageToken != null)
    // Uma sessão malformada não derruba as demais (nada é inventado: ela só fica de fora).
    return all.mapNotNull { s -> try { mapSession(s) } catch (e: Exception) { Log.w("CoachEdnHealth", "sessão ignorada: ${e.message}"); null } }
  }

  suspend fun queryWorkoutDetails(externalId: String, startIso: String, endIso: String): NativeWorkoutDetails {
    val range = TimeRangeFilter.between(Instant.parse(startIso), Instant.parse(endIso))
    val sessions = client.readRecords(ReadRecordsRequest(ExerciseSessionRecord::class, range)).records
    val s = sessions.firstOrNull { it.metadata.id == externalId } ?: sessions.firstOrNull()
      ?: return NativeWorkoutDetails(
        NativeWorkout(
          externalId = externalId, provider = "health_connect", deviceName = null, sportType = "other", sourceSportType = null,
          startedAt = startIso, endedAt = endIso, durationSeconds = 0, distanceMeters = null, caloriesActive = null, caloriesTotal = null,
          avgHeartRate = null, maxHeartRate = null, cadence = null, elevationGainMeters = null, hasRoute = false, hasHeartRateSamples = false,
        ),
        emptyList(), emptyList()
      )
    val workout = mapSession(s)
    return NativeWorkoutDetails(workout, routeOf(s), heartRateWindow(s.startTime, s.endTime))
  }

  suspend fun readHeartRate(startIso: String, endIso: String): List<HrSample> =
    heartRateWindow(Instant.parse(startIso), Instant.parse(endIso))

  suspend fun readRoute(externalId: String, startIso: String, endIso: String): List<GpsPoint> =
    queryWorkoutDetails(externalId, startIso, endIso).route
}
