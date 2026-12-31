package dev.mariomax.tareas

import android.content.Context
import androidx.glance.appwidget.updateAll
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

class SyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val config = Prefs.loadConfig(applicationContext)
        if (!config.isComplete) {
            Prefs.saveError(applicationContext, "Abre la app para configurar los widgets.")
            MyDayWidget().updateAll(applicationContext)
            return Result.success()
        }
        val response = TareasApi.fetchMyDay(config)
        response
            .onSuccess { tasks -> Prefs.saveMyDay(applicationContext, tasks) }
            .onFailure { Prefs.saveError(applicationContext, "No se pudo actualizar Mi día.") }
        MyDayWidget().updateAll(applicationContext)
        return if (response.isSuccess) Result.success() else Result.retry()
    }

    companion object {
        private const val WORK_NAME = "myday_periodic_sync"

        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<SyncWorker>(30, TimeUnit.MINUTES).build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                request,
            )
        }
    }
}
