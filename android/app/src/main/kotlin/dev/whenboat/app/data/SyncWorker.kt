package dev.whenboat.app.data

import android.content.Context
import android.util.Log
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dev.whenboat.app.graph
import java.util.concurrent.TimeUnit

/** Background timetable refresh, about four times a day, only with a network. Rules: docs/flows/timetable-data.md. */
class SyncWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val g = applicationContext.graph
        return when (g.liveSync()) {
            is SyncOutcome.Failed -> if (runAttemptCount < MAX_ATTEMPTS) Result.retry() else Result.failure()
            else -> Result.success()
        }
    }

    companion object {
        private const val PERIODIC = "timetable-sync"
        private const val NOW = "timetable-sync-now"

        /** About four refreshes a day. */
        private const val PERIOD_HOURS = 6L
        private const val FLEX_HOURS = 1L
        private const val MAX_ATTEMPTS = 3
        private val network = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

        fun schedulePeriodic(context: Context) {
            val request =
                PeriodicWorkRequestBuilder<SyncWorker>(PERIOD_HOURS, TimeUnit.HOURS, FLEX_HOURS, TimeUnit.HOURS)
                    .setConstraints(network)
                    .build()
            withWorkManager(context) { it.enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, request) }
        }

        fun syncSoon(context: Context) {
            val request = OneTimeWorkRequestBuilder<SyncWorker>().setConstraints(network).build()
            withWorkManager(context) { it.enqueueUniqueWork(NOW, ExistingWorkPolicy.KEEP, request) }
        }

        /**
         * The background refresh is optional: the app answers from its cache.
         * WorkManager reports a database it can't open through the handlers in
         * WhenBoatApplication and a failed enqueue through its Operation; this
         * covers it refusing to start at all.
         */
        private fun withWorkManager(
            context: Context,
            block: (WorkManager) -> Unit,
        ) {
            try {
                block(WorkManager.getInstance(context))
            } catch (e: IllegalStateException) {
                Log.w("WhenBoat", "background refresh unavailable", e)
            }
        }

        fun cancelAll(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(PERIODIC)
            WorkManager.getInstance(context).cancelUniqueWork(NOW)
        }
    }
}
