// How full a lot usually is (docs/domain/parking.md "Usual levels"): the level
// for a minute, and for each boat of the timetable. Pure; pinned by
// service/fixtures/parking/cases.json `text` and `rows`.
package dev.whenboat.core.engine

import dev.whenboat.core.model.ParkingDoc
import dev.whenboat.core.model.UsualLevels
import java.time.Instant
import java.time.ZoneId

/** Usual levels are dropped this many days after the last count. */
private const val USUAL_MAX_DAYS = 180L

/** The least percent taken for each band. */
private const val HALF = 50
private const val ALMOST = 80
private const val FULL = 95

internal const val HOUR = 60
private const val ROUND_DOWN = 10

/** How much of a lot is taken, in words. */
enum class ParkingBand(
    internal val usualKey: String,
    internal val wordKey: String,
) {
    Room("parking.usualRoom", "parking.bandRoom"),
    Half("parking.usualHalf", "parking.bandHalf"),
    Almost("parking.usualAlmost", "parking.bandAlmost"),
    Full("parking.usualFull", "parking.bandFull"),
}

internal fun parkingBand(percent: Int): ParkingBand =
    when {
        percent >= FULL -> ParkingBand.Full
        percent >= ALMOST -> ParkingBand.Almost
        percent >= HALF -> ParkingBand.Half
        else -> ParkingBand.Room
    }

/** The bar: how much of the lot is taken when the rider gets there. */
data class ParkingFill(
    val percent: Int,
    val band: ParkingBand,
    /** A live count; else the usual level. */
    val live: Boolean,
)

/** One hour of the chart: the fullest the lot usually is in it. */
data class ParkingHour(
    /** `6:00`, every third hour. */
    val label: String?,
    val percent: Int,
    val band: ParkingBand,
    /** The rider gets there in this hour. */
    val here: Boolean,
    val spoken: String,
)

private fun minuteOf(hm: String): Int = hm.split(":").let { (h, m) -> h.toInt() * HOUR + m.toInt() }

internal fun hourMinute(minute: Int): String = "%02d:%02d".format(java.util.Locale.ROOT, minute / HOUR, minute % HOUR)

/** A stretch a lot is full for, in minutes of the day. */
internal data class FullStretch(
    /** Rounded down to 10 minutes. */
    val from: Int,
    /** When it passes the level itself. */
    val crossing: Int,
    val until: Int,
)

/** One weekday's levels. Between two of them it rises evenly and rounds up, toward full. */
internal class UsualDay(
    val levels: UsualLevels,
) {
    private val start = minuteOf(levels.start)
    private val end = start + (levels.levels.size - 1) * levels.stepMinutes

    private val full: List<FullStretch> =
        buildList {
            var after = start
            while (true) {
                val crossing = (after..end).firstOrNull { counted(it)!! >= FULL } ?: break
                val until = (crossing..end).firstOrNull { counted(it)!! < FULL } ?: (end + 1)
                add(FullStretch(from = maxOf(after, crossing - crossing % ROUND_DOWN), crossing = crossing, until = until))
                after = until
            }
        }

    /** The stretch the lot is full for at [minute], else the next one. */
    fun fullAt(minute: Int): FullStretch? = full.firstOrNull { minute < it.until }

    private fun counted(minute: Int): Int? {
        if (minute !in start..end) return null
        val step = levels.stepMinutes
        val i = (minute - start) / step
        val past = (minute - start) % step
        val sum = levels.levels[i] * (step - past) + (levels.levels.getOrNull(i + 1) ?: 0) * past
        return (sum + step - 1) / step
    }

    /** Percent taken at a local minute of the day, or null outside the hours counted. */
    fun level(minute: Int): Int? = if (fullAt(minute)?.let { minute in it.from until it.crossing } == true) FULL else counted(minute)
}

/** How full the lot usually is at the [minute] the rider gets there. */
internal data class UsualAt(
    val day: UsualDay,
    val minute: Int,
    val percent: Int,
) {
    val band: ParkingBand get() = parkingBand(percent)

    /** When the lot is full, in minutes of the day: the stretch it is in, else the next. */
    val fullFrom: Int? get() = day.fullAt(minute)?.from
}

/**
 * How full [lot] usually is [at] an instant, or null: a weekday or an hour
 * that wasn't counted, a holiday, or a date too long after the counts (`notOn`
 * has no holidays past it).
 *
 * Flow: docs/flows/parking.md#say-how-full-it-usually-is
 */
internal fun usualAt(
    doc: ParkingDoc,
    lot: String,
    at: Instant,
): UsualAt? {
    val local = at.atZone(ZoneId.of(doc.timeZone))
    val date = local.toLocalDate().toString()
    val levels =
        doc.usual.profiles
            .firstOrNull { it.lot == lot && isoWeekday(date) in it.days }
            ?.takeUnless { date in it.notOn || daysBetween(it.to, date) > USUAL_MAX_DAYS }
            ?: return null
    val day = UsualDay(levels)
    val minute = local.hour * HOUR + local.minute
    return day.level(minute)?.let { UsualAt(day, minute, it) }
}

/** The usual level for one boat of the timetable. */
data class ParkingRow(
    val percent: Int,
    val band: ParkingBand,
    val label: String,
)

data class ParkingRows(
    /** For each boat, how full the lot usually is when the rider gets there; null where it isn't known. */
    val rows: List<ParkingRow?>,
    /** `Lot usually full from 8:10 AM`, above the row at this index; null unless a boat before it finds room. */
    val divider: Pair<Int, String>?,
    val demo: Boolean,
)

/**
 * The usual level for each boat of one day of the timetable. [ats]: when the
 * rider reaches the lot for each, in order; null for a boat they can't take.
 *
 * Flow: docs/flows/parking.md#show-it-on-the-timetable
 */
fun parkingRows(
    doc: ParkingDoc,
    terminal: String,
    ats: List<Instant?>,
    clock: ClockFormat,
    lang: String = ENGLISH,
): ParkingRows {
    val lot = doc.lots.firstOrNull { it.terminal == terminal }
    val usual = ats.map { at -> if (lot == null || at == null) null else usualAt(doc, lot.id, at) }
    val roomy = usual.indexOfFirst { it != null && it.band != ParkingBand.Full }
    val first =
        usual.withIndex().firstOrNull { (i, u) ->
            roomy in 0 until i && u?.band == ParkingBand.Full
        }
    val divider =
        first?.let { (i, u) ->
            val from = checkNotNull(u?.fullFrom)
            val start = zonedInstant(localDate(ats[i]!!, doc.timeZone), from / HOUR, from % HOUR, doc.timeZone)
            i to tr(lang, "parking.lotFullFrom", "time" to fullTime(start, doc.timeZone, clock, lang))
        }
    return ParkingRows(
        rows = usual.map { u -> u?.let { ParkingRow(it.percent, it.band, tr(lang, it.band.usualKey)) } },
        divider = divider,
        demo = doc.usual.synthetic && usual.any { it != null },
    )
}
