// The saved timetable in memory (manifest, terminals, day files, realtime), which every board is
// built from. Rules: docs/flows/timetable-data.md.
package dev.whenboat.app.data

import dev.whenboat.core.engine.BuildInput
import dev.whenboat.core.engine.DateWindow
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.buildBoard
import dev.whenboat.core.engine.cachedRange
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.marked
import dev.whenboat.core.engine.pairOperators
import dev.whenboat.core.model.Coverage
import dev.whenboat.core.model.DayFile
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.Manifest
import dev.whenboat.core.model.ManifestSchedule
import dev.whenboat.core.model.RealtimeDoc
import dev.whenboat.core.model.ScheduleInfo
import dev.whenboat.core.model.ScheduleSource
import dev.whenboat.core.model.Terminal
import dev.whenboat.core.model.TerminalCatalog
import java.time.Instant
import java.time.LocalDate

const val DEFAULT_REGION = "sfbay"

/** `YYYY-MM-DD` that is a real calendar date. */
fun isIsoDate(s: String): Boolean = s.length == ISO_DATE_LENGTH && runCatching { LocalDate.parse(s) }.isSuccess

private const val ISO_DATE_LENGTH = 10
const val DEFAULT_TIME_ZONE = "America/Los_Angeles"

/** The full timetable lists today and this many days after it. */
const val TIMETABLE_DAYS_AHEAD = 7

/** Yesterday (trips past midnight) and the full timetable's days, so the panel can show every boat it lists. */
private const val MAIN_WINDOW_DAYS = TIMETABLE_DAYS_AHEAD + 2

/**
 * Everything the app knows about the timetable, read from local storage.
 * The app, the widget and the alarm receivers all build boards from this.
 */
data class TimetableSnapshot(
    val manifest: Manifest? = null,
    val catalog: TerminalCatalog? = null,
    /** Day files of the manifest's schedule version, keyed by service date. */
    val days: Map<String, DayFile> = emptyMap(),
    val realtime: RealtimeDoc? = null,
    val lastSyncAt: Instant? = null,
    val lastSyncError: String? = null,
    /**
     * What the operator's alerts call suspended: every [board] is marked with it. Set by [marked] where an answer or a
     * reminder is made; absent for what follows one boat the rider already chose (the live countdown, On my way), which
     * goes on until the boat leaves.
     */
    val suspended: SuspendedBoats? = null,
) {
    fun marked(alerts: AdvisoryState): TimetableSnapshot = copy(suspended = alerts.suspended(region))

    val region: String get() = manifest?.region ?: DEFAULT_REGION
    val timeZone: String get() = manifest?.timeZone ?: DEFAULT_TIME_ZONE
    val synthetic: Boolean get() = manifest?.schedule?.synthetic == true
    val terminals: List<Terminal> get() = catalog?.terminals.orEmpty()
    val hasData: Boolean get() = manifest != null && catalog != null

    fun terminal(id: String?): Terminal? = id?.let { i -> terminals.firstOrNull { it.id == i } }

    /**
     * The terminals a boat leaves from, in the order every picker lists them: by display name, in code-unit order
     * (never by locale). The catalog's own order is by id, which stopped matching the names with a second operator
     * (`sausalito` sorts before `sf-ferry-building`).
     */
    val boardingTerminals: List<Terminal> get() = terminals.filter { it.destinations.isNotEmpty() }.sortedBy { it.name }

    /** Where a rider can go from [from]: its listed destinations the catalog holds, by name. */
    fun destinationsFrom(from: String?): List<Terminal> =
        terminal(from)
            ?.destinations
            .orEmpty()
            .mapNotNull { terminal(it) }
            .sortedBy { it.name }

    fun today(now: Instant): String = localDate(now, timeZone)

    fun cached(now: Instant): Coverage? = cachedRange(days.keys, today(now))

    /** Dates the full timetable can list: cached, inside feed coverage, yesterday through [TIMETABLE_DAYS_AHEAD] days ahead. */
    fun browsableDates(now: Instant): List<String> {
        val feed = manifest?.schedule?.coverage
        val c = cached(now)
        if (feed == null || c == null) return emptyList()
        val start = maxOf(feed.start, c.start, addDays(today(now), -1))
        val end = minOf(feed.end, c.end, addDays(today(now), TIMETABLE_DAYS_AHEAD + 1L))
        return generateSequence(start) { addDays(it, 1) }.takeWhile { it < end }.toList()
    }

    fun board(
        fromId: String,
        toId: String,
        window: DateWindow,
        now: Instant,
    ): DepartureBoard? {
        val from = terminal(fromId)
        val to = terminal(toId)
        // A date that isn't a real calendar date (a malformed link) has no board.
        if (from == null || to == null || !isIsoDate(window.start)) return null
        val board =
            buildBoard(
                BuildInput(
                    region = region,
                    timeZone = timeZone,
                    from = from.pairTerminal(),
                    to = to.pairTerminal(),
                    feedCoverage = manifest?.schedule?.coverage,
                    operators = manifest?.schedule?.operators,
                    cached = cached(now),
                    days = days,
                    window = window,
                    realtime = realtime,
                    now = now,
                ),
            )
        // With no day file to hand, the manifest says whose timetable it is, and whether it is synthetic.
        val named = if (days.isEmpty() && manifest != null) board.copy(schedule = manifest.schedule.forPair(from, to, board)) else board
        return named.marked(suspended?.at(now).orEmpty())
    }

    /** The main-screen board: yesterday (for trips past midnight) through a week ahead. */
    fun mainBoard(
        fromId: String,
        toId: String,
        now: Instant,
    ): DepartureBoard? = board(fromId, toId, DateWindow(addDays(today(now), -1), MAIN_WINDOW_DAYS), now)

    fun dayBoard(
        fromId: String,
        toId: String,
        date: String,
        now: Instant,
    ): DepartureBoard? = board(fromId, toId, DateWindow(date, 1), now)

    /** Attribution line for the data source. */
    fun sourceName(): String? =
        when {
            manifest == null -> null
            synthetic -> null
            else -> manifest.operators.firstOrNull()?.name ?: manifest.schedule.source.name
        }
}

/** The manifest's schedule as [board] carries one: the pair's operators only, in pair order, and the board's own coverage. */
private fun ManifestSchedule.forPair(
    from: Terminal,
    to: Terminal,
    board: DepartureBoard,
): ScheduleInfo {
    val pair = pairOperators(from.pairTerminal(), to.pairTerminal())
    return ScheduleInfo(
        version = version,
        synthetic = synthetic,
        source = ScheduleSource(source.id, source.name, source.feedVersion, source.url),
        coverage = board.schedule.coverage,
        operators = operators?.let { all -> pair?.flatMap { id -> all.filter { it.id == id } } ?: all },
    )
}

/**
 * The main board's length from [date]: the board of a reminder for one of its sailings. The boats offered in the
 * place of a day's last one, or of Friday's on a weekday route, are on a later day.
 */
fun TimetableSnapshot.boardFrom(
    fromId: String,
    toId: String,
    date: String,
    now: Instant,
): DepartureBoard? = board(fromId, toId, DateWindow(date, MAIN_WINDOW_DAYS), now)

/** The same boats on the same days: realtime and sync times aside. */
internal fun TimetableSnapshot.sameTimetable(other: TimetableSnapshot): Boolean =
    manifest == other.manifest && catalog == other.catalog && days.keys == other.days.keys
