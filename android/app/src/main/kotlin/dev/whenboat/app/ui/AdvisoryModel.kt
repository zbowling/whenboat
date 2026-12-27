// Which advisory banner a view shows (docs/domain/advisories.md), from the
// cached GET /alerts list alone: :core selectAdvisories does the choosing.
// Pure, like the other *Model.kt files. An advisory never changes the answer,
// the rows or a reminder.
package dev.whenboat.app.ui

import dev.whenboat.app.data.AdvisoryState
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.core.engine.AdvisoryInput
import dev.whenboat.core.engine.AdvisoryItem
import dev.whenboat.core.engine.AdvisoryView
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.operatorAlerts
import dev.whenboat.core.engine.pairRouteIds
import dev.whenboat.core.engine.selectAdvisories
import dev.whenboat.core.engine.trMap
import java.time.Instant

/** One banner per view, and the list behind it. */
data class AdvisoryUi(
    val banner: AdvisoryItem,
    /** Every visible item, banner first (`Notices for this route`). */
    val list: List<AdvisoryItem>,
    /** `1 other notice`, or null. */
    val moreLabel: String?,
    /** `Alameda Bohol Circle → Jack London Water Shuttle`, under the list's title. */
    val route: String,
    /** The route as TalkBack reads it, in the engine's words (`… to …`, `… a …`). */
    val routeSpoken: String,
)

/** The banner (or none) and the next instant the selection can change without a new fetch. */
data class AdvisoryPick(
    val ui: AdvisoryUi?,
    val nextChange: Instant?,
)

/** The manifest's operator name when it lists exactly one operator, otherwise `Operator` ([ChromeWords.operator]). */
fun operatorName(
    snapshot: TimetableSnapshot,
    words: ChromeWords = ChromeWords.English,
): String =
    snapshot.manifest
        ?.operators
        ?.singleOrNull()
        ?.name ?: words.operator

fun advisoryPick(
    snapshot: TimetableSnapshot,
    advisories: AdvisoryState,
    pair: BrowseRoute,
    now: Instant,
    clock: ClockFormat,
    words: ChromeWords = ChromeWords.English,
    lang: String = ENGLISH,
): AdvisoryPick {
    val fromId = pair.from
    val toId = pair.to
    val region = snapshot.region
    val cached = advisories.list(region)
    // Operator alerts belong to the operator with realtime: off on a pair that
    // has none, and labelled with that operator's name.
    val theirs = snapshot.dayBoard(fromId, toId, snapshot.today(now), now)?.let(::operatorAlerts)
    val selection =
        selectAdvisories(
            AdvisoryInput(
                now = now,
                timeZone = snapshot.timeZone,
                clock = clock,
                operatorName = theirs?.name ?: operatorName(snapshot, words),
                // Route ids from every cached day file: the water shuttle's Monday has no trips, Sunday's names its route.
                view =
                    AdvisoryView(
                        region,
                        fromId,
                        toId,
                        pairRouteIds(snapshot.days.values, fromId, toId),
                        operatorAlerts = theirs?.show ?: true,
                    ),
                fetchedAt = advisories.fetchedAt(region),
                alerts = cached?.alerts.orEmpty(),
                dismissed = advisories.dismissed,
                lang = lang,
            ),
        )
    val banner = selection.banner ?: return AdvisoryPick(null, selection.nextChange)
    // The engine's route words, shown and heard (`route.text`, `route.spoken`), in the app's language.
    val names = mapOf("from" to snapshot.terminal(fromId)?.shortName.orEmpty(), "to" to snapshot.terminal(toId)?.shortName.orEmpty())
    val ui = AdvisoryUi(banner, selection.list, selection.moreLabel, trMap(lang, "route.text", names), trMap(lang, "route.spoken", names))
    return AdvisoryPick(ui, selection.nextChange)
}
