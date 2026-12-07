// From commutes to the commute model (docs/domain/commute-model.md section 8,
// "Migration from today's commutes"). Pure: the v6 settings in, the v7
// settings out, with the old keys untouched. The spec's `tripFromCommutes`
// engine function and its `migration/cases.json` fixtures are NOT BUILT yet
// (fixture plan H), so this is written from the spec's table and its listed
// cases, and SettingsMigrationTest pins it here; when the fixture lands this
// file should run it.
package dev.whenboat.app.settings

import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PaceSteps
import dev.whenboat.core.engine.PaceTuning

private const val MINUTES_PER_HOUR = 60
private const val QUARTER = 15

/** `HH:MM` as minutes of the day; null for anything else. */
private fun minutesOf(hhmm: String): Int? {
    val parts = hhmm.split(":").mapNotNull { it.toIntOrNull() }
    return parts.takeIf { it.size == 2 }?.let { it[0] * MINUTES_PER_HOUR + it[1] }
}

/** The middle of a window, rounded down to the quarter hour: 06:30–10:00 is 08:15. */
private fun WindowSettings.middle(): Int {
    val a = minutesOf(start) ?: 0
    val b = minutesOf(end) ?: a
    val mid = (a + b) / 2
    return mid - mid % QUARTER
}

private val WindowSettings.ownWay: Boolean get() = mode != AccessMode.Walk && mode != AccessMode.Drive

private fun WindowSettings.time() = TerminalTime(typedMinutes = totalAccessMinutes, ownTime = ownWay, drove = mode == AccessMode.Drive)

/**
 * A leg's time to [id]. Two legs from one terminal (a second commute) keep the
 * longer time, and a drive among them keeps the boarding line: neither
 * commute's leave-by moves later. The spec's table says "fill terminals not
 * set yet"; this is its conservative reading (Spec gaps).
 */
private fun MutableMap<String, TerminalTime>.longest(
    id: String,
    time: TerminalTime,
) {
    val had = this[id]
    val longer = if (had == null || (time.typedMinutes ?: 0) > (had.typedMinutes ?: 0)) time else had
    this[id] = longer.copy(drove = time.drove || had?.drove == true)
}

/** `walk` or `drive` when every walk or drive leg agrees, else `auto`; null when no leg walks or drives. */
private fun gettingThereOf(legs: List<WindowSettings>): GettingThere? {
    val modes = legs.map { it.mode }.filter { it == AccessMode.Walk || it == AccessMode.Drive }.distinct()
    return when {
        modes.isEmpty() -> null
        modes.size > 1 -> GettingThere.Auto
        modes.single() == AccessMode.Drive -> GettingThere.Drive
        else -> GettingThere.Walk
    }
}

private fun notesOf(
    legacy: AppSettings,
    legs: List<WindowSettings>,
): List<String> =
    listOfNotNull(
        "headsUpRetired".takeIf { legacy.headsUp },
        "parking".takeIf { legacy.browse.parkingMinutes != null || legs.any { it.parkingAndWalkMinutes != null } },
        "walkTiming".takeIf { legs.any { it.walkSamplesSeconds.isNotEmpty() || it.walkPathMeters != null } },
        "labels".takeIf { legacy.commutes.isNotEmpty() },
    )

/**
 * The v7 settings for [legacy] (a v6 file's content). Already migrated
 * settings come back unchanged. The default commute becomes the seed and two
 * seeded trips (its morning at the middle of the morning window, its evening
 * at the middle of the evening one); each leg's minutes (a drive's with its
 * parking) become that terminal's typed time, a bike or bus leg's with
 * `ownTime`, a drive leg's with `drove` (it keeps the boarding line); other
 * commutes are listed as dropped, and a terminal two legs leave from keeps
 * the longer time; the browsed pair is the seed when there is no commute
 * (with a commute it is dropped: a seeded pick would outweigh the commute's
 * own trips); a browse time the rider changed is carried to both ends of the
 * browsed pair and to every other terminal with no time of its own
 * (`carriedMinutes`): it applied to every route. The buffer is the largest
 * margin the rider had anywhere (every commute leg, and the browse margin),
 * so no route's leave time moves later.
 */
@Suppress("CyclomaticComplexMethod") // The spec's migration table, row by row.
fun tripFromCommutes(legacy: AppSettings): AppSettings {
    if (legacy.tripModel) return legacy
    val default = legacy.defaultCommute
    val others = legacy.commutes.filter { it !== default }
    val legs = legacy.commutes.flatMap { listOf(it.morning, it.evening) }
    val terminals = LinkedHashMap<String, TerminalTime>()
    (listOfNotNull(default) + others).forEach {
        terminals.longest(it.home, it.morning.time())
        terminals.longest(it.work, it.evening.time())
    }
    // Woodstock's time to each dock, and a browse time the rider changed from the default.
    legacy.minutesToTerminal.forEach { (id, minutes) -> terminals.putIfAbsent(id, TerminalTime(minutes)) }
    val browsed = legacy.browse.from?.let { f -> legacy.browse.to?.let { t -> TripSeed(f, t) } }
    val carried = legacy.browse.accessMinutes.takeIf { it != PaceTuning.DEFAULT_MINUTES }
    if (browsed != null && carried != null) {
        terminals.putIfAbsent(browsed.from, TerminalTime(carried))
        terminals.putIfAbsent(browsed.to, TerminalTime(carried))
    }
    val seed = default?.let { TripSeed(it.home, it.work) } ?: browsed
    val seeded =
        listOfNotNull(
            default?.let { SeededTrip(it.home, it.work, it.morning.middle()) },
            default?.let { SeededTrip(it.work, it.home, it.evening.middle()) },
        )
    val browsingDrive = legacy.estimateFromLocation && legacy.browse.mode == AccessMode.Drive
    val getting = gettingThereOf(legs) ?: if (browsingDrive) GettingThere.Drive else null
    return legacy.copy(
        tripModel = true,
        useLocation = legacy.estimateFromLocation,
        pace = PaceSteps.DEFAULT.id,
        bufferMinutes = (legs.map { it.marginMinutes } + legacy.browse.marginMinutes).max(),
        gettingThere = (getting ?: GettingThere.DEFAULT).wire,
        gettingThereAsked = getting != null,
        terminals = terminals,
        carriedMinutes = carried,
        seed = seed,
        carryOver =
            CarryOver(
                pending = true,
                locationWasOn = legacy.estimateFromLocation,
                trips = seeded,
                dropped = others.map { it.name.ifBlank { "${it.home} ⇄ ${it.work}" } },
                notes = notesOf(legacy, legs),
            ),
    )
}
