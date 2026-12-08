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
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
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
    onBack: () -> Unit,
    onRow: (date: String, sailingId: String) -> Unit,
    advisoryActions: AdvisoryActions = AdvisoryActions(),
) {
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
    val lead = 1 + (if (state.advisory != null) 1 else 0) + (if (state.connectionsNote != null) 1 else 0)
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
    LaunchedEffect(state.focusDate) { if (focusIndex > lead) list.scrollToItem(focusIndex) }
    val pane = stringResource(R.string.timetable)
    Column(
        Modifier
            .fillMaxSize()
            .background(WB.colors.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            // TalkBack says the screen it opened, not just "Back".
            .semantics { paneTitle = pane },
    ) {
        Row(Modifier.fillMaxWidth().padding(start = gutter - 12.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack, modifier = Modifier.size(Space.target)) {
                Icon(WhenBoatIcons.Back, contentDescription = stringResource(R.string.back), tint = WB.colors.blue)
            }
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
            state.advisory?.let { banner -> item(key = "advisory") { AdvisoryBanner(banner, gutter, advisoryActions) } }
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
    val muted = row.state != RowState.Catchable
    val struck = row.state == RowState.Cancelled || row.state == RowState.SkipsStop
    val line = Modifier.fillMaxWidth().heightIn(min = Space.rowHeight).padding(vertical = 8.dp)
    Column(
        Modifier
            .padding(horizontal = gutter)
            .fillMaxWidth()
            .rowAction(row.enabled, row.spoken, clickLabel, onClick),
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
