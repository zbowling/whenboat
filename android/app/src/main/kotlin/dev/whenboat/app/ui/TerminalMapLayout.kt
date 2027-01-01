// Where each dot and name goes on the terminal picker's map: which terminals
// share a dot, and what it is called (docs/flows/terminal-picker.md). Pure: the
// map says where a place is on screen, in dp, and how wide a name is.
package dev.whenboat.app.ui

import dev.whenboat.core.engine.LabelSide
import dev.whenboat.core.engine.PICKER_APART
import dev.whenboat.core.engine.PickerArea
import dev.whenboat.core.engine.PickerCanvas
import dev.whenboat.core.engine.PickerGroup
import dev.whenboat.core.engine.PickerMark
import dev.whenboat.core.engine.PickerPoint
import dev.whenboat.core.engine.pickerGroups
import dev.whenboat.core.engine.pickerLabels
import kotlin.math.abs
import kotlin.math.hypot

/** Docks this close in degrees share one dot: no zoom takes them apart. */
private const val SAME_PLACE = 0.0005
private const val DOT = 10.0
private const val GAP = 3.0

/** The map's credit is along its lower edge: names stay above it. */
private const val CREDIT = 22.0

/** A terminal on the map, at its latitude and longitude. */
data class TerminalDot(
    val id: String,
    val lat: Double,
    val lon: Double,
    val short: String,
    /** A ferry goes there from FROM; always when FROM is being chosen. */
    val reached: Boolean = true,
)

/** What the map draws. */
data class TerminalMapUi(
    /** The ones to name first come first. */
    val dots: List<TerminalDot> = emptyList(),
    val selected: String? = null,
    /** FROM, while TO is being chosen. */
    val from: String? = null,
    /** The pairs to draw a line for. */
    val lines: List<Pair<String, String>> = emptyList(),
    /** Where the rider is: latitude and longitude. */
    val you: Pair<Double, Double>? = null,
)

/** The words on a dot that stands for more than one place. */
class TerminalMapWords(
    val two: (String, String) -> String,
    val area: (PickerArea) -> String,
)

/** The map's size in dp, and where a place is on it. */
class TerminalMapSpace(
    val width: Double,
    val height: Double,
    val at: (lat: Double, lon: Double) -> Pair<Double, Double>,
    val textWidth: (String) -> Double,
    val textHeight: Double,
)

/** One dot as drawn. */
data class DrawnDot(
    val ids: List<String>,
    val x: Double,
    val y: Double,
    /** It stands for places a closer look takes apart. */
    val many: Boolean,
    /** A ferry goes there, or it is part of the trip. */
    val open: Boolean,
    val name: String,
    /** Where the name goes; null when it has no room. */
    val side: LabelSide?,
)

private fun areaOf(id: String) = PickerArea.entries.firstOrNull { id in it.terminals } ?: PickerArea.More

/** One list per place, before the distance on screen is looked at. */
private fun places(dots: List<TerminalDot>): List<List<TerminalDot>> {
    val out = mutableListOf<MutableList<TerminalDot>>()
    for (d in dots) {
        val same = out.firstOrNull { (first) -> maxOf(abs(first.lat - d.lat), abs(first.lon - d.lon)) < SAME_PLACE }
        if (same != null) same += d else out += mutableListOf(d)
    }
    return out
}

private class Joined(
    val group: PickerGroup,
    val all: List<TerminalDot>,
    val many: Boolean,
    val open: Boolean,
    /** What it is called, and a shorter name for when that has no room. */
    val name: String,
    val shorter: String,
)

private fun joined(
    ui: TerminalMapUi,
    space: TerminalMapSpace,
    words: TerminalMapWords,
): List<Joined> {
    val places = places(ui.dots)

    // A terminal no ferry goes to never joins one that can be picked, and gives way to it.
    fun open(ds: List<TerminalDot>) = ds.any { it.reached || it.id == ui.from || it.id == ui.selected }

    fun grouped(some: List<List<TerminalDot>>) =
        pickerGroups(some.map { (d) -> space.at(d.lat, d.lon).let { (x, y) -> PickerPoint(d.id, x, y) } })
    val (can, cannot) = places.partition(::open)
    val picks = grouped(can)
    val rest = grouped(cannot).filter { g -> picks.none { hypot(it.x - g.x, it.y - g.y) < PICKER_APART } }
    return (picks + rest).map { g ->
        val here = places.filter { (d) -> d.id in g.ids }
        val leads = here.map { it.first() }
        val first = leads.first().short
        val name =
            when (leads.size) {
                1 -> first
                2 -> words.two(first, leads[1].short)
                else -> words.area(areaOf(g.ids.first()))
            }
        val all = here.flatten()
        Joined(g, all, leads.size > 1, open(all), name, first)
    }
}

/**
 * Every dot, and its name where there is room.
 * Flow: docs/flows/terminal-picker.md#name-the-dots
 */
fun drawnDots(
    ui: TerminalMapUi,
    space: TerminalMapSpace,
    words: TerminalMapWords,
): List<DrawnDot> {
    val dots = joined(ui, space, words)
    val canvas = PickerCanvas(DOT, GAP, space.width, space.height - CREDIT)
    // Names keep off the rider's dot too: it comes last, with no name of its own to place.
    val rider = listOfNotNull(ui.you?.let { (lat, lon) -> space.at(lat, lon).let { (x, y) -> PickerMark(x, y, 0.0, 0.0) } })

    fun sides(names: List<String>) =
        pickerLabels(
            dots.mapIndexed { i, d -> PickerMark(d.group.x, d.group.y, space.textWidth(names[i]), space.textHeight) } + rider,
            canvas,
        )
    val long = sides(dots.map { it.name })
    // A joined dot whose long name has no room goes by its first terminal's.
    val names = dots.mapIndexed { i, d -> if (d.many && long[i] == null) d.shorter else d.name }
    val placed = if (names == dots.map { it.name }) long else sides(names)
    return dots.mapIndexed { i, d ->
        DrawnDot(d.all.map { it.id }, d.group.x, d.group.y, d.many, d.open, names[i], placed[i])
    }
}

/** The dot a tap at [x], [y] is for, within [reach] dp. */
fun tappedDot(
    dots: List<DrawnDot>,
    x: Double,
    y: Double,
    reach: Double,
): DrawnDot? = dots.minByOrNull { hypot(it.x - x, it.y - y) }?.takeIf { hypot(it.x - x, it.y - y) <= reach }
