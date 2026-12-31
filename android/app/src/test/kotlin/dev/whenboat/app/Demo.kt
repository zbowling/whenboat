package dev.whenboat.app

import dev.whenboat.app.data.AdvisoryState
import dev.whenboat.app.data.CachedAlerts
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.data.DemoTimetable
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.data.WireJson
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.parseInstant
import kotlinx.serialization.json.jsonArray

/** The same synthetic snapshot the debug demo mode shows, built from the golden fixtures on disk. */
object Demo {
    val now = DemoConfig.DEFAULT_FIXED_NOW // Mon 2026-12-07 16:48 PT

    fun snapshot(config: DemoConfig = DemoConfig()): TimetableSnapshot =
        DemoTimetable.build(TestFixtures.text("scenarios/evening-12-min.json"), TestFixtures.text("boards/cases.json"), config)

    /** A rider's own trip, [minutes] typed to its first terminal, `Arrive early` 5, location off. */
    fun trip(
        from: String,
        to: String,
        minutes: Int = 10,
    ): AppSettings = AppSettings.fresh().copy(seed = TripSeed(from, to), terminals = mapOf(from to TerminalTime(typedMinutes = minutes)))

    /** San Francisco to Alameda as the rider's own trip, 15 minutes typed to each terminal, `Arrive early` 5, location off. */
    val settings: AppSettings =
        AppSettings.fresh().copy(
            seed = TripSeed("sf-ferry-building", "alameda-seaplane"),
            terminals = listOf("sf-ferry-building", "alameda-seaplane").associateWith { TerminalTime(typedMinutes = 15) },
        )

    /** A commute and no trip model: the shape a file from before v7 decodes to, for the tests about commutes. */
    val commuteSettings =
        AppSettings(tripModel = false, commutes = listOf(DemoTimetable.commute), defaultCommuteId = DemoTimetable.commute.id)

    /** A reminder armed for the 5:20 so the bell shows, as in the design study: 5 minutes before its 5:00 leave time. */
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
            fireAt = parseInstant("2026-12-07T16:55:00-08:00").toEpochMilli(),
            accessMinutes = 15,
            marginMinutes = 5,
            leadMinutes = 5,
            sound = ReminderSound.Horn,
            exact = true,
            title = "Time to leave for the ferry",
            body = "Leave now for the 5:20 PM ferry from San Francisco to Alameda Seaplane.",
            createdAt = parseInstant("2026-12-07T15:30:00-08:00").toEpochMilli(),
        )

    /**
     * A cached GET /alerts list, as confirmed a few minutes before [now]: a
     * NO_SERVICE advisory scoped to the San Francisco terminal (another
     * route's boats; the demo answer is unchanged, as always), with a link,
     * and a region-wide one, so the banner shows its glyph, `Details`, `1 other notice`
     * and the attribution.
     */
    val advisories: AdvisoryState by lazy {
        val alerts =
            WireJson
                .parseToJsonElement(
                    """
                    [{"id":"wb-ssf-off","source":"whenboat","effect":"NO_SERVICE","routes":[],"terminals":["sf-ferry-building"],
                      "header":"No South San Francisco boats tonight. Other routes run as usual.",
                      "description":"The South San Francisco boat is in for repairs. SF Bay Ferry expects it back tomorrow.",
                      "url":"https://sanfranciscobayferry.com",
                      "activePeriods":[{"start":"2026-12-07T15:00:00-08:00","end":"2026-12-07T21:00:00-08:00"}],
                      "updatedAt":"2026-12-07T14:55:00-08:00"},
                     {"id":"wb-holiday-week","source":"whenboat","effect":"OTHER_EFFECT","routes":[],"terminals":[],
                      "header":"Holiday schedules start Dec 24. Check the times before you travel.","description":null,"url":null,
                      "activePeriods":[{"start":"2026-12-01T00:00:00-08:00","end":"2027-01-02T00:00:00-08:00"}],
                      "updatedAt":"2026-11-30T16:45:00-08:00"}]
                    """.trimIndent(),
                ).jsonArray
        AdvisoryState(lists = mapOf("sfbay" to CachedAlerts(alerts, "\"demo\"", now.minusSeconds(300).toEpochMilli())))
    }
}
