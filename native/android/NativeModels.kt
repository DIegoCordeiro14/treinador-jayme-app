package com.coachedn.health

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject

// JSArray do Capacitor nao tem construtor a partir de Collection — construimos em loop.
fun jsArray(items: List<JSObject>): JSArray { val a = JSArray(); for (x in items) a.put(x); return a }
fun jsStrArray(items: List<String>): JSArray { val a = JSArray(); for (x in items) a.put(x); return a }

/**
 * Modelo normalizado devolvido pela camada nativa (espelha
 * src/native/health/definitions.ts). A camada nativa NÃO calcula fisiologia —
 * apenas transporta dados reais com timestamps preservados. Campo ausente = null
 * (nunca sintetizado). Fase 1 (docs/multisport-intelligence/07 §4): título, notas,
 * dispositivo, método de registro, segmentos, voltas e métricas por família.
 */
data class GpsPoint(
  val timestamp: String,
  val latitude: Double,
  val longitude: Double,
  val altitude: Double? = null,
  val accuracyHorizontal: Double? = null,
  val accuracyVertical: Double? = null,
) {
  fun toJs(): JSObject = JSObject()
    .put("timestamp", timestamp)
    .put("latitude", latitude)
    .put("longitude", longitude)
    .apply { altitude?.let { put("altitude", it) } }
    .apply { accuracyHorizontal?.let { put("accuracyHorizontal", it) } }
    .apply { accuracyVertical?.let { put("accuracyVertical", it) } }
}

data class HrSample(val timestamp: String, val bpm: Int) {
  fun toJs(): JSObject = JSObject().put("timestamp", timestamp).put("bpm", bpm)
}

/** Segmento da sessão (ExerciseSegment): rounds, séries, intervalos. */
data class NativeSegment(val type: String, val startedAt: String, val endedAt: String, val repetitions: Int? = null) {
  fun toJs(): JSObject = JSObject()
    .put("type", type)
    .put("startedAt", startedAt)
    .put("endedAt", endedAt)
    .apply { repetitions?.let { put("repetitions", it) } }
}

/** Volta/piscina (ExerciseLap). */
data class NativeLap(val startedAt: String, val endedAt: String, val lengthMeters: Double? = null) {
  fun toJs(): JSObject = JSObject()
    .put("startedAt", startedAt)
    .put("endedAt", endedAt)
    .apply { lengthMeters?.let { put("lengthMeters", it) } }
}

data class NativeDevice(val manufacturer: String?, val model: String?, val type: String?) {
  fun toJs(): JSObject = JSObject()
    .apply { manufacturer?.let { put("manufacturer", it) } }
    .apply { model?.let { put("model", it) } }
    .apply { type?.let { put("type", it) } }
}

data class NativeWorkout(
  val externalId: String,
  val provider: String,
  val deviceName: String?,
  val sportType: String,
  val sourceSportType: String?,
  val startedAt: String,
  val endedAt: String,
  val durationSeconds: Long,
  val distanceMeters: Double?,
  val caloriesActive: Double?,
  val caloriesTotal: Double?,
  val avgHeartRate: Int?,
  val maxHeartRate: Int?,
  val cadence: Double?,
  val elevationGainMeters: Double?,
  val hasRoute: Boolean,
  val hasHeartRateSamples: Boolean,
  // ── Fase 1 — tudo opcional ──
  val exerciseType: Int? = null,
  val title: String? = null,
  val notes: String? = null,
  val device: NativeDevice? = null,
  val dataOrigin: String? = null,
  val recordingMethod: String? = null,   // automatic | active | manual | unknown
  val lastModifiedAt: String? = null,
  val segments: List<NativeSegment>? = null,
  val laps: List<NativeLap>? = null,
  val avgSpeedMps: Double? = null,
  val steps: Long? = null,
  val powerAvgW: Double? = null,
  val strokes: Long? = null,
  val strokeStyle: String? = null,
) {
  fun toJs(): JSObject = JSObject()
    .put("externalId", externalId)
    .put("provider", provider)
    .put("deviceName", deviceName)
    .put("sportType", sportType)
    .put("sourceSportType", sourceSportType)
    .put("startedAt", startedAt)
    .put("endedAt", endedAt)
    .put("durationSeconds", durationSeconds)
    .apply { distanceMeters?.let { put("distanceMeters", it) } }
    .apply { caloriesActive?.let { put("caloriesActive", it) } }
    .apply { caloriesTotal?.let { put("caloriesTotal", it) } }
    .apply { avgHeartRate?.let { put("avgHeartRate", it) } }
    .apply { maxHeartRate?.let { put("maxHeartRate", it) } }
    .apply { cadence?.let { put("cadence", it) } }
    .apply { elevationGainMeters?.let { put("elevationGainMeters", it) } }
    .put("hasRoute", hasRoute)
    .put("hasHeartRateSamples", hasHeartRateSamples)
    .apply { exerciseType?.let { put("exerciseType", it) } }
    .apply { title?.let { put("title", it) } }
    .apply { notes?.let { put("notes", it) } }
    .apply { device?.let { put("device", it.toJs()) } }
    .apply { dataOrigin?.let { put("dataOrigin", it) } }
    .apply { recordingMethod?.let { put("recordingMethod", it) } }
    .apply { lastModifiedAt?.let { put("lastModifiedAt", it) } }
    .apply { segments?.let { if (it.isNotEmpty()) put("segments", jsArray(it.map { s -> s.toJs() })) } }
    .apply { laps?.let { if (it.isNotEmpty()) put("laps", jsArray(it.map { l -> l.toJs() })) } }
    .apply { avgSpeedMps?.let { put("avgSpeedMps", it) } }
    .apply { steps?.let { put("steps", it) } }
    .apply { powerAvgW?.let { put("powerAvgW", it) } }
    .apply { strokes?.let { put("strokes", it) } }
    .apply { strokeStyle?.let { put("strokeStyle", it) } }
}

data class NativeWorkoutDetails(
  val workout: NativeWorkout,
  val route: List<GpsPoint>,
  val heartRateSamples: List<HrSample>,
) {
  fun toJs(): JSObject {
    val js = workout.toJs()
    js.put("route", jsArray(route.map { it.toJs() }))
    js.put("heartRateSamples", jsArray(heartRateSamples.map { it.toJs() }))
    return js
  }
}

data class PermStatus(val available: Boolean, val granted: Boolean, val missing: List<String>) {
  fun toJs(): JSObject = JSObject()
    .put("available", available)
    .put("granted", granted)
    .put("missing", jsStrArray(missing))
}

/** Página da Changes API para o JS: { nextToken, upserted: NativeWorkout[], deletedIds: string[], tokenExpired }. */
fun ChangesPage.toJs(): JSObject = JSObject()
  .put("nextToken", nextToken)
  .put("upserted", jsArray(upserted.map { it.toJs() }))
  .put("deletedIds", jsStrArray(deletedIds))
  .put("tokenExpired", tokenExpired)
