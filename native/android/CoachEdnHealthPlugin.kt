package com.coachedn.health

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.ActivityCallback
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.PermissionController
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.time.Instant

/**
 * Ponte Capacitor "CoachEdnHealth". Histórico via Health Connect; FC ao vivo via
 * Health Services (Wear). Devolve o contrato normalizado (definitions.ts).
 */
@CapacitorPlugin(name = "CoachEdnHealth")
class CoachEdnHealthPlugin : Plugin() {

  private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
  private val reader by lazy { HealthConnectReader(context) }

  /** Fase 4: agenda o worker periódico ao carregar o plugin (idempotente — KEEP). */
  override fun load() {
    super.load()
    try { HealthBackgroundSyncWorker.schedulePeriodic(context) } catch (_: Exception) { }
  }

  @PluginMethod
  fun isAvailable(call: PluginCall) {
    call.resolve(JSObject().put("available", reader.isAvailable()).put("platform", "android"))
  }

  // Alias: o contrato web (capacitor-health) chama isHealthAvailable.
  @PluginMethod
  fun isHealthAvailable(call: PluginCall) {
    call.resolve(JSObject().put("available", reader.isAvailable()).put("platform", "android"))
  }

  /**
   * Rejeita com mensagem legível + código + exceção. `reject(code, e)` mandava só o código ao JS
   * (a tela mostrava "HEALTH_QUERY_WORKOUTS" sem causa). SecurityException = permissão do Health Connect.
   */
  private fun fail(call: PluginCall, code: String, e: Exception) {
    val cause = e.message?.takeIf { it.isNotBlank() } ?: e.javaClass.simpleName
    val msg = if (e is SecurityException || (e.cause is SecurityException))
      "Permissão do Health Connect negada ou incompleta: $cause"
    else "$code: ${e.javaClass.simpleName}: $cause"
    call.reject(msg, code, e)
  }

  // Aceita os dois nomes de parâmetro (startTime/startDate, endTime/endDate).
  private fun startOf(call: PluginCall): String? = call.getString("startTime") ?: call.getString("startDate")
  private fun endOf(call: PluginCall): String? = call.getString("endTime") ?: call.getString("endDate")

  @PluginMethod
  fun getHealthPermissionsStatus(call: PluginCall) {
    scope.launch {
      try { call.resolve(reader.permissionStatus().toJs()) }
      catch (e: Exception) { fail(call, "HEALTH_PERMISSIONS", e) }
    }
  }

  @PluginMethod
  fun requestHealthPermissions(call: PluginCall) {
    try {
      val contract = PermissionController.createRequestPermissionResultContract()
      val intent = contract.createIntent(context, reader.permissions)
      startActivityForResult(call, intent, "healthPermsResult")
    } catch (e: Exception) {
      fail(call, "HEALTH_PERMISSIONS_REQUEST", e)
    }
  }

  @ActivityCallback
  fun healthPermsResult(call: PluginCall?, result: ActivityResult) {
    if (call == null) return
    scope.launch {
      try { call.resolve(reader.permissionStatus().toJs()) }
      catch (e: Exception) { fail(call, "HEALTH_PERMISSIONS", e) }
    }
  }

  @PluginMethod
  fun queryWorkouts(call: PluginCall) {
    val start = startOf(call) ?: return call.reject("startTime/startDate obrigatório")
    val end = endOf(call) ?: return call.reject("endTime/endDate obrigatório")
    scope.launch {
      try {
        val list = reader.queryWorkouts(start, end)
        call.resolve(JSObject().put("workouts", jsArray(list.map { it.toJs() })))
      } catch (e: Exception) { fail(call, "HEALTH_QUERY_WORKOUTS", e) }
    }
  }

  @PluginMethod
  fun queryWorkoutDetails(call: PluginCall) {
    val id = call.getString("externalId") ?: return call.reject("externalId obrigatório")
    val start = startOf(call) ?: return call.reject("startTime/startDate obrigatório")
    val end = endOf(call) ?: return call.reject("endTime/endDate obrigatório")
    scope.launch {
      try { call.resolve(reader.queryWorkoutDetails(id, start, end).toJs()) }
      catch (e: Exception) { fail(call, "HEALTH_QUERY_DETAILS", e) }
    }
  }

  @PluginMethod
  fun queryHeartRateSamples(call: PluginCall) {
    val start = startOf(call) ?: return call.reject("startTime/startDate obrigatório")
    val end = endOf(call) ?: return call.reject("endTime/endDate obrigatório")
    scope.launch {
      try {
        val samples = reader.readHeartRate(start, end)
        call.resolve(JSObject().put("samples", jsArray(samples.map { it.toJs() })))
      } catch (e: Exception) { fail(call, "HEALTH_QUERY_HR", e) }
    }
  }

  @PluginMethod
  fun queryWorkoutRoute(call: PluginCall) {
    val id = call.getString("externalId") ?: return call.reject("externalId obrigatório")
    val start = startOf(call) ?: return call.reject("startTime/startDate obrigatório")
    val end = endOf(call) ?: return call.reject("endTime/endDate obrigatório")
    scope.launch {
      try {
        val route = reader.readRoute(id, start, end)
        call.resolve(JSObject().put("route", jsArray(route.map { it.toJs() })))
      } catch (e: Exception) { fail(call, "HEALTH_QUERY_ROUTE", e) }
    }
  }

  /** Compat com o contrato do capacitor-health (removido): { dataType, startDate|startTime, endDate|endTime } → { aggregatedData: [{ value }] } */
  @PluginMethod
  fun queryAggregated(call: PluginCall) {
    val type = call.getString("dataType") ?: return call.reject("dataType obrigatório")
    val start = startOf(call) ?: return call.reject("startTime/startDate obrigatório")
    val end = endOf(call) ?: return call.reject("endTime/endDate obrigatório")
    scope.launch {
      try {
        val vals = reader.aggregated(type, start, end)
        call.resolve(JSObject().put("aggregatedData", jsArray(vals.map { JSObject().put("value", it) })))
      } catch (e: Exception) { fail(call, "HEALTH_QUERY_AGGREGATED", e) }
    }
  }

  // ── Fase 4 — Changes API (D4) ──
  /** → { token } */
  @PluginMethod
  fun getChangesToken(call: PluginCall) {
    scope.launch {
      try {
        val token = reader.changesToken()
        try { HealthPrefs.of(context).edit().putString(HealthPrefs.KEY_CHANGES_TOKEN, token).apply() } catch (_: Exception) { }
        call.resolve(JSObject().put("token", token))
      } catch (e: Exception) { fail(call, "HEALTH_CHANGES_TOKEN", e) }
    }
  }

  /** { token } → { nextToken, upserted: NativeWorkout[], deletedIds: string[], tokenExpired } */
  @PluginMethod
  fun getChanges(call: PluginCall) {
    val token = call.getString("token") ?: return call.reject("token obrigatório")
    scope.launch {
      try {
        val page = reader.changes(token)
        if (!page.tokenExpired) { try { HealthPrefs.of(context).edit().putString(HealthPrefs.KEY_CHANGES_TOKEN, page.nextToken).apply() } catch (_: Exception) { } }
        call.resolve(page.toJs())
      } catch (e: Exception) { fail(call, "HEALTH_CHANGES", e) }
    }
  }

  // ── Fase 4 — worker em background: lotes persistidos e diagnóstico ──
  /** → { batches: [{ capturedAt, workouts: NativeWorkout[], deletedIds: string[] }] } (apaga os arquivos lidos) */
  @PluginMethod
  fun drainPendingBatches(call: PluginCall) {
    scope.launch {
      try { call.resolve(JSObject().put("batches", PendingBatches.drain(context))) }
      catch (e: Exception) { fail(call, "HEALTH_DRAIN", e) }
    }
  }

  /** → { lastWorkerRunAt, pendingBatches, grantedPermissions, missingPermissions, backgroundReadGranted, changesTokenPresent, dataOriginsSeen } */
  @PluginMethod
  fun getSyncDiagnostics(call: PluginCall) {
    scope.launch {
      try {
        val prefs = HealthPrefs.of(context)
        val granted = reader.grantedPermissions()
        val missing = reader.permissions.filter { it !in granted }
        val origins = (prefs.getStringSet(HealthPrefs.KEY_DATA_ORIGINS, emptySet()) ?: emptySet()).toList().sorted()
        val js = JSObject()
          .put("lastWorkerRunAt", prefs.getString(HealthPrefs.KEY_LAST_WORKER_RUN, null))
          .put("pendingBatches", PendingBatches.count(context))
          .put("grantedPermissions", jsStrArray(granted.toList().sorted()))
          .put("missingPermissions", jsStrArray(missing))
          .put("backgroundReadGranted", granted.any { it.endsWith("READ_HEALTH_DATA_IN_BACKGROUND") })
          .put("changesTokenPresent", prefs.getString(HealthPrefs.KEY_CHANGES_TOKEN, null) != null)
          .put("dataOriginsSeen", jsStrArray(origins))
        call.resolve(js)
      } catch (e: Exception) { fail(call, "HEALTH_DIAGNOSTICS", e) }
    }
  }

  /** → { scheduled: true } */
  @PluginMethod
  fun scheduleBackgroundSync(call: PluginCall) {
    try {
      HealthBackgroundSyncWorker.schedulePeriodic(context)
      if (call.getBoolean("runNow") == true) HealthBackgroundSyncWorker.runNow(context)
      call.resolve(JSObject().put("scheduled", true))
    } catch (e: Exception) { fail(call, "HEALTH_SCHEDULE", e) }
  }

  // FC ao vivo (Health Services) exige minSdk 30 — desativado neste build (minSdk 26).
  // Sera adicionado em um build voltado ao Wear OS. Stubs mantem o contrato.
  @PluginMethod
  fun startLiveMetrics(call: PluginCall) { call.resolve() }

  @PluginMethod
  fun stopLiveMetrics(call: PluginCall) { call.resolve() }
}
