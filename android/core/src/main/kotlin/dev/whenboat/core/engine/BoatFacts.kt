// A boat's own facts in Live boats: capacity, speed, class, year and name.
package dev.whenboat.core.engine

import kotlinx.serialization.Serializable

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

/** A number a boat is known by: `400`, `people`. [id]: `people`, `bikes` or `knots`. */
data class BoatFigure(
    val id: String,
    val value: String,
    val unit: String,
)

/** A boat's facts in words. Null, or no figure, for what isn't known. */
data class BoatFactsLabel(
    /** The capacity under every boat: `400 people · 50 bikes`. */
    val line: String?,
    val figures: List<BoatFigure>,
    /** `Hydrus class, in service since 2019`. */
    val about: String?,
    /** What its name means. */
    val name: String?,
) {
    /** Nothing to say of the picked boat. */
    val isEmpty get() = figures.isEmpty() && about == null && name == null
}

/**
 * A boat's facts in Live boats: its capacity in one line, and the picked
 * boat's figures, class and year, and what its name means. A name this build
 * has no words for is left out.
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
    val hull = f.`class`
    val name = f.name?.let { "boatFact.name.$it" }
    return BoatFactsLabel(
        line = if (people != null && bikes != null) tr(lang, "boatFact.line", "people" to people, "bikes" to bikes) else null,
        figures =
            listOf("people" to people, "bikes" to bikes, "knots" to f.knots).mapNotNull { (id, n) ->
                n?.let { BoatFigure(id, it.toString(), tr(lang, "boatFact.unit.$id")) }
            },
        about =
            when {
                hull != null && f.since != null -> tr(lang, "boatFact.classSince", "class" to hull, "year" to f.since)
                hull != null -> tr(lang, "boatFact.class", "class" to hull)
                f.since != null -> tr(lang, "boatFact.since", "year" to f.since)
                else -> null
            },
        name = name?.takeIf { hasString(lang, it) }?.let { tr(lang, it) },
    )
}
