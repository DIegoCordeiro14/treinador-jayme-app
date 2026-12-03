package com.coachedn.health

import android.content.Context
import androidx.work.*
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import java.io.File
import java.time.Instant
import java.util.concurrent.TimeUnit

/**
 * §22/§23 + Fase 4 (docs/multisport-intelligence/21): sync incremental em background via WorkManager.
 * Antes o worker lia e DESCARTAVA (no-op). Agora persiste cada lote em filesDir/coachedn_health_pending/<epoch>.json
 * ({ capturedAt, workouts, deletedIds }) e o app drena ao abrir (CoachEdnHealth.drainPendingBatches). Usa a Changes API
 * quando há token guardado (exclusões na origem propagam); senão lê as últimas 6 h. A dedup/normalização continua no TS.
 */
class HealthBackgroundSyncWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
  override suspend fun doWork(): Result {
    val ctx = applicationContext
    return try {
      val reader = HealthConnectReader(ctx)
      if (!reader.isAvailable()) return Result.success()
      val prefs = HealthPrefs.of(ctx)
      val token = prefs.getString(HealthPrefs.KEY_CHANGES_TOKEN, null)
      var workouts: List<NativeWorkout>
      var deleted: List<String> = emptyList()
      if (token != null) {
        val page = reader.changes(token)
        if (page.tokenExpired) {
          // token velho: janela cheia das últimas 6 h e novo token (o TS também faz leitura completa ao ver tokenExpired)
          workouts = reader.queryWorkouts(Instant.now().minusSeconds(6 * 3600).toString(), Instant.now().toString())
          try { prefs.edit().putString(HealthPrefs.KEY_CHANGES_TOKEN, reader.changesToken()).apply() } catch (_: Exception) { }
        } else {
          workouts = page.upserted; deleted = page.deletedIds
          prefs.edit().putString(HealthPrefs.KEY_CHANGES_TOKEN, page.nextToken).apply()
        }
      } else {
        workouts = reader.queryWorkouts(Instant.now().minusSeconds(6 * 3600).toString(), Instant.now().toString())
        try { prefs.edit().putString(HealthPrefs.KEY_CHANGES_TOKEN, reader.changesToken()).apply() } catch (_: Exception) { }
      }
      if (workouts.isNotEmpty() || deleted.isNotEmpty()) PendingBatches.write(ctx, workouts.take(MAX_WORKOUTS), deleted)
      prefs.edit().putString(HealthPrefs.KEY_LAST_WORKER_RUN, Instant.now().toString()).apply()
      Result.success()
    } catch (_: Exception) {
      Result.retry()
    }
  }

  companion object {
    const val MAX_WORKOUTS = 200
    fun schedulePeriodic(ctx: Context) {
      val req = PeriodicWorkRequestBuilder<HealthBackgroundSyncWorker>(3, TimeUnit.HOURS)
        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        .build()
      WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(
        "coachedn_health_sync", ExistingPeriodicWorkPolicy.KEEP, req,
      )
    }
    fun runNow(ctx: Context) {
      val req = OneTimeWorkRequestBuilder<HealthBackgroundSyncWorker>()
        .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST).build()
      WorkManager.getInstance(ctx).enqueue(req)
    }
  }
}

/** Lotes pendentes gravados pelo worker e drenados pelo app. Arquivo = { capturedAt, workouts, deletedIds }. */
object PendingBatches {
  const val DIR = "coachedn_health_pending"
  const val MAX_FILES = 20

  fun dir(ctx: Context): File = File(ctx.filesDir, DIR).apply { if (!exists()) mkdirs() }

  fun write(ctx: Context, workouts: List<NativeWorkout>, deletedIds: List<String>) {
    try {
      val js = JSObject()
        .put("capturedAt", Instant.now().toString())
        .put("workouts", jsArray(workouts.map { it.toJs() }))
        .put("deletedIds", jsStrArray(deletedIds))
      File(dir(ctx), "${System.currentTimeMillis()}.json").writeText(js.toString())
      // mantém no máximo MAX_FILES (apaga os mais antigos)
      val files = dir(ctx).listFiles { f -> f.name.endsWith(".json") }?.sortedBy { it.name } ?: return
      if (files.size > MAX_FILES) files.take(files.size - MAX_FILES).forEach { it.delete() }
    } catch (_: Exception) { }
  }

  fun count(ctx: Context): Int = try { dir(ctx).listFiles { f -> f.name.endsWith(".json") }?.size ?: 0 } catch (_: Exception) { 0 }

  /** Lê todos os lotes (ordem cronológica) e apaga os arquivos lidos. */
  fun drain(ctx: Context): JSArray {
    val out = JSArray()
    try {
      val files = dir(ctx).listFiles { f -> f.name.endsWith(".json") }?.sortedBy { it.name } ?: return out
      for (f in files) {
        try { out.put(JSObject(f.readText())) } catch (_: Exception) { }
        f.delete()
      }
    } catch (_: Exception) { }
    return out
  }
}
