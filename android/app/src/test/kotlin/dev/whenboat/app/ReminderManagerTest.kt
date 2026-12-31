package dev.whenboat.app

import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.reminders.ChannelState
import dev.whenboat.app.reminders.InMemoryReminderStore
import dev.whenboat.app.reminders.NoticeKind
import dev.whenboat.app.reminders.ReconcileAction
import dev.whenboat.app.reminders.ReminderManager
import dev.whenboat.app.reminders.boardFor
import dev.whenboat.app.reminders.holds
import dev.whenboat.app.reminders.lasts
import dev.whenboat.app.reminders.request
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.MutableClock
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReminderRequest
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.DateEntry
import dev.whenboat.core.model.DateStatus
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.SailingStatus
import kotlinx.coroutines.test.runTest
import org.junit.Test
import java.time.Duration
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertTrue

/** "Catch this boat" scheduling and reconciliation with a fake alarm scheduler and a fake clock. */
class ReminderManagerTest {
    private val board = TestFixtures.scenarioBoard("evening-12-min")
    private val t1720 = "fx:2026-12-07:T1720:sf-ferry-building:alameda-seaplane"
    private val key = "sfbay|2026-12-07|T1720|sf-ferry-building"
    private val clock = MutableClock(parseInstant("2026-12-07T15:30:00-08:00"))
    private val scheduler = FakeAlarmScheduler()
    private val gate = FakeGate()
    private val poster = RecordingPoster()
    private val store = InMemoryReminderStore()
    private val manager = ReminderManager(store, scheduler, gate, poster, clock)

    private suspend fun arm(
        b: DepartureBoard = board,
        sound: ReminderSound = ReminderSound.Horn,
    ) = manager.arm(b, ReminderRequest(t1720, Plan(15, 5), sound), ClockFormat.H12)

    private fun withT1720(transform: (dev.whenboat.core.model.Sailing) -> dev.whenboat.core.model.Sailing) =
        board.copy(sailings = board.sailings.map { if (it.id == t1720) transform(it) else it })

    @Test
    fun picksTheChosenBoatEvenWhenAnEarlierOneIsAvailable() =
        runTest {
            val out = arm()
            assertIs<ArmOutcome.Armed>(out)
            assertEquals("Boat horn set for 4:55 PM", out.confirmation)
            assertTrue(out.confirmed)
            assertEquals(mapOf(key to (parseInstant("2026-12-07T16:55:00-08:00") to true)), scheduler.alarms)
            assertEquals(listOf(key), store.current().reminders.map { it.key })
            assertEquals(
                "Leave by 5:00 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
                store
                    .current()
                    .reminders
                    .single()
                    .body,
            )
        }

    @Test
    fun aReminderThatCantBeSavedLeavesNoAlarmBehind() =
        runTest {
            // A full disk: the store can be read but not written.
            val full =
                object : dev.whenboat.app.reminders.ReminderStore {
                    override val state = store.state

                    override suspend fun current() = store.current()

                    override suspend fun update(
                        transform: (dev.whenboat.app.reminders.ReminderState) -> dev.whenboat.app.reminders.ReminderState,
                    ): dev.whenboat.app.reminders.ReminderState = throw java.io.IOException("No space left on device")
                }
            val out =
                ReminderManager(full, scheduler, gate, poster, clock)
                    .arm(board, ReminderRequest(t1720, Plan(15, 5), ReminderSound.Horn), ClockFormat.H12)
            assertEquals(ArmOutcome.StorageFull, out)
            // An alarm without a saved reminder would fire into nothing (onAlarm finds no reminder).
            assertTrue(scheduler.alarms.isEmpty(), "alarm taken back: ${scheduler.alarms}")
            // A reminder saved earlier keeps its alarm.
            assertIs<ArmOutcome.Armed>(arm())
            val again =
                ReminderManager(full, scheduler, gate, poster, clock)
                    .arm(board, ReminderRequest(t1720, Plan(25, 5), ReminderSound.Horn), ClockFormat.H12)
            assertEquals(ArmOutcome.StorageFull, again)
            assertEquals(parseInstant("2026-12-07T16:55:00-08:00"), scheduler.alarms[key]?.first)
        }

    @Test
    fun repeatedTapsReplaceInsteadOfDuplicating() =
        runTest {
            repeat(3) { arm() }
            assertEquals(1, scheduler.alarms.size)
            assertEquals(1, store.current().reminders.size)
        }

    @Test
    fun deniedNotificationsArmNothing() =
        runTest {
            gate.allowed = false
            assertEquals(ArmOutcome.NotificationsOff, arm())
            assertTrue(scheduler.alarms.isEmpty())
            assertTrue(store.current().reminders.isEmpty())
        }

    @Test
    fun blockedChannelArmsNothingAndSilentChannelIsNotConfirmed() =
        runTest {
            gate.horn = ChannelState.Blocked
            assertEquals(ArmOutcome.ChannelOff(ReminderSound.Horn), arm())
            assertTrue(scheduler.alarms.isEmpty())

            gate.horn = ChannelState.Silent
            val out = arm()
            assertIs<ArmOutcome.Armed>(out)
            assertEquals(false, out.confirmed)
        }

    @Test
    fun inexactSchedulingIsReportedHonestly() =
        runTest {
            scheduler.exactAllowed = false
            val out = arm()
            assertIs<ArmOutcome.Armed>(out)
            assertEquals(false, out.exact)
            assertEquals(false, out.confirmed)
            assertEquals("4:55 PM", out.fireAtText)
        }

    @Test
    fun quietAlertsUseTheQuietConfirmation() =
        runTest {
            val out = arm(sound = ReminderSound.Quiet)
            assertIs<ArmOutcome.Armed>(out)
            assertEquals("Quiet alert set for 4:55 PM", out.confirmation)
        }

    @Test
    fun pastTheDeadlineNeverArms() =
        runTest {
            clock.set(parseInstant("2026-12-07T17:00:00-08:00"))
            val out = arm()
            assertIs<ArmOutcome.TooLate>(out)
            assertEquals("Time to leave now", out.message)
            assertEquals(
                listOf("fx:2026-12-07:T1805:sf-ferry-building:alameda-seaplane", "fx:2026-12-07:T1900:sf-ferry-building:alameda-seaplane"),
                out.alternatives,
            )
            assertTrue(scheduler.alarms.isEmpty())
        }

    @Test
    fun failedSchedulingIsNotStored() =
        runTest {
            scheduler.fail = true
            assertEquals(ArmOutcome.ScheduleFailed, arm())
            assertTrue(store.current().reminders.isEmpty())
        }

    @Test
    fun cancellationRemovesTheAlarmAndExplainsWithAlternatives() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T16:10:00-08:00"))
            val cancelled = withT1720 { it.copy(status = SailingStatus.Cancelled) }
            val actions = manager.reconcile({ cancelled }, ClockFormat.H12)
            val removed = assertIs<ReconcileAction.Removed>(actions.single())
            assertEquals("The 5:20 PM ferry was cancelled, so its reminder was removed.", removed.message)
            assertEquals(2, removed.alternatives.size)
            assertTrue(scheduler.alarms.isEmpty())
            assertTrue(store.current().reminders.isEmpty())
            assertEquals(
                removed.message,
                store
                    .current()
                    .notices
                    .single()
                    .message,
            )
            assertEquals(listOf(removed.message), poster.notices)
        }

    @Test
    fun aRemovalsNoticeKeepsItsBoatsDepartureAndIsDeletedOnceItEnds() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T16:10:00-08:00"))
            val cancelled = withT1720 { it.copy(status = SailingStatus.Cancelled) }
            manager.reconcile({ cancelled }, ClockFormat.H12)
            val notice = store.current().notices.single()
            assertEquals("2026-12-07T17:20:00-08:00", notice.departure)
            val moved = notice.copy(key = "another", kind = NoticeKind.Moved, notificationId = null)
            store.update { it.copy(notices = it.notices + moved) }

            suspend fun endAt(now: String) = manager.endNotices { it.holds(2, parseInstant(now), "America/Los_Angeles") }
            endAt("2026-12-07T23:59:59-08:00")
            assertEquals(listOf(notice, moved), store.current().notices)
            assertTrue(poster.withdrawn.isEmpty())
            endAt("2026-12-08T00:00:00-08:00")
            assertEquals(listOf(moved), store.current().notices)
            assertEquals(listOf(notice.notificationId), poster.withdrawn)
        }

    /** With the app closed Android ends it: at midnight on the boat's day, 7 h 50 min after 4:10 PM. */
    @Test
    fun aRemovalsNotificationEndsWithItsBoatsDay() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T16:10:00-08:00"))
            manager.reconcile({ withT1720 { it.copy(status = SailingStatus.Cancelled) } }, ClockFormat.H12)
            assertEquals(listOf<Duration?>(Duration.ofMinutes(470)), poster.lasting)
            // With no other boat to offer it ends as the 5:20 would have left.
            val alone =
                store
                    .current()
                    .notices
                    .single()
                    .copy(alternatives = emptyList())
            assertEquals(Duration.ofMinutes(70), alone.lasts(clock.instant(), "America/Los_Angeles"))
        }

    @Test
    fun aRemovalsNotificationGoesWhenTheRiderDismissesItsNoticeOrResets() =
        runTest {
            val cancelled = withT1720 { it.copy(status = SailingStatus.Cancelled) }
            arm()
            manager.reconcile({ cancelled }, ClockFormat.H12)
            val notice = store.current().notices.single()
            manager.dismissNotice(notice.key)
            assertEquals(listOf(notice.notificationId), poster.withdrawn)

            arm()
            manager.reconcile({ cancelled }, ClockFormat.H12)
            manager.clearAll()
            assertEquals(listOf(notice.notificationId, notice.notificationId), poster.withdrawn)
        }

    /** The boat runs again and its new alert has sounded: that alert shows under the same id, so it stays. */
    @Test
    fun aSoundedAlertIsNotTakenDownWithAnOldNotice() =
        runTest {
            arm()
            manager.reconcile({ withT1720 { it.copy(status = SailingStatus.Cancelled) } }, ClockFormat.H12)
            val notice = store.current().notices.single()
            arm()
            store.update { st -> st.copy(reminders = st.reminders.map { it.copy(sounded = true) }, notices = listOf(notice)) }
            poster.withdrawn.clear()
            manager.dismissNotice(notice.key)
            assertTrue(poster.withdrawn.isEmpty())
        }

    /** The demo's boats run on weekdays only. */
    @Test
    fun fridaysLastBoatCancelledOffersMondays() =
        runTest {
            val friday = parseInstant("2026-12-11T18:00:00-08:00")

            fun boats(
                off: Set<String>,
                r: ArmedReminder,
            ) = Demo.snapshot(DemoConfig(fixedNow = friday, cancelledTrips = off)).boardFor(r, friday)

            fun sailing(
                trip: String,
                date: String,
            ) = "sfbay:$date:$trip:sf-ferry-building:alameda-seaplane"
            val last = Demo.reminder.copy(serviceDate = "2026-12-11", sailingId = sailing("A7", "2026-12-11"))
            clock.set(friday)
            manager.arm(boats(emptySet(), last)!!, last.request, ClockFormat.H12)
            val removed = assertIs<ReconcileAction.Removed>(manager.reconcile({ boats(setOf("A7"), it) }, ClockFormat.H12).single())
            assertEquals(listOf(sailing("T0710", "2026-12-14"), sailing("T0840", "2026-12-14")), removed.alternatives)
            assertEquals(
                removed.alternatives,
                store
                    .current()
                    .notices
                    .single()
                    .alternatives,
            )
        }

    @Test
    fun freshEarlierEstimateMovesTheAlertEarlier() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T16:46:00-08:00"))
            val early =
                withT1720 { it.copy(predictedDeparture = "2026-12-07T17:17:00-08:00", predictionObservedAt = "2026-12-07T16:45:00-08:00") }
            val action = assertIs<ReconcileAction.MovedEarlier>(manager.reconcile({ early }, ClockFormat.H12).single())
            // The engine's confirmation and summary, once the OS accepted the earlier alarm.
            assertEquals("Boat horn set for 4:52 PM", action.confirmation)
            assertEquals(
                "San Francisco → Alameda Seaplane · 5:20 PM ferry · 15 min travel + 5 min margin · alert at 4:52 PM",
                action.summary,
            )
            assertTrue(action.exact)
            assertEquals(parseInstant("2026-12-07T16:52:00-08:00"), scheduler.alarms[key]!!.first)
            assertEquals(
                parseInstant("2026-12-07T16:52:00-08:00").toEpochMilli(),
                store
                    .current()
                    .reminders
                    .single()
                    .fireAt,
            )
            val notice = store.current().notices.single()
            assertEquals(NoticeKind.Moved, notice.kind)
            assertEquals("Boat horn set for 4:52 PM", notice.message)
            assertEquals(action.summary, notice.detail)

            // The same data again: no re-arm and no second confirmation.
            val calls = scheduler.scheduleCalls
            clock.set(parseInstant("2026-12-07T16:47:00-08:00"))
            assertIs<ReconcileAction.Kept>(manager.reconcile({ early }, ClockFormat.H12).single())
            assertEquals(calls, scheduler.scheduleCalls)

            // The estimate later clears: the alert never moves back later.
            clock.set(parseInstant("2026-12-07T16:50:00-08:00"))
            manager.reconcile({ board }, ClockFormat.H12)
            assertEquals(parseInstant("2026-12-07T16:52:00-08:00"), scheduler.alarms[key]!!.first)

            // When it sounds, the "moved" notice has done its job.
            clock.set(parseInstant("2026-12-07T16:52:00-08:00"))
            manager.onAlarm(key, { board }, ClockFormat.H12)
            assertTrue(store.current().notices.isEmpty())
        }

    /** The words saved with an alert are the ones it sounds with when there is no board to check it against. */
    @Test
    fun aMovedAlertSoundsWithItsNewLeaveTimeWithoutData() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T16:46:00-08:00"))
            val early =
                withT1720 { it.copy(predictedDeparture = "2026-12-07T17:17:00-08:00", predictionObservedAt = "2026-12-07T16:45:00-08:00") }
            scheduler.fail = true
            manager.reconcile({ early }, ClockFormat.H12)
            val refused = store.current().reminders.single()
            assertEquals("Leave by 5:00 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.", refused.body)
            scheduler.fail = false
            manager.reconcile({ early }, ClockFormat.H12)
            clock.set(parseInstant("2026-12-07T16:52:00-08:00"))
            manager.onAlarm(key, { null }, ClockFormat.H12)
            assertEquals("Leave by 4:57 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.", poster.leaves.single().second)
        }

    @Test
    fun aMoveTheOsRefusesKeepsTheOldAlertAndSaysNothing() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T16:46:00-08:00"))
            scheduler.fail = true
            val early =
                withT1720 { it.copy(predictedDeparture = "2026-12-07T17:17:00-08:00", predictionObservedAt = "2026-12-07T16:45:00-08:00") }
            assertIs<ReconcileAction.Kept>(manager.reconcile({ early }, ClockFormat.H12).single())
            assertEquals(parseInstant("2026-12-07T16:55:00-08:00"), scheduler.alarms[key]!!.first)
            assertTrue(store.current().notices.isEmpty())
        }

    @Test
    fun delaysNeverMoveTheAlertLater() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T16:52:00-08:00"))
            val late =
                withT1720 { it.copy(predictedDeparture = "2026-12-07T17:28:00-08:00", predictionObservedAt = "2026-12-07T16:51:00-08:00") }
            assertIs<ReconcileAction.Kept>(manager.reconcile({ late }, ClockFormat.H12).single())
            assertEquals(parseInstant("2026-12-07T16:55:00-08:00"), scheduler.alarms[key]!!.first)
        }

    @Test
    fun anEstimateThatPullsTheDeadlineIntoThePastAlertsNow() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T16:53:00-08:00"))
            val early =
                withT1720 { it.copy(predictedDeparture = "2026-12-07T17:15:00-08:00", predictionObservedAt = "2026-12-07T16:52:00-08:00") }
            assertIs<ReconcileAction.FiredNow>(manager.reconcile({ early }, ClockFormat.H12).single())
            assertEquals(1, poster.leaves.size)
            assertEquals("Leave by 4:55 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.", poster.leaves.single().second)
            assertTrue(scheduler.alarms.isEmpty())
            // Sounded once, now: kept (no alarm) until the boat leaves, never shown as "Reminder set".
            val kept = store.current().reminders.single()
            assertTrue(kept.sounded)
            assertEquals(parseInstant("2026-12-07T16:53:00-08:00").toEpochMilli(), kept.fireAt)
            assertTrue(store.current().armed.isEmpty())
            // The same data again: no second alert.
            assertIs<ReconcileAction.Kept>(manager.reconcile({ early }, ClockFormat.H12).single())
            assertEquals(1, poster.leaves.size)
        }

    @Test
    fun aCancellationAfterTheAlertSoundedStillTellsTheRider() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T17:00:00-08:00"))
            manager.onAlarm(key, { board }, ClockFormat.H12)
            assertEquals(1, poster.leaves.size)
            clock.set(parseInstant("2026-12-07T17:05:00-08:00"))
            val cancelled = withT1720 { it.copy(status = SailingStatus.Cancelled) }
            val removed = assertIs<ReconcileAction.Removed>(manager.reconcile({ cancelled }, ClockFormat.H12).single())
            assertEquals("The 5:20 PM ferry was cancelled, so its reminder was removed.", removed.message)
            assertEquals(
                listOf("fx:2026-12-07:T1805:sf-ferry-building:alameda-seaplane", "fx:2026-12-07:T1900:sf-ferry-building:alameda-seaplane"),
                removed.alternatives,
            )
            assertEquals(listOf(removed.message), poster.notices)
            assertTrue(store.current().reminders.isEmpty())
        }

    @Test
    fun anAlertSoundsOnceEvenWhenItsIdleBackupArrivesToo() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T17:00:00-08:00"))
            manager.onAlarm(key, { board }, ClockFormat.H12)
            clock.set(parseInstant("2026-12-07T17:00:30-08:00"))
            manager.onAlarm(key, { board }, ClockFormat.H12)
            assertEquals(1, poster.leaves.size)
        }

    @Test
    fun aSoundedReminderEndsWhenItsBoatLeaves() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T17:00:00-08:00"))
            manager.onAlarm(key, { board }, ClockFormat.H12)
            // A restart before departure keeps it quietly, without a second alert or an alarm.
            assertEquals(0, manager.rearmAll({ board }, ClockFormat.H12))
            assertEquals(1, store.current().reminders.size)
            assertTrue(scheduler.alarms.isEmpty())
            assertEquals(1, poster.leaves.size)
            clock.set(parseInstant("2026-12-07T17:20:00-08:00"))
            assertIs<ReconcileAction.Departed>(manager.reconcile({ board }, ClockFormat.H12).single())
            assertTrue(store.current().reminders.isEmpty())
            assertEquals(1, poster.leaves.size)
        }

    @Test
    fun dataThatDoesNotCoverTheDateChangesNothing() =
        runTest {
            arm()
            val other = board.copy(dates = listOf(DateEntry("2026-12-07", DateStatus.NotCovered)), sailings = emptyList())
            // Missing data is never a cancellation: kept, as is.
            assertIs<ReconcileAction.Kept>(manager.reconcile({ other }, ClockFormat.H12).single())
            assertIs<ReconcileAction.Kept>(manager.reconcile({ null }, ClockFormat.H12).single())
            assertEquals(1, scheduler.alarms.size)
        }

    @Test
    fun rearmAfterBootRestoresFutureAlarmsAndDeliversMissedOnes() =
        runTest {
            arm()
            scheduler.alarms.clear() // a reboot drops every alarm
            assertEquals(1, manager.rearmAll({ board }, ClockFormat.H12))
            assertEquals(parseInstant("2026-12-07T16:55:00-08:00"), scheduler.alarms[key]!!.first)

            scheduler.alarms.clear()
            clock.set(parseInstant("2026-12-07T17:05:00-08:00")) // off through the alert, boat not gone yet
            manager.rearmAll({ board }, ClockFormat.H12)
            assertEquals(1, poster.leaves.size)
            assertTrue(store.current().armed.isEmpty())
            // Once is enough: the next start doesn't alert again.
            manager.rearmAll({ board }, ClockFormat.H12)
            assertEquals(1, poster.leaves.size)
        }

    @Test
    fun alarmRechecksDataBeforePosting() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T17:00:00-08:00"))
            val cancelled = withT1720 { it.copy(status = SailingStatus.Cancelled) }
            manager.onAlarm(key, { cancelled }, ClockFormat.H12)
            assertTrue(poster.leaves.isEmpty())
            assertEquals(1, poster.notices.size)

            arm(board) // too late to re-arm now: nothing is stored
            manager.onAlarm(key, { board }, ClockFormat.H12)
            assertTrue(poster.leaves.isEmpty())
        }

    @Test
    fun firingPostsTheEngineTextAndClearsTheBell() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T17:00:00-08:00"))
            manager.onAlarm(key, { board }, ClockFormat.H12)
            assertEquals("Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.", poster.leaves.single().second)
            // The bell clears (nothing waits to sound), while the reminder stays until the boat leaves.
            assertTrue(store.current().armed.isEmpty())
            assertTrue(
                store
                    .current()
                    .reminders
                    .single()
                    .sounded,
            )
        }

    @Test
    fun onTimeItSaysWhenToLeave() =
        runTest {
            arm()
            clock.set(parseInstant("2026-12-07T16:55:00-08:00"))
            manager.onAlarm(key, { board }, ClockFormat.H12)
            assertEquals("Leave by 5:00 PM for the 5:20 PM ferry from San Francisco to Alameda Seaplane.", poster.leaves.single().second)
        }

    @Test
    fun removingCancelsTheAlarm() =
        runTest {
            arm()
            manager.remove(key)
            assertTrue(scheduler.alarms.isEmpty())
            assertTrue(store.current().reminders.isEmpty())
        }

    @Test
    fun aLateInexactAlarmNeverSaysLeaveNowForABoatThatHasLeft() =
        runTest {
            scheduler.exactAllowed = false
            assertIs<ArmOutcome.Armed>(arm())
            // Still before departure (an alarm a little late): it fires.
            clock.set(parseInstant("2026-12-07T17:19:00-08:00"))
            manager.onAlarm(key, { board }, ClockFormat.H12)
            assertEquals(1, poster.leaves.size)
            // Re-arm and deliver after the 5:20 left, with and without local data: nothing is posted and it's removed.
            for (lookup in listOf<dev.whenboat.app.reminders.BoardLookup>({ board }, { null })) {
                clock.set(parseInstant("2026-12-07T15:30:00-08:00"))
                arm()
                clock.set(parseInstant("2026-12-07T17:25:00-08:00"))
                manager.onAlarm(key, lookup, ClockFormat.H12)
                assertEquals(1, poster.leaves.size)
                assertTrue(store.current().reminders.isEmpty())
                assertTrue(scheduler.alarms.isEmpty())
            }
        }

    @Test
    fun aLateAlertSaysWhenItArrivedNotWhenItWasPlanned() =
        runTest {
            arm()
            // Doze held the 4:55 alert until 5:12; the 5:20 hasn't left, so it still says Leave now.
            clock.set(parseInstant("2026-12-07T17:12:00-08:00"))
            manager.onAlarm(key, { board }, ClockFormat.H12)
            assertEquals("Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.", poster.leaves.single().second)
            assertEquals(listOf(parseInstant("2026-12-07T17:12:00-08:00")), poster.leftAt)
        }

    @Test
    fun aDelayNeverRevivesALateAlertAndAnEarlierEstimateEndsItSooner() =
        runTest {
            fun estimated(at: String) = withT1720 { it.copy(predictedDeparture = at, predictionObservedAt = "2026-12-07T17:15:00-08:00") }
            arm()
            // Estimated 5:28 (a delay), delivered 5:21: the 5:20 counts as gone.
            clock.set(parseInstant("2026-12-07T17:21:00-08:00"))
            manager.onAlarm(key, { estimated("2026-12-07T17:28:00-08:00") }, ClockFormat.H12)
            assertTrue(poster.leaves.isEmpty())
            assertTrue(store.current().reminders.isEmpty())
            // Estimated 5:16 (earlier), delivered 5:16:30: gone, before the timetable's 5:20.
            clock.set(parseInstant("2026-12-07T15:30:00-08:00"))
            arm()
            clock.set(parseInstant("2026-12-07T17:16:30-08:00"))
            manager.onAlarm(key, { estimated("2026-12-07T17:16:00-08:00") }, ClockFormat.H12)
            assertTrue(poster.leaves.isEmpty())
            assertTrue(store.current().reminders.isEmpty())
        }

    @Test
    fun anAlertMissedWhileOffIsCheckedAgainstTheDataBeforeItPosts() =
        runTest {
            arm()
            scheduler.alarms.clear()
            // Back on at 5:05, but the 5:20 was cancelled meanwhile: its notice, never Leave now.
            clock.set(parseInstant("2026-12-07T17:05:00-08:00"))
            manager.rearmAll({ withT1720 { it.copy(status = SailingStatus.Cancelled) } }, ClockFormat.H12)
            assertTrue(poster.leaves.isEmpty())
            assertEquals(listOf("The 5:20 PM ferry was cancelled, so its reminder was removed."), poster.notices)
            assertTrue(store.current().reminders.isEmpty())
        }

    @Test
    fun restrictedBatteryUseIsNeverConfirmedAsOnTime() =
        runTest {
            gate.restricted = true
            val out = assertIs<ArmOutcome.Armed>(arm())
            assertTrue(out.restricted)
            assertEquals(false, out.confirmed)
            // The alarm is still set: Android delivers it when the app is next opened, and deliver decides then.
            assertEquals(1, scheduler.alarms.size)
        }

    @Test
    fun reconcileDropsAnOverdueReminderOnceTheBoatHasLeft() =
        runTest {
            scheduler.exactAllowed = false
            arm()
            clock.set(parseInstant("2026-12-07T17:30:00-08:00"))
            val actions = manager.reconcile({ board }, ClockFormat.H12)
            assertIs<ReconcileAction.Departed>(actions.single())
            assertTrue(store.current().reminders.isEmpty())
            assertTrue(poster.leaves.isEmpty())
        }
}
