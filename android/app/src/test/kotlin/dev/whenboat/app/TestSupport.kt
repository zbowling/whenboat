package dev.whenboat.app

import dev.whenboat.app.data.WireJson
import dev.whenboat.app.reminders.AlarmScheduler
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.reminders.ChannelState
import dev.whenboat.app.reminders.NotificationGate
import dev.whenboat.app.reminders.ReminderPoster
import dev.whenboat.app.reminders.ScheduleResult
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.model.DepartureBoard
import kotlinx.serialization.json.jsonObject
import java.io.File
import java.time.Duration
import java.time.Instant

/** The shared golden fixtures (service/fixtures), read by relative path. */
object TestFixtures {
    val dir: File =
        System.getProperty("whenboat.fixtures")?.let(::File)
            ?: File(System.getProperty("user.dir"), "../../service/fixtures")

    fun text(rel: String) = File(dir, rel).readText()

    fun scenarioBoard(id: String): DepartureBoard =
        WireJson.decodeFromJsonElement(
            DepartureBoard.serializer(),
            WireJson.parseToJsonElement(text("scenarios/$id.json")).jsonObject["board"]!!,
        )
}

class FakeAlarmScheduler(
    var exactAllowed: Boolean = true,
    var fail: Boolean = false,
) : AlarmScheduler {
    val alarms = linkedMapOf<String, Pair<Instant, Boolean>>()
    var scheduleCalls = 0

    override fun canScheduleExact() = exactAllowed

    override fun schedule(
        key: String,
        fireAt: Instant,
    ): ScheduleResult {
        scheduleCalls++
        if (fail) return ScheduleResult.Failed
        alarms[key] = fireAt to exactAllowed
        return if (exactAllowed) ScheduleResult.Exact else ScheduleResult.Inexact
    }

    override fun cancel(key: String) {
        alarms.remove(key)
    }
}

class FakeGate(
    var allowed: Boolean = true,
    var horn: ChannelState = ChannelState.Enabled,
    var quiet: ChannelState = ChannelState.Enabled,
    var restricted: Boolean = false,
) : NotificationGate {
    override fun notificationsAllowed() = allowed

    override fun channelState(sound: ReminderSound) = if (sound == ReminderSound.Horn) horn else quiet

    override fun backgroundRestricted() = restricted
}

class RecordingPoster : ReminderPoster {
    val leaves = mutableListOf<Pair<ArmedReminder, String>>()

    /** When each posted alert said it arrived. */
    val leftAt = mutableListOf<Instant>()
    val notices = mutableListOf<String>()

    /** The reminder each notice was posted for (its notification id says which alert it replaces). */
    val noticedFor = mutableListOf<ArmedReminder>()

    /** How long each notice's notification may stay. */
    val lasting = mutableListOf<Duration?>()

    /** The notification ids taken down. */
    val withdrawn = mutableListOf<Int>()

    /** Sounded reminders whose showing alert was pointed at a renamed sailing. */
    val retargeted = mutableListOf<ArmedReminder>()

    override fun postLeave(
        reminder: ArmedReminder,
        title: String,
        body: String,
        at: Instant,
    ) {
        leaves += reminder to body
        leftAt += at
    }

    override fun postNotice(
        reminder: ArmedReminder,
        message: String,
        lasts: Duration?,
    ) {
        notices += message
        noticedFor += reminder
        lasting += lasts
    }

    override fun withdraw(notificationId: Int) {
        withdrawn += notificationId
    }

    override fun retarget(reminder: ArmedReminder) {
        retargeted += reminder
    }
}
