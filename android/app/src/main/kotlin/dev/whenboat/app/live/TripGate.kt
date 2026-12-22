// The gate: when location must stop (docs/domain/live-activity.md, "The
// gate"). One check, run before every fix is used and on every look, not a
// promise to remember to stop. Pure: the controller reads each input from
// the platform and acts on the answer.
package dev.whenboat.app.live

import dev.whenboat.core.engine.LiveTuning
import java.time.Duration
import java.time.Instant

/** Why location stops (null from [tripGate]: it may go on). */
enum class GateStop {
    /** The trip notification isn't posted (swiped away, or the process lost it). */
    NotificationGone,

    /** Its channel's importance is `IMPORTANCE_NONE`. */
    ChannelBlocked,

    /** `areNotificationsEnabled()` is false (or the permission was withdrawn). */
    NotificationsOff,

    /** A trip without location, or one whose location already stopped. */
    NotLocated,

    /** `trip.stopped` is set: arrived, the last boat's "can't", or the cap. */
    Stopped,

    /** The followed boat's planned departure (`P`) has come. */
    Departed,

    /** 90 minutes since On my way. */
    Cap,

    /** `Estimate from my location` (`Use my location`) is off. */
    SwitchOff,

    /** No fine, precise grant (or the device's location is off). */
    NotPrecise,

    /** `canScheduleExactAlarms()` is false: claims would outlive their truth. */
    NoExactAlarms,
}

data class GateInputs(
    val notificationPosted: Boolean,
    val channelBlocked: Boolean,
    val notificationsEnabled: Boolean,
    val located: Boolean,
    val stopped: Boolean,
    val now: Instant,
    /** `P` of the followed boat. */
    val departure: Instant,
    val startedAt: Instant,
    val switchOn: Boolean,
    val precise: Boolean,
    val exactAlarms: Boolean,
)

/**
 * Location may continue only if every condition holds; the first that doesn't is the answer.
 * Flow: docs/flows/live-countdown.md#check-that-location-may-run
 */
fun tripGate(i: GateInputs): GateStop? =
    when {
        !i.notificationPosted -> GateStop.NotificationGone
        i.channelBlocked -> GateStop.ChannelBlocked
        !i.notificationsEnabled -> GateStop.NotificationsOff
        !i.located -> GateStop.NotLocated
        i.stopped -> GateStop.Stopped
        i.now >= i.departure -> GateStop.Departed
        i.now >= i.startedAt.plus(Duration.ofMinutes(LiveTuning.TRIP_CAP_MINUTES)) -> GateStop.Cap
        !i.switchOn -> GateStop.SwitchOff
        !i.precise -> GateStop.NotPrecise
        !i.exactAlarms -> GateStop.NoExactAlarms
        else -> null
    }

/** The notification itself is gone: the trip ends, not just its location. */
val GateStop.endsTrip: Boolean get() =
    this == GateStop.NotificationGone || this == GateStop.ChannelBlocked ||
        this == GateStop.NotificationsOff
