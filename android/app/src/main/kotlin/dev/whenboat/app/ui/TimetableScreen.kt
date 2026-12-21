// The full timetable (docs/design/components.md): title, the short route, then
// one section per service date with every sailing as a plain row. No chips,
// no cards: headers are small uppercase labels marked as headings. For the
// shuttle towards Oakland a row may carry WhenBoat's connection line, with the
// note once above the list (docs/domain/connections.md).
package dev.whenboat.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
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
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.NARROW_WIDTH
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB

@Composable
fun TimetableScreen(
    state: TimetableUiState,
    onBack: (() -> Unit)?,
    onRow: (date: String, sailingId: String) -> Unit,
    advisoryActions: AdvisoryActions = AdvisoryActions(),
    centerOn: String? = null,
) {
    // Beside the answer (TwoColumns.kt, no Back): the answer's banner serves both columns.
    val beside = onBack == null
    val width =
        with(LocalDensity.current) {
            LocalWindowInfo.current.containerSize.width
                .toDp()
        }
    val gutter = if (width <= NARROW_WIDTH) Space.gutterNarrow else Space.gutter
    val timeWidth =
        timeColumnWidth(
            remember(state) { state.sections.flatMap { s -> s.rows.map { it.departs } }.distinct() },
            remember(state) { state.sections.flatMap { s -> s.rows.mapNotNull { it.day } }.distinct() },
        )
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
    LaunchedEffect(state.focusDate) { if (!beside && focusIndex > lead) list.scrollToItem(focusIndex) }
    if (beside) FollowAnswer(list, state, centerOn, lead)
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
                    Label(
                        section.header,
                        Modifier
                            .padding(horizontal = gutter)
                            .padding(top = 24.dp, bottom = 4.dp)
                            .semantics { heading() },
                    )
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
                    TimetableRow(row, gutter, timeWidth) { onRow(row.date, row.sailingId) }
                }
            }
            item { Box(Modifier.heightIn(min = 32.dp)) }
        }
    }
}

/**
 * Beside the answer, the list keeps the answer's boat ([centerOn]) in the
 * middle (the web's `CenterPolicy`, Apple's `TimetableCentering`): a jump on
 * first show, a glide when the boat changes (it sailed) or the trip does.
 * Once the rider scrolls, it stays put until the trip changes. The list holds
 * no departed rows, so the answer's boat is near the top and this mostly
 * clamps there.
 */
@Composable
private fun FollowAnswer(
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
        val viewport = list.layoutInfo.viewportSize.height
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
    gutter: Dp,
    timeWidth: Dp,
    onClick: () -> Unit,
) {
    val clickLabel =
        row.reminderAt?.let { spokenReminder(it, row.reminderDelivery, rememberChromeWords()).replaceFirstChar { c -> c.uppercase() } }
            ?: stringResource(R.string.action_remind)
    val action = if (row.shows) stringResource(R.string.action_show_ferry) else clickLabel
    val muted = row.state != RowState.Catchable
    val struck = row.state == RowState.Cancelled || row.state == RowState.SkipsStop
    val line = Modifier.fillMaxWidth().heightIn(min = Space.rowHeight).padding(vertical = 8.dp)
    Column(
        Modifier
            .padding(horizontal = gutter)
            .fillMaxWidth()
            .rowAction(row.enabled, row.spoken, action, onClick),
    ) {
        val connection = row.connection
        if (connection == null) {
            Row(line, verticalAlignment = Alignment.CenterVertically) { RowLine(row, timeWidth, muted, struck) }
        } else {
            // connections.md, How it looks: one quiet line under everything else in the row,
            // from the time's leading edge to the bell column, in rowDay's 12 sp ink2. No glyph,
            // no colour (never Woodstock's yellow). The row's one node says it (row.spoken).
            Column(line) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) { RowLine(row, timeWidth, muted, struck) }
                Text(
                    connection.keepPhrasesTogether(row.connectionPlaces),
                    Modifier.padding(top = 2.dp, end = Space.rowTrailingColumn),
                    style = WB.type.footnote,
                    color = WB.colors.ink2,
                )
            }
        }
        Hairline()
    }
}

/** The row's time, its words and the bell. */
@Composable
private fun RowScope.RowLine(
    row: TimetableRowUi,
    timeWidth: Dp,
    muted: Boolean,
    struck: Boolean,
) {
    RowTime(row.departs, row.day, timeWidth, muted, struck)
    RowWords(row.middle, row.arrival, style = WB.type.rowLeave, color = WB.colors.ink2, modifier = Modifier.weight(1f))
    Box(Modifier.width(Space.rowTrailingColumn), contentAlignment = Alignment.CenterEnd) {
        reminderIcon(row.reminderAt != null, row.reminderDelivery)?.let { icon ->
            Icon(icon, contentDescription = null, tint = WB.colors.blue, modifier = Modifier.size(20.dp))
        }
    }
}
