package dev.whenboat.app

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.SyncOutcome
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.BrowseSettings
import dev.whenboat.app.settings.currentId
import dev.whenboat.app.settings.following
import dev.whenboat.app.settings.resolveRetired
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.model.RetiredTerminal
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertSame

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

    /** End to end: a sync brings a catalog that retires the saved home, and the stored settings follow it. */
    @Test
    fun aSyncThatRenamesATerminalRewritesTheSavedCommute() =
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
                assertEquals(
                    Demo.settings.commutes,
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
}
