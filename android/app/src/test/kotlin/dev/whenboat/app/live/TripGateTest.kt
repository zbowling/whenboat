package dev.whenboat.app.live

import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The gate (docs/domain/live-activity.md, "The gate: when location must stop"): one case per condition. */
class TripGateTest {
    private fun at(t: String) = parseInstant("2026-12-07T$t-08:00")

    private val open =
        GateInputs(
            notificationPosted = true,
            channelBlocked = false,
            notificationsEnabled = true,
            located = true,
            stopped = false,
            now = at("17:05:00"),
            departure = at("17:20:00"),
            startedAt = at("17:00:00"),
            switchOn = true,
            precise = true,
            exactAlarms = true,
        )

    @Test
    fun locationGoesOnOnlyWhileEveryConditionHolds() {
        assertNull(tripGate(open))
    }

    @Test
    fun eachConditionStopsIt() {
        assertEquals(GateStop.NotificationGone, tripGate(open.copy(notificationPosted = false)))
        assertEquals(GateStop.ChannelBlocked, tripGate(open.copy(channelBlocked = true)))
        assertEquals(GateStop.NotificationsOff, tripGate(open.copy(notificationsEnabled = false)))
        assertEquals(GateStop.NotLocated, tripGate(open.copy(located = false)))
        assertEquals(GateStop.Stopped, tripGate(open.copy(stopped = true)))
        assertEquals(GateStop.SwitchOff, tripGate(open.copy(switchOn = false)))
        assertEquals(GateStop.NotPrecise, tripGate(open.copy(precise = false)))
        assertEquals(GateStop.NoExactAlarms, tripGate(open.copy(exactAlarms = false)))
    }

    @Test
    fun departureAndTheCapAreInclusive() {
        assertNull(tripGate(open.copy(now = at("17:19:59.999"))))
        assertEquals(GateStop.Departed, tripGate(open.copy(now = at("17:20:00"))))
        val long = open.copy(departure = at("19:00:00"))
        assertNull(tripGate(long.copy(now = at("18:29:59.999"))))
        assertEquals(GateStop.Cap, tripGate(long.copy(now = at("18:30:00"))))
    }

    /** Only a notification that's gone ends the trip; anything else leaves a trip without location. */
    @Test
    fun onlyALostNotificationEndsTheTrip() {
        assertTrue(GateStop.NotificationGone.endsTrip)
        assertTrue(GateStop.ChannelBlocked.endsTrip)
        assertTrue(GateStop.NotificationsOff.endsTrip)
        listOf(GateStop.SwitchOff, GateStop.NotPrecise, GateStop.NoExactAlarms, GateStop.Cap, GateStop.Departed, GateStop.Stopped)
            .forEach { assertFalse(it.endsTrip, it.name) }
    }
}
