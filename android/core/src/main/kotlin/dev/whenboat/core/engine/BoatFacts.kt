// A boat's own facts in Live boats: capacity, class, year, speed, builder and name.
package dev.whenboat.core.engine

import kotlinx.serialization.Serializable
import kotlin.math.roundToInt

/** `/vessels` `facts`. Null where no source gives one. */
@Serializable
data class BoatFacts(
    val people: Int? = null,
    val bikes: Int? = null,
    /** The class it was built in (`Hydrus`). */
    val `class`: String? = null,
    /** The year it began service on the Bay. */
    val since: Int? = null,
    /** Its service speed. */
    val knots: Int? = null,
    val builder: String? = null,
    /** What its name means: the string `boatFact.name.<name>`. */
    val name: String? = null,
)

/** One fact with its label, in the order shown. [id]: `class`, `since`, `carries`, `speed`, `builder` or `name`. */
data class BoatFactRow(
    val id: String,
    val label: String,
    val value: String,
)

/** [line]: the capacity in one line, null unless people and bikes are both known. */
data class BoatFactsLabel(
    val line: String?,
    val rows: List<BoatFactRow>,
)

/** Statute miles in a nautical mile. */
private const val MILES_PER_NAUTICAL_MILE = 1.15078

/**
 * A boat's facts in Live boats: its capacity in one line, and every known
 * fact with a label. A name this build has no words for is left out.
 * Pinned by service/fixtures/labels/cases.json `boatFacts`.
 *
 * Flow: docs/flows/live-boats.md#say-what-the-boat-is
 */
fun boatFacts(
    f: BoatFacts,
    lang: String = "en",
): BoatFactsLabel {
    val people = f.people
    val bikes = f.bikes
    val capacity = if (people != null && bikes != null) mapOf("people" to people, "bikes" to bikes) else null
    val values =
        listOf(
            "class" to f.`class`,
            "since" to f.since?.let { tr(lang, "boatFact.since", "year" to it) },
            "carries" to capacity?.let { trMap(lang, "boatFact.carries", it) },
            "speed" to
                f.knots?.let {
                    tr(lang, "boatFact.speed", "knots" to it, "mph" to (it * MILES_PER_NAUTICAL_MILE).roundToInt())
                },
            "builder" to f.builder,
            "name" to
                f.name
                    ?.let { "boatFact.name.$it" }
                    ?.takeIf { hasString(lang, it) }
                    ?.let { tr(lang, it) },
        )
    return BoatFactsLabel(
        line = capacity?.let { trMap(lang, "boatFact.line", it) },
        rows = values.mapNotNull { (id, value) -> value?.let { BoatFactRow(id, tr(lang, "boatFact.label.$id"), it) } },
    )
}
