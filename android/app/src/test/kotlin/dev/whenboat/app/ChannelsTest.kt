package dev.whenboat.app

import android.app.NotificationChannel
import android.app.NotificationManager
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.reminders.Channels
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** What the phone's notification settings list for WhenBoat once the app has started. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class ChannelsTest {
    private val app: WhenBoatApplication = ApplicationProvider.getApplicationContext()
    private val nm = app.getSystemService(NotificationManager::class.java)

    @Test
    fun aNewInstallHasNoHeadsUpAndNoRouteAlerts() =
        assertEquals(
            setOf(Channels.LEAVE_HORN, Channels.LEAVE_QUIET, Channels.COUNTDOWN, Channels.ON_MY_WAY, Channels.AFTER_TRIP),
            nm.notificationChannels.map { it.id }.toSet(),
        )

    @Test
    fun startingRemovesTheHeadsUpAnOlderInstallHadAndKeepsTheRidersChanges() {
        // As earlier builds made it.
        nm.createNotificationChannel(NotificationChannel("heads_up", "Heads-up", NotificationManager.IMPORTANCE_LOW))
        assertNotNull(nm.getNotificationChannel("heads_up"))
        nm.getNotificationChannel(Channels.LEAVE_HORN).importance = NotificationManager.IMPORTANCE_LOW
        app.onCreate()
        assertNull(nm.getNotificationChannel("heads_up"))
        assertEquals(NotificationManager.IMPORTANCE_LOW, nm.getNotificationChannel(Channels.LEAVE_HORN).importance)
    }
}
