package dev.whenboat.app.woodstock

import dev.whenboat.app.TestFixtures
import dev.whenboat.app.data.AdvisoryState
import dev.whenboat.app.data.CachedAlerts
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.data.ShuttleDemoTimetable
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.data.WireJson
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.BrowseSettings
import dev.whenboat.app.ui.FALLBACK_ATTRIBUTION
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.model.Operator
import kotlinx.serialization.json.jsonArray
import java.time.Instant

/**
 * Woodstock's test data: the debug demo's synthetic shuttle week (built from
 * the golden fixtures, as on the emulator) with the study's example timing,
 * 8 min to each dock + 2 min margin.
 */
object ShuttleFixture {
    /** Tue 2026-12-08 5:04 PM, the approved study's light and dark screens. */
    val TUE: Instant = parseInstant("2026-12-08T17:04:00-08:00")

    /** Mon 2026-12-07 9:12 AM: no shuttle on Mondays (the study's third screen). */
    val MON: Instant = parseInstant("2026-12-07T09:12:00-08:00")

    const val ZONE = "America/Los_Angeles"

    fun snapshot(now: Instant = TUE): TimetableSnapshot =
        ShuttleDemoTimetable.build(TestFixtures.text("boards/cases.json"), DemoConfig(now))

    /** The demo week with the operator the real manifest names (service/src/regions/sfbay.ts's attribution wording). */
    fun withOperatorAttribution(now: Instant = TUE): TimetableSnapshot {
        val snap = snapshot(now)
        val operator = Operator("sfbayferry", "San Francisco Bay Ferry", "https://sanfranciscobayferry.com", FALLBACK_ATTRIBUTION)
        return snap.copy(manifest = snap.manifest!!.copy(operators = listOf(operator)))
    }

    fun settings(
        direction: ShuttleDirection = ShuttleDirection.TowardsOakland,
        toAlameda: Int = 8,
        toJackLondon: Int = 8,
        margin: Int = 2,
    ) = AppSettings(
        browse = BrowseSettings(from = direction.from, to = direction.to, marginMinutes = margin),
        minutesToTerminal = mapOf(Docks.ALAMEDA to toAlameda, Docks.JACK_LONDON to toJackLondon),
    )

    fun inputs(
        now: Instant = TUE,
        settings: AppSettings = settings(),
        clock: ClockFormat = ClockFormat.H12,
        reminders: List<ArmedReminder> = emptyList(),
        advisories: AdvisoryState = AdvisoryState(),
    ) = UiInputs(snapshot(now), settings, reminders, now, ZONE, clock, advisories = advisories)

    /** The main screen as a cold start computes it: the browse flow is empty, so the remembered direction decides. */
    fun main(inputs: UiInputs = inputs()): MainUiState = mainUiState(inputs, null)

    fun ui(inputs: UiInputs = inputs()): WoodstockUiState = woodstockUiState(main(inputs), inputs.settings, inputs.snapshot, inputs.now)

    /** An owner-written advisory on the shuttle's route, active all Tuesday (a banner only; never the answer). */
    val advisories: AdvisoryState by lazy {
        val alerts =
            WireJson
                .parseToJsonElement(
                    """
                    [{"id":"wb-woodstock-repairs","source":"whenboat","effect":"REDUCED_SERVICE","routes":["77075"],"terminals":[],
                      "header":"Woodstock runs every 44 minutes today while one engine is repaired.",
                      "description":null,"url":null,
                      "activePeriods":[{"start":"2026-12-08T06:00:00-08:00","end":"2026-12-08T22:00:00-08:00"}],
                      "updatedAt":"2026-12-08T06:00:00-08:00"}]
                    """.trimIndent(),
                ).jsonArray
        AdvisoryState(lists = mapOf("sfbay" to CachedAlerts(alerts, "\"demo\"", TUE.minusSeconds(300).toEpochMilli())))
    }
}
