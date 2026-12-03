package com.coachedn.health

import androidx.health.connect.client.records.ExerciseSessionRecord as ESR

/**
 * Mapeia exerciseType (Int) do Health Connect para palavra-chave que o
 * normalizeSportType() do TS reconhece. Usa apenas constantes de longa data
 * (garantidas na lib); o restante cai em "other". Mantém o Int original em
 * sourceSportType ("EXERCISE_TYPE_<n>").
 *
 * Fase 1 (docs/multisport-intelligence/07): a MODALIDADE CANÔNICA não é decidida
 * aqui. O TS resolve `modality_id` a partir de `exerciseType` (Int, agora
 * transportado em NativeWorkout.exerciseType) + `title` via
 * src/lib/sports/catalog.ts (61 tipos do HC, 159 modos do Xiaomi Watch S4).
 * Esta palavra-chave é apenas compatibilidade com o caminho legado.
 */
object SportMap {
  fun keyword(exerciseType: Int): String = when (exerciseType) {
    ESR.EXERCISE_TYPE_RUNNING -> "running"
    ESR.EXERCISE_TYPE_RUNNING_TREADMILL -> "running"
    ESR.EXERCISE_TYPE_WALKING -> "walking"
    ESR.EXERCISE_TYPE_HIKING -> "hiking"
    ESR.EXERCISE_TYPE_BIKING -> "cycling"
    ESR.EXERCISE_TYPE_BIKING_STATIONARY -> "cycling"
    ESR.EXERCISE_TYPE_SWIMMING_POOL -> "swimming"
    ESR.EXERCISE_TYPE_SWIMMING_OPEN_WATER -> "swimming"
    ESR.EXERCISE_TYPE_ROWING_MACHINE -> "rowing"
    ESR.EXERCISE_TYPE_ELLIPTICAL -> "elliptical"
    ESR.EXERCISE_TYPE_STRENGTH_TRAINING -> "strength"
    ESR.EXERCISE_TYPE_WEIGHTLIFTING -> "strength"
    ESR.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING -> "hiit"
    ESR.EXERCISE_TYPE_YOGA -> "yoga"
    ESR.EXERCISE_TYPE_STRETCHING -> "mobility"
    ESR.EXERCISE_TYPE_BASKETBALL -> "basketball"
    ESR.EXERCISE_TYPE_VOLLEYBALL -> "volleyball"
    ESR.EXERCISE_TYPE_TENNIS -> "tennis"
    ESR.EXERCISE_TYPE_SOCCER -> "soccer"
    else -> "other"
  }

  fun rawName(exerciseType: Int): String = "EXERCISE_TYPE_$exerciseType"
}
