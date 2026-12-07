package dev.whenboat.app

import dev.whenboat.app.data.StoreJson
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.reminders.InMemoryReminderStore
import dev.whenboat.app.reminders.NoticeKind
import dev.whenboat.app.reminders.ReconcileAction
import dev.whenboat.app.reminders.ReminderManager
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.MutableClock
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReminderRequest
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.SailingStatus
import kotlinx.coroutines.test.runTest
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertTrue

/**
 * A new timetable renamed the trip of an armed reminder (:core reconcile's
 * re-key): the reminder, its notices and its alarm move to the new key
 * silently, its notification id stays, and no alarm is set only to be taken
 * back. Fake alarm scheduler, recording poster and a fake clock, as in
 * ReminderManagerTest.
 */
class ReminderRekeyTest {
    private val board = TestFixtures.scenarioBoard("evening-12-min")
    private val t1720 = "fx:2026-12-07:T1720:sf-ferry-building:alameda-seaplane"
    private val key = "sfbay|2026-12-07|T1720|sf-ferry-building"
    private val clock = MutableClock(parseInstant("2026-12-07T15:30:00-08:00"))
    private val scheduler = FakeAlarmScheduler()
    private val poster = RecordingPoster()
    private val store = InMemoryReminderStore()
    private val manager = ReminderManager(store, scheduler, FakeGate(), poster, clock)

    private suspend fun arm() = manager.arm(board, ReminderRequest(t1720, Plan(15, 5), ReminderSound.Horn), ClockFormat.H12)

    /** A new timetable version renamed the trip (its id embeds the calendar period); the boat still sails at 5:20. */
    private fun renamed(newTrip: String = "T1720N") =
        board.copy(
            sailings =
                board.sailings.map {
                    if (it.id == t1720) it.copy(id = "fx:2026-12-07:$newTrip:sf-ferry-building:alameda-seaplane", tripId = newTrip) else it
                },
        )

    @Test
    fun aRenamedTripKeepsItsReminderUnderTheNewKeySilently() =
        runTest {
            arm()
            val newKey = "sfbay|2026-12-07|T1720N|sf-ferry-building"
            assertIs<ReconcileAction.Kept>(manager.reconcile({ renamed() }, ClockFormat.H12).single())
            val r = store.current().reminders.single()
            assertEquals(newKey, r.key)
            assertEquals("T1720N", r.tripId)
            assertEquals("fx:2026-12-07:T1720N:sf-ferry-building:alameda-seaplane", r.sailingId)
            assertEquals(parseInstant("2026-12-07T17:00:00-08:00").toEpochMilli(), r.fireAt)
            // The alarm moved to the new key at the same instant; nothing was said.
            assertEquals(mapOf(newKey to (parseInstant("2026-12-07T17:00:00-08:00") to true)), scheduler.alarms)
            assertTrue(poster.notices.isEmpty())
            assertTrue(store.current().notices.isEmpty())
            // The same data again changes nothing; at 5:00 the alert sounds under the new key.
            assertIs<ReconcileAction.Kept>(manager.reconcile({ renamed() }, ClockFormat.H12).single())
            clock.set(parseInstant("2026-12-07T17:00:00-08:00"))
            manager.onAlarm(newKey, { renamed() }, ClockFormat.H12)
            assertEquals(1, poster.leaves.size)
        }

    @Test
    fun aRenamedTripFoundOnlyWhenTheAlarmArrivesStillSounds() =
        runTest {
            arm()
            val calls = scheduler.scheduleCalls
            clock.set(parseInstant("2026-12-07T17:00:00-08:00"))
            manager.onAlarm(key, { renamed() }, ClockFormat.H12)
            assertEquals(1, poster.leaves.size)
            val r = store.current().reminders.single()
            assertEquals("sfbay|2026-12-07|T1720N|sf-ferry-building", r.key)
            // Posted under the id it was armed with, so a later notice still replaces it.
            assertEquals(
                key.hashCode(),
                poster.leaves
                    .single()
                    .first.notificationId,
            )
            assertEquals(key.hashCode(), r.notificationId)
            // Delivery ends the wait: no alarm is set under the new key only to be taken back.
            assertEquals(calls, scheduler.scheduleCalls)
            assertTrue(scheduler.alarms.isEmpty())
        }

    /**
     * Third review 2026-12-06: the board for the reminder's pair as the timetable
     * names it now (TimetableSnapshot.boardFor follows `retired[].replacedBy`).
     * The trip keeps its id; its sailing id, and the board's terminals, carry
     * the terminal's new id.
     */
    private fun terminalRenamed(
        old: String,
        new: String,
    ) = board.copy(
        from = if (board.from.id == old) board.from.copy(id = new) else board.from,
        to = if (board.to.id == old) board.to.copy(id = new) else board.to,
        sailings = board.sailings.map { it.copy(id = it.id.replace(old, new)) },
    )

    @Test
    fun aRenamedDestinationMovesTheRemindersPairAndKeepsItsAlarm() =
        runTest {
            arm()
            val calls = scheduler.scheduleCalls
            val lagoon = terminalRenamed("alameda-seaplane", "alameda-seaplane-lagoon")
            assertIs<ReconcileAction.Kept>(manager.reconcile({ lagoon }, ClockFormat.H12).single())
            val r = store.current().reminders.single()
            // The key names the origin, which didn't change: the same alarm, untouched.
            assertEquals(key, r.key)
            assertEquals("fx:2026-12-07:T1720:sf-ferry-building:alameda-seaplane-lagoon", r.sailingId)
            assertEquals("sf-ferry-building" to "alameda-seaplane-lagoon", r.fromId to r.toId)
            assertEquals(mapOf(key to (parseInstant("2026-12-07T17:00:00-08:00") to true)), scheduler.alarms)
            assertEquals(calls, scheduler.scheduleCalls)
            assertTrue(poster.notices.isEmpty() && store.current().notices.isEmpty())
            // The same data again changes nothing, and the alert sounds once at 5:00.
            assertIs<ReconcileAction.Kept>(manager.reconcile({ lagoon }, ClockFormat.H12).single())
            assertEquals(r, store.current().reminders.single())
            clock.set(parseInstant("2026-12-07T17:00:00-08:00"))
            manager.onAlarm(key, { lagoon }, ClockFormat.H12)
            assertEquals(1, poster.leaves.size)
        }

    @Test
    fun aRenamedOriginReKeysTheReminderAndItsAlarm() =
        runTest {
            arm()
            val downtown = terminalRenamed("sf-ferry-building", "sf-downtown")
            val moved = "sfbay|2026-12-07|T1720|sf-downtown"
            assertIs<ReconcileAction.Kept>(manager.reconcile({ downtown }, ClockFormat.H12).single())
            val r = store.current().reminders.single()
            assertEquals(moved, r.key)
            assertEquals("fx:2026-12-07:T1720:sf-downtown:alameda-seaplane", r.sailingId)
            assertEquals("sf-downtown" to "alameda-seaplane", r.fromId to r.toId)
            assertEquals(parseInstant("2026-12-07T17:00:00-08:00").toEpochMilli(), r.fireAt)
            // One alarm, under the key the row for that boat now has.
            assertEquals(mapOf(moved to (parseInstant("2026-12-07T17:00:00-08:00") to true)), scheduler.alarms)
            assertTrue(poster.notices.isEmpty() && store.current().notices.isEmpty())
            // New data still reaches it: a cancellation removes it, with the engine's words.
            val cancelled =
                downtown.copy(
                    sailings =
                        downtown.sailings.map {
                            if (it.id ==
                                r.sailingId
                            ) {
                                it.copy(status = SailingStatus.Cancelled)
                            } else {
                                it
                            }
                        },
                )
            assertIs<ReconcileAction.Removed>(manager.reconcile({ cancelled }, ClockFormat.H12).single())
            assertTrue(store.current().reminders.isEmpty() && scheduler.alarms.isEmpty())
            val notice = store.current().notices.single()
            assertEquals("sf-downtown" to "alameda-seaplane", notice.fromId to notice.toId)
        }

    private val newKey = "sfbay|2026-12-07|T1720N|sf-ferry-building"
    private val newSailing = "fx:2026-12-07:T1720N:sf-ferry-building:alameda-seaplane"

    private fun renamedAndCancelled() =
        renamed().let { b ->
            b.copy(sailings = b.sailings.map { if (it.id == newSailing) it.copy(status = SailingStatus.Cancelled) else it })
        }

    @Test
    fun aRenamedTripKeepsItsOldKeyAndAlarmWhileAndroidRefusesTheNewOne() =
        runTest {
            arm()
            scheduler.fail = true
            assertEquals(ReconcileAction.Kept(key), manager.reconcile({ renamed() }, ClockFormat.H12).single())
            val r = store.current().reminders.single()
            assertEquals(Triple(key, "T1720", t1720), Triple(r.key, r.tripId, r.sailingId))
            // The old alarm still goes off at 5:00 (onAlarm re-keys it then).
            assertEquals(mapOf(key to (parseInstant("2026-12-07T17:00:00-08:00") to true)), scheduler.alarms)
            assertTrue(poster.notices.isEmpty())
            // Android accepts it on the next reconcile: it moves then.
            scheduler.fail = false
            assertEquals(ReconcileAction.Kept(newKey), manager.reconcile({ renamed() }, ClockFormat.H12).single())
            assertEquals(
                newKey,
                store
                    .current()
                    .reminders
                    .single()
                    .key,
            )
            assertEquals(mapOf(newKey to (parseInstant("2026-12-07T17:00:00-08:00") to true)), scheduler.alarms)
        }

    @Test
    fun aSoundedReminderIsReKeyedWithoutAnAlarmAndItsNoticeReplacesTheAlert() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T17:00:00-08:00"))
            manager.onAlarm(key, { board }, ClockFormat.H12)
            val alert = poster.leaves.single().first
            val calls = scheduler.scheduleCalls
            // 5:05: a new timetable renames the trip. The alert has sounded, so there's no alarm to move.
            clock.set(parseInstant("2026-12-07T17:05:00-08:00"))
            assertEquals(ReconcileAction.Kept(newKey), manager.reconcile({ renamed() }, ClockFormat.H12).single())
            val r = store.current().reminders.single()
            assertTrue(r.sounded)
            assertEquals(Triple(newKey, "T1720N", newSailing), Triple(r.key, r.tripId, r.sailingId))
            assertEquals(calls, scheduler.scheduleCalls)
            assertTrue(scheduler.alarms.isEmpty())
            // The alert still showing now opens the renamed sailing; nothing sounds again.
            assertEquals(listOf(r), poster.retargeted)
            assertEquals(1, poster.leaves.size)
            assertEquals(alert.notificationId, r.notificationId)
            // 5:10: the renamed sailing is cancelled. The notice uses the alert's id, so it replaces the alert.
            clock.set(parseInstant("2026-12-07T17:10:00-08:00"))
            val removed = assertIs<ReconcileAction.Removed>(manager.reconcile({ renamedAndCancelled() }, ClockFormat.H12).single())
            assertEquals(newKey, removed.key)
            val noticed = poster.noticedFor.single()
            assertEquals(alert.notificationId, noticed.notificationId)
            assertEquals(newSailing, noticed.sailingId)
        }

    @Test
    fun aMovedEarlierNoticeMovesWithARenamedTrip() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T16:46:00-08:00"))

            // A fresh 5:17 estimate for the 5:20, whatever its trip id.
            fun early(b: DepartureBoard) =
                b.copy(
                    sailings =
                        b.sailings.map {
                            if (it.scheduledDeparture != "2026-12-07T17:20:00-08:00") return@map it
                            it.copy(predictedDeparture = "2026-12-07T17:17:00-08:00", predictionObservedAt = "2026-12-07T16:45:00-08:00")
                        },
                )
            assertIs<ReconcileAction.MovedEarlier>(manager.reconcile({ early(board) }, ClockFormat.H12).single())
            assertEquals(
                key,
                store
                    .current()
                    .notices
                    .single()
                    .key,
            )
            // Renamed, same estimate: kept at 4:57 under the new key, and its notice goes with it.
            assertEquals(ReconcileAction.Kept(newKey), manager.reconcile({ early(renamed()) }, ClockFormat.H12).single())
            val n = store.current().notices.single()
            assertEquals(Triple(newKey, newSailing, NoticeKind.Moved), Triple(n.key, n.sailingId, n.kind))
            assertEquals("Boat horn set for 4:57 PM", n.message)
            assertEquals(mapOf(newKey to (parseInstant("2026-12-07T16:57:00-08:00") to true)), scheduler.alarms)
        }

    @Test
    fun aRenamedTripThatIsCancelledOrHasLeftSetsNoAlarmOnlyToTakeItBack() =
        runTest {
            arm()
            val calls = scheduler.scheduleCalls
            clock.set(parseInstant("2026-12-07T16:10:00-08:00"))
            val removed = assertIs<ReconcileAction.Removed>(manager.reconcile({ renamedAndCancelled() }, ClockFormat.H12).single())
            assertEquals(newKey, removed.key)
            assertEquals(calls, scheduler.scheduleCalls)
            assertTrue(scheduler.alarms.isEmpty())
            assertEquals(
                newSailing,
                store
                    .current()
                    .notices
                    .single()
                    .sailingId,
            )

            clock.set(parseInstant("2026-12-07T15:30:00-08:00"))
            arm()
            val again = scheduler.scheduleCalls
            clock.set(parseInstant("2026-12-07T17:25:00-08:00"))
            assertEquals(ReconcileAction.Departed(newKey), manager.reconcile({ renamed() }, ClockFormat.H12).single())
            assertEquals(again, scheduler.scheduleCalls)
            assertTrue(scheduler.alarms.isEmpty())
            assertTrue(store.current().reminders.isEmpty())
        }

    @Test
    fun reArmingKeepsTheNotificationIdOfAReKeyedReminder() =
        runTest {
            arm()
            manager.reconcile({ renamed() }, ClockFormat.H12)
            // The rider opens the renamed sailing and sets its reminder again (new minutes): same countdown and alert id.
            val request = ReminderRequest(newSailing, Plan(20, 5), ReminderSound.Horn)
            val out = assertIs<ArmOutcome.Armed>(manager.arm(renamed(), request, ClockFormat.H12))
            assertEquals(newKey, out.reminder.key)
            assertEquals(key.hashCode(), out.reminder.notificationId)
            assertEquals(
                key.hashCode(),
                store
                    .current()
                    .reminders
                    .single()
                    .notificationId,
            )
        }

    @Test
    fun aReminderSavedBeforeNotificationIdsGetsItsKeysAndARenamedOneKeepsItsOwn() {
        val saved =
            dev.whenboat.app.data.StoreJson
                .encodeToString(
                    dev.whenboat.app.reminders.ArmedReminder
                        .serializer(),
                    Demo.reminder,
                )
        val old = saved.replace(Regex(""","notificationId":-?\d+"""), "")
        assertTrue("notificationId" !in old)
        assertEquals(
            Demo.reminder.key.hashCode(),
            dev.whenboat.app.data.StoreJson
                .decodeFromString(
                    dev.whenboat.app.reminders.ArmedReminder
                        .serializer(),
                    old,
                ).notificationId,
        )
        val renamed = Demo.reminder.copy(key = newKey, tripId = "T1720N")
        val back =
            StoreJson.decodeFromString(
                dev.whenboat.app.reminders.ArmedReminder
                    .serializer(),
                dev.whenboat.app.data.StoreJson
                    .encodeToString(
                        dev.whenboat.app.reminders.ArmedReminder
                            .serializer(),
                        renamed,
                    ),
            )
        assertEquals(Demo.reminder.key.hashCode(), back.notificationId)
        assertEquals(newKey, back.key)
    }

    @Test
    fun aRenamedAndRetimedTripIsGone() =
        runTest {
            arm()
            val retimed =
                board.copy(
                    sailings =
                        board.sailings.map {
                            if (it.id == t1720) {
                                it.copy(
                                    id = "fx:2026-12-07:T1717N:sf-ferry-building:alameda-seaplane",
                                    tripId = "T1717N",
                                    scheduledDeparture = "2026-12-07T17:17:00-08:00",
                                )
                            } else {
                                it
                            }
                        },
                )
            val removed = assertIs<ReconcileAction.Removed>(manager.reconcile({ retimed }, ClockFormat.H12).single())
            assertEquals("That sailing is no longer in the timetable", removed.message)
            assertTrue(store.current().reminders.isEmpty())
        }
}
