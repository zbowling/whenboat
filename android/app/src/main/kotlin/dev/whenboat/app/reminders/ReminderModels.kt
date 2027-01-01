package dev.whenboat.app.reminders

import dev.whenboat.core.engine.LiveAlert
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.SavedReminder
import dev.whenboat.core.engine.parseInstant
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.Duration
import java.time.Instant

/**
 * A "catch this boat" reminder the OS accepted. Keyed by
 * `{region}|{serviceDate}|{tripId}|{originTerminalId}`, so re-arming the same
 * sailing replaces it instead of duplicating it.
 *
 * Rules: docs/flows/reminder.md.
 */
@Serializable
data class ArmedReminder(
    val key: String,
    val region: String,
    val serviceDate: String,
    val tripId: String,
    val sailingId: String,
    val fromId: String,
    val toId: String,
    val timeZone: String,
    /** RFC 3339 timetable departure. */
    val scheduledDeparture: String,
    /** Epoch millis the alarm is set for. Only ever moves earlier. */
    val fireAt: Long,
    val accessMinutes: Int,
    val marginMinutes: Int,
    val sound: ReminderSound,
    /** False when Android could only accept an inexact alarm. */
    val exact: Boolean,
    val title: String,
    val body: String,
    val createdAt: Long,
    /**
     * The alert has been delivered. The reminder is kept (without an alarm)
     * until its boat leaves, so a cancellation after the alert still reaches
     * the rider; screens show only reminders still waiting to sound.
     */
    val sounded: Boolean = false,
    /**
     * The id its live countdown, leave alert and removal notice share
     * (LiveUpdate, AndroidReminderPoster). Taken from the key it was first
     * armed under and kept when a renamed trip re-keys it, so a notice still
     * replaces an alert posted before the rename. Reminders saved before this
     * field existed get the same value from their key.
     */
    val notificationId: Int = key.hashCode(),
    /** How long before the leave time the alert sounds; 0 for a reminder saved before the lead existed. */
    val leadMinutes: Int = 0,
    /** Set for a trip from a saved place: On my way, which follows the rider, isn't about it. */
    val fromPlace: Boolean = false,
    /** Its countdown has ended, by the rider or with its boat: it isn't started again. Setting the alert again is a new reminder. */
    val countdownEnded: Boolean = false,
) {
    /** What the engine reconciles: the saved sailing, alert instant, minutes and sound. */
    val saved: SavedReminder
        get() =
            SavedReminder(
                key = key,
                sailingId = sailingId,
                serviceDate = serviceDate,
                tripId = tripId,
                fromId = fromId,
                toId = toId,
                scheduledDeparture = parseInstant(scheduledDeparture),
                fireAt = Instant.ofEpochMilli(fireAt),
                accessMinutes = accessMinutes,
                marginMinutes = marginMinutes,
                sound = sound,
                leadMinutes = leadMinutes,
            )

    /** What the live countdown reads: the leave time the alert is for never moves later. */
    val live: LiveAlert
        get() = LiveAlert(sailingId, Instant.ofEpochMilli(fireAt), accessMinutes, marginMinutes, leadMinutes)

    /** The leave time the alert is for. */
    val leaveBy: Instant get() = Instant.ofEpochMilli(fireAt) + Duration.ofMinutes(leadMinutes.toLong())
}

@Serializable
enum class NoticeKind {
    /** The reminder was removed (cancelled, skips the stop, gone from the timetable): the message and alternatives. */
    @SerialName("removed")
    Removed,

    /** A fresh earlier estimate moved the alert earlier and the OS accepted it: the engine's confirmation and summary. */
    @SerialName("moved")
    Moved,
}

/** Something happened to a reminder that the rider must hear about. */
@Serializable
data class ReminderNotice(
    val key: String,
    val sailingId: String,
    val fromId: String,
    val toId: String,
    val message: String,
    /** Sailing ids the rider can pick explicitly. Nothing re-arms automatically. */
    val alternatives: List<String>,
    val createdAt: Long,
    val kind: NoticeKind = NoticeKind.Removed,
    /** [NoticeKind.Moved]: the engine's summary (`San Francisco → … · alert at 4:57 PM`). */
    val detail: String? = null,
    /** [NoticeKind.Removed]: the boat's timetable departure (RFC 3339). Null in one saved before this field existed. */
    val departure: String? = null,
    /** [NoticeKind.Removed]: the notification that says the same. Null in one saved before this field existed. */
    val notificationId: Int? = null,
)

@Serializable
data class ReminderState(
    val schemaVersion: Int = 1,
    val reminders: List<ArmedReminder> = emptyList(),
    val notices: List<ReminderNotice> = emptyList(),
) {
    /** Reminders still waiting to sound: what every screen, the widget and the tile show as "Reminder set". */
    val armed: List<ArmedReminder> get() = reminders.filterNot { it.sounded }
}
