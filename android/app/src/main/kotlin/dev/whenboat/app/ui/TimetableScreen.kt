// The full timetable (docs/design/components.md): title, the short route, then
// one section per service date with every sailing as a row of the table
// (SailingTable.kt). No chips, no cards: headers are small uppercase labels marked as headings. For the
// shuttle towards Oakland a row may carry WhenBoat's connection line, with the
// note once above the list (docs/domain/connections.md).
package dev.whenboat.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.NARROW_WIDTH
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import kotlinx.coroutines.flow.first

@Composable
fun TimetableScreen(
    state: TimetableUiState,
    onBack: (() -> Unit)?,
    /** A tap on a boat the main screen can show; null when no tap does anything. */
    onRow: ((sailingId: String) -> Unit)?,
    advisoryActions: AdvisoryActions = AdvisoryActions(),
    centerOn: String? = null,
    focus: String? = null,
) {
    // Beside the answer (TwoColumns.kt, no Back): the answer's banner serves both columns.
    val beside = onBack == null
    val width =
        with(LocalDensity.current) {
            LocalWindowInfo.current.containerSize.width
                .toDp()
        }
    val gutter = if (width <= NARROW_WIDTH) Space.gutterNarrow else Space.gutter
    val rows = remember(state) { state.sections.flatMap { it.rows } }
    val lines = remember(rows) { rows.map { it.line() } }
    val table = tableColumns(lines)
    val timeWidth = stackedTimeWidth(lines)
    // Items before the sections: the title block, the advisory banner and the connections note.
    // Each section is a header item, then its rows.
    val advisory = state.advisory.takeIf { !beside }
    val lead = 1 + (if (advisory != null) 1 else 0) + (if (state.connectionsNote != null) 1 else 0)
    val focusIndex =
        remember(state) {
            var i = lead
            for (s in state.sections) {
                if (s.date == state.focusDate) break
                i += 1 + s.rows.size + (if (s.message != null) 1 else 0)
            }
            i
        }
    val list = rememberLazyListState()
    // Opened for one boat, the list shows its row; for a day, or a boat that has gone from the list, that day.
    val focused = focus.takeIf { id -> rows.any { it.sailingId == id } }
    LaunchedEffect(state.focusDate) { if (!beside && focused == null && focusIndex > lead) list.scrollToItem(focusIndex) }
    if (beside || focused != null) KeepCentered(list, state, if (beside) centerOn else focused, lead)
    val pane = stringResource(R.string.timetable)
    Column(
        Modifier
            .fillMaxSize()
            .background(WB.colors.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            // TalkBack says the screen it opened, not just "Back".
            .semantics { paneTitle = pane },
    ) {
        if (onBack != null) {
            Row(Modifier.fillMaxWidth().padding(start = gutter - 12.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack, modifier = Modifier.size(Space.target)) {
                    Icon(WhenBoatIcons.Back, contentDescription = stringResource(R.string.back), tint = WB.colors.blue)
                }
            }
        } else {
            Spacer(Modifier.height(Space.target))
        }
        LazyColumn(Modifier.fillMaxSize(), state = list) {
            item {
                val pair = stringResource(R.string.trip_row_pair_spoken, state.fromName, state.toName)
                Column(Modifier.padding(horizontal = gutter).padding(bottom = 8.dp)) {
                    Text(stringResource(R.string.timetable), Modifier.semantics { heading() }, style = WB.type.title, color = WB.colors.ink)
                    Text(
                        state.subtitle,
                        Modifier.padding(top = 2.dp).semantics { contentDescription = pair },
                        style = WB.type.stopName.copy(fontWeight = WB.type.body.fontWeight),
                        color = WB.colors.ink2,
                    )
                    if (state.demo) {
                        Text(
                            stringResource(R.string.demo_marker),
                            Modifier.padding(top = 4.dp),
                            style = WB.type.footnote,
                            color = WB.colors.ink2,
                        )
                    }
                    // Whose delays and cancellations the rows show.
                    state.realtimeCredit?.let { credit ->
                        FootnoteText(
                            credit.text,
                            credit.spoken,
                            listOf(credit),
                            style = WB.type.footnote,
                            color = WB.colors.ink2,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    }
                }
            }
            // One advisory banner, above the list (never part of the rows).
            advisory?.let { banner -> item(key = "advisory") { AdvisoryBanner(banner, gutter, advisoryActions) } }
            // Once, before the first section and so before any label (connections.md, The note): whose reading it is.
            state.connectionsNote?.let { note ->
                item(key = "connections-note") {
                    Text(note, Modifier.padding(horizontal = gutter).padding(top = 4.dp), style = WB.type.footnote, color = WB.colors.ink2)
                }
            }
            state.sections.forEach { section ->
                item(key = "h-${section.date}") {
                    Column(Modifier.padding(horizontal = gutter).padding(top = 24.dp)) {
                        Label(section.header, Modifier.padding(bottom = 4.dp).semantics { heading() })
                        if (section.demoParking) {
                            val demo = stringResource(R.string.demo_marker_short)
                            Text(demo, Modifier.padding(bottom = 4.dp), style = WB.type.footnote, color = WB.colors.ink2)
                        }
                        section.howFull?.let { note ->
                            val demo = stringResource(R.string.demo_marker_short).takeIf { section.demoBusy }
                            Text(
                                listOfNotNull(note, demo).joinToString(" · "),
                                Modifier.padding(bottom = 4.dp),
                                style = WB.type.zoneNote,
                                color = WB.colors.ink2,
                            )
                        }
                        if (section.rows.isNotEmpty()) {
                            TableHead(table, Modifier.padding(top = 4.dp), day = tableColumns(section.rows.map { it.line() }))
                        }
                    }
                }
                section.message?.let { msg ->
                    item(key = "m-${section.date}") {
                        Text(
                            msg,
                            Modifier.padding(horizontal = gutter).padding(vertical = 12.dp),
                            style = WB.type.rowLeave,
                            color = WB.colors.ink2,
                        )
                    }
                }
                items(section.rows, key = { it.sailingId }) { row ->
                    TimetableRow(row, table, gutter, timeWidth, focused = row.sailingId == focused, onRow?.let { { it(row.sailingId) } })
                }
            }
            item { Box(Modifier.heightIn(min = 32.dp)) }
        }
    }
}

/**
 * The list keeps one boat ([centerOn]: the answer's beside it, else a tapped
 * alert's) in the middle (the web's `CenterPolicy`, Apple's `TimetableCentering`): a jump on
 * first show, a glide when the boat changes (it sailed) or the trip does.
 * Once the rider scrolls, it stays put until the trip changes. The only
 * departed boat the list holds is the one you're on, so the answer's boat is
 * near the top and this mostly clamps there.
 */
@Composable
private fun KeepCentered(
    list: LazyListState,
    state: TimetableUiState,
    centerOn: String?,
    lead: Int,
) {
    val trip = state.fromName to state.toName
    var riderScrolled by remember(trip) { mutableStateOf(false) }
    var shown by remember(trip) { mutableStateOf(false) }
    var centering by remember { mutableStateOf(false) }
    LaunchedEffect(list, trip) {
        // Any scroll that isn't this centring (a drag, a fling, a wheel, a key, a controller's thumbstick): the rider
        // took over.
        snapshotFlow { list.isScrollInProgress }.collect { if (it && !centering) riderScrolled = true }
    }
    val index =
        remember(state, centerOn) {
            var i = lead
            for (s in state.sections) {
                i += 1 + (if (s.message != null) 1 else 0)
                val at = s.rows.indexOfFirst { it.sailingId == centerOn }
                if (at >= 0) return@remember i + at
                i += s.rows.size
            }
            null
        }
    LaunchedEffect(trip, index) {
        if (index == null || riderScrolled) return@LaunchedEffect
        // Zero until the list has been laid out once.
        val viewport = snapshotFlow { list.layoutInfo.viewportSize.height }.first { it > 0 }
        val offset = -viewport / 2
        centering = true
        try {
            if (shown) list.animateScrollToItem(index, offset) else list.scrollToItem(index, offset)
        } finally {
            centering = false
        }
        shown = true
    }
}

@Composable
private fun TimetableRow(
    row: TimetableRowUi,
    table: TableColumns,
    gutter: Dp,
    timeWidth: Dp,
    focused: Boolean,
    onClick: (() -> Unit)?,
) {
    row.lotFull?.let { LotFull(it, Modifier.padding(horizontal = gutter)) }
    Column(
        Modifier
            .background(if (focused) WB.colors.panel else Color.Transparent)
            .padding(horizontal = gutter)
            .fillMaxWidth()
            .rowAction(row.shows && onClick != null, row.spoken, stringResource(R.string.action_show_ferry)) { onClick?.invoke() },
    ) {
        // The connection line is quiet, with no glyph and no colour (connections.md, How it looks); the row's one node says it.
        TableRow(row.line(), table, timeWidth)
    }
}

/** The boats under it find the lot full, usually. */
@Composable
private fun LotFull(
    label: String,
    modifier: Modifier = Modifier,
) {
    Column(modifier.fillMaxWidth()) {
        HorizontalDivider(thickness = 2.dp, color = FULL_COLOR)
        Text(
            label.keepNumbersWhole(),
            Modifier.padding(vertical = 9.dp).semantics { heading() },
            style = WB.type.zoneNote.copy(fontWeight = FontWeight.Bold),
            color = WB.colors.ink,
        )
    }
}
