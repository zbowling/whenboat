// What widgets and the tile follow (docs/domain/commute-model.md section 7,
// "Widgets, the watch and the Mac"): the trip the app would show with no
// location, now and at each instant a clock rule turns it, with the usual
// time to each from-terminal. Terminal ids, minutes and a mode: never a
// coordinate, a distance or a fix time. NOT YET PINNED by a fixture (the
// `decision` cases of fixture plan C aren't in trip/cases.json): built from
// the pinned [chooseTrip], [settlePick] and [usualMinutes] only.
package dev.whenboat.core.engine

import java.time.Instant

/** One leg: from [at], the trip [from] → [to] with the usual [minutes] to [from]; [mode] only for a learned time. */
data class DecisionLeg(
    val at: Instant,
    val from: String,
    val to: String,
    val minutes: Int,
    val mode: TravelMode?,
) {
    /** Never printed: a leg is the rider's trip and their minutes to its terminal. */
    override fun toString(): String = "DecisionLeg(redacted)"
}

data class Decision(
    val madeAt: Instant,
    val timeline: List<DecisionLeg>,
) {
    override fun toString(): String = "Decision(redacted)"

    /** The last leg whose `at` is at or before [now]; the last leg stays until the app decides again. */
    fun legAt(now: Instant): DecisionLeg? = timeline.lastOrNull { it.at <= now } ?: timeline.firstOrNull()
}

const val DECISION_MAX_LEGS = 4

/**
 * [chooseTrip] with no located terminal at `input.now`, then again at each
 * `nextChange`, at most four legs. `minutes` is [usualMinutes], never a live
 * estimate.
 */
fun tripDecision(
    input: TripInput,
    settings: TimingSettings,
    pace: String?,
): Decision {
    val legs = mutableListOf<DecisionLeg>()
    var at: Instant? = input.now
    var steps = 0
    while (at != null && legs.size < DECISION_MAX_LEGS && steps < DECISION_MAX_LEGS * 2) {
        steps++
        val choice = chooseTrip(input.copy(now = at, located = null, trip = null, pick = settlePick(input.pick, null, at)))
        val from = choice.from
        val to = choice.to
        if (from == null || to == null) break
        val last = legs.lastOrNull()
        if (last == null || last.from != from || last.to != to) {
            val usual = usualMinutes(from, settings, input.memory, pace, input.now, input.timeZone)
            legs += DecisionLeg(at, from, to, usual.minutes, usual.mode)
        }
        at = choice.nextChange?.takeIf { it > at }
    }
    return Decision(input.now, legs)
}
