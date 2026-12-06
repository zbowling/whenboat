package dev.whenboat.app.reminders

import dev.whenboat.core.engine.ReminderSound
import kotlinx.serialization.Serializable

/**
 * A "catch this boat" reminder the OS accepted. Keyed by
 * `{region}|{serviceDate}|{tripId}|{originTerminalId}`, so re-arming the same
 * sailing replaces it instead of duplicating it.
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
)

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
)

@Serializable
data class ReminderState(
    val schemaVersion: Int = 1,
    val reminders: List<ArmedReminder> = emptyList(),
    val notices: List<ReminderNotice> = emptyList(),
)
