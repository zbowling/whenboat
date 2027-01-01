// The terminal picker's sheet: the list's sections, a row's second line, what
// the map opens on, and which dots and names fit on it
// (docs/flows/terminal-picker.md). Pinned by picker/cases.json.
package dev.whenboat.core.engine

import kotlin.math.hypot

/** A section of the picker's list. [Near] and [More] have no list of their own. */
enum class PickerArea(
    val wire: String,
    val terminals: List<String> = emptyList(),
) {
    Near("near"),
    Sf("sf", listOf("sf-ferry-building", "treasure-island", "south-san-francisco", "pier-41", "pier-48")),
    East(
        "east",
        listOf(
            "alameda-seaplane",
            "main-street-alameda",
            "harbor-bay",
            "alameda-bohol-circle",
            "oakland",
            "jack-london-water-shuttle",
        ),
    ),
    Marin("marin", listOf("sausalito", "tiburon", "tiburon-21-main", "angel-island", "larkspur")),
    North("north", listOf("richmond", "vallejo", "mare-island")),
    More("more"),
}

data class PickerSection(
    val area: PickerArea,
    val ids: List<String>,
)

/** A row names this many destinations; more are counted. */
const val PICKER_NAMES_AT_MOST = 4

/** Dots closer than this, in dp, join into one. */
const val PICKER_APART = 24.0

/**
 * The list: the near terminals in their own order, then each area's, every terminal once.
 * Flow: docs/flows/terminal-picker.md#list-the-terminals
 */
fun pickerSections(
    ids: List<String>,
    near: List<String>,
): List<PickerSection> {
    val close = near.filter { it in ids }
    val rest = ids - close.toSet()
    val known = PickerArea.entries.flatMap { it.terminals }.toSet()
    return PickerArea.entries
        .map { area ->
            PickerSection(
                area,
                when (area) {
                    PickerArea.Near -> close
                    PickerArea.More -> rest.filter { it !in known }
                    else -> rest.filter { it in area.terminals }
                },
            )
        }.filter { it.ids.isNotEmpty() }
}

/**
 * `Ferries to Oakland and Vallejo`, `Ferries to 12 terminals`, or nothing.
 * Flow: docs/flows/terminal-picker.md#say-where-the-ferries-go
 */
fun pickerGoes(
    lang: String,
    names: List<String>,
): String =
    when {
        names.isEmpty() -> ""
        names.size > PICKER_NAMES_AT_MOST -> tr(lang, "picker.goesMany", "n" to names.size)
        else -> tr(lang, "picker.goes", "names" to listOfWords(lang, names))
    }

/**
 * The terminals the map opens on.
 * Flow: docs/flows/terminal-picker.md#open-the-map
 */
fun pickerOpening(
    near: List<String>,
    from: String?,
    destinations: List<String>,
    all: List<String>,
): List<String> =
    when {
        from != null -> if (destinations.isEmpty()) all else listOf(from) + destinations
        else -> near.ifEmpty { all }
    }

data class PickerPoint(
    val id: String,
    val x: Double,
    val y: Double,
)

data class PickerGroup(
    val ids: List<String>,
    val x: Double,
    val y: Double,
)

/**
 * The dots on the map: points too close to tap apart join into one.
 * Flow: docs/flows/terminal-picker.md#join-dots-that-are-too-close
 */
fun pickerGroups(
    points: List<PickerPoint>,
    apart: Double = PICKER_APART,
): List<PickerGroup> {
    val groups = points.map { PickerGroup(listOf(it.id), it.x, it.y) }.toMutableList()
    var i = 0
    while (i < groups.size) {
        val a = groups[i]
        val j = (i + 1 until groups.size).firstOrNull { hypot(groups[it].x - a.x, groups[it].y - a.y) < apart }
        if (j == null) {
            i++
            continue
        }
        val b = groups.removeAt(j)
        val n = a.ids.size
        val m = b.ids.size
        groups[i] = PickerGroup(a.ids + b.ids, (a.x * n + b.x * m) / (n + m), (a.y * n + b.y * m) / (n + m))
        i = 0 // The joined dot has moved, so look at every pair again.
    }
    return groups
}

enum class LabelSide(
    val wire: String,
) {
    Below("below"),
    Right("right"),
    Left("left"),
    Above("above"),
}

/** A dot, and the size of its name. */
data class PickerMark(
    val x: Double,
    val y: Double,
    val w: Double,
    val h: Double,
)

/** The dot's radius, the gap to its name, and the map's size. */
data class PickerCanvas(
    val dot: Double,
    val gap: Double,
    val width: Double,
    val height: Double,
)

private class Box(
    val left: Double,
    val top: Double,
    val right: Double,
    val bottom: Double,
) {
    fun overlaps(o: Box) = left < o.right && o.left < right && top < o.bottom && o.top < bottom
}

/**
 * Where each name goes beside its dot, or null when it has no room.
 * Flow: docs/flows/terminal-picker.md#name-the-dots
 */
fun pickerLabels(
    marks: List<PickerMark>,
    canvas: PickerCanvas,
): List<LabelSide?> {
    val dot = canvas.dot
    val off = dot + canvas.gap
    val taken = marks.map { Box(it.x - dot, it.y - dot, it.x + dot, it.y + dot) }.toMutableList()
    return marks.map { m ->
        val w = m.w / 2
        val h = m.h / 2
        val sides =
            listOf(
                LabelSide.Below to Box(m.x - w, m.y + off, m.x + w, m.y + off + m.h),
                LabelSide.Right to Box(m.x + off, m.y - h, m.x + off + m.w, m.y + h),
                LabelSide.Left to Box(m.x - off - m.w, m.y - h, m.x - off, m.y + h),
                LabelSide.Above to Box(m.x - w, m.y - off - m.h, m.x + w, m.y - off),
            )
        val fit =
            sides.firstOrNull { (_, b) ->
                b.left >= 0 && b.top >= 0 && b.right <= canvas.width && b.bottom <= canvas.height && taken.none(b::overlaps)
            }
        fit?.let { taken += it.second }
        fit?.first
    }
}
