// Pure presentation model: (snapshot, settings, reminders, now) → what each
// screen shows. Every answer string comes from :core; these files only add the
// small amount of chrome text (captions, footnotes) the design defines.
package dev.whenboat.app.ui

import dev.whenboat.app.Variant
import dev.whenboat.app.data.AdvisoryState
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.data.LikelyBoat
import dev.whenboat.app.data.SavedParking
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.data.likelyBoatKey
import dev.whenboat.app.here.HereState
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.here.TripSide
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.reminders.ReminderNotice
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.variant.variantRoutes
import dev.whenboat.core.engine.Answer
import dev.whenboat.core.engine.BoatLabel
import dev.whenboat.core.engine.BusyText
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ConnectionRule
import dev.whenboat.core.engine.DistanceUnits
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.EstimateKind
import dev.whenboat.core.engine.ParkingRow
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.PlanLine
import dev.whenboat.core.engine.ReminderSound
import dev.whenboat.core.engine.RowKind
import dev.whenboat.core.engine.RowStatus
import dev.whenboat.core.engine.Spoken
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripChoice
import dev.whenboat.core.engine.boatLabel
import dev.whenboat.core.engine.busyText
import dev.whenboat.core.engine.clockTime
import dev.whenboat.core.engine.estimates
import dev.whenboat.core.engine.evaluate
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.gateLabel
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.operatorLine
import dev.whenboat.core.engine.operatorWords
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.said
import dev.whenboat.core.engine.tr
import dev.whenboat.core.model.BusyDoc
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Sailing
import dev.whenboat.core.model.SailingStatus
import dev.whenboat.core.model.TelemetrySource
import dev.whenboat.core.model.Terminal
import dev.whenboat.core.model.TravelTable
import java.time.Instant

/** It is on the timetable and nothing says otherwise: not cancelled, skipped or in a suspension. */
private val Sailing.runsAsListed: Boolean get() = status == SailingStatus.Scheduled && suspension == null

/** What the rows say beyond their times: the same on the main screen and the full timetable, never the answer. */
data class RowFacts(
    val boats: Map<String, LikelyBoat> = emptyMap(),
    val parking: SavedParking? = null,
    val busy: BusyDoc? = null,
)

/** Everything a screen model is computed from. [reminders] are the ones still waiting to sound. */
data class UiInputs(
    val snapshot: TimetableSnapshot,
    val settings: AppSettings,
    val reminders: List<ArmedReminder>,
    val now: Instant,
    val deviceZone: String,
    val clock: ClockFormat,
    val notices: List<ReminderNotice> = emptyList(),
    /** Alert sounds that can't be delivered right now: notifications off (all), or that channel blocked. */
    val silencedSounds: Set<ReminderSound> = emptySet(),
    /** Battery use is restricted: no alert can sound on time (Android holds alarms until the app is opened). */
    val backgroundRestricted: Boolean = false,
    /** The cached advisory list and this device's dismissals (banners only; never the answer). */
    val advisories: AdvisoryState = AdvisoryState(),
    /**
     * The in-memory location state, for the main screen and the reminder
     * sheet only. Widgets, the tile, the live countdown, shortcuts and
     * notifications never read it: they plan with typed minutes.
     */
    val here: HereInputs? = null,
    /**
     * Rows carry the timetable arrival and the main screen the boat you're on
     * ([Variant.arrivals]: WhenBoat yes, Woodstock no).
     */
    val arrivals: Boolean = Variant.current.arrivals,
    /**
     * Each terminal's driver defaults (docs/domain/travel-time.md, "Driver
     * defaults"): the boarding-line windows every plan carries, on every
     * surface, and the usual parking the steppers start at. Not location:
     * the same numbers for every rider. Empty until read (or without a
     * table), and then every plan is the typed one.
     */
    val driver: DriverDefaults = DriverDefaults.None,
    /** Which shuttles meet a ferry (docs/domain/connections.md): the full timetable's lines only. */
    val connections: List<ConnectionRule> = emptyList(),
    /** The commute model's device side (docs/domain/commute-model.md). */
    val trips: TripsInputs = TripsInputs(),
    /** The journey line's distance units, from the phone's region (the main screen only; [deviceDistanceUnits]). */
    val units: DistanceUnits = DistanceUnits.Miles,
    /** The app's own words in its language, for pure models (never the engine's; [ChromeWords]). */
    val words: ChromeWords = ChromeWords.English,
    /**
     * The engine's language (docs/localization.md): `locale/AppLanguage.kt`
     * `currentEngineLanguage`, the same language [words] are in. Every
     * `:core` call that words something passes it.
     */
    val lang: String = ENGLISH,
    /** The boat likely to run each sailing, by [likelyBoatKey]: the timetable's column and the panel's line (docs/flows/likely-boat.md). */
    val boats: Map<String, LikelyBoat> = emptyMap(),
    /** The boat the rider picked from the rows (leave-time.md "A picked sailing"): the main screen only, in memory only. */
    val picked: PickedBoat? = null,
    /** The boats of leave alerts that have sounded, latest alert first ([heldBoats]). */
    val held: List<PickedBoat> = emptyList(),
    /** The saved parking document (docs/flows/parking.md): the main screen's line and the full timetable, never the answer. */
    val parking: SavedParking? = null,
    /** Past passenger counts (docs/flows/how-full.md): the main screen and the full timetable only, never the answer. */
    val busy: BusyDoc? = null,
    /** Both ends of the trip (docs/design/arrive-by.md): the main screen only. Null: this product or surface has neither. */
    val ends: EndsInputs? = null,
) {
    fun with(facts: RowFacts): UiInputs = copy(boats = facts.boats, parking = facts.parking, busy = facts.busy)

    /** A plan's `line` for a board from [fromId]: that terminal's windows on the timetable's clock, or null. */
    fun lineFrom(fromId: String): PlanLine? = driver.line(fromId, snapshot.timeZone)

    /** The sailing the panel shows in place of the next boat on [route]: the rider's pick, else a held boat. */
    fun panelBoat(route: RouteContext): String? = picked?.on(route) ?: held.firstNotNullOfOrNull { it.on(route) }

    /** The boat likely to run [sailing], in the timetable's words; null when none is known or it doesn't run. */
    fun boat(sailing: Sailing): BoatLabel? =
        boats[likelyBoatKey(sailing.serviceDate, sailing.tripId)]
            ?.takeIf { sailing.runsAsListed }
            ?.let { boatLabel(it.name, it.people, it.bikes, lang) }

    /** How full [sailing]'s boat usually is; null where the counts say nothing, it doesn't run, or the manifest lists none. */
    fun busy(
        sailing: Sailing,
        from: String,
        to: String,
    ): BusyText? {
        val listed =
            snapshot.manifest
                ?.links
                ?.busy != null
        val doc = busy?.takeIf { listed && sailing.runsAsListed } ?: return null
        val boat = boats[likelyBoatKey(sailing.serviceDate, sailing.tripId)]
        return busyText(doc, from, to, parseInstant(sailing.scheduledDeparture), boat?.people, boat?.bikes, lang)
    }

    /** `Gate G` on the row of a boat still to board ([state]); null where the terminal has no gates. */
    fun gate(
        sailing: Sailing,
        state: RowState,
    ): String? = sailing.gate?.takeIf { state == RowState.Catchable || state == RowState.PastLeaveTime }?.let { gateLabel(it, lang) }

    /**
     * `est. 5:30`, heard `estimated 5:30 PM`, on the row of a boat that runs
     * while its estimate is fresh and differs from the timetable; else null.
     */
    fun estimate(sailing: Sailing): Spoken? {
        val e = evaluate(sailing, now, Plan(accessMinutes = 0, marginMinutes = 0))
        val at = e.predicted?.takeIf { e.usable && e.estimate == EstimateKind.Fresh && it != e.scheduled } ?: return null
        return Spoken(
            tr(lang, "note.estimated", "note" to "", "time" to clockTime(at, snapshot.timeZone, clock)).removePrefix(ROW_DOT),
            words.estimated(fullTime(at, snapshot.timeZone, clock, lang)),
        )
    }

    /**
     * A row as TalkBack hears it, on the main screen and in the full timetable,
     * in the order of docs/design/components.md "Rows": `5:20 PM ferry, Gate G,
     * leave by 5:00 PM, estimated 5:30 PM, arrives at 5:45 PM` (the arrival only
     * when shown), then its likely boat and the parking. At the terminal, and
     * with no leave time, the status is the arrival, so the estimate comes before it.
     */
    fun spokenRow(
        ferry: String,
        row: RowStatus,
        estimate: Spoken?,
        boat: BoatLabel?,
        gate: String? = null,
        parking: ParkingRow? = null,
    ): String {
        val arrives = row.kind == RowKind.NoLeaveTime || row.kind == RowKind.AtTerminal
        val status = listOf(row.spoken, estimate?.spoken).let { if (arrives) it.reversed() else it }
        return (listOf(ferry, gate) + status + listOf(row.arrivalSpoken.takeIf { arrivals }, boat?.spoken, parking?.label))
            .filterNot { it.isNullOrEmpty() }
            .joinToString(tr(lang, "punct.spokenSeparator"))
    }
}

/**
 * The in-memory location state and the grant, for the main screen only (widgets, the tile and shortcuts never get it).
 * [table] is null until the first fix loads it, or when there is none (the state then says so).
 */
data class HereInputs(
    val state: HereState,
    val access: LocationAccess,
    val table: TravelTable? = null,
) {
    /** The travel table can say how long [mode] to [terminal] takes; one still loading counts as listing it. */
    fun lists(
        terminal: String,
        mode: TravelMode,
    ): Boolean = table?.let { t -> t.terminals[terminal]?.let { estimates(it, mode) } == true } ?: !state.noTable
}

/** A route by its two terminals. */
data class BrowseRoute(
    val from: String,
    val to: String,
) {
    /**
     * Whether this product shows the pair at all: WhenBoat any pair; Woodstock
     * only the shuttle's two directions (the flavor's `variantRoutes`). Links,
     * the stored pair and the default all pass through it, so Woodstock never
     * shows another route's answer under the shuttle's labels.
     */
    fun inProduct(): Boolean = variantRoutes?.contains(this) ?: true
}

data class RouteContext(
    val from: Terminal,
    val to: Terminal,
    val plan: Plan,
    val source: TelemetrySource,
    /** The travel rules' inputs for this route. */
    val trip: TripSide,
    /** The trip the engine chose; null off the main screen. */
    val tripChoice: TripChoice? = null,
)

/**
 * The route shown before the rider picked one: the region's default pair,
 * San Francisco Ferry Building to Alameda Seaplane Lagoon (as on Apple and the
 * web board), else San Francisco's first destination, else the first
 * terminal with one; a product with fixed routes (Woodstock) its first one the
 * timetable serves, and none rather than another route.
 */
fun defaultPair(snapshot: TimetableSnapshot): BrowseRoute? {
    variantRoutes?.let { fixed -> return fixed.firstOrNull { snapshot.serves(it) } }
    val from = snapshot.terminal("sf-ferry-building") ?: snapshot.terminals.firstOrNull { it.destinations.isNotEmpty() }
    val served = from?.destinations.orEmpty().filter { snapshot.terminal(it) != null }
    val to = "alameda-seaplane".takeIf { it in served } ?: served.firstOrNull()
    return if (from != null && to != null) BrowseRoute(from.id, to) else null
}

/**
 * The route and plan a surface shows ([tripRoute]). A pair this timetable or
 * this product doesn't have ([BrowseRoute.inProduct]) falls back to the
 * default pair, so a valid timetable is never hidden behind "No timetable yet".
 */
fun resolveRoute(
    snapshot: TimetableSnapshot,
    settings: AppSettings,
    browse: BrowseRoute?,
    now: Instant,
    driver: DriverDefaults = DriverDefaults.None,
    trips: TripsInputs = TripsInputs(),
): RouteContext? = tripRoute(snapshot, settings, browse, now, driver, trips)

/** True when [route] is a pair this timetable can answer for: both terminals known and a direct boat between them. */
fun TimetableSnapshot.serves(route: BrowseRoute): Boolean =
    terminal(route.to) != null && terminal(route.from)?.destinations?.contains(route.to) == true

/**
 * The usual time and margin for any pair from [fromId]. [line] is that
 * terminal's boarding-line windows ([UiInputs.lineFrom]); [now] in [timeZone]
 * dates today for the usual time.
 */
fun planFor(
    settings: AppSettings,
    fromId: String,
    now: Instant,
    timeZone: String,
    line: PlanLine? = null,
    trips: TripsInputs = TripsInputs(),
): Plan = tripPlan(tripSide(settings, fromId, trips, now, timeZone), settings, line)

/**
 * The footnote's operator segment, from the engine ([operatorLine]): the
 * pair's operator (`Walk 15 min + 5 min margin · Golden Gate Ferry
 * timetable`), `… usual schedule` when the answer's date is carried forward,
 * and always `Demo timetable` for synthetic data. The date is the answer's
 * sailing's service date, else today at the terminal.
 */
fun operatorFootnote(
    snapshot: TimetableSnapshot,
    board: DepartureBoard,
    answer: Answer,
    now: Instant,
    lang: String = ENGLISH,
): String {
    if (snapshot.synthetic) return operatorWords(emptyList(), synthetic = true, carriedForward = false, lang = lang)
    val sailing = answer.primary?.let { p -> board.sailings.firstOrNull { it.id == p.sailingId } }
    return operatorLine(board, sailing?.serviceDate ?: localDate(now, board.timeZone), lang)
}

/** The two stops of the main screen's trip, each its own button. */
enum class RouteStop { From, To }

/**
 * The FROM stop as heard, led by the [caption]: `Near you. From San Francisco
 * Ferry Building`. With the journey line it is the engine's [spokenFrom]
 * (`From …, 0.6 miles away in a straight line, 15 minutes' walk`).
 */
fun spokenFromStop(
    caption: String,
    from: String,
    spokenFrom: String? = null,
    lang: String = ENGLISH,
): String {
    val stop = spokenFrom ?: tr(lang, "you.from", "from" to from)
    if (caption.isEmpty()) return stop
    val heard = said(lang, caption.lowercase()).replaceFirstChar { it.uppercase() }
    return heard + tr(lang, "punct.sentenceJoin") + stop
}
