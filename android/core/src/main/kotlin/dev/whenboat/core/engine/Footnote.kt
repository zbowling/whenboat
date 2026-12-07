// The footnote under the answer, as segments from the engine (docs/domain/
// leave-time.md "Spoken answer, footnote and rows"): the plan, at most one
// location segment, the platform's own operator segment (a placeholder here),
// the attribution and the demo markers. Each segment has its spoken form.
// Pinned by labels `footnotePlans` and every scenario's footnoteSegments.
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

private fun minutes(n: Int) = if (n == 1) "$n minute" else "$n minutes"

private fun marginHeard(margin: Int) = "plus ${minutesPossessive(margin)} margin"

/** The line allowance, between the travel and the margin: ` + 8 min line`, heard `, plus 8 minutes for the line`; empty for 0. */
internal fun lineWords(line: Int) = if (line > 0) Spoken(" + $line min line", ", plus ${minutes(line)} for the line") else Spoken("", "")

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
): FootnoteSegment {
    val mode = plan.mode
    val margin = plan.marginMinutes
    val queue = lineWords(line)
    val said =
        if (mode != null) {
            val parking = plan.parkingMinutes?.takeIf { it > 0 }
            val own = plan.accessMinutes - (parking ?: 0)
            Spoken(
                "${mode.label} $own min${parking?.let { " + $it min parking" }.orEmpty()}${queue.text} + $margin min margin",
                "${mode.label} ${minutes(
                    own,
                )}${parking?.let { ", plus ${minutesPossessive(it)} parking" }.orEmpty()}${queue.spoken}, ${marginHeard(margin)}",
            )
        } else {
            val to = plan.accessTo.wire
            Spoken(
                "${plan.accessMinutes} min to the $to${queue.text} + $margin min margin",
                "${minutes(plan.accessMinutes)} to the $to${queue.spoken}, ${marginHeard(margin)}",
            )
        }
    return FootnoteSegment(FootnoteKind.Plan, said.text, said.spoken)
}

/** The plan segment from a band: `11–21 min walk from here + 5 min margin` (` + 8 min line` before the margin for a drive's). */
internal fun bandPlanSegment(
    label: Spoken,
    margin: Int,
    line: Int = 0,
): FootnoteSegment {
    val queue = lineWords(line)
    return FootnoteSegment(
        FootnoteKind.Plan,
        "${label.text}${queue.text} + $margin min margin",
        "${label.spoken}${queue.spoken}, ${marginHeard(margin)}",
    )
}

/** The platform's own segment, which each platform fills in as it always has. */
fun operatorSegment(): FootnoteSegment = FootnoteSegment(FootnoteKind.Operator, null, null)

fun attributionSegment(): FootnoteSegment =
    FootnoteSegment(FootnoteKind.Attribution, TravelAttribution.TEXT, TravelAttribution.SPOKEN, TravelAttribution.URL)

internal fun demoLocationSegment() = FootnoteSegment(FootnoteKind.Demo, "Demo location", "Demo location")

internal fun demoTableSegment() = FootnoteSegment(FootnoteKind.Demo, "Demo travel times", "Demo travel times")

internal fun noEstimateSegment() = FootnoteSegment(FootnoteKind.Here, "no estimate from here", "No estimate from here")

/** The footnote without location (surfaces that never take it): the typed plan and the operator placeholder. */
fun typedFootnote(plan: Plan): List<FootnoteSegment> = listOf(footnotePlan(plan), operatorSegment())

/**
 * The footnote as one line, `Walk 15 min + 5 min margin · Demo timetable`:
 * [operator] (the platform's own segment, or null for none) in the
 * placeholder's place.
 */
fun footnoteLine(
    segments: List<FootnoteSegment>,
    operator: String?,
): String = segments.mapNotNull { if (it.kind == FootnoteKind.Operator) operator else it.text }.joinToString(" · ")
