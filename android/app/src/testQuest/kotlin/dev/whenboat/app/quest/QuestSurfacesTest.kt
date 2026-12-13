package dev.whenboat.app.quest

import android.app.Application
import android.app.NotificationManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.service.quicksettings.TileService
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.MainActivity
import dev.whenboat.app.Variant
import dev.whenboat.app.reminders.Channels
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * WhenBoat for Meta Horizon OS as Android sees it (Robolectric, the quest
 * flavor's merged manifest): the WhenBoat product, the Horizon OS device
 * list, none of the phone-only surfaces, and leave alerts kept
 * (docs/design/horizon-os.md).
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class QuestSurfacesTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private val pm: PackageManager get() = app.packageManager

    @Test
    fun itIsWhenBoatOnHorizonOs() {
        assertTrue(BuildConfig.HORIZON_OS)
        assertEquals(Variant.WhenBoat, Variant.current)
        assertEquals("com.whenboat.app", app.packageName)
        val meta = pm.getApplicationInfo(app.packageName, PackageManager.GET_META_DATA).metaData
        assertEquals("quest2|questpro|quest3|quest3s|vrglasses", meta?.getString("com.oculus.supportedDevices"))
    }

    @Test
    fun onMyWayIsOff() {
        assertFalse(Variant.onMyWay)
        val requested = requested()
        assertTrue("android.permission.FOREGROUND_SERVICE" !in requested, "a foreground service")
        assertTrue("android.permission.FOREGROUND_SERVICE_LOCATION" !in requested, "a location foreground service")
        assertTrue("android.permission.POST_PROMOTED_NOTIFICATIONS" !in requested, "the Live Update permission")
        val services = pm.getPackageInfo(app.packageName, PackageManager.GET_SERVICES).services.orEmpty()
        assertTrue(services.none { it.name.endsWith("TripService") }, "the trip's location service")
        val receivers = pm.getPackageInfo(app.packageName, PackageManager.GET_RECEIVERS).receivers.orEmpty()
        assertTrue(receivers.none { it.name.endsWith("TripReceiver") }, "the trip's receiver")
        val activities = pm.getPackageInfo(app.packageName, PackageManager.GET_ACTIVITIES).activities.orEmpty()
        assertTrue(activities.none { it.name.endsWith("OnMyWay") }, "On my way")
    }

    @Test
    fun itHasNoTileAndNoWidget() {
        val tiles = pm.queryIntentServices(Intent(TileService.ACTION_QS_TILE).setPackage(app.packageName), 0)
        assertTrue(tiles.isEmpty(), "a Quick Settings tile")
        val widgets =
            pm.queryBroadcastReceivers(Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE).setPackage(app.packageName), 0)
        assertTrue(widgets.isEmpty(), "a home-screen widget")
    }

    @Test
    fun itKeepsTheLauncherAndTheLeaveAlerts() {
        val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setPackage(app.packageName)
        assertEquals(listOf(MainActivity::class.java.name), pm.queryIntentActivities(launcher, 0).map { it.activityInfo.name })
        assertNotNull(pm.getActivityInfo(ComponentName(app, MainActivity::class.java), 0))
        val requested = requested()
        assertTrue("android.permission.POST_NOTIFICATIONS" in requested)
        assertTrue("android.permission.SCHEDULE_EXACT_ALARM" in requested)
        Channels.ensure(app)
        val nm = app.getSystemService(NotificationManager::class.java)
        assertNotNull(nm.getNotificationChannel(Channels.LEAVE_HORN))
        assertNotNull(nm.getNotificationChannel(Channels.LEAVE_QUIET))
        assertNotNull(nm.getNotificationChannel(Channels.COUNTDOWN))
    }

    private fun requested(): List<String> =
        pm
            .getPackageInfo(app.packageName, PackageManager.GET_PERMISSIONS)
            .requestedPermissions
            .orEmpty()
            .toList()
}
