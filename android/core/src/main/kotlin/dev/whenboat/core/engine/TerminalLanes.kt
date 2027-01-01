// The bends of the lines on the terminal picker's map, so a ferry's line stays
// on the water (docs/flows/terminal-picker.md). Pinned by picker/cases.json.
@file:Suppress("MagicNumber") // Coordinates.

package dev.whenboat.core.engine

/** A latitude and a longitude. */
typealias LatLon = Pair<Double, Double>

/** From a terminal toward the city. */
internal val PICKER_LANES: Map<String, List<LatLon>> =
    mapOf(
        "larkspur" to
            listOf(
                37.938 to -122.47,
                37.9 to -122.43,
                37.83 to -122.405,
            ),
        "vallejo" to
            listOf(
                38.068 to -122.245,
                38.055 to -122.29,
                37.97 to -122.4,
                37.93 to -122.428,
                37.86 to -122.395,
                37.81 to -122.387,
            ),
        "mare-island" to
            listOf(
                38.085 to -122.262,
                38.068 to -122.245,
                38.055 to -122.29,
                37.97 to -122.4,
                37.93 to -122.428,
                37.86 to -122.395,
                37.81 to -122.387,
            ),
        "richmond" to
            listOf(
                37.895 to -122.372,
                37.84 to -122.387,
            ),
        "tiburon" to
            listOf(
                37.862 to -122.455,
                37.83 to -122.42,
            ),
        "angel-island" to
            listOf(
                37.872 to -122.438,
                37.862 to -122.452,
                37.83 to -122.42,
            ),
        "sausalito" to
            listOf(
                37.85 to -122.46,
                37.82 to -122.42,
            ),
        "oakland" to
            listOf(
                37.795 to -122.3,
                37.797 to -122.335,
            ),
        "main-street-alameda" to
            listOf(
                37.795 to -122.3,
                37.797 to -122.335,
            ),
        "alameda-seaplane" to
            listOf(
                37.77 to -122.305,
                37.768 to -122.325,
            ),
        "harbor-bay" to
            listOf(
                37.735 to -122.28,
                37.755 to -122.34,
                37.785 to -122.378,
            ),
    )

/** Toward South San Francisco from the East Bay. */
internal val PICKER_SOUTH_LANE: List<LatLon> =
    listOf(37.795 to -122.3, 37.797 to -122.335, 37.77 to -122.36, 37.69 to -122.355)
private const val SOUTH = "south-san-francisco"
internal val PICKER_CITY = listOf("sf-ferry-building", "pier-41", "pier-48")

/**
 * The bends of the line between two terminals; none when the way is straight.
 * Flow: docs/flows/terminal-picker.md#draw-the-ferries
 */
fun pickerLane(
    from: String,
    to: String,
): List<LatLon> {
    fun bends(
        end: String,
        other: String,
    ): List<LatLon>? =
        when {
            end == SOUTH && other !in PICKER_CITY -> PICKER_SOUTH_LANE
            end in PICKER_CITY -> PICKER_LANES[other]
            else -> null
        }
    return bends(to, from) ?: bends(from, to)?.reversed().orEmpty()
}
