// The trip memory (docs/domain/commute-model.md "Trip memory"): what
// "remember earlier trips on the device" means, exactly. Which terminals,
// roughly when, which terminal the rider was nearest and about how many
// minutes away. Never coordinates, accuracy, a distance, a fix's time, a
// speed or a sailing id. Pure, with the injected `now`. Pinned by
// service/fixtures/trip/cases.json `recordLook`.
package dev.whenboat.core.engine

import java.time.Instant

/**
 * The shape of the trip memory (commute-model.md open question 4).
 * [NearAndEst] keeps the terminal the rider was nearest and the estimate's minutes;
 * [PairsAndTimes], the stricter alternative, drops both, and habit is then
 * keyed by FROM. The choice is [TripTuning.MEMORY_SHAPE], in one place; only
 * [NearAndEst] is pinned by fixtures.
 */
enum class MemoryShape(
    val wire: String,
) {
    NearAndEst("nearAndEst"),
    PairsAndTimes("pairsAndTimes"),
}

/** The pinned tuning (service/fixtures/trip/cases.json `constants`). */
object TripTuning {
    val MEMORY_SHAPE = MemoryShape.NearAndEst

    /** A look, and a pick, are kept this long. */
    const val KEEP_HOURS = 2L

    /** For this long after a tap, location never ends a pick. */
    const val PICK_GRACE_MINUTES = 15L
    const val NOON_MINUTES = 720
    const val EVENING_FLOOR_MINUTES = 1200
    const val WEIGHT_PICKED = 3
    const val WEIGHT_GUESSED = 0
    const val WEIGHT_LOOKED = 1
    const val SCORE_DAYS = 56L
    const val MEMORY_MAX_ENTRIES = 120

    /** A pair picked on this many of the last [NEW_HABIT_WITHIN_DATES] dates is a new habit. */
    const val NEW_HABIT_PICKS = 2
    const val NEW_HABIT_WITHIN_DATES = 14L
    const val ROUND_TO_MINUTES = 15

    /** Seeded entries go once this many real ones exist. */
    const val SEEDED_GO_AT_REAL_ENTRIES = 5

    /** Rule 5: TO is plainly nearer than FROM by more than max(3 × accuracy, 150 m)... */
    const val DIRECTION_MARGIN_ACCURACY_TIMES = 3
    const val DIRECTION_MARGIN_MIN_METERS = 150

    /** ...and TO within 20 km (farther, `nearestTerminal` calls the rider far: at neither end)... */
    const val DIRECTION_NEAR_WITHIN_METERS = 20_000

    /** ...from a fix at most 15 min old, and not more than 5 s from the future... */
    const val DIRECTION_FIX_MAX_AGE_MINUTES = 15L
    const val DIRECTION_FUTURE_TOLERANCE_SECONDS = 5L

    /**
     * ...on land, at walking pace or slower: 2 m/s (7.2 km/h, a brisk walk).
     * A bike, a car, a train or a boat under way is faster, and the rider
     * isn't waiting there.
     */
    const val DIRECTION_MOVING_ABOVE_MPS = 2.0
}

/** The largest estimate used for a trip that day: its mode, upper bound and floor, in minutes. */
data class TripEstimate(
    val mode: TravelMode,
    val hi: Int,
    val floor: Int,
)

/**
 * One remembered trip on one terminal-local [date]: these eleven fields are
 * everything stored. [firstAt] and [lastAt] are minutes of the day rounded
 * down to 15, [boatAt] rounded up. Redacted when printed: logs and crash
 * reports never carry an entry.
 */
data class TripEntry(
    val date: String,
    val near: String?,
    val from: String,
    val to: String,
    val firstAt: Int,
    val lastAt: Int,
    val boatAt: Int?,
    val picked: Boolean,
    val guessed: Boolean,
    val est: TripEstimate?,
    val seeded: Boolean,
) {
    override fun toString(): String = "TripEntry(redacted)"
}

/** An entry's key within a date. */
data class TripKey(
    val near: String?,
    val from: String,
    val to: String,
)

/**
 * One look at a trip. [boatAt] is the departure of the boat shown; [replaces],
 * sent with a picked look, names the unpicked entry this visit created for
 * the trip the pick corrects.
 */
data class TripLook(
    val near: String?,
    val from: String,
    val to: String,
    val picked: Boolean = false,
    val guessed: Boolean = false,
    val boatAt: Instant? = null,
    val est: TripEstimate? = null,
    val replaces: TripKey? = null,
) {
    override fun toString(): String = "TripLook(redacted)"
}

private const val SECONDS_PER_QUARTER = TripTuning.ROUND_TO_MINUTES * 60L

/** Minutes of the terminal's day, rounded down to the quarter hour. */
private fun quarterBefore(
    at: Instant,
    timeZone: String,
): Int {
    val t = localDateTime(at, timeZone)
    val minutes = t.hour * MINUTES_PER_HOUR.toInt() + t.minute
    return minutes - minutes % TripTuning.ROUND_TO_MINUTES
}

/** Minutes of the terminal's day, rounded up to the quarter hour: 1440 in the day's last quarter. */
private fun quarterAfter(
    at: Instant,
    timeZone: String,
): Int {
    val t = localDateTime(at, timeZone).toLocalTime()
    val seconds = t.toSecondOfDay() + if (t.nano > 0) 1L else 0L
    return (ceilDiv(seconds, SECONDS_PER_QUARTER) * TripTuning.ROUND_TO_MINUTES).toInt()
}

private fun TripEntry.matches(key: TripKey) = near == key.near && from == key.from && to == key.to

/** The stored entry and a new look at the same trip, as one entry. */
private fun TripEntry.merged(
    look: TripLook,
    at: Int,
    boatAt: Int?,
    est: TripEstimate?,
): TripEntry =
    copy(
        firstAt = minOf(firstAt, at),
        lastAt = maxOf(lastAt, at),
        // The last look's, null included.
        boatAt = boatAt,
        picked = picked || look.picked,
        guessed = guessed && look.guessed && !look.picked,
        // The larger upper bound; a look with no estimate never clears one, and an equal one keeps the stored.
        est = if (est != null && (this.est == null || est.hi > this.est.hi)) est else this.est,
        seeded = false,
    )

/** Entries past 56 days and entries dated after today go; seeded ones go once 5 real ones exist; above 120 the oldest go first. */
private fun pruned(
    entries: List<TripEntry>,
    today: String,
): List<TripEntry> {
    // Entries dated after today (a wrong device clock) go too.
    val recent = entries.filter { daysBetween(it.date, today) in 0..TripTuning.SCORE_DAYS }
    val real = recent.count { !it.seeded } >= TripTuning.SEEDED_GO_AT_REAL_ENTRIES
    val kept = if (real) recent.filter { !it.seeded } else recent
    val oldest =
        kept
            .withIndex()
            .sortedWith(compareBy({ it.value.date }, { it.index }))
            .take(maxOf(0, kept.size - TripTuning.MEMORY_MAX_ENTRIES))
            .map { it.index }
            .toSet()
    return kept.filterIndexed { i, _ -> i !in oldest }
}

/**
 * The memory after one look, at [now] in the terminal's [timeZone]. One entry
 * per (date, near, from, to); the entry a look writes or updates moves to the
 * end, so the list's order is the order of recording. A picked look removes
 * the unpicked entry of today that it [replaces][TripLook.replaces]. Then the
 * memory is pruned. Pinned by trip `recordLook`.
 * Flow: docs/flows/trip.md#remember-the-look
 */
fun recordLook(
    memory: List<TripEntry>,
    look: TripLook,
    now: Instant,
    timeZone: String,
): List<TripEntry> {
    val keeps = TripTuning.MEMORY_SHAPE == MemoryShape.NearAndEst
    val date = localDate(now, timeZone)
    val key = TripKey(look.near.takeIf { keeps }, look.from, look.to)
    val est = look.est.takeIf { keeps }
    val at = quarterBefore(now, timeZone)
    // Only a boat that leaves on this same date: tomorrow's boat is no reason to keep today's trip on screen.
    val boatAt = look.boatAt?.takeIf { localDate(it, timeZone) == date }?.let { quarterAfter(it, timeZone) }
    val replaced = look.replaces?.takeIf { look.picked && it != key }
    val others =
        memory.filterNot { e ->
            e.date == date && (e.matches(key) || (replaced != null && e.matches(replaced) && !e.picked))
        }
    val entry =
        memory.firstOrNull { it.date == date && it.matches(key) }?.merged(look, at, boatAt, est)
            ?: TripEntry(date, key.near, key.from, key.to, at, at, boatAt, look.picked, look.guessed && !look.picked, est, seeded = false)
    return pruned(others + entry, date)
}
