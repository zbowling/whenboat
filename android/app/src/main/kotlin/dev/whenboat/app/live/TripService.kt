// The trip's location foreground service (docs/domain/live-activity.md,
// "Starting a trip", "The gate"; owner decision 2026-12-06, WhenBoat only).
// Type `location`, started only by LiveTrips from the visible app after the
// rider tapped On my way, never from a receiver, a worker, the tile, a widget
// or a link (LiveTripSourceTest). It holds the trip's notification while
// location runs, then lets it go (STOP_FOREGROUND_DETACH) when location stops
// but the trip goes on. START_NOT_STICKY: nothing restores a trip after the
// process ends. While it runs, the screen coming on and a channel or app
// block change make the trip look again (the gate checks them on every fix).
package dev.whenboat.app.live

import android.annotation.SuppressLint
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import dev.whenboat.app.graph
import dev.whenboat.app.locale.AppLocales
import kotlinx.coroutines.launch

class TripService : Service() {
    // Below Android 13, the rider's language pick (locale/AppLanguage.kt).
    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(AppLocales.wrap(newBase))
    }

    private val looks =
        object : BroadcastReceiver() {
            override fun onReceive(
                context: Context,
                intent: Intent,
            ) {
                context.graph.scope.launch { context.graph.onTheWay.tick() }
            }
        }

    private var registered = false

    override fun onBind(intent: Intent?): IBinder? = null

    // Woodstock's manifest removes this service (no trips there, decision 13b), so its lint sees no type.
    @SuppressLint("ForegroundServiceType")
    @Suppress("ReturnCount") // No trip wants it, Android refused it, or it runs.
    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int,
    ): Int {
        val trips = graph.onTheWay
        val n = trips.foregroundNotification()
        if (n == null) {
            graph.scope.launch { trips.foregroundRefused() }
            stopSelf()
            return START_NOT_STICKY
        }
        try {
            ServiceCompat.startForeground(this, LiveTrips.NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        } catch (_: RuntimeException) {
            // Refused (no grant, started from the background): the trip carries on without location.
            graph.scope.launch { trips.foregroundRefused() }
            stopSelf()
            return START_NOT_STICKY
        }
        current = this
        if (!registered) {
            val filter =
                IntentFilter().apply {
                    addAction(Intent.ACTION_SCREEN_ON)
                    addAction(NotificationManager.ACTION_NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED)
                    addAction(NotificationManager.ACTION_APP_BLOCK_STATE_CHANGED)
                }
            ContextCompat.registerReceiver(this, looks, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
            registered = true
        }
        trips.foregroundStarted()
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        if (registered) unregisterReceiver(looks)
        registered = false
        if (current === this) current = null
        super.onDestroy()
    }

    /** Location stopped: keep the notification for the trip that goes on ([keep]), or take it away. */
    private fun end(keep: Boolean) {
        ServiceCompat.stopForeground(this, if (keep) ServiceCompat.STOP_FOREGROUND_DETACH else ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    companion object {
        @Volatile private var current: TripService? = null

        /** Ends the service if it runs (same process: the controller calls it directly). */
        fun finish(keepNotification: Boolean) {
            current?.let { s ->
                current = null
                s.end(keepNotification)
            }
        }
    }
}
