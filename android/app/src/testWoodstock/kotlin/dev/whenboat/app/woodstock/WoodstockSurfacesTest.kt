package dev.whenboat.app.woodstock

import android.app.Application
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.net.Uri
import android.os.LocaleList
import android.os.Looper
import android.service.quicksettings.TileService
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.MainActivity
import dev.whenboat.app.R
import dev.whenboat.app.graph
import dev.whenboat.app.live.LiveFeatures
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.DeepLink
import dev.whenboat.app.ui.Screen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.serves
import dev.whenboat.app.variant.variantWidgetUiState
import dev.whenboat.core.engine.ClockFormat
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.ZoneId
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Woodstock as Android sees it (Robolectric, the woodstock flavor's merged
 * manifest and resources): its own app id and name, none of WhenBoat's links,
 * shortcuts, tile or countdown, and a direction remembered on the device.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class WoodstockSurfacesTest {
    private val app: Application = ApplicationProvider.getApplicationContext()
    private val pm: PackageManager get() = app.packageManager

    @Test
    fun itIsWoodstockByWhenBoat() {
        assertEquals("com.whenboat.woodstock", BuildConfig.APPLICATION_ID)
        assertEquals("com.whenboat.woodstock", app.packageName)
        assertEquals("Woodstock", app.getString(R.string.app_name))
        assertEquals("Woodstock by WhenBoat", app.getString(R.string.woodstock_full_name))
        assertEquals("Not affiliated with San Francisco Bay Ferry.", app.getString(R.string.not_affiliated))
    }

    /**
     * The product name is the same in every language the app speaks, never
     * `Woodstock por WhenBoat`.
     * LocalizationTest checks the resource files; this is what Android
     * resolves for each.
     */
    @Test
    fun theNameIsWoodstockByWhenBoatInEveryLanguage() {
        for (tag in listOf("en-US", "es-MX", "zh-TW", "zh-Hant", "zh-CN", "zh-Hans", "fil-PH", "tl", "vi-VN")) {
            val config = Configuration(app.resources.configuration).apply { setLocales(LocaleList.forLanguageTags(tag)) }
            val local = app.createConfigurationContext(config)
            assertEquals("Woodstock", local.getString(R.string.app_name), tag)
            assertEquals("by WhenBoat", local.getString(R.string.woodstock_by), tag)
            assertEquals("Woodstock by WhenBoat", local.getString(R.string.woodstock_full_name), tag)
        }
    }

    @Test
    fun itClaimsNoWhenBoatLinksNoSchemeAndNoHost() {
        val links =
            listOf(
                "whenboat://board?from=alameda-bohol-circle&to=jack-london-water-shuttle",
                "whenboat://sailing/x",
                "https://whenboat.com/board?from=a&to=b",
                "https://whenboat.app/sailing/x",
                "https://whenboat.app/boat/karl",
                "woodstock://board",
            )
        for (link in links) {
            val view = Intent(Intent.ACTION_VIEW, Uri.parse(link)).addCategory(Intent.CATEGORY_BROWSABLE)
            assertTrue(pm.queryIntentActivities(view, 0).isEmpty(), "$link opens Woodstock")
        }
        // Its own notifications and widget open it with explicit intents in its own scheme.
        assertEquals(
            "woodstock://sailing/sfbay%3A2026-12-08%3AWA1726%3Aa%3Ab",
            DeepLink.sailingLink("sfbay:2026-12-08:WA1726:a:b").toString(),
        )
        assertEquals(DeepLink.Sailing("sfbay:2026-12-08:WA1726:a:b"), DeepLink.parse(DeepLink.sailingLink("sfbay:2026-12-08:WA1726:a:b")))
        assertNull(DeepLink.parse(Uri.parse("whenboat://sailing/x")), "Woodstock follows no WhenBoat link")
        val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setPackage(app.packageName)
        assertEquals(listOf(MainActivity::class.java.name), pm.queryIntentActivities(launcher, 0).map { it.activityInfo.name })
    }

    @Test
    fun itHasNoShortcutsNoTileAndNoTripService() {
        val activity = pm.getActivityInfo(ComponentName(app, MainActivity::class.java), PackageManager.GET_META_DATA)
        assertNull(activity.metaData?.getInt("android.app.shortcuts")?.takeIf { it != 0 }, "app shortcuts")
        val tiles = pm.queryIntentServices(Intent(TileService.ACTION_QS_TILE).setPackage(app.packageName), 0)
        assertTrue(tiles.isEmpty(), "a Quick Settings tile")
        val requested =
            pm
                .getPackageInfo(app.packageName, PackageManager.GET_PERMISSIONS)
                .requestedPermissions
                .orEmpty()
                .toList()
        // The next shuttle's Live Update is off, and On my way with location isn't in Woodstock.
        assertTrue(!LiveFeatures.WOODSTOCK_COUNTDOWN)
        assertTrue("android.permission.POST_PROMOTED_NOTIFICATIONS" !in requested, "the Live Update permission")
        assertTrue("android.permission.FOREGROUND_SERVICE_LOCATION" !in requested, "a location foreground service")
        assertTrue("android.permission.FOREGROUND_SERVICE" !in requested, "a foreground service")
        val services = pm.getPackageInfo(app.packageName, PackageManager.GET_SERVICES).services.orEmpty()
        assertTrue(services.none { it.name.endsWith("TripService") }, "the trip's location service")
        val aliases = pm.getPackageInfo(app.packageName, PackageManager.GET_ACTIVITIES).activities.orEmpty()
        assertTrue(aliases.none { it.name.endsWith("OnMyWay") }, "On my way")
        assertTrue("android.permission.POST_NOTIFICATIONS" in requested)
        assertTrue("android.permission.SCHEDULE_EXACT_ALARM" in requested)
    }

    @Test
    fun itHasTheLeaveAlertChannelsAndTheCountdownButNoHeadsUpOrTrip() {
        Channels.ensure(app)
        val nm = app.getSystemService(NotificationManager::class.java)
        val horn = assertNotNull(nm.getNotificationChannel(Channels.LEAVE_HORN))
        assertEquals(Channels.hornUri(app), horn.sound)
        assertNotNull(nm.getNotificationChannel(Channels.LEAVE_QUIET))
        // The next shuttle on the Lock Screen; no heads-up, no On my way.
        assertNotNull(nm.getNotificationChannel(Channels.COUNTDOWN))
        assertNull(nm.getNotificationChannel(Channels.HEADS_UP))
        assertNull(nm.getNotificationChannel(Channels.ON_MY_WAY))
        assertNull(nm.getNotificationChannel(Channels.AFTER_TRIP))
    }

    /** Runs the main thread until [done], as Android would between frames. */
    private fun runMainUntil(done: () -> Boolean) {
        val until = System.currentTimeMillis() + 10_000
        while (!done() && System.currentTimeMillis() < until) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(5)
        }
        assertTrue(done(), "timed out")
    }

    // ---- Links: MainActivity is exported (it's the launcher activity), so any app can send it an explicit VIEW
    // intent with any data. Over the real graph and the bundled timetable (which has every route).

    private val elsewhere = BrowseRoute("sf-ferry-building", "oakland")

    private fun p() = app.graph.live

    private fun started(): AppViewModel {
        runBlocking { app.graph.start() }
        val vm = AppViewModel(app, SavedStateHandle())
        runMainUntil { vm.main.value?.route != null }
        assertTrue(
            p()
                .timetable.snapshot.value
                .serves(elsewhere),
            "the bundle serves another route to try",
        )
        return vm
    }

    /** Follows [link], then lets the screen's flows run: a refused link changes nothing, so there's nothing to wait for. */
    private fun AppViewModel.follow(link: Uri) {
        val job = handleLink(link)
        runMainUntil { job == null || job.isCompleted }
        val settled = System.currentTimeMillis() + 500
        runMainUntil { System.currentTimeMillis() >= settled }
    }

    private fun AppViewModel.shown() = main.value?.route?.let { BrowseRoute(it.from.id, it.to.id) }

    /** The first date the bundle has boats from [from] to [to], and its first sailing's id. */
    private fun firstSailing(route: BrowseRoute): Pair<String, String> {
        val snap = p().timetable.snapshot.value
        return snap.days.keys.sorted().firstNotNullOf { d ->
            snap
                .dayBoard(route.from, route.to, d, p().now())
                ?.sailings
                ?.firstOrNull()
                ?.let { d to it.id }
        }
    }

    @Test
    fun httpsShortcutAndTileLinksAreNotWoodstockLinks() {
        val shuttleSailing = "sfbay:2026-12-08:WA1726:${Docks.ALAMEDA}:${Docks.JACK_LONDON}"
        for (link in listOf(
            "https://whenboat.com/board?from=${Docks.JACK_LONDON}&to=${Docks.ALAMEDA}",
            "https://whenboat.com/sailing/$shuttleSailing",
            "woodstock://commute/evening",
            "woodstock://remind",
            "woodstock://remind?sailing=$shuttleSailing",
        )) {
            assertNull(DeepLink.parse(Uri.parse(link)), link)
        }
    }

    /** `woodstock://board?from=sf-ferry-building&to=oakland` never shows SF → Oakland under `Towards Oakland`. */
    @Test
    fun aBoardLinkForAnotherPairChangesNothing() {
        val vm = started()
        val before = runBlocking { p().settings.current() }
        for (link in listOf(DeepLink.boardLink(elsewhere.from, elsewhere.to), DeepLink.boardLink(Docks.ALAMEDA, "oakland"))) {
            vm.follow(Uri.parse(link))
            assertEquals(ShuttleDirection.TowardsOakland.route, vm.shown(), link)
        }
        assertEquals(before, runBlocking { p().settings.current() }, "nothing stored")
        // The shuttle's own board link still works.
        vm.follow(Uri.parse(DeepLink.boardLink(Docks.JACK_LONDON, Docks.ALAMEDA)))
        assertEquals(ShuttleDirection.TowardsAlameda.route, vm.shown())
        runBlocking { p().settings.reset() }
    }

    /** A notification-style sailing link for another route opens nothing; one for the shuttle opens its timetable. */
    @Test
    fun aSailingLinkForAnotherPairOpensNothing() {
        val vm = started()
        vm.follow(DeepLink.sailingLink(firstSailing(elsewhere).second))
        assertEquals(listOf<Screen>(Screen.Main), vm.nav.stack.value)
        assertNull(vm.sheets.state.value)
        val (date, shuttle) = firstSailing(ShuttleDirection.TowardsOakland.route)
        vm.follow(DeepLink.sailingLink(shuttle))
        assertEquals(
            Screen.Timetable(Docks.ALAMEDA, Docks.JACK_LONDON, date, focus = shuttle),
            vm.nav.stack.value
                .last(),
        )
    }

    /** Another pair already stored as the seed (as an older version's browsed route could leave it): a cold start shows Towards Oakland. */
    @Test
    fun aStoredPairThatIsntTheShuttleStartsOnTowardsOakland() {
        started()
        runBlocking { p().settings.update { it.copy(seed = TripSeed(elsewhere.from, elsewhere.to)) } }
        val coldStart = AppViewModel(app, SavedStateHandle())
        runMainUntil {
            coldStart.main.value?.route != null && coldStart.settings.value.seed
                ?.from == elsewhere.from
        }
        assertEquals(ShuttleDirection.TowardsOakland.route, coldStart.shown())
        val snap = p().timetable.snapshot.value
        val ui = woodstockUiState(coldStart.main.value, coldStart.settings.value, snap, p().now())
        assertEquals(ShuttleDirection.TowardsOakland, ui.direction)
        assertEquals(
            "From Alameda Landing, Alameda Bohol Circle Dock, to Jack London Square, Jack London Square Water Shuttle Dock.",
            ui.spokenRoute,
        )
        val widget =
            variantWidgetUiState(
                UiInputs(snap, coldStart.settings.value, emptyList(), p().now(), ZoneId.systemDefault().id, ClockFormat.H12),
            )
        assertEquals("Alameda Landing" to "Jack London Square", widget.fromName to widget.toName)
        runBlocking { p().settings.reset() }
    }

    /**
     * Over the real graph and the bundled timetable (which has the shuttle):
     * the first launch shows Towards Oakland; switching is stored on the
     * device, a new screen (a cold start) and the widget follow it, and Reset
     * forgets it.
     */
    @Test
    fun theDirectionIsRememberedOnTheDeviceAndTheWidgetFollowsIt() {
        runBlocking { app.graph.start() }
        val vm = AppViewModel(app, SavedStateHandle())
        runMainUntil { vm.main.value?.route != null }
        assertEquals(ShuttleDirection.TowardsOakland.route.from, vm.fromId())

        // The commute model: the switch is a pick, kept in the device file (never in the backed-up settings).
        vm.setBrowse(ShuttleDirection.TowardsAlameda.route)
        runMainUntil { vm.fromId() == Docks.JACK_LONDON }
        val p = app.graph.live
        assertEquals(Docks.JACK_LONDON, pickedFrom())
        val stored = runBlocking { p.settings.current() }
        assertEquals(null, stored.seed, "nothing about the direction is written to the settings")

        val coldStart = AppViewModel(app, SavedStateHandle())
        runMainUntil { coldStart.fromId() == Docks.JACK_LONDON }
        vm.onBackground() // Leaving the app keeps the direction.
        assertEquals(Docks.JACK_LONDON, pickedFrom())

        // The widget follows the decision the app wrote (the trip with no location).
        runMainUntil { decidedFrom() == Docks.JACK_LONDON }
        val widget =
            variantWidgetUiState(
                UiInputs(
                    p.timetable.snapshot.value,
                    stored,
                    emptyList(),
                    p.now(),
                    ZoneId.systemDefault().id,
                    ClockFormat.H12,
                    trips = runBlocking { app.graph.tripsInputs(p, stored) },
                ),
            )
        assertEquals("Jack London Square" to "Alameda Landing", widget.fromName to widget.toName)

        // Settings → Reset puts the settings back (AppGraph.resetAll): the direction goes with them.
        runBlocking { p.settings.reset() }
        assertEquals(ShuttleDirection.TowardsOakland, ShuttleDirection.remembered(runBlocking { p.settings.current() }))
    }

    private fun AppViewModel.fromId(): String? =
        main.value
            ?.route
            ?.from
            ?.id

    private fun pickedFrom(): String? =
        app.graph.live.trips.device.value.pick
            ?.from

    private fun decidedFrom(): String? =
        app.graph.live.trips.decision.value
            ?.timeline
            ?.firstOrNull()
            ?.from
}
