package dev.whenboat.app

import dev.whenboat.app.data.ExactState
import dev.whenboat.app.data.ExactTimes
import dev.whenboat.app.here.HereQuestion
import dev.whenboat.app.trips.PlaceRoutes
import dev.whenboat.core.engine.PointE6
import dev.whenboat.core.engine.RoutedPath
import dev.whenboat.core.engine.RoutedPaths
import kotlinx.coroutines.test.runTest
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** What `More exact times` keeps on the device (docs/domain/travel-time.md "More exact times"), and when it goes. */
class ExactTimesTest {
    @get:Rule val tmp = TemporaryFolder()

    private var now = Instant.parse("2026-12-08T00:36:00Z")
    private val file by lazy { File(tmp.root, "no-backup/exact-times.json") }
    private val routes = PlaceRoutes(RoutedPaths(RoutedPath(900, 1_200), RoutedPath(1_000, 1_300)), null, null)

    private fun store() = ExactTimes(file) { now }

    private fun question(n: Int) = HereQuestion("sf-ferry-building", PointE6(37_789_500L + n * 500, -122_396_500))

    @Test
    fun nothingIsKeptBeforeTheRiderSaysYes() =
        runTest {
            val s = store()
            assertEquals(ExactState(), s.load())
            s.ask(question(0)) { routes }
            assertEquals(ExactState(), s.load())
            s.choose(false)
            s.ask(question(0)) { routes }
            assertEquals(ExactState(on = false), store().load())
        }

    @Test
    fun anAnswerIsThereAfterTheAppStartsAgain() =
        runTest {
            val s = store()
            s.choose(true)
            s.ask(question(0)) { routes }
            assertEquals(s.load(), store().load())
            assertEquals(
                routes,
                store()
                    .load()
                    .answers
                    .single()
                    .routes,
            )
        }

    @Test
    fun offDeletesTheAnswersFromTheFile() =
        runTest {
            val s = store()
            s.choose(true)
            s.ask(question(0)) { routes }
            assertTrue("37789500" in file.readText())
            s.choose(false)
            assertFalse("37789500" in file.readText())
            assertEquals(ExactState(on = false), store().load())
        }

    @Test
    fun forgettingKeepsTheChoiceAndResetAsksAgain() =
        runTest {
            val s = store()
            s.choose(true)
            s.ask(question(0)) { routes }
            s.forget()
            assertEquals(ExactState(on = true), store().load())
            s.clear()
            assertFalse(file.exists())
            assertEquals(ExactState(), store().load())
        }

    @Test
    fun anAnswerThatComesAfterADeletionIsDropped() =
        runTest {
            val s = store()
            s.choose(true)
            s.ask(question(0)) { routes.also { s.forget() } }
            assertEquals(ExactState(on = true), store().load())
            s.ask(question(0)) {
                s.choose(false)
                s.choose(true)
                routes
            }
            assertEquals(ExactState(on = true), store().load())
        }

    @Test
    fun theRouterIsToldWhenTheRiderTurnsItOff() =
        runTest {
            val s = store()
            s.choose(true)
            s.ask(question(0)) { still ->
                assertTrue(still())
                s.choose(false)
                assertFalse(still())
                null
            }
        }

    @Test
    fun keepsFortyAndDropsThemAfterThirtyDays() =
        runTest {
            val s = store()
            s.choose(true)
            repeat(ExactTimes.MOST + 1) { s.ask(question(it)) { routes } }
            assertEquals((1..ExactTimes.MOST).map { question(it).point }, s.load().answers.map { it.point })
            now += ExactTimes.KEPT_FOR
            assertEquals(ExactState(on = true), s.load())
            assertEquals(ExactState(on = true), store().load())
            assertFalse("latE6" in file.readText(), "gone from the file too")
        }

    @Test
    fun theSamePointIsKeptOnce() =
        runTest {
            val s = store()
            s.choose(true)
            s.ask(question(0)) { routes }
            now += Duration.ofMinutes(5)
            s.ask(question(0)) { routes }
            assertEquals(listOf(now), s.load().answers.map { it.at })
        }

    @Test
    fun aSaveNeverCutsTheOldFileShort() =
        runTest {
            val s = store()
            s.choose(true)
            // Open before the save: it still reads the old file whole, so the save never wrote into it.
            val old = file.readText()
            file.reader().use { open ->
                s.ask(question(0)) { routes }
                assertEquals(old, open.readText())
            }
            assertEquals(s.load(), store().load())
            assertEquals(listOf(file.name), file.parentFile!!.list()!!.toList(), "no temporary file is left")
        }

    @Test
    fun whatACutOffSaveLeftGoesAtTheNextStart() =
        runTest {
            val left = File(file.path + ".tmp")
            left.parentFile!!.mkdirs()
            left.writeText("37789500")
            assertEquals(ExactState(), store().load())
            assertFalse(left.exists())
        }

    /** A full disk: the temporary file can't be written, and what was saved before stays. */
    private fun noRoomForTheTemporaryFile() {
        val taken = File(file.path + ".tmp")
        assertTrue(File(taken, "taken").mkdirs())
    }

    @Test
    fun whatTheRiderDeletedNeverComesBackOnAFullDisk() =
        runTest {
            val s = store()
            s.choose(true)
            s.ask(question(0)) { routes }
            noRoomForTheTemporaryFile()

            s.forget()
            assertEquals(ExactState(on = true), store().load())
            s.choose(false)
            assertEquals(ExactState(on = false), store().load())
            s.clear()
            assertEquals(ExactState(), store().load())
        }

    @Test
    fun anAnswerTooOldGoesOnAFullDiskToo() =
        runTest {
            val s = store()
            s.choose(true)
            s.ask(question(0)) { routes }
            noRoomForTheTemporaryFile()
            now += ExactTimes.KEPT_FOR
            // The start that finds it too old, before anything else is saved.
            assertEquals(ExactState(on = true), store().load())
            assertFalse("37789500" in file.readText())
        }

    @Test
    fun aNewAnswerNeverCostsTheOldFileOnAFullDisk() =
        runTest {
            val s = store()
            s.choose(true)
            val old = file.readText()
            noRoomForTheTemporaryFile()
            s.ask(question(0)) { routes }
            assertEquals(1, s.load().answers.size, "kept in memory")
            assertEquals(old, file.readText())
        }

    @Test
    fun aFailedSaveLeavesNoPointsBehind() =
        runTest {
            // A directory in the file's place: the temporary file is written, and neither the swap nor the save in place works.
            assertTrue(File(file, "taken").mkdirs())
            val s = store()
            s.choose(true)
            s.ask(question(0)) { routes }
            assertFalse(File(file.path + ".tmp").exists())
        }

    @Test
    fun aDamagedFileAsksAgain() =
        runTest {
            file.parentFile!!.mkdirs()
            file.writeText("{")
            assertEquals(ExactState(), store().load())
        }
}
