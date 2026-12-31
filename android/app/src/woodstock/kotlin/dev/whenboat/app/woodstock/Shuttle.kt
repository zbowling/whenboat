// Woodstock by WhenBoat's pure presentation model (docs/design/woodstock.md):
// the two directions of the Oakland–Alameda Water Shuttle, the dock labels,
// and what the main screen and the widget add to WhenBoat's shared models.
// Every answer string still comes from :core through those shared models.
package dev.whenboat.app.woodstock

import androidx.annotation.StringRes
import dev.whenboat.app.R
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.ChromeWords
import dev.whenboat.app.ui.FootnoteLink
import dev.whenboat.app.ui.JourneyUi
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.footnoteLinks
import dev.whenboat.app.ui.footnoteSpoken
import dev.whenboat.app.ui.planFor
import dev.whenboat.core.engine.AccessTo
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.FootnoteSegment
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.footnoteLine
import dev.whenboat.core.engine.operatorWords
import dev.whenboat.core.engine.said
import dev.whenboat.core.engine.sentences
import dev.whenboat.core.engine.typedFootnote
import java.time.Instant

/** The shuttle's two docks: terminal ids from the timetable, never looked up from a label. */
object Docks {
    const val ALAMEDA = "alameda-bohol-circle"
    const val JACK_LONDON = "jack-london-water-shuttle"

    /**
     * What riders, the operator's own shuttle timetable and the design call
     * the docks. Woodstock configuration, keyed by terminal id. The
     * reminder's words take them too (`variantNamedBoard`): the alert card and
     * the notification name the docks as the sheet's rows do.
     */
    private val labels = mapOf(ALAMEDA to "Alameda Landing", JACK_LONDON to "Jack London Square")

    /** The visible label: the table's, else the catalog's own name (a label is never invented). */
    fun label(
        id: String,
        catalogName: String?,
    ): String = labels[id] ?: catalogName ?: id

    fun label(
        snapshot: TimetableSnapshot,
        id: String,
    ): String = label(id, snapshot.terminal(id)?.name)

    /** Spoken: the label, then the official name from the data (`Alameda Landing, Alameda Bohol Circle Dock`). */
    fun spoken(
        id: String,
        catalogName: String?,
        lang: String = ENGLISH,
    ): String {
        val label = label(id, catalogName)
        return if (catalogName != null && catalogName != label) said(lang, "$label · $catalogName") else label
    }
}

/** The direction switch's two halves, leading first. */
enum class ShuttleDirection(
    /** English, for plain JVM tests; screens and the widget use [labelRes] ([label] with words). */
    val label: String,
    @StringRes val labelRes: Int,
    val from: String,
    val to: String,
) {
    TowardsOakland("Towards Oakland", R.string.towards_oakland, Docks.ALAMEDA, Docks.JACK_LONDON),
    TowardsAlameda("Towards Alameda", R.string.towards_alameda, Docks.JACK_LONDON, Docks.ALAMEDA),
    ;

    /** The label in the app's language, from [words]' resources (English without them). */
    fun label(words: ChromeWords): String = words.resources?.getString(labelRes) ?: label

    val route: BrowseRoute get() = BrowseRoute(from, to)

    companion object {
        /** The direction a pair runs in, or null for a pair that isn't the shuttle. */
        fun of(
            from: String?,
            to: String?,
        ): ShuttleDirection? = entries.firstOrNull { it.from == from && it.to == to }

        /**
         * The last choice, remembered on the device (settings.browse, which the
         * widget reads too); `Towards Oakland` on first launch and after Reset.
         */
        fun remembered(settings: AppSettings): ShuttleDirection =
            // The commute model keeps the direction as the seed (and the pick in the device file).
            settings.seed?.takeIf { settings.tripModel }?.let { of(it.from, it.to) }
                ?: of(settings.browse.from, settings.browse.to)
                ?: TowardsOakland
    }
}

/**
 * The footer: the engine's footnote ([segments], or the typed one for [plan]
 * when there is no answer), `8 min to the dock + 2 min early`, with
 * WhenBoat's `· Demo timetable` on synthetic data in the operator's place
 * (Woodstock names no operator timetable otherwise).
 */
fun dockFooter(
    plan: Plan,
    synthetic: Boolean,
    segments: List<FootnoteSegment>? = null,
    lang: String = ENGLISH,
): String =
    footnoteLine(
        segments ?: typedFootnote(plan.copy(accessTo = AccessTo.Dock), lang),
        operator = operatorWords(emptyList(), synthetic = true, carriedForward = false, lang = lang).takeIf { synthetic },
    )

/** The footer as TalkBack reads it: [dockFooter]'s segments in the engine's spoken forms. */
fun dockFooterSpoken(
    plan: Plan,
    synthetic: Boolean,
    segments: List<FootnoteSegment>? = null,
    lang: String = ENGLISH,
): String =
    footnoteSpoken(
        segments ?: typedFootnote(plan.copy(accessTo = AccessTo.Dock), lang),
        operator = operatorWords(emptyList(), synthetic = true, carriedForward = false, lang = lang).takeIf { synthetic },
        lang,
    )

/** What Woodstock's main screen shows on top of WhenBoat's shared [MainUiState]. */
data class WoodstockUiState(
    /** The shared answer, rows, notices and advisory banner, for the selected direction. */
    val main: MainUiState?,
    val direction: ShuttleDirection,
    /** FROM and TO dock labels: `Alameda Landing`, `Jack London Square`. */
    val fromLabel: String,
    val toLabel: String,
    /** The route as one element: `From Alameda Landing, Alameda Bohol Circle Dock, to Jack London Square, …`. */
    val spokenRoute: String,
    /** `8 min to the dock + 2 min early`: the rider's time to the FROM dock and Arrive early. */
    val footer: String,
    /** The footer as TalkBack reads it: the engine's spoken forms (`8 minutes to the dock, plus 2 minutes early`). */
    val footerSpoken: String = footer,
    /** The footer's links: `© OpenStreetMap contributors` → its copyright page (with a band label only). */
    val footerLinks: List<FootnoteLink> = emptyList(),
)

/** The route as one sentence; with the journey line, FROM is the engine's spokenFrom given the same dock words. */
private fun spokenRoute(
    journey: JourneyUi?,
    from: String,
    to: String,
    words: ChromeWords,
    lang: String,
): String {
    val located = journey?.takeIf { it.line != null }?.spokenFrom(from)
    val route = located?.let { words.routeSpokenFrom.format(it, to) } ?: words.dockRouteSpoken.format(from, to)
    return sentences(lang, listOf(route))
}

/**
 * The shared [main] state under the shuttle's switch, labels and footer. Only
 * a shuttle answer is ever shown under them: the shared route choice never
 * gives Woodstock another pair (`inProduct`), and an answer for one is dropped
 * here as well, leaving the honest empty panel rather than a mislabelled
 * answer. With no answer the remembered direction decides the labels.
 * [now] is the clock provider's, for the remembered direction's plan.
 */
fun woodstockUiState(
    main: MainUiState?,
    settings: AppSettings,
    snapshot: TimetableSnapshot,
    now: Instant,
    words: ChromeWords = ChromeWords.English,
    lang: String = ENGLISH,
): WoodstockUiState {
    val shown = main?.takeIf { m -> m.route == null || ShuttleDirection.of(m.route.from.id, m.route.to.id) != null }
    val route = shown?.route
    val direction = ShuttleDirection.of(route?.from?.id, route?.to?.id) ?: ShuttleDirection.remembered(settings)
    val fromName = route?.from?.name ?: snapshot.terminal(direction.from)?.name
    val toName = route?.to?.name ?: snapshot.terminal(direction.to)?.name
    val plan = route?.plan ?: planFor(settings, direction.from, direction.to, now, snapshot.timeZone).first
    return WoodstockUiState(
        main = shown,
        direction = direction,
        fromLabel = Docks.label(direction.from, fromName),
        toLabel = Docks.label(direction.to, toName),
        spokenRoute =
            spokenRoute(
                shown?.journey,
                Docks.spoken(direction.from, fromName, lang),
                Docks.spoken(direction.to, toName, lang),
                words,
                lang,
            ),
        footer = dockFooter(plan, snapshot.synthetic, shown?.answer?.footnote, lang),
        footerSpoken = dockFooterSpoken(plan, snapshot.synthetic, shown?.answer?.footnote, lang),
        footerLinks = footnoteLinks(shown?.answer?.footnote.orEmpty()),
    )
}
