// The notification after an On my way trip (docs/flows/trip-check.md): it asks
// whether the rider made the boat and, for one who drove on a day parking
// costs, reminds them to pay. Its words are :core tripCheck's, carried by the
// alarm itself, so it needs neither the trip nor the process that ran it. The
// answers are never stored.
package dev.whenboat.app.live

import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import dev.whenboat.app.AppGraph
import dev.whenboat.app.MainActivity
import dev.whenboat.app.Profile
import dev.whenboat.app.ProfileKind
import dev.whenboat.app.R
import dev.whenboat.app.Variant
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.DeepLink
import dev.whenboat.app.ui.drivesTo
import dev.whenboat.core.engine.TripCheck
import dev.whenboat.core.engine.TripParking
import dev.whenboat.core.engine.reachesLotAt
import kotlinx.coroutines.flow.first
import java.io.IOException
import java.time.Duration
import java.time.Instant

/** The words and the pair, as the alarm carries them. */
private const val EXTRA_TITLE = "title"
private const val EXTRA_BODY = "body"
private const val EXTRA_MADE = "made"
private const val EXTRA_MISSED = "missed"
private const val EXTRA_FROM = "from"
private const val EXTRA_TO = "to"

/**
 * What the check needs to know about parking at [from], or null: the rider
 * doesn't drive there, or no parking document can be read for a service that
 * lists one. The lot is reached as the parking line says
 * (docs/flows/parking.md): the timetable's departure less the margin and the
 * walk from the lot.
 */
internal suspend fun AppGraph.tripParking(
    p: Profile,
    s: AppSettings,
    from: String,
    scheduled: Instant,
    marginMinutes: Int,
): TripParking? {
    val listed =
        p.timetable.snapshot.value.manifest
            ?.links
            ?.parking != null
    val offered = offersParking && p.kind == ProfileKind.Live && listed
    if (!offered || !s.drivesTo(from)) return null
    return try {
        val saved = parking.saved.first()
        val at = reachesLotAt(scheduled, marginMinutes, loadDriverDefaults(p).parking(from), now = null)
        saved.doc?.let { TripParking(it, from, at, Instant.ofEpochMilli(saved.fetchedAt)) }
    } catch (e: IOException) {
        // A failing disk: the trip goes on, and its question comes without the reminder.
        Log.w("WhenBoat", "parking not read", e)
        null
    }
}

class TripChecks(
    private val app: Context,
    private val elapsedMillis: () -> Long,
) {
    /**
     * Replaces the pending check with [check] for the trip [from] → [to]; null
     * takes it back. A few minutes late in Doze is fine, so the alarm isn't exact.
     * Flow: docs/flows/trip-check.md#keep-it-with-the-trip
     */
    fun plan(
        check: TripCheck?,
        now: Instant,
        from: String,
        to: String,
    ) {
        if (check == null) return cancel()
        val pi = PendingIntent.getBroadcast(app, NOTIFICATION_ID, intent(check, from, to), FLAGS)
        val wait = Duration.between(now, check.at).toMillis().coerceAtLeast(0)
        val am = app.getSystemService(AlarmManager::class.java)
        am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, elapsedMillis() + wait, pi)
    }

    /** The alarm's broadcast: everything [show] needs. */
    internal fun intent(
        check: TripCheck,
        from: String,
        to: String,
    ): Intent =
        broadcast(ACTION_SHOW)
            .putExtra(EXTRA_TITLE, check.title)
            .putExtra(EXTRA_BODY, check.body)
            .putExtra(EXTRA_MADE, check.made)
            .putExtra(EXTRA_MISSED, check.missed)
            .putExtra(EXTRA_FROM, from)
            .putExtra(EXTRA_TO, to)

    /** The trip ended before its boat left (Stop, a swipe), or Reset: nothing is asked. */
    fun cancel() = app.getSystemService(AlarmManager::class.java).cancel(pending(ACTION_SHOW))

    /** The alarm's own broadcast (built by [intent]) came: the notification it carries. */
    fun show(intent: Intent) {
        val title = intent.getStringExtra(EXTRA_TITLE)
        val from = intent.getStringExtra(EXTRA_FROM)
        val to = intent.getStringExtra(EXTRA_TO)
        if (title == null || from == null || to == null) return
        val body = intent.getStringExtra(EXTRA_BODY)
        Channels.ensure(app)
        val open = open(from, to)
        val made = NotificationCompat.Action.Builder(0, intent.getStringExtra(EXTRA_MADE), pending(ACTION_MADE)).build()
        val missed = NotificationCompat.Action.Builder(0, intent.getStringExtra(EXTRA_MISSED), open).build()
        val n =
            NotificationCompat
                .Builder(app, Channels.AFTER_TRIP)
                .setSmallIcon(R.drawable.ic_stat_whenboat)
                .setColor(ContextCompat.getColor(app, R.color.notification_accent))
                .setContentTitle(title)
                .setContentText(body)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setContentIntent(open)
                .setAutoCancel(true)
                .addAction(made)
                .addAction(missed)
                .build()
        try {
            NotificationManagerCompat.from(app).notify(NOTIFICATION_ID, n)
        } catch (_: SecurityException) {
            // Notifications withdrawn since On my way.
        }
    }

    /**
     * An answer, or a new trip: the notification goes. `Made it` does only this.
     * Flow: docs/flows/trip-check.md#take-the-answer
     */
    fun dismiss() = app.getSystemService(NotificationManager::class.java).cancel(NOTIFICATION_ID)

    /** `Missed it`, or a tap: the answer for the trip's own two terminals, which names the next boat. */
    private fun open(
        from: String,
        to: String,
    ): PendingIntent =
        PendingIntent.getActivity(
            app,
            NOTIFICATION_ID,
            Intent(
                Intent.ACTION_VIEW,
                DeepLink.boardLink(from, to).toUri(),
                app,
                MainActivity::class.java,
            ).putExtra(EXTRA_ANSWERS_CHECK, true),
            FLAGS,
        )

    private fun broadcast(action: String): Intent =
        Intent(app, TripReceiver::class.java).setAction(action).setData("whenboat-trip://check".toUri())

    private fun pending(action: String): PendingIntent = PendingIntent.getBroadcast(app, NOTIFICATION_ID, broadcast(action), FLAGS)

    companion object {
        private const val FLAGS = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        const val NOTIFICATION_ID = 0x0B0A8
        const val ACTION_SHOW = "dev.whenboat.app.action.TRIP_CHECK"
        const val ACTION_MADE = "dev.whenboat.app.action.TRIP_CHECK_MADE"

        /** On the intent that opens the app from the check: an action's tap doesn't clear its notification by itself. */
        const val EXTRA_ANSWERS_CHECK = "whenboat.answersCheck"
    }
}
