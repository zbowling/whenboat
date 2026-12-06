// The full timetable (docs/design/components.md): title, the short route, then
// one section per service date with every sailing as a plain row. No chips,
// no cards: headers are small uppercase labels marked as headings.
package dev.whenboat.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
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
    // Items before the sections: the title block and the advisory banner. Each section is a header item, then its rows.
    val lead = if (state.advisory != null) 2 else 1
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
                Column(Modifier.padding(horizontal = gutter).padding(bottom = 8.dp)) {
                    Text(stringResource(R.string.timetable), Modifier.semantics { heading() }, style = WB.type.title, color = WB.colors.ink)
                    Text(
                        state.subtitle,
                        Modifier.padding(top = 2.dp).semantics { contentDescription = "${state.fromName} to ${state.toName}" },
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
        row.reminderAt?.let { spokenReminder(it, row.reminderDelivery).replaceFirstChar { c -> c.uppercase() } }
            ?: stringResource(R.string.action_remind)
    val muted = row.state != RowState.Catchable
    val struck = row.state == RowState.Cancelled || row.state == RowState.SkipsStop
    Column(
        Modifier
            .padding(horizontal = gutter)
            .fillMaxWidth()
            .rowAction(row.enabled, row.spoken, clickLabel, onClick),
    ) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = Space.rowHeight).padding(vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            RowTime(row.departs, row.day, timeWidth, muted, struck)
            Text(row.middle, Modifier.weight(1f), style = WB.type.rowLeave, color = WB.colors.ink2)
            Box(Modifier.width(Space.rowTrailingColumn), contentAlignment = Alignment.CenterEnd) {
                reminderIcon(row.reminderAt != null, row.reminderDelivery)?.let { icon ->
                    Icon(icon, contentDescription = null, tint = WB.colors.blue, modifier = Modifier.size(20.dp))
                }
            }
        }
        Hairline()
    }
}
