package dev.whenboat.app.push

import android.content.Context
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dev.whenboat.app.graph
import java.util.concurrent.TimeUnit

/**
 * Brings Google's topic subscriptions in line with the rider's picks, once there is a network.
 *
 * Rules: docs/domain/route-alerts.md.
 */
class RouteAlertWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {
    /** Turning alerts off must reach Google in the end, so a failure is always tried again (WorkManager waits up to 5 hours). */
    override suspend fun doWork(): Result = if (applicationContext.graph.routeAlerts.sync()) Result.success() else Result.retry()

    companion object {
        private const val NAME = "route-alerts"
        private const val BACKOFF_SECONDS = 30L

        fun soon(context: Context) {
            val request =
                OneTimeWorkRequestBuilder<RouteAlertWorker>()
                    .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                    .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, BACKOFF_SECONDS, TimeUnit.SECONDS)
                    .build()
            try {
                WorkManager.getInstance(context).enqueueUniqueWork(NAME, ExistingWorkPolicy.REPLACE, request)
            } catch (e: IllegalStateException) {
                Log.w("WhenBoat", "route alerts: background work unavailable", e)
            }
        }
    }
}
