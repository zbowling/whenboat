// The footnote under the answer, as segments from the engine (docs/domain/
// leave-time.md "Spoken answer, footnote and rows"): the plan, at most one
// location segment, the platform's own operator segment (a placeholder here),
// the attribution and the demo markers. Each segment has its spoken form.
// Pinned by labels `footnotePlans` and every scenario's footnoteSegments.
@file:Suppress("TooManyFunctions") // One function per segment.

package dev.whenboat.core.engine

enum class FootnoteKind(
    val wire: String,
) {
    Plan("plan"),
    Here("here"),

    /** The platform's own segment (its timetable name or `Demo timetable`, Apple's realtime word): never filled in here. */
    Operator("operator"),
    Attribution("attribution"),
    Demo("demo"),
}

/** One footnote segment: [text] as shown and [spoken] as heard; both null for the [operator][FootnoteKind.Operator] placeholder. */
data class FootnoteSegment(
    val kind: FootnoteKind,
    val text: String?,
    val spoken: String?,
    val url: String? = null,
)

/** Where the rider's minutes take them: the terminal, or (Woodstock) the dock. */
enum class AccessTo(
    val wire: String,
) {
    Terminal("terminal"),
    Dock("dock"),
}

/** A footnote segment, shown and heard: `{n} min margin`, `{n} minutes' margin`. */
internal fun segmentWords(
    lang: String,
    key: String,
    n: Int,
) = Spoken(tr(lang, "footnote.$key", "n" to n), tr(lang, "footnote.spoken.$key", "n" to n))

/** ` + 5 min margin`, heard `, plus 5 minutes' margin`: one more part of the footnote's sum. */
internal fun plusWords(
    lang: String,
    part: Spoken,
) = Spoken(tr(lang, "footnote.plus") + part.text, tr(lang, "footnote.spoken.plus") + part.spoken)

/** The line allowance, between the travel and the margin: ` + 8 min line`, heard `, plus 8 minutes for the line`; empty for 0. */
internal fun lineWords(
    line: Int,
    lang: String = ENGLISH,
) = if (line > 0) plusWords(lang, segmentWords(lang, "line", line)) else Spoken("", "")

/** ` + 5 min margin`, heard `, plus 5 minutes' margin`. */
internal fun marginWords(
    margin: Int,
    lang: String = ENGLISH,
) = plusWords(lang, segmentWords(lang, "margin", margin))

/**
 * The typed plan: a commute window `Walk 15 min + 5 min margin` (`Drive 10 min
 * + 6 min parking + 5 min margin` when its minutes leave parking out), else
 * `10 min to the terminal + 5 min margin` (Woodstock `8 min to the dock + …`).
 * Heard `Walk 15 minutes, plus 5 minutes' margin`. With the answer's
 * sailing's line allowance ([line] minutes), ` + 8 min line` comes just
 * before the margin, heard `, plus 8 minutes for the line`.
 */
fun footnotePlan(
    plan: Plan,
    line: Int = 0,
    lang: String = ENGLISH,
): FootnoteSegment {
    val mode = plan.mode
    val rest = mutableListOf(lineWords(line, lang), marginWords(plan.marginMinutes, lang))
    val head =
        if (mode != null) {
            val parking = plan.parkingMinutes?.takeIf { it > 0 } ?: 0
            if (parking > 0) rest.add(0, plusWords(lang, segmentWords(lang, "parking", parking)))
            segmentWords(lang, "mode.${mode.wire}", plan.accessMinutes - parking)
        } else {
            segmentWords(lang, if (plan.accessTo == AccessTo.Dock) "toDock" else "toTerminal", plan.accessMinutes)
        }
    return FootnoteSegment(
        FootnoteKind.Plan,
        head.text + rest.joinToString("") { it.text },
        head.spoken + rest.joinToString("") { it.spoken },
    )
}

/** The plan segment from a band: `11–21 min walk from here + 5 min margin` (` + 8 min line` before the margin for a drive's). */
internal fun bandPlanSegment(
    label: Spoken,
    margin: Int,
    line: Int = 0,
    lang: String = ENGLISH,
): FootnoteSegment {
    val queue = lineWords(line, lang)
    val plus = marginWords(margin, lang)
    return FootnoteSegment(
        FootnoteKind.Plan,
        label.text + queue.text + plus.text,
        label.spoken + queue.spoken + plus.spoken,
    )
}

/** The platform's own segment, which each platform fills in as it always has. */
fun operatorSegment(): FootnoteSegment = FootnoteSegment(FootnoteKind.Operator, null, null)

fun attributionSegment(lang: String = ENGLISH): FootnoteSegment =
    FootnoteSegment(FootnoteKind.Attribution, tr(lang, "footnote.osm"), tr(lang, "footnote.spoken.osm"), TravelAttribution.URL)

private fun demoSegment(
    lang: String,
    key: String,
): FootnoteSegment = tr(lang, key).let { FootnoteSegment(FootnoteKind.Demo, it, it) }

internal fun demoLocationSegment(lang: String = ENGLISH) = demoSegment(lang, "footnote.demoLocation")

internal fun demoTableSegment(lang: String = ENGLISH) = demoSegment(lang, "footnote.demoTravelTimes")

internal fun noEstimateSegment(lang: String = ENGLISH) =
    FootnoteSegment(FootnoteKind.Here, tr(lang, "footnote.noEstimate"), tr(lang, "footnote.spoken.noEstimate"))

/** The footnote without location (surfaces that never take it): the typed plan and the operator placeholder. */
fun typedFootnote(
    plan: Plan,
    lang: String = ENGLISH,
): List<FootnoteSegment> = listOf(footnotePlan(plan, lang = lang), operatorSegment())

/**
 * The footnote as one line, `Walk 15 min + 5 min margin · Demo timetable`:
 * [operator] (the platform's own segment, or null for none) in the
 * placeholder's place.
 */
fun footnoteLine(
    segments: List<FootnoteSegment>,
    operator: String?,
): String = segments.mapNotNull { if (it.kind == FootnoteKind.Operator) operator else it.text }.joinToString(" · ")
