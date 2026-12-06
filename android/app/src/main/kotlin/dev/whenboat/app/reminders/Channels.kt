// Notification channels. Created once, never deleted or recreated, so the
// rider's own changes to sound, vibration or importance always stick.
package dev.whenboat.app.reminders

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import android.provider.Settings
import dev.whenboat.app.R
import dev.whenboat.app.Variant
import dev.whenboat.core.engine.ReminderSound

object Channels {
    const val LEAVE_HORN = "leave_alerts"
    const val LEAVE_QUIET = "leave_alerts_quiet"
    const val HEADS_UP = "heads_up"

    /** The ongoing countdown while a leave alert is set (Android 16 Live Update where allowed). */
    const val COUNTDOWN = "leave_countdown"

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
        // The countdown and the commute heads-up are WhenBoat surfaces: Woodstock never
        // creates their channels, so its notification settings list only its alerts.
        if (!Variant.current.commuteSurfaces) return
        if (nm.getNotificationChannel(COUNTDOWN) == null) {
            // Silent and not a heads-up; DEFAULT (not LOW or MIN) so the countdown keeps
            // its status-bar icon and stays eligible for promotion to a Live Update.
            nm.createNotificationChannel(
                NotificationChannel(
                    COUNTDOWN,
                    context.getString(R.string.channel_countdown),
                    NotificationManager.IMPORTANCE_DEFAULT,
                ).apply {
                    description = context.getString(R.string.channel_countdown_desc)
                    setSound(null, null)
                    enableVibration(false)
                    setShowBadge(false)
                },
            )
        }
        if (nm.getNotificationChannel(HEADS_UP) == null) {
            nm.createNotificationChannel(
                NotificationChannel(HEADS_UP, context.getString(R.string.channel_heads_up), NotificationManager.IMPORTANCE_LOW).apply {
                    description = context.getString(R.string.channel_heads_up_desc)
                    setSound(null, null)
                    enableVibration(false)
                },
            )
        }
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
}
