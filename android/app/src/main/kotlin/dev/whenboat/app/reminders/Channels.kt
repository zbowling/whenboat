// Notification channels. Created once and never recreated, so the rider's own
// changes to sound, vibration or importance always stick. Only the channel of a
// retired feature is deleted.
package dev.whenboat.app.reminders

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import android.provider.Settings
import androidx.core.net.toUri
import dev.whenboat.app.R
import dev.whenboat.app.Variant
import dev.whenboat.core.engine.ReminderSound

object Channels {
    const val LEAVE_HORN = "leave_alerts"
    const val LEAVE_QUIET = "leave_alerts_quiet"

    /** The retired commute heads-up's: nothing posts to it, and it is deleted at every start. */
    const val HEADS_UP = "heads_up"

    /** The ongoing countdown (Android 16 Live Update where allowed): a leave alert's, or `Show on Lock Screen`'s. */
    const val COUNTDOWN = "leave_countdown"

    /** An On my way trip (WhenBoat): silent reposts, and one alert per trip when the boat can't be reached. */
    const val ON_MY_WAY = "on_my_way"

    /** After an On my way trip (WhenBoat): whether the rider made the boat, and the parking reminder. */
    const val AFTER_TRIP = "after_trip"

    /** Route alerts (docs/domain/route-alerts.md): one with the phone's own sound, one silent. Made for the first alert. */
    const val ROUTE_ALERTS = "route_alerts"
    const val ROUTE_ALERTS_QUIET = "route_alerts_quiet"

    fun forSound(sound: ReminderSound) = if (sound == ReminderSound.Horn) LEAVE_HORN else LEAVE_QUIET

    fun hornUri(context: Context): Uri =
        Uri
            .Builder()
            .scheme(ContentResolver.SCHEME_ANDROID_RESOURCE)
            .authority(context.packageName)
            .appendPath("raw")
            .appendPath("whenboat_horn")
            .build()

    fun ensure(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(LEAVE_HORN) == null) {
            nm.createNotificationChannel(
                NotificationChannel(LEAVE_HORN, context.getString(R.string.channel_leave), NotificationManager.IMPORTANCE_HIGH).apply {
                    description = context.getString(R.string.channel_leave_desc)
                    setSound(
                        hornUri(context),
                        AudioAttributes
                            .Builder()
                            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build(),
                    )
                    enableVibration(true)
                },
            )
        }
        if (nm.getNotificationChannel(LEAVE_QUIET) == null) {
            nm.createNotificationChannel(
                NotificationChannel(
                    LEAVE_QUIET,
                    context.getString(R.string.channel_leave_quiet),
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply {
                    description = context.getString(R.string.channel_leave_quiet_desc)
                    setSound(null, null)
                    enableVibration(true)
                },
            )
        }
        ensureCountdown(context, nm)
        // On my way is WhenBoat's: Woodstock never creates its channels, so its
        // notification settings list only its own.
        if (!Variant.current.commuteSurfaces) return
        if (nm.getNotificationChannel(ON_MY_WAY) == null) {
            // HIGH so the one "can't" alert of a trip is heard; every other post is silent and alerts once.
            nm.createNotificationChannel(
                NotificationChannel(ON_MY_WAY, context.getString(R.string.channel_on_my_way), NotificationManager.IMPORTANCE_HIGH).apply {
                    description = context.getString(R.string.channel_on_my_way_desc)
                    enableVibration(true)
                    setShowBadge(false)
                },
            )
        }
        ensureAfterTrip(context, nm)
    }

    /** The retired heads-up's channel as earlier builds made it, for `ChannelsTest`. */
    fun ensureHeadsUp(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(HEADS_UP) != null) return
        nm.createNotificationChannel(
            NotificationChannel(HEADS_UP, context.getString(R.string.channel_heads_up), NotificationManager.IMPORTANCE_LOW).apply {
                description = context.getString(R.string.channel_heads_up_desc)
                setSound(null, null)
                enableVibration(false)
            },
        )
    }

    /** The channel nothing posts to any more leaves the phone's settings; the others keep the rider's changes. */
    fun removeRetired(context: Context) {
        context.getSystemService(NotificationManager::class.java).deleteNotificationChannel(HEADS_UP)
    }

    private fun ensureAfterTrip(
        context: Context,
        nm: NotificationManager,
    ) {
        if (nm.getNotificationChannel(AFTER_TRIP) != null) return
        nm.createNotificationChannel(
            NotificationChannel(
                AFTER_TRIP,
                context.getString(R.string.channel_after_trip),
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply {
                description = context.getString(R.string.channel_after_trip_desc)
            },
        )
    }

    /** Only a rider who turned route alerts on sees these channels in the phone's settings. */
    fun ensureRouteAlerts(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(ROUTE_ALERTS) == null) {
            nm.createNotificationChannel(
                NotificationChannel(
                    ROUTE_ALERTS,
                    context.getString(R.string.channel_route_alerts),
                    NotificationManager.IMPORTANCE_DEFAULT,
                ).apply { description = context.getString(R.string.channel_route_alerts_desc) },
            )
        }
        if (nm.getNotificationChannel(ROUTE_ALERTS_QUIET) == null) {
            nm.createNotificationChannel(
                NotificationChannel(
                    ROUTE_ALERTS_QUIET,
                    context.getString(R.string.channel_route_alerts_quiet),
                    NotificationManager.IMPORTANCE_LOW,
                ).apply { description = context.getString(R.string.channel_route_alerts_quiet_desc) },
            )
        }
    }

    /**
     * The app's language changed (or the app started): give the channels that
     * exist their names and descriptions in it. Only the words change; the
     * rider's sound, vibration and importance stay (Android keeps them when
     * an existing channel is created again).
     */
    fun relabel(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java)
        listOf(
            LEAVE_HORN to (R.string.channel_leave to R.string.channel_leave_desc),
            LEAVE_QUIET to (R.string.channel_leave_quiet to R.string.channel_leave_quiet_desc),
            COUNTDOWN to (R.string.channel_countdown to R.string.channel_countdown_desc),
            ON_MY_WAY to (R.string.channel_on_my_way to R.string.channel_on_my_way_desc),
            AFTER_TRIP to (R.string.channel_after_trip to R.string.channel_after_trip_desc),
            ROUTE_ALERTS to (R.string.channel_route_alerts to R.string.channel_route_alerts_desc),
            ROUTE_ALERTS_QUIET to (R.string.channel_route_alerts_quiet to R.string.channel_route_alerts_quiet_desc),
        ).forEach { (id, words) ->
            val channel = nm.getNotificationChannel(id) ?: return@forEach
            val name = context.getString(words.first)
            val description = context.getString(words.second)
            if (channel.name == name && channel.description == description) return@forEach
            channel.name = name
            channel.description = description
            nm.createNotificationChannel(channel)
        }
    }

    /**
     * Silent and not a heads-up; DEFAULT (not LOW or MIN) so the countdown keeps
     * its status-bar icon and stays eligible for promotion to a Live Update.
     * Both products: Woodstock's `Show on Lock Screen` (decision 13a) uses it too.
     */
    private fun ensureCountdown(
        context: Context,
        nm: NotificationManager,
    ) {
        if (nm.getNotificationChannel(COUNTDOWN) != null) return
        nm.createNotificationChannel(
            NotificationChannel(COUNTDOWN, context.getString(R.string.channel_countdown), NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = context.getString(R.string.channel_countdown_desc)
                setSound(null, null)
                enableVibration(false)
                setShowBadge(false)
            },
        )
    }

    fun channelSettingsIntent(
        context: Context,
        channel: String,
    ): Intent =
        Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            .putExtra(Settings.EXTRA_CHANNEL_ID, channel)

    fun appNotificationSettingsIntent(context: Context): Intent =
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)

    /** The app's own page in the system's settings: its permissions and battery use. */
    fun appDetailsIntent(context: Context): Intent =
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:${context.packageName}".toUri())
}
