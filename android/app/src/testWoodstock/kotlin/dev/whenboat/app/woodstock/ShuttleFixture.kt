package dev.whenboat.app.woodstock

import dev.whenboat.app.TestFixtures
import dev.whenboat.app.data.AdvisoryState
import dev.whenboat.app.data.CachedAlerts
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.data.DemoTravel
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.data.ShuttleDemoTimetable
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.data.WireJson
import dev.whenboat.app.here.HereState
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.here.grant
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.BrowseSettings
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.TripSeed
import dev.whenboat.app.trips.tripInput
import dev.whenboat.app.ui.FALLBACK_ATTRIBUTION
import dev.whenboat.app.ui.HereInputs
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.TripsInputs
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.mainUiState
import dev.whenboat.app.ui.tripSeed
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.chooseTrip
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.settlePick
import dev.whenboat.core.model.Coverage
import dev.whenboat.core.model.Operator
import dev.whenboat.core.model.ScheduleOperator
import kotlinx.serialization.json.jsonArray
import java.time.Instant

/**
 * Woodstock's test data: the debug demo's synthetic shuttle week (built from
 * the golden fixtures, as on the emulator) with the study's example timing,
 * 8 min to each dock + 2 min early.
 */
object ShuttleFixture {
    /** Tue 2026-12-08 5:04 PM, the study's light and dark screens. */
    val TUE: Instant = parseInstant("2026-12-08T17:04:00-08:00")

    /** Mon 2026-12-07 9:12 AM: no shuttle on Mondays (the study's third screen). */
    val MON: Instant = parseInstant("2026-12-07T09:12:00-08:00")

    const val ZONE = "America/Los_Angeles"

    fun snapshot(now: Instant = TUE): TimetableSnapshot =
        ShuttleDemoTimetable.build(TestFixtures.text("boards/cases.json"), DemoConfig(now))

    /**
     * The demo week as the real manifest describes itself, for Settings: published data, the shuttle's operator first
     * (service/src/regions/sfbay.ts's attribution wording) and another whose dates run out sooner, updated at 4:52 PM.
     */
    fun withOperatorAttribution(now: Instant = TUE): TimetableSnapshot {
        val snap = snapshot(now)
        val manifest = snap.manifest!!
        val bay = Operator("sfbayferry", "San Francisco Bay Ferry", "https://sanfranciscobayferry.com", FALLBACK_ATTRIBUTION)
        val other =
            Operator("goldengateferry", "Golden Gate Ferry", "https://www.goldengate.org/ferry/", "Timetable data from Golden Gate Ferry.")
        val ranges =
            listOf(
                ScheduleOperator(bay.id, bay.name, Coverage("2026-12-01", "2027-03-01"), realtime = true),
                ScheduleOperator(other.id, other.name, Coverage("2026-12-13", "2027-01-11"), realtime = false),
            )
        val schedule =
            manifest.schedule.copy(version = "sfbay-0c9bb157", synthetic = false, coverage = ranges.first().coverage, operators = ranges)
        return snap.copy(
            manifest = manifest.copy(schedule = schedule, operators = listOf(bay, other)),
            lastSyncAt = now.minusSeconds(720),
        )
    }

    fun settings(
        direction: ShuttleDirection = ShuttleDirection.TowardsOakland,
        toAlameda: Int = 8,
        toJackLondon: Int = 8,
        margin: Int = 2,
    ) = AppSettings.fresh().copy(
        bufferMinutes = margin,
        seed = TripSeed(direction.from, direction.to),
        terminals = mapOf(Docks.ALAMEDA to TerminalTime(toAlameda), Docks.JACK_LONDON to TerminalTime(toJackLondon)),
    )

    /** The same docks and minutes with no trip model: the shape a file from before v7 decodes to. */
    fun dockSettings(direction: ShuttleDirection = ShuttleDirection.TowardsOakland) =
        AppSettings(
            tripModel = false,
            browse = BrowseSettings(from = direction.from, to = direction.to, marginMinutes = 2),
            minutesToTerminal = mapOf(Docks.ALAMEDA to 8, Docks.JACK_LONDON to 8),
        )

    fun inputs(
        now: Instant = TUE,
        settings: AppSettings = settings(),
        clock: ClockFormat = ClockFormat.H12,
        reminders: List<ArmedReminder> = emptyList(),
        advisories: AdvisoryState = AdvisoryState(),
    ) = UiInputs(snapshot(now), settings, reminders, now, ZONE, clock, advisories = advisories)

    /** The main screen as a cold start computes it: nothing is browsed, so the remembered direction decides. */
    fun main(inputs: UiInputs = inputs()): MainUiState = mainUiState(inputs, null)

    fun ui(inputs: UiInputs = inputs()): WoodstockUiState = woodstockUiState(main(inputs), inputs.settings, inputs.snapshot, inputs.now)

    /** The demo's own spot, about 730 m south-east of Alameda Landing: a walk to the dock. */
    val aWalkAway = DemoLocation(37_784_600, -122_277_100, 10.0)

    /**
     * The trip model with location in use (precise): two fixes at [spot], 20 s
     * apart and the second [now], then the trip the engine chooses and its
     * lookup, as the app computes it. With [spot] null, no fix yet.
     */
    fun tripScene(
        spot: DemoLocation?,
        settings: AppSettings = AppSettings.fresh().copy(useLocation = true),
        now: Instant = TUE,
    ): UiInputs {
        val grant = LocationAccess.Precise.grant()
        val snapshot = snapshot(now)
        var state = HereState.Empty
        if (spot != null) {
            val first = now.minusSeconds(20)
            state = state.attempting().located(fix(spot, first), DemoTravel.table, null, first, grant)
            state = state.attempting().located(fix(spot, now), DemoTravel.table, null, now, grant)
        }
        val held = state.located()
        val choice = chooseTrip(snapshot.tripInput(now, emptyList(), settlePick(null, held, now), held, tripSeed(snapshot, settings)))
        val base =
            UiInputs(
                snapshot,
                settings,
                emptyList(),
                now,
                ZONE,
                ClockFormat.H12,
                here = HereInputs(state, LocationAccess.Precise),
                driver = DriverDefaults.of(DemoTravel.table),
                trips = TripsInputs(emptyList(), null, true, choice),
            )
        val route = mainUiState(base, null).hereRoute
        if (route != null && spot != null) state = state.lookedUp(DemoTravel.table, route, now)
        return base.copy(here = HereInputs(state, LocationAccess.Precise))
    }

    private fun fix(
        spot: DemoLocation,
        at: Instant,
    ) = Fix(spot.latE6, spot.lonE6, spot.accuracyMeters, null, at, injected = true)

    /** An WhenBoat advisory on the shuttle's route, active all Tuesday (a banner only; never the answer). */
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
