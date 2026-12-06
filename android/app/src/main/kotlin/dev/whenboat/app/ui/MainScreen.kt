// Study A main screen: mark + wordmark, route block with FROM/TO and the
// direction flip, the answer (headline / detail / next), notes, the wake line,
// three upcoming rows with bells, "Full timetable" and the footnote.
package dev.whenboat.app.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.WB

@Composable
fun MainScreen(
    state: MainUiState?,
    syncing: Boolean,
    reduceMotion: Boolean,
    actions: MainActions,
    modifier: Modifier = Modifier,
) {
    val width =
        with(LocalDensity.current) {
            LocalWindowInfo.current.containerSize.width
                .toDp()
        }
    val gutter = if (width <= NARROW_WIDTH) NarrowGutter else Gutter
    Column(
        modifier
            .fillMaxSize()
            .background(WB.colors.paper)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = gutter),
    ) {
        TopBar(demo = state?.demo == true, onSettings = actions.onSettings)
        if (state == null || !state.hasData) {
            NoData(syncing, actions.onRetry)
            return@Column
        }
        Spacer(Modifier.heightIn(min = 20.dp))
        RouteBlock(state, actions)
        state.notices.forEach { n -> NoticeBlock(n, actions) }
        val answer = state.answer ?: return@Column
        AnimatedContent(
            targetState = state,
            contentKey = { it.answerKey },
            transitionSpec = {
                if (reduceMotion) fadeIn(snap()) togetherWith fadeOut(snap()) else fadeIn(tween(200)) togetherWith fadeOut(tween(200))
            },
            label = "answer",
        ) { s ->
            val a = s.answer ?: answer
            Column(
                Modifier
                    .fillMaxWidth()
                    .padding(top = 40.dp)
                    .clickable(
                        enabled = a.primary != null,
                        role = Role.Button,
                        onClickLabel = stringResource(R.string.action_remind),
                        onClick = actions.onAnswer,
                    ).clearAndSetSemantics {
                        contentDescription = s.spoken
                        liveRegion = LiveRegionMode.Polite
                    },
            ) {
                FittedHeadline(a.text.headline)
                Text(
                    detailWithDot(a.text.detail, WB.colors.accent),
                    Modifier.padding(top = 18.dp),
                    style = WB.type.detail,
                    color = WB.colors.ink,
                )
                a.text.next?.let { Text(it, Modifier.padding(top = 10.dp), style = WB.type.next, color = WB.colors.ink2) }
                if (a.text.notes.isNotEmpty() || a.text.zoneNote != null) {
                    Column(Modifier.padding(top = 14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        a.text.notes.forEach { Text(it, style = WB.type.body, color = WB.colors.ink) }
                        a.text.zoneNote?.let { Text(it, style = WB.type.footnote, color = WB.colors.ink2) }
                    }
                }
            }
        }
        WakeLine(Modifier.padding(top = 30.dp))
        Spacer(Modifier.heightIn(min = 16.dp))
        state.rows.forEach { row -> UpcomingRow(row, onClick = { actions.onRow(row.sailingId) }) }
        TextLink(stringResource(R.string.full_timetable), actions.onTimetable, Modifier.padding(top = 8.dp))
        if (!state.hasCommute) TextLink(stringResource(R.string.setup_commute), actions.onSetup)
        if (state.browsingAwayFromCommute) TextLink(stringResource(R.string.back_to_commute), actions.onBackToCommute)
        Text(state.footnote, Modifier.padding(top = 12.dp, bottom = 24.dp), style = WB.type.footnote, color = WB.colors.ink2)
    }
}

fun detailWithDot(
    detail: String,
    accent: androidx.compose.ui.graphics.Color,
) = buildAnnotatedString {
    val parts = detail.split(" · ")
    parts.forEachIndexed { i, p ->
        if (i > 0) withStyle(SpanStyle(color = accent)) { append(" · ") }
        append(p)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TopBar(
    demo: Boolean,
    onSettings: () -> Unit,
) {
    Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Mark()
        // Wordmark and demo tag wrap under each other at large text sizes;
        // the settings button keeps its place at the end.
        FlowRow(
            Modifier.weight(1f).padding(start = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                stringResource(R.string.app_name),
                Modifier.align(Alignment.CenterVertically).semantics { heading() },
                style = WB.type.wordmark,
                color = WB.colors.ink,
            )
            if (demo) {
                Text(
                    stringResource(R.string.demo_marker).uppercase(),
                    Modifier
                        .align(Alignment.CenterVertically)
                        .border(
                            WB.shapes.hairline,
                            WB.colors.accent,
                            WB.shapes.tag,
                        ).padding(horizontal = 6.dp, vertical = 2.dp),
                    style = WB.type.routeLabel,
                    color = WB.colors.accent,
                )
            }
        }
        IconButton(onClick = onSettings, modifier = Modifier.size(48.dp)) {
            Icon(
                WhenBoatIcons.Settings,
                contentDescription = stringResource(R.string.settings),
                tint = WB.colors.ink2,
                modifier = Modifier.size(22.dp),
            )
        }
    }
}

@Composable
private fun RouteBlock(
    state: MainUiState,
    actions: MainActions,
) {
    Column(Modifier.fillMaxWidth()) {
        TopRule()
        Row(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(
                Modifier
                    .weight(1f)
                    .clickable(role = Role.Button, onClickLabel = stringResource(R.string.change_route), onClick = actions.onRoute)
                    .semantics(mergeDescendants = true) {},
            ) {
                Label(state.caption, color = WB.colors.ink2)
                Label(stringResource(R.string.from), Modifier.padding(top = 10.dp))
                Text(state.fromName, style = WB.type.routeStop, color = WB.colors.ink)
                Label(stringResource(R.string.to), Modifier.padding(top = 6.dp))
                Text(state.toName, style = WB.type.routeStop, color = WB.colors.ink)
            }
            Spacer(Modifier.width(12.dp))
            CircleButton(WhenBoatIcons.Swap, stringResource(R.string.switch_direction), actions.onFlip)
        }
        Hairline()
    }
}

@Composable
private fun UpcomingRow(
    row: RowUi,
    onClick: () -> Unit,
) {
    val label =
        if (row.reminderAt != null) {
            stringResource(R.string.reminder_set_for, row.reminderAt)
        } else {
            stringResource(R.string.action_remind)
        }
    Column(
        Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClickLabel = label, onClick = onClick)
            .semantics(mergeDescendants = true) {},
    ) {
        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            val timeStyle = if (row.selected) WB.type.tableTimeSelected else WB.type.tableTime
            Text(
                row.departs,
                Modifier.weight(0.3f).semantics { contentDescription = row.spokenDeparture },
                style = timeStyle,
                color = WB.colors.ink,
            )
            Text(
                row.leave,
                Modifier.weight(0.7f).clearAndSetSemantics {},
                style = if (row.selected) WB.type.tableTimeSelected else WB.type.tableLeave,
                color = if (row.selected) WB.colors.ink else WB.colors.ink2,
            )
            // A fixed bell column keeps the times aligned whether or not a bell shows.
            androidx.compose.foundation.layout.Box(Modifier.size(44.dp), contentAlignment = Alignment.CenterEnd) {
                if (row.reminderAt != null) {
                    Icon(
                        WhenBoatIcons.BellFilled,
                        contentDescription = stringResource(R.string.reminder_set_for, row.reminderAt),
                        tint = WB.colors.accent,
                        modifier = Modifier.size(22.dp),
                    )
                }
            }
        }
        Hairline()
    }
}

@Composable
private fun NoticeBlock(
    n: NoticeUi,
    actions: MainActions,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(top = 16.dp)
            .border(
                WB.shapes.hairline,
                WB.colors.accent,
                WB.shapes.tag,
            ).padding(12.dp)
            .semantics { liveRegion = LiveRegionMode.Polite },
    ) {
        Text(n.message, style = WB.type.body, color = WB.colors.ink)
        if (n.alternatives.isNotEmpty()) {
            Text(stringResource(R.string.pick_another), Modifier.padding(top = 6.dp), style = WB.type.footnote, color = WB.colors.ink2)
            n.alternatives.forEach { (id, label) -> TextLink(label, { actions.onNoticeAlternative(id) }) }
        }
        TextLink(
            stringResource(R.string.dismiss),
            { actions.onDismissNotice(n.key) },
            style = WB.type.footnoteStrong,
            color = WB.colors.ink2,
        )
    }
}

@Composable
private fun NoData(
    syncing: Boolean,
    onRetry: () -> Unit,
) {
    Column(Modifier.fillMaxWidth().padding(top = 32.dp)) {
        TopRule()
        Text(stringResource(R.string.no_data_title), Modifier.padding(top = 32.dp), style = WB.type.title, color = WB.colors.ink)
        Text(stringResource(R.string.no_data_body), Modifier.padding(top = 12.dp), style = WB.type.body, color = WB.colors.ink2)
        if (syncing) {
            CircularProgressIndicator(Modifier.padding(top = 24.dp).size(28.dp), color = WB.colors.ink, strokeWidth = 2.dp)
        } else {
            TextLink(stringResource(R.string.try_again), onRetry, Modifier.padding(top = 16.dp))
        }
    }
}
