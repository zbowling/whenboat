// When the app may ask for a store rating (docs/flows/store-review.md):
// after something went well for a rider who has used it for a while, and
// rarely. Rules pinned by service/fixtures/review/cases.json.
package dev.whenboat.core.engine

import java.time.Duration
import java.time.Instant

/**
 * What the app remembers to know when to ask: counts and dates on this
 * device, never a route, a terminal or a boat.
 */
data class ReviewLog(
    /** The first use. */
    val since: Instant? = null,
    /** How many days the app was opened, and the last one counted (`2026-12-07`). */
    val days: Int = 0,
    val lastDay: String? = null,
    /** Leave alerts the rider has set. */
    val alerts: Int = 0,
    /** When, and in which version, the app last asked. The store never says whether it showed anything. */
    val askedAt: Instant? = null,
    val askedVersion: String? = null,
) {
    /**
     * The app was opened on [day]. A day counts once, and the first use is
     * when the rider set the app up, if that was earlier.
     * Flow: docs/flows/store-review.md#count-the-days
     */
    fun opened(
        now: Instant,
        day: String,
        setUpAt: Instant?,
    ): ReviewLog {
        val started = copy(since = since ?: minOf(setUpAt ?: now, now))
        return if (day == lastDay) started else started.copy(days = days + 1, lastDay = day)
    }
}

/** Something that went well. */
sealed interface ReviewMoment {
    /** The rider set a leave alert that tells them to go at [leaveBy]. */
    data class AlertSet(
        val leaveBy: Instant,
    ) : ReviewMoment

    /** On my way said the rider was at the terminal, for the boat that left at [departure]. */
    data class CaughtBoat(
        val departure: Instant,
    ) : ReviewMoment
}

@Suppress("MagicNumber") // Each number has its name here; the fixtures hold the same ones.
object ReviewTuning {
    val MIN_AGE: Duration = Duration.ofDays(14)

    /** The least time before leaving for the ask not to be in the way. */
    val CALM: Duration = Duration.ofMinutes(15)

    /** How long after departure the rider counts as aboard. */
    val ABOARD: Duration = Duration.ofMinutes(60)

    /** The store also limits how often it shows its card; this is the app's own limit. */
    val GAP: Duration = Duration.ofDays(120)

    /** How long the answer must have been on screen with nothing over it. */
    val SETTLE: Duration = Duration.ofSeconds(4)
}

/**
 * Whether [moment] may ask now.
 * Flow: docs/flows/store-review.md#decide-whether-to-ask
 */
fun reviewDue(
    log: ReviewLog,
    moment: ReviewMoment,
    now: Instant,
    version: String,
    settings: FeatureSettings = FeatureSettings(),
): Boolean {
    val since = log.since?.takeIf { settings.rating } ?: return false
    val regular = Duration.between(since, now) >= ReviewTuning.MIN_AGE && log.days >= settings.ratingDays
    val rested = log.askedVersion != version && (log.askedAt == null || Duration.between(log.askedAt, now) >= ReviewTuning.GAP)
    val good =
        when (moment) {
            is ReviewMoment.AlertSet -> {
                log.alerts >= settings.ratingAlerts && Duration.between(now, moment.leaveBy) >= ReviewTuning.CALM
            }

            is ReviewMoment.CaughtBoat -> {
                moment.departure <= now && Duration.between(moment.departure, now) < ReviewTuning.ABOARD
            }
        }
    return regular && rested && good
}
