// The trip's own broadcasts, all from its PendingIntents (not exported):
// `Stop` and the rider swiping the notification away end it; its alarm makes
// it look again (band expiry, staleAt, nextChangeAt and P). None of them ever
// starts a trip or location.
package dev.whenboat.app.live

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import dev.whenboat.app.graph
import dev.whenboat.app.reminders.async

class TripReceiver : BroadcastReceiver() {
    override fun onReceive(
        context: Context,
        intent: Intent,
    ) {
        val trips = context.graph.onTheWay
        when (intent.action) {
            LiveTrips.ACTION_STOP -> {
                async(context) { trips.stop() }
            }

            LiveTrips.ACTION_LOOK -> {
                async(context) {
                    // After a process death only a trip without location comes back, through the countdown's look.
                    if (trips.active) trips.tick() else context.graph.refreshLiveUpdate(context.graph.current)
                }
            }
        }
    }
}
