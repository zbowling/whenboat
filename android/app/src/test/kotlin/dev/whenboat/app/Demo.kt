package dev.whenboat.app

import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.data.DemoTimetable
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.parseInstant

/** The same synthetic snapshot the debug demo mode shows, built from the golden fixtures on disk. */
object Demo {
    val now = DemoConfig.DEFAULT_FIXED_NOW // Mon 2026-12-07 16:48 PT

    fun snapshot(config: DemoConfig = DemoConfig()): TimetableSnapshot =
        DemoTimetable.build(TestFixtures.text("scenarios/evening-12-min.json"), TestFixtures.text("boards/cases.json"), config)

    val settings = AppSettings(commutes = listOf(DemoTimetable.commute), defaultCommuteId = DemoTimetable.commute.id)

    /** A reminder armed for the 5:20 so the bell shows, as in the design study. */
    val reminder =
        ArmedReminder(
            key = "sfbay|2026-12-07|T1720|sf-ferry-building",
            region = "sfbay",
            serviceDate = "2026-12-07",
            tripId = "T1720",
            sailingId = "sfbay:2026-12-07:T1720:sf-ferry-building:alameda-seaplane",
            fromId = "sf-ferry-building",
            toId = "alameda-seaplane",
            timeZone = "America/Los_Angeles",
            scheduledDeparture = "2026-12-07T17:20:00-08:00",
            fireAt = parseInstant("2026-12-07T17:00:00-08:00").toEpochMilli(),
            accessMinutes = 15,
            marginMinutes = 5,
            sound = ReminderSound.Horn,
            exact = true,
            title = "Time to leave for the ferry",
            body = "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
            createdAt = parseInstant("2026-12-07T15:30:00-08:00").toEpochMilli(),
        )
}
