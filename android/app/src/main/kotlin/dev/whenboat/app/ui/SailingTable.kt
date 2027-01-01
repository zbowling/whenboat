// The timetable as a table (docs/design/components.md "Rows"), on the main
// screen and in the full timetable: Leave, Departs, Arrives and, when a listed
// row has one, Likely boat. At accessibility font sizes three times don't fit
// side by side, so each row is its time and its words, which say what the
// heads would.
package dev.whenboat.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import dev.whenboat.app.Variant
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.BoatLabel
import dev.whenboat.core.engine.BusyRow
import dev.whenboat.core.engine.ParkingRow
import dev.whenboat.core.engine.TableCells
import dev.whenboat.core.engine.tr

/** Which columns a table has besides Departs. */
data class TableColumns(
    /** A row has a likely boat. */
    val boats: Boolean,
    /** A row says how full its boat usually is, in the boat's column. */
    val busy: Boolean = false,
    val leaves: Boolean = true,
    val arrivals: Boolean = Variant.current.arrivals,
) {
    val boatColumn: Boolean get() = boats || busy

    /** That column's head: `Likely boat`, or `How full` where no boat is known. */
    val boatHead: String?
        get() =
            when {
                boats -> "table.boat"
                busy -> "busy.head"
                else -> null
            }
}

/**
 * The columns for these [rows]: the boat's only when one of them has a likely
 * boat or says how full it usually is. Without arrivals (Woodstock), Leave only when one of them has a time
 * to leave: at the dock none does.
 */
internal fun tableColumns(
    rows: List<TableLine>,
    arrivals: Boolean = Variant.current.arrivals,
) = TableColumns(
    boats = rows.any { it.boat != null },
    busy = rows.any { it.busy != null },
    leaves = arrivals || rows.any { it.cells.leave != null },
    arrivals = arrivals,
)

/** One sailing as the table draws it. */
data class TableLine(
    val departs: String,
    val cells: TableCells,
    /** Under the departure: the day when no heading says it, a fresh estimate, the gate. */
    val notes: List<String>,
    val boat: BoatLabel?,
    /** The row's words and arrival, drawn instead of the columns at accessibility font sizes. */
    val status: String,
    val arrival: String?,
    val state: RowState,
    val selected: Boolean = false,
    val connection: String? = null,
    val bell: ImageVector? = null,
    /** How full the lot usually is for this boat; the full timetable only. */
    val parking: ParkingRow? = null,
    /** How full the boat usually is, under its name. */
    val busy: BusyRow? = null,
)

internal fun RowUi.line() =
    TableLine(
        departs = cells.departs,
        cells = cells,
        notes = listOfNotNull(estimate, gate),
        boat = boat,
        status = leave,
        arrival = arrival,
        state = state,
        selected = selected,
        busy = busy,
        bell = reminderIcon(reminderAt != null, reminderDelivery),
    )

internal fun TimetableRowUi.line() =
    TableLine(
        departs = cells.departs,
        cells = cells,
        notes = listOfNotNull(day, estimate, gate),
        boat = boat,
        status = middle,
        arrival = arrival,
        state = state,
        selected = selected,
        connection = connection?.keepPhrasesTogether(connectionPlaces),
        parking = parking,
        busy = busy,
        bell = reminderIcon(reminderAt != null, reminderDelivery),
    )

private const val NO_TIME = "–"

/** A time column's share of the width beside the boat; without a boat the times share it in thirds. */
private const val TIME_SHARE = 0.22f
private const val TIMES_ALONE = 3

/** The day period's size beside its time's digits. */
private val PERIOD_SIZE = 0.6875.em
private val DIGITS = Regex("[\\d:]+")

/** Narrower than this many of the row's text sizes, the boat takes a line of its own under the times. */
private const val BOAT_BESIDE_EMS = 17.5f
private val COLUMN_GAP = 8.dp
private val LINE_GAP = 3.dp

@Composable
private fun largeText(): Boolean = LocalDensity.current.fontScale >= ACCESSIBILITY_FONT_SCALE

/** The columns: one to three times, the boat when [table] has it, then the bell. */
@Composable
private fun Columns(
    table: TableColumns,
    content: @Composable () -> Unit,
) {
    val em =
        with(LocalDensity.current) {
            WB.type.rowTime.fontSize
                .toPx()
        }
    val times = listOf(table.leaves, true, table.arrivals).count { it }
    Layout(content, Modifier.fillMaxWidth()) { cells, constraints ->
        val width = constraints.maxWidth
        val inner = (width - Space.rowTrailingColumn.roundToPx()).coerceAtLeast(0)
        val under = table.boatColumn && width < em * BOAT_BESIDE_EMS
        val time = if (table.boatColumn && !under) (width * TIME_SHARE).toInt() else inner / TIMES_ALONE
        val gap = COLUMN_GAP.roundToPx()

        fun span(i: Int): IntRange =
            when {
                i < times -> i * time until (i + 1) * time - gap
                i < cells.lastIndex -> (if (under) 0 else times * time) until inner
                else -> inner until width
            }
        val placed =
            cells.mapIndexed { i, cell ->
                val w = span(i).let { it.last - it.first + 1 }.coerceAtLeast(0)
                cell.measure(Constraints.fixedWidth(w))
            }
        val beside = placed.filterIndexed { i, _ -> !under || i != times }
        val line = beside.maxOf { it.height }
        val boat = if (under) placed[times].height else 0
        val boatTop = line + LINE_GAP.roundToPx()
        layout(width, if (boat > 0) boatTop + boat else line) {
            placed.forEachIndexed { i, p ->
                p.placeRelative(span(i).first, if (under && i == times) boatTop else (line - p.height) / 2)
            }
        }
    }
}

/** The day over its rows on the main screen: `Today`, `Tomorrow`. */
@Composable
internal fun TableDay(
    day: String,
    modifier: Modifier = Modifier,
) {
    Text(day, modifier.padding(bottom = 7.dp).semantics { heading() }, style = WB.type.remind, color = WB.colors.ink)
}

/**
 * The column heads. Hidden from TalkBack: every row says its times with what
 * they are.
 *
 * Flow: docs/flows/likely-boat.md#show-it-as-a-guess
 */
@Composable
internal fun TableHead(
    table: TableColumns,
    modifier: Modifier = Modifier,
    /** The columns for the rows under these heads alone, which name the boat's; with nothing in it, it is unnamed. */
    day: TableColumns = table,
    /** The third column: when the boat arrives, or when the rider is there. */
    arrives: String = "table.arrives",
) {
    if (largeText()) return
    val lang = rememberEngineLanguage()

    @Composable
    fun Head(key: String) = Text(tr(lang, key), style = WB.type.footnote, color = WB.colors.ink2)
    Column(modifier.clearAndSetSemantics {}) {
        Columns(table) {
            if (table.leaves) Head("table.leave")
            Head("table.departs")
            if (table.arrivals) Head(arrives)
            if (table.boatColumn) day.boatHead?.let { Head(it) } ?: Box(Modifier)
            Box(Modifier)
        }
        Box(Modifier.padding(top = 7.dp)) { Hairline() }
    }
}

/**
 * One sailing in the table's columns, then a line under them for the row's
 * own words (`past leave time`) and its connection line. The caller's node
 * says it all to TalkBack. [stackedTime]: the time column's width at
 * accessibility font sizes ([stackedTimeWidth]).
 */
@Composable
internal fun TableRow(
    row: TableLine,
    table: TableColumns,
    stackedTime: Dp,
) {
    // Past leave time is bold ink2; cancelled / skips stop is ink2 struck through; the word always shows.
    val muted = row.state != RowState.Catchable
    val struck = row.state == RowState.Cancelled || row.state == RowState.SkipsStop
    val large = largeText()

    @Composable
    fun Departs() = Time(row.departs, WB.type.rowTime, if (muted) WB.colors.ink2 else WB.colors.ink, row.notes, struck)

    @Composable
    fun Under(
        text: String,
        style: TextStyle,
    ) = Text(text, Modifier.padding(end = Space.rowTrailingColumn), style = style, color = WB.colors.ink2)
    Column {
        Column(
            Modifier.fillMaxWidth().heightIn(min = Space.rowHeight).padding(vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(LINE_GAP, Alignment.CenterVertically),
        ) {
            val leaveStyle = if (row.selected) WB.type.rowLeaveSelected else WB.type.rowLeave
            val leaveColor = if (row.selected) WB.colors.ink else WB.colors.ink2
            if (large) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.width(stackedTime)) { Departs() }
                    RowWords(row.status, row.arrival, style = leaveStyle, color = leaveColor, modifier = Modifier.weight(1f))
                    Bell(row.bell, Modifier.width(Space.rowTrailingColumn))
                }
                if (row.boat != null || row.busy != null) {
                    // No column head says it at these sizes.
                    Under(tr(rememberEngineLanguage(), if (row.boat == null) "busy.head" else "table.boat"), WB.type.footnote)
                    BoatCell(row.boat, row.busy)
                }
            } else {
                Columns(table) {
                    if (table.leaves) Time(row.cells.leave, leaveStyle, leaveColor)
                    Departs()
                    if (table.arrivals) {
                        Time(row.cells.arrives?.time, WB.type.rowLeave, WB.colors.ink2, listOfNotNull(row.cells.arrives?.day))
                    }
                    if (table.boatColumn) BoatCell(row.boat, row.busy)
                    Bell(row.bell)
                }
                row.cells.words?.let { Under(it.forWrapping(), WB.type.zoneNote) }
            }
            row.parking?.let { Lot(it) }
            row.connection?.let { Under(it, WB.type.footnote) }
        }
        Hairline()
    }
}

/** A small bar and its words; the words go under it when they don't fit beside it. */
@Composable
private fun Lot(parking: ParkingRow) {
    FlowRow(
        Modifier.padding(top = 2.dp, end = Space.rowTrailingColumn),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        FillBar(parking.percent, Modifier.width(96.dp), height = 8.dp)
        Text(parking.label, style = WB.type.footnote, color = WB.colors.ink2)
    }
}

/** A time with its day period smaller than its digits, on whichever side the language writes it (`5:00 PM`, `下午5:00`). */
internal fun withPeriod(time: String): AnnotatedString =
    buildAnnotatedString {
        append(time)
        val digits = DIGITS.find(time)?.range ?: return@buildAnnotatedString
        addStyle(SpanStyle(fontSize = PERIOD_SIZE), 0, digits.first)
        addStyle(SpanStyle(fontSize = PERIOD_SIZE), digits.last + 1, time.length)
    }

/** A time, or a dash when the row has none, with [notes] under it. A long day period (`p. m.`) goes under its time where it doesn't fit. */
@Composable
private fun Time(
    text: String?,
    style: TextStyle,
    color: Color,
    notes: List<String> = emptyList(),
    struck: Boolean = false,
) {
    Column {
        Text(
            withPeriod(text ?: NO_TIME),
            style = if (struck) style.copy(textDecoration = TextDecoration.LineThrough) else style,
            color = color,
            maxLines = 2,
        )
        notes.forEach { Text(it, Modifier.padding(top = 2.dp), style = WB.type.footnote, color = WB.colors.ink2) }
    }
}

@Composable
private fun Bell(
    icon: ImageVector?,
    modifier: Modifier = Modifier,
) {
    Box(modifier, contentAlignment = Alignment.CenterEnd) {
        if (icon != null) Icon(icon, contentDescription = null, tint = WB.colors.blue, modifier = Modifier.size(20.dp))
    }
}

/**
 * The likely boat: its name, then how full it usually is, or the most people
 * and bikes it carries where the past counts say nothing. Empty on a row with neither.
 *
 * Flow: docs/flows/how-full.md#show-it-on-every-row
 */
@Composable
private fun BoatCell(
    boat: BoatLabel?,
    busy: BusyRow?,
) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        boat?.let { Text(it.name, style = WB.type.note, color = WB.colors.ink) }
        if (busy != null) {
            BusyCell(busy)
            return@Column
        }
        if (boat == null) return@Column
        val people = boat.people ?: return@Column
        val bikes = boat.bikes ?: return@Column
        Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
            Count(people, WhenBoatIcons.Person)
            Count(bikes, WhenBoatIcons.Bike)
        }
    }
}

@Composable
private fun Count(
    n: String,
    icon: ImageVector,
) {
    val style = WB.type.zoneNote.copy(fontFeatureSettings = WB.type.rowTime.fontFeatureSettings)
    val size = with(LocalDensity.current) { style.fontSize.toDp() } * 1.1f
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Icon(icon, contentDescription = null, tint = WB.colors.ink2, modifier = Modifier.size(size))
        Text(n, style = style, color = WB.colors.ink2, softWrap = false)
    }
}

/** At accessibility font sizes, the time column: 64 dp, or as wide as the widest time or the note under it. */
@Composable
internal fun stackedTimeWidth(rows: List<TableLine>): Dp {
    if (!largeText()) return Space.rowTimeColumn
    val measurer = rememberTextMeasurer()

    fun widest(
        texts: List<AnnotatedString>,
        style: TextStyle,
    ) = texts.distinct().maxOfOrNull { measurer.measure(it, style, softWrap = false).size.width } ?: 0
    val px =
        maxOf(
            widest(
                rows.map {
                    withPeriod(it.departs)
                },
                WB.type.rowTime,
            ),
            widest(rows.flatMap { it.notes }.map(::AnnotatedString), WB.type.footnote),
        )
    return maxOf(Space.rowTimeColumn, with(LocalDensity.current) { px.toDp() } + 16.dp)
}
