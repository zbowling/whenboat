package dev.whenboat.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.WB

@Composable
fun TimetableScreen(
    state: TimetableUiState,
    today: String,
    onBack: () -> Unit,
    onDate: (String) -> Unit,
    onRow: (String) -> Unit,
) {
    Column(Modifier.fillMaxSize().background(WB.colors.paper).windowInsetsPadding(WindowInsets.safeDrawing)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack, modifier = Modifier.size(48.dp)) {
                Icon(WhenBoatIcons.Back, contentDescription = stringResource(R.string.back), tint = WB.colors.ink)
            }
            Text(
                stringResource(R.string.full_timetable),
                Modifier.semantics { heading() },
                style = WB.type.routeStop,
                color = WB.colors.ink,
            )
            if (state.demo) {
                Label(stringResource(R.string.demo_marker), Modifier.padding(start = 12.dp), color = WB.colors.accent)
            }
        }
        LazyColumn(Modifier.fillMaxSize().padding(horizontal = Gutter)) {
            item {
                TopRule()
                Column(Modifier.padding(vertical = 12.dp)) {
                    Label(stringResource(R.string.from))
                    Text(state.fromName, style = WB.type.routeStop, color = WB.colors.ink)
                    Label(stringResource(R.string.to), Modifier.padding(top = 6.dp))
                    Text(state.toName, style = WB.type.routeStop, color = WB.colors.ink)
                }
                Hairline()
                Row(
                    Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    state.dates.forEach { d ->
                        FilterChip(
                            selected = d == state.date,
                            onClick = { onDate(d) },
                            label = { Text(dateChip(d, today), style = WB.type.footnoteStrong) },
                            colors =
                                FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = WB.colors.ink,
                                    selectedLabelColor = WB.colors.paper,
                                    labelColor = WB.colors.ink,
                                ),
                            modifier = Modifier.heightIn(min = 48.dp),
                        )
                    }
                }
                Text(
                    state.dateLabel,
                    Modifier.padding(vertical = 8.dp).semantics { heading() },
                    style = WB.type.detail,
                    color = WB.colors.ink,
                )
                state.dayMessage?.let { Text(it, Modifier.padding(vertical = 12.dp), style = WB.type.body, color = WB.colors.ink2) }
                Hairline()
            }
            items(state.rows, key = { it.sailingId }) { row ->
                val label = row.reminderAt?.let { stringResource(R.string.reminder_set_for, it) } ?: stringResource(R.string.action_remind)
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clickable(
                            enabled = row.catchable || row.reminderAt != null,
                            role = Role.Button,
                            onClickLabel = label,
                        ) { onRow(row.sailingId) }
                        .clearAndSetSemantics { contentDescription = row.spoken },
                ) {
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        val ink = if (row.past) WB.colors.ink2 else WB.colors.ink
                        Column(Modifier.weight(0.3f)) {
                            Text(row.departs, style = WB.type.tableTimeSelected, color = ink)
                            row.arrives?.let {
                                Text(
                                    stringResource(R.string.arrives, it),
                                    style = WB.type.footnote,
                                    color = WB.colors.ink2,
                                )
                            }
                        }
                        Column(Modifier.weight(0.7f)) {
                            row.leave?.let {
                                Text(
                                    it,
                                    style = WB.type.tableLeave,
                                    color = if (row.catchable) WB.colors.ink else WB.colors.ink2,
                                )
                            }
                            row.status?.let { Text(it, style = WB.type.body, color = WB.colors.ink) }
                        }
                        androidx.compose.foundation.layout.Box(Modifier.size(44.dp), contentAlignment = Alignment.CenterEnd) {
                            if (row.reminderAt != null) {
                                Icon(
                                    WhenBoatIcons.BellFilled,
                                    contentDescription = null,
                                    tint = WB.colors.accent,
                                    modifier = Modifier.size(22.dp),
                                )
                            }
                        }
                    }
                    Hairline()
                }
            }
        }
    }
}
