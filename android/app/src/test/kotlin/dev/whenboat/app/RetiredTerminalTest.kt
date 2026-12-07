package dev.whenboat.app

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.SyncOutcome
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.reminders.boardFor
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.BrowseSettings
import dev.whenboat.app.settings.currentId
import dev.whenboat.app.settings.currentPair
import dev.whenboat.app.settings.currentTrips
import dev.whenboat.app.settings.following
import dev.whenboat.app.settings.resolveRetired
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripEstimate
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.RetiredTerminal
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/**
 * A terminal the feed renamed (`retired[].replacedBy` in the terminal
 * catalog) keeps the rider's saved commute, browsed pair and minutes: the
 * second pre-ship review's parity finding (the web already followed it;
 * Android decoded the list and never used it, so the commute fell back to
 * the browsing defaults).
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class RetiredTerminalTest {
    @get:Rule val tmp = TemporaryFolder()

    private val sf = "sf-ferry-building"
    private val seaplane = "alameda-seaplane"
    private val old = "alameda-main-st"

    private fun retired(vararg pairs: Pair<String, String?>) = pairs.map { RetiredTerminal(it.first, it.second) }

    private fun snapshot(vararg pairs: Pair<String, String?>): TimetableSnapshot =
        Demo.snapshot().let { s -> s.copy(catalog = s.catalog!!.copy(retired = retired(*pairs))) }

    /** The demo commute as saved before the rename: its home is the old id. */
    private val saved = Demo.settings.copy(commutes = Demo.settings.commutes.map { it.copy(home = old) })

    private fun main(
        settings: AppSettings,
        snapshot: TimetableSnapshot,
    ) = mainUiState(UiInputs(snapshot, settings, emptyList(), Demo.now, "America/Los_Angeles", ClockFormat.H12), null)

    /** A remembered trip keeps counting after a rename: its ids are read as the catalog names them now. */
    @Test
    fun rememberedTripsFollowARename() {
        val gone = "alameda-old-dock"
        val entry = TripEntry("2026-12-06", gone, gone, sf, 420, 420, null, false, false, TripEstimate(TravelMode.Walk, 21, 12), false)
        val other = entry.copy(near = null, from = sf, to = seaplane)
        val now = snapshot(gone to seaplane).currentTrips(listOf(entry, other))
        assertEquals(Triple(seaplane, seaplane, sf), now.first().let { Triple(it.near, it.from, it.to) })
        assertSame(other, now.last(), "an entry with no retired id is the same entry")
        // Nothing but the ids changes, and the stored list is never rewritten: this is a read-time view.
        assertEquals(entry.copy(near = seaplane, from = seaplane), now.first())
    }

    @Test
    fun anIdFollowsReplacedByForAtMostFourHops() {
        val chain = retired("a" to "b", "b" to "c", "c" to "d", "d" to "e", "gone" to null, "x" to "y", "y" to "x")
        assertEquals("kept", resolveRetired("kept", chain))
        assertEquals("e", resolveRetired("a", chain))
        assertEquals("e", resolveRetired("d", chain))
        assertNull(resolveRetired("gone", chain))
        // Five renames are too many: the walk stops on an id that is still retired, which is no terminal.
        val long = chain + retired("e" to "f")
        assertEquals("e", resolveRetired("a", long))
        assertEquals("f", resolveRetired("b", long))
        // A cycle ends on a retired id too.
        assertEquals("x", resolveRetired("x", chain))
    }

    @Test
    fun aRenameOnlyAppliesWhenItEndsAtATerminalTheCatalogHas() {
        assertEquals(seaplane, snapshot(old to seaplane).currentId(old))
        assertEquals(seaplane, snapshot(old to "mid", "mid" to seaplane).currentId(old))
        assertEquals(sf, snapshot(old to seaplane).currentId(sf))
        // Gone for good, replaced by something unknown, or a cycle: left alone (the usual fallback applies).
        assertEquals(old, snapshot(old to null).currentId(old))
        assertEquals(old, snapshot(old to "nowhere").currentId(old))
        assertEquals(old, snapshot(old to "other", "other" to old).currentId(old))
    }

    /** The finding itself: before the fix this commute showed San Francisco's default pair under BROWSING. */
    @Test
    fun aSavedCommuteFollowsItsRenamedTerminal() {
        val renamed = snapshot(old to seaplane)
        // Without following, the main screen has only the browsing fallback.
        assertEquals("BROWSING", main(saved, renamed).caption)

        val followed = saved.following(renamed)
        assertEquals(Demo.settings, followed)
        val ui = main(followed, renamed)
        assertEquals(main(Demo.settings, Demo.snapshot()).caption, ui.caption)
        assertNotEquals("BROWSING", ui.caption)
        assertEquals("Leave in 12 min", ui.answer!!.text.headline)
    }

    @Test
    fun theBrowsedPairAndTheMinutesToATerminalFollowToo() {
        val renamed = snapshot(old to seaplane)
        val s =
            AppSettings(
                browse = BrowseSettings(from = old, to = sf),
                minutesToTerminal = mapOf(old to 8, sf to 6),
            ).following(renamed)
        assertEquals(seaplane to sf, s.browse.from to s.browse.to)
        assertEquals(mapOf(seaplane to 8, sf to 6), s.minutesToTerminal)
        // Minutes the rider already set for the new id win over the old id's.
        val both = AppSettings(minutesToTerminal = mapOf(old to 8, seaplane to 11)).following(renamed)
        assertEquals(mapOf(seaplane to 11), both.minutesToTerminal)
    }

    @Test
    fun nothingChangesWithoutARenameOrWhenTwoEndsWouldMerge() {
        assertSame(Demo.settings, Demo.settings.following(Demo.snapshot()))
        assertSame(Demo.settings, Demo.settings.following(snapshot("pier-41" to sf)))
        assertSame(saved, saved.following(snapshot(old to null)))
        // The commute's two terminals merged into one id: it can't be a commute, so it is left for the fallback.
        val merged = saved.following(snapshot(old to sf))
        assertEquals(saved.commutes, merged.commutes)
    }

    /**
     * End to end: a sync brings a catalog that retires the saved home. Every
     * surface reads the settings followed (`Profile.settingsNow`, `settingsData`),
     * and what is stored stays as the rider saved it.
     */
    @Test
    fun aSyncThatRenamesATerminalIsFollowedWhenReadAndNeverSaved() =
        runBlocking {
            val app: Application = ApplicationProvider.getApplicationContext()
            val api =
                FakeService(
                    version = "renamed-1",
                    publishedAt = "2030-01-01T00:00:00Z",
                    retired = """{"id":"$old","replacedBy":"$seaplane"}""",
                )
            val g = AppGraph(app, tmp.newFolder(), api)
            try {
                g.ready()
                g.live.settings.update { saved }
                val outcome = g.liveSync()
                check(outcome !is SyncOutcome.Failed) { "sync: $outcome" }
                assertEquals(
                    listOf(RetiredTerminal(old, seaplane)),
                    g.live.timetable.snapshot.value.catalog
                        ?.retired,
                )
                assertEquals(Demo.settings.commutes, g.live.settingsNow().commutes)
                assertEquals(
                    Demo.settings.commutes,
                    g.live.settingsData
                        .first()
                        .commutes,
                )
                // Third review 2026-12-06: the stored commute keeps the id it was saved with.
                assertEquals(
                    saved.commutes,
                    g.live.settings
                        .current()
                        .commutes,
                )
            } finally {
                val job = g.scope.coroutineContext[Job]!!
                g.scope.cancel()
                job.join()
            }
        }

    /**
     * Third review 2026-12-06 (major): the rename used to be written into the
     * stored settings, which only goes forward. Android accepts an older
     * service version (a rollback, or ingest that lags the APK), and on the
     * catalog from before the rename the rewritten commute named a terminal
     * that catalog neither knew nor retired: BROWSING, for good. Followed as
     * it is read, the saved id is still the one the older catalog knows.
     */
    @Test
    fun anOlderCatalogAfterTheRenameStillShowsTheCommute() {
        val renamed = snapshot(old to seaplane)
        // The timetable from before the rename: the terminal under its old id, nothing retired.
        val before =
            Demo.snapshot().let { s ->
                s.copy(catalog = s.catalog!!.copy(terminals = s.terminals.map { if (it.id == seaplane) it.copy(id = old) else it }))
            }
        val commute = main(Demo.settings, Demo.snapshot()).caption
        assertNotEquals("BROWSING", commute)
        // The new timetable answers: followed, as read.
        assertEquals(commute, main(saved.following(renamed), renamed).caption)
        // The old way, with the followed ids saved: the older catalog loses the commute.
        assertEquals("BROWSING", main(saved.following(renamed), before).caption)
        // Read-time: the stored settings meet the older catalog as they were saved.
        assertSame(saved, saved.following(before))
        assertEquals(commute, main(saved.following(before), before).caption)
        // And forward again when the renamed timetable is back.
        assertEquals(commute, main(saved.following(renamed), renamed).caption)
    }

    /** No surface reads the stored settings past the timetable: they go through the profile's followed view. */
    @Test
    fun everySurfaceReadsTheSettingsFollowed() {
        val main = File(System.getProperty("user.dir"), "src/main/kotlin/dev/whenboat/app")
        for (name in listOf("ui/AppViewModel.kt", "widget/Widget.kt", "tile/LeaveTileService.kt", "reminders/HeadsUp.kt")) {
            val text = File(main, name).readText()
            assertFalse(text.contains(".settings.current()") || text.contains(".settings.data"), name)
            assertTrue(text.contains("settingsNow()") || text.contains("settingsData"), name)
        }
        val graph = File(main, "AppGraph.kt").readText()
        assertTrue(graph.contains("val s = p.settingsNow()"))
        assertFalse(graph.contains("settings.update { it.following("), "the followed ids are never written back")
    }

    /**
     * Third review 2026-12-06: an armed reminder holds the ids it was armed
     * with. Its board is asked for by the pair as the timetable names it now,
     * so reconcile has the boat to track (and re-keys the reminder to it,
     * ReminderRekeyTest); under the retired id there was no board at all.
     */
    @Test
    fun anArmedRemindersBoardFollowsTheRename() {
        val renamed = snapshot(old to seaplane)
        val r =
            ArmedReminder(
                key = "sfbay|2026-12-07|T1720|$sf",
                region = "sfbay",
                serviceDate = "2026-12-07",
                tripId = "T1720",
                sailingId = "sfbay:2026-12-07:T1720:$sf:$old",
                fromId = sf,
                toId = old,
                timeZone = "America/Los_Angeles",
                scheduledDeparture = "2026-12-07T17:20:00-08:00",
                fireAt = parseInstant("2026-12-07T17:00:00-08:00").toEpochMilli(),
                accessMinutes = 15,
                marginMinutes = 5,
                sound = ReminderSound.Horn,
                exact = true,
                title = "Time to leave for the ferry",
                body = "",
                createdAt = Demo.now.toEpochMilli(),
            )
        val board = renamed.boardFor(r, Demo.now)
        assertEquals(sf to seaplane, board?.from?.id to board?.to?.id)
        assertTrue(board!!.sailings.isNotEmpty())
        assertEquals(sf to seaplane, renamed.currentPair(sf, old))
        // Nothing to follow: the pair as saved (gone for good, or both ends one terminal).
        assertEquals(sf to old, snapshot(old to null).currentPair(sf, old))
        assertEquals(sf to old, snapshot(old to sf).currentPair(sf, old))
        assertNull(snapshot(old to null).boardFor(r, Demo.now)?.sailings?.takeIf { it.isNotEmpty() })
    }
}
