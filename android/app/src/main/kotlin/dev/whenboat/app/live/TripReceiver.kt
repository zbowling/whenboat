// The trip's own broadcasts, all from its PendingIntents (not exported):
// `Stop` and the rider swiping the notification away end it; its alarm makes
// it look again (band expiry, staleAt, nextChangeAt and P). The check after the
// trip (TripChecks) is shown and answered here too. None of them ever starts a
// trip or location. Rules: docs/domain/live-activity.md.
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

            // Everything it shows is in the intent. It may have been set before the question was switched off.
            TripChecks.ACTION_SHOW -> {
                if (context.graph.features.tripCheck) context.graph.tripChecks.show(intent)
            }

            TripChecks.ACTION_MADE -> {
                context.graph.tripChecks.dismiss()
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
