package dev.whenboat.app

import android.app.Application
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.whenboat.app.data.StoreJson
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.CarryOver
import dev.whenboat.app.settings.ClockPreference
import dev.whenboat.app.settings.SETTINGS_SCHEMA_VERSION
import dev.whenboat.app.settings.SeededTrip
import dev.whenboat.app.settings.SettingsSerializer
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.trips.TripFile
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.SharingChoice
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.WelcomeState
import dev.whenboat.core.engine.WelcomeStep
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import java.io.File
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * What an older version left in the settings is deleted at the first start, and nothing a rider still needs goes with
 * it (docs/domain/commute-model.md "The old copy is deleted"). Every start here is a whole one, over files on a disk.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [36])
class OldSettingsTest {
    @get:Rule val tmp = TemporaryFolder()

    private val app: Application = ApplicationProvider.getApplicationContext()

    private val File.settings get() = File(this, "datastore/settings.json")
    private val File.trips get() = File(this, "no-backup/trips.json")

    /** A phone with [settings] saved. */
    private fun phone(settings: String): File =
        tmp.newFolder().also { root ->
            root.settings.parentFile!!.mkdirs()
            root.settings.writeText(settings)
        }

    /** One run of the app: its start, [then] what the rider does, and its end. */
    private fun run(
        root: File,
        then: suspend (AppGraph) -> Unit = {},
    ) = runBlocking {
        val g = AppGraph(app, root, FakeService())
        try {
            g.start()
            then(g)
        } finally {
            val job = g.scope.coroutineContext[Job]!!
            g.scope.cancel()
            job.join()
        }
    }

    /** The settings can't be saved until the returned function is called: something is where their temporary file goes. */
    private fun blockSettings(root: File) = block(File(root.settings.path + ".tmp"))

    /** No trip can be saved, as a phone's first one on a full disk: something is where the file goes. */
    private fun blockTrips(root: File) = block(root.trips)

    private fun block(place: File): () -> Unit {
        File(place, "taken").mkdirs()
        return { place.deleteRecursively() }
    }

    private fun saved(root: File): AppSettings = runBlocking { SettingsSerializer.readFrom(root.settings.inputStream()) }

    private fun json(text: String): JsonObject = StoreJson.parseToJsonElement(text).jsonObject

    private fun deviceFile(root: File) = StoreJson.decodeFromString(TripFile.serializer(), root.trips.readText())

    private fun remembered(root: File) = deviceFile(root).trips

    private fun assertNoOldCopy(root: File) {
        val text = root.settings.readText()
        assertEquals(emptySet(), json(text).keys.intersect(OLD_KEYS), text)
        assertFalse("walkSamplesSeconds" in text, text)
        assertEquals("$SETTINGS_SCHEMA_VERSION", json(text)["schemaVersion"].toString())
        assertFalse(saved(root).pendingCleanup)
    }

    private val leg = """"start":"06:30","end":"10:00","mode":"walk","marginMinutes":5"""
    private val first =
        """{"id":"c1","name":"Work","home":"alameda-seaplane","work":"sf-ferry-building","days":[1,2],
            "morning":{$leg,"minutes":12},"evening":{"start":"16:00","end":"19:30","mode":"walk","minutes":18,"marginMinutes":7}}"""
    private val second =
        """{"id":"c2","name":"Oakland run","home":"oakland","work":"sf-ferry-building","days":[6],
            "morning":{$leg,"minutes":9,"walkSamplesSeconds":[1010,980]},"evening":{$leg,"minutes":25}}"""
    private val override = """{"direction":"evening","setAt":1765000000000}"""

    /** The old copy as builds up to 1.3.0 store it beside the trip. */
    private val oldCopy =
        """{"commutes":[$first,$second],"defaultCommuteId":"c1","overrides":{"c1":$override},
            "browse":{"from":"oakland","to":"sf-ferry-building","accessMinutes":25,"marginMinutes":5,"mode":"drive","parkingMinutes":3},
            "minutesToTerminal":{"alameda-seaplane":8},"estimateFromLocation":true,"headsUp":true}"""

    /** Everything a rider can have set, none of it the default. */
    private val kept =
        AppSettings.fresh().copy(
            clock = ClockPreference.H24,
            reminderSound = ReminderSound.Quiet,
            waveMotion = false,
            mapLight = "live",
            useLocation = true,
            pace = "unhurried",
            bufferMinutes = 9,
            gettingThere = "bike",
            gettingThereAsked = true,
            terminals =
                mapOf(
                    "alameda-seaplane" to TerminalTime(12, ownTime = true),
                    "sf-ferry-building" to TerminalTime(18, drove = true, gettingThere = "drive"),
                ),
            carriedMinutes = 21,
            seed = TripSeed("alameda-seaplane", "sf-ferry-building"),
            carryOver = CarryOver(pending = false, locationWasOn = true, seen = true),
            sharing = SharingChoice(SharingChoice.Choice.Nothing, closed = 1, offered = 1),
            welcome = WelcomeState(step = WelcomeStep.entries.last().wire, news = 1, shown = 1),
            pins = listOf(RoutePair.of("alameda-seaplane", "sf-ferry-building"), RoutePair.of("vallejo", "sf-ferry-building")),
        )

    /** [settings] as the build that wrote schema [version] stored them, with [old] beside them. */
    private fun stored(
        settings: AppSettings,
        version: Int,
        old: String = oldCopy,
    ): String {
        val now = json(StoreJson.encodeToString(AppSettings.serializer(), settings)) - OLD_KEYS
        return JsonObject(now + json(old) + ("schemaVersion" to JsonPrimitive(version))).toString()
    }

    private val seeds =
        listOf(
            SeededTrip("alameda-seaplane", "sf-ferry-building", 495),
            SeededTrip("sf-ferry-building", "alameda-seaplane", 1065),
        )

    /** Nobody changes anything: one start deletes the old copy, and every other setting is what it was. */
    @Test
    fun oneStartDeletesTheOldCopyAndNothingElse() {
        // The note was closed and the seeded trips were kept long ago: what they were made from goes as well.
        val used = kept.carryOver!!.copy(trips = seeds, dropped = listOf("oakland ⇄ sf-ferry-building"), notes = listOf("labels"))
        val root = phone(stored(kept.copy(carryOver = used), version = 10))
        run(root)
        assertNoOldCopy(root)
        assertEquals(kept, saved(root))
        assertEquals("true", json(root.settings.readText())["tripModel"].toString(), "builds 1.0 to 1.3 show the trip only with this")

        val text = root.settings.readText()
        root.settings.setLastModified(1_000_000)
        run(root)
        assertEquals(1_000_000, root.settings.lastModified(), "a second start writes nothing")
        assertEquals(text, root.settings.readText())
    }

    /** From every version that had commutes: moved, stored, and deleted in the same start. */
    @Test
    fun commutesAreMovedAndDeletedInOneStart() {
        val rest = """"commutes":[$first,$second],"defaultCommuteId":"c1""""
        val shapes = mapOf(1 to """{"schemaVersion":1,"commute":$first}""") + (2..6).associateWith { """{"schemaVersion":$it,$rest}""" }
        shapes.forEach { (version, text) ->
            val root = phone(text)
            run(root)
            assertNoOldCopy(root)
            val s = saved(root)
            val both = version > 1
            assertEquals(TerminalTime(12), s.terminals["alameda-seaplane"], "v$version")
            assertEquals(TerminalTime(if (both) 25 else 18), s.terminals["sf-ferry-building"], "v$version")
            assertEquals(if (both) TerminalTime(9) else null, s.terminals["oakland"], "v$version")
            assertEquals(7, s.bufferMinutes, "v$version")
            assertEquals("walk", s.gettingThere)
            assertEquals(TripSeed("alameda-seaplane", "sf-ferry-building"), s.seed)
            // The trips are on the phone, so the settings no longer hold them. What the note has to say waits for the rider.
            assertEquals(seeds.map { it.from to it.at }, remembered(root).map { it.from to it.firstAt }, "v$version")
            val note = assertNotNull(s.carryOver)
            assertEquals(false to emptyList(), note.pending to note.trips)
            assertEquals(if (both) listOf("oakland ⇄ sf-ferry-building") else emptyList(), note.dropped)
            assertTrue("labels" in note.notes)
        }
    }

    /** 1.0.0 stored schema 8, the first upload 7: already on the trip, with the old copy beside it. */
    @Test
    fun everyVersionWithTheTripKeepsItsOwnTimes() {
        for (version in 7..10) {
            val root = phone(stored(kept, version))
            run(root)
            assertNoOldCopy(root)
            assertEquals(kept, saved(root), "v$version")
        }
    }

    /** The settings of a version with trips, by hand without the mark that says so: its commutes are moved, never just dropped. */
    @Test
    fun commutesThatWereNeverMovedAreMovedFirst() {
        val root = phone("""{"schemaVersion":8,"commutes":[$first],"defaultCommuteId":"c1"}""")
        run(root)
        assertNoOldCopy(root)
        assertEquals(TerminalTime(12), saved(root).terminals["alameda-seaplane"])
        assertEquals(2, remembered(root).size)
    }

    /** An older version, a backup or a copied file can bring the old copy back, whatever number it is stored under. */
    @Test
    fun anOldCopyThatComesBackGoesAtTheNextStart() {
        val root = phone(stored(kept, version = 10))
        run(root)
        // A build from 1.0 to 1.3 saves its own empty fields under its own number, and keeps the trip and the times.
        val empty =
            """{"commutes":[],"defaultCommuteId":null,"overrides":{},"browse":{},"minutesToTerminal":{},
                "estimateFromLocation":false}"""
        for (back in listOf(stored(saved(root), 8, empty), stored(saved(root), SETTINGS_SCHEMA_VERSION, oldCopy))) {
            root.settings.writeText(back)
            run(root)
            assertNoOldCopy(root)
            assertEquals(kept, saved(root))
        }
        // An old backup: moved again, then deleted again.
        root.settings.writeText("""{"schemaVersion":6,"commutes":[$first],"defaultCommuteId":"c1"}""")
        run(root)
        assertNoOldCopy(root)
        assertEquals(TerminalTime(12), saved(root).terminals["alameda-seaplane"])
    }

    /** A newer version's settings are read for what this build knows, and the start leaves their file alone. */
    @Test
    fun aNewerVersionsSettingsAreLeftAlone() {
        for (version in listOf(SETTINGS_SCHEMA_VERSION + 1, 99)) {
            val newer = """{"schemaVersion":$version,"tripModel":true,"headsUp":true,"commutes":[$first],"bufferMinutes":7,"later":1}"""
            val root = phone(newer)
            run(root)
            assertEquals(newer, root.settings.readText())
        }
    }

    /** A disk that takes no settings: the start still works out the trip, the old copy is whole, and the next start moves it. */
    @Test
    fun aSettingsFileThatCantBeSavedStaysAsItWas() {
        val commutes = """{"schemaVersion":6,"commutes":[$first,$second],"defaultCommuteId":"c1"}"""
        val owed = kept.copy(carryOver = CarryOver(trips = seeds), pendingGettingThereMigration = true)
        for (text in listOf(commutes, stored(kept, version = 10), stored(owed, version = 10))) {
            val root = phone(text)
            val free = blockSettings(root)
            run(root) { g ->
                assertNotNull(g.live.trips.decision.value, "the widget still has its trip")
                assertEquals(
                    "alameda-seaplane",
                    g.live
                        .settingsNow()
                        .seed
                        ?.from,
                )
            }
            assertEquals(text, root.settings.readText())
            free()
            run(root)
            assertNoOldCopy(root)
            assertEquals("alameda-seaplane", saved(root).seed?.from)
            assertEquals(if (text == stored(kept, version = 10)) 0 else 2, if (root.trips.exists()) remembered(root).size else 0)
        }
    }

    /** Trips that couldn't be stored stay in the settings, which no longer hold the commutes, until a start can store them. */
    @Test
    fun tripsThatCantBeSavedStayOwed() {
        val root = phone("""{"schemaVersion":6,"commutes":[$first,$second],"defaultCommuteId":"c1"}""")
        val free = blockTrips(root)
        run(root) { g ->
            assertEquals(
                2,
                g.live.trips
                    .load()
                    .memory.size,
                "the app has them meanwhile",
            )
            // Again in the same process: they are in memory now, and still not on the disk.
            g.settleTrips()
            assertTrue(
                g.live.settings
                    .current()
                    .carryOver!!
                    .pending,
            )
        }
        assertNoOldCopy(root)
        assertEquals(true to seeds, saved(root).carryOver!!.let { it.pending to it.trips })
        assertFalse(root.trips.isFile)
        run(root) { g ->
            free()
            g.settleTrips()
        }
        assertEquals(false to emptyList(), saved(root).carryOver!!.let { it.pending to it.trips })
        assertEquals(2, remembered(root).size)
    }

    /** `Forget my trips` reaches the ones that are still owed, so no later start brings them back. */
    @Test
    fun forgettingTripsForgetsTheOwedOnes() {
        val root = phone(located)
        val free = blockTrips(root)
        run(root) { it.forgetOwedTrips() }
        free()
        assertNothingRemembered(root)
    }

    /** The same while the disk takes no settings either: they stay gone, and are never saved once it has room again. */
    @Test
    fun forgottenTripsStayGoneOnAFullDisk() {
        val root = phone(located)
        val blocks = listOf(blockTrips(root), blockSettings(root))
        run(root) { g ->
            g.forgetOwedTrips()
            blocks.forEach { it() }
            g.settleTrips()
        }
        assertNothingRemembered(root)
    }

    /**
     * The same while only the settings can't be saved. They still hold the trips at every start, so the device file
     * remembers that the rider forgot them, until the settings let go of them.
     */
    @Test
    fun tripsForgottenWhileTheSettingsCantBeSavedNeverComeBack() {
        val owed = stored(kept.copy(carryOver = CarryOver(locationWasOn = true, trips = seeds)), version = 10)
        for (text in listOf(located, owed)) {
            val root = phone(text)
            val free = blockSettings(root)
            run(root) { it.forgetOwedTrips() }
            assertEquals(text, root.settings.readText())
            assertEquals(emptyList(), remembered(root))
            repeat(2) {
                run(root) { g ->
                    assertEquals(
                        emptyList(),
                        g.live.trips
                            .load()
                            .memory,
                    )
                }
            }
            free()
            run(root) { g ->
                assertEquals(
                    emptyList(),
                    g.live.trips
                        .load()
                        .memory,
                )
            }
            assertNoOldCopy(root)
            assertEquals(false to emptyList(), saved(root).carryOver!!.let { it.pending to it.trips })
            val device = deviceFile(root)
            assertEquals(emptyList(), device.trips)
            assertNotNull(device.setup.askedAt, "location was on, so the first launch still doesn't ask")
            assertFalse(device.seedsForgotten, "nothing is owed any more")
        }
    }

    /** A move that had read the trips when the rider forgot them, and stores them only afterwards, leaves them out. */
    @Test
    fun aMoveUnderWayLeavesForgottenTripsOut() {
        val root = phone(located)
        val free = blockTrips(root)
        run(root) { g ->
            // The move asks for the time between reading the settings and changing the device file.
            var forgets = true
            val clock =
                object : Clock() {
                    override fun instant(): Instant {
                        if (forgets) runBlocking { g.forgetTrips().also { forgets = false } }
                        return g.systemClock.instant()
                    }

                    override fun getZone(): ZoneId = g.systemClock.zone

                    override fun withZone(zone: ZoneId): Clock = this
                }
            val live = g.live
            val asked =
                Profile(
                    live.kind,
                    live.timetable,
                    live.settings,
                    live.reminderStore,
                    live.reminders,
                    clock,
                    live.advisories,
                    trips = live.trips,
                )
            g.settleTrips(asked)
            assertFalse(forgets)
            assertEquals(
                emptyList(),
                g.live.trips
                    .load()
                    .memory,
            )
        }
        free()
        assertNothingRemembered(root)
    }

    /** Forgetting covers the trips from before it: one the rider looks up afterwards is kept, whatever the settings do. */
    @Test
    fun aTripAfterForgettingIsKept() {
        val root = phone(located)
        val free = blockSettings(root)
        val trip = TripEntry("2026-12-07", null, TripDemo.SF, TripDemo.SEAPLANE, 1005, 1005, 1040, false, false, null, false)
        run(root) { g ->
            g.forgetOwedTrips()
            g.live.trips.update { it.copy(memory = listOf(trip)) }
        }
        val memory = remembered(root)
        assertEquals(1, memory.size)
        run(root)
        free()
        run(root)
        assertNoOldCopy(root)
        assertEquals(memory, remembered(root))
    }

    /** A rider with a commute and location on. */
    private val located = """{"schemaVersion":6,"commutes":[$first],"defaultCommuteId":"c1","estimateFromLocation":true}"""

    private suspend fun AppGraph.forgetOwedTrips() {
        assertEquals(
            2,
            live.trips
                .load()
                .memory.size,
        )
        forgetTrips()
        assertEquals(
            0,
            live.trips
                .load()
                .memory.size,
        )
    }

    private fun assertNothingRemembered(root: File) {
        run(root) { g ->
            assertEquals(
                0,
                g.live.trips
                    .load()
                    .memory.size,
            )
            assertNotNull(g.live.trips.device.value.askedAt, "location was on, so the first launch still doesn't ask")
        }
        assertEquals(emptyList(), saved(root).carryOver!!.trips)
        assertEquals(TerminalTime(12), saved(root).terminals["alameda-seaplane"], "forgetting trips is not forgetting times")
    }

    /** Reset, with trips still owed: a new install, and nothing owed or old is left. */
    @Test
    fun resetForgetsTheOwedTripsToo() {
        val root = phone("""{"schemaVersion":6,"commutes":[$first,$second],"defaultCommuteId":"c1"}""")
        val free = blockTrips(root)
        run(root) { it.resetAll() }
        free()
        run(root) {
            assertEquals(
                0,
                it.live.trips
                    .load()
                    .memory.size,
            )
        }
        assertNoOldCopy(root)
        assertEquals(AppSettings.fresh(), saved(root))
    }

    /** The trips the phone remembers and the alerts already set are in files of their own: deleting the old copy leaves both. */
    @Test
    fun rememberedTripsAndSetAlertsStay() {
        val root = phone(stored(kept, version = 10))
        val trip = TripEntry("2026-12-07", null, TripDemo.SF, TripDemo.SEAPLANE, 1005, 1005, 1040, false, false, null, false)
        var key = ""
        run(root) { g ->
            val alert = g.alertForALaterBoat()
            key = alert.key
            g.live.reminderStore.update { it.copy(reminders = listOf(alert)) }
            g.live.trips.update { it.copy(memory = listOf(trip)) }
        }
        val memory = root.trips.readText()
        root.settings.writeText(stored(kept, version = 10))
        run(root) { g ->
            assertEquals(
                listOf(key),
                g.live.reminderStore
                    .current()
                    .armed
                    .map { it.key },
            )
        }
        assertNoOldCopy(root)
        assertEquals(json(memory)["trips"], json(root.trips.readText())["trips"])
    }

    /** An alert for a boat of the shipped timetable, a day or more from now. */
    private fun AppGraph.alertForALaterBoat(): ArmedReminder {
        val now = systemClock.instant()
        val snapshot = live.timetable.snapshot.value
        val from = addDays(localDate(now, snapshot.timeZone), 2)
        val boat =
            snapshot.days.keys.filter { it >= from }.sorted().firstNotNullOf { day ->
                snapshot.dayBoard(TripDemo.SF, TripDemo.SEAPLANE, day, now)?.sailings?.firstOrNull()
            }
        return Demo.reminder.copy(
            key = "sfbay|${boat.serviceDate}|${boat.tripId}|${TripDemo.SF}",
            serviceDate = boat.serviceDate,
            tripId = boat.tripId,
            sailingId = boat.id,
            scheduledDeparture = boat.scheduledDeparture,
            fireAt = parseInstant(boat.scheduledDeparture).minus(Duration.ofMinutes(25)).toEpochMilli(),
        )
    }

    private companion object {
        val OLD_KEYS = setOf("commutes", "defaultCommuteId", "overrides", "browse", "minutesToTerminal", "estimateFromLocation", "headsUp")
    }
}
