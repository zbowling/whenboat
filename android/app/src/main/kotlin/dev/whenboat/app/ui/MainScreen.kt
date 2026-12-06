// Calm v3 main screen (docs/design/README.md): masthead, route with the dashed
// ferry line, the sky answer panel with the wave and the boat, up to three
// rows, "Full timetable" and the footnote. At accessibility font sizes the
// answer panel comes first, directly under the masthead.
package dev.whenboat.app.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.ui.theme.NARROW_WIDTH
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.capped
import dev.whenboat.app.ui.theme.fixedSize

/** From this system font scale on, the answer panel moves above the route (design: AX1+). */
const val ACCESSIBILITY_FONT_SCALE = 1.5f

/** The design shows at most three notes in the panel; more live in the timetable. */
private const val MAX_NOTES = 3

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
    val narrow = width <= NARROW_WIDTH
    val gutter = if (narrow) Space.gutterNarrow else Space.gutter
    val answerFirst = LocalDensity.current.fontScale >= ACCESSIBILITY_FONT_SCALE
    Column(
        modifier
            .fillMaxSize()
            .background(WB.colors.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .verticalScroll(rememberScrollState()),
    ) {
        Masthead(gutter, actions.onSettings)
        if (state == null || !state.hasData) {
            Spacer(Modifier.height(Space.mastheadToRoute))
            EmptyPanel(syncing, gutter, actions.onRetry)
            return@Column
        }
        if (answerFirst) {
            Spacer(Modifier.height(16.dp))
            AnswerPanel(state, narrow, gutter, reduceMotion, actions)
            Spacer(Modifier.height(Space.mastheadToRoute))
            Route(state, gutter, actions)
        } else {
            Spacer(Modifier.height(Space.mastheadToRoute))
            Route(state, gutter, actions)
            Spacer(Modifier.height(Space.routeToPanel))
            AnswerPanel(state, narrow, gutter, reduceMotion, actions)
        }
        state.notices.forEach { n -> Notice(n, gutter, actions) }
        Spacer(Modifier.height(Space.panelToRows))
        Rows(state.rows, gutter, actions.onRow)
        Column(Modifier.padding(horizontal = gutter).padding(top = Space.rowsToLink - 12.dp)) {
            TextLink(stringResource(R.string.full_timetable), actions.onTimetable)
            if (!state.hasCommute) TextLink(stringResource(R.string.setup_commute), actions.onSetup)
            if (state.browsingAwayFromCommute) TextLink(stringResource(R.string.back_to_commute), actions.onBackToCommute)
            Text(
                state.footnote.replace(" · ", "\u00A0· "),
                Modifier.padding(top = 12.dp, bottom = 24.dp),
                style = WB.type.footnote,
                color = WB.colors.ink2,
            )
        }
    }
}

/** The detail with its middle dot in `blue`: `Leave work by 5:00 · 5:20 ferry`. */
fun detailWithDot(
    detail: String,
    accent: Color,
) = buildAnnotatedString {
    val parts = detail.split(" · ")
    parts.forEachIndexed { i, p ->
        // A no-break space keeps the dot with the part before it when the line wraps.
        if (i > 0) withStyle(SpanStyle(color = accent)) { append("\u00A0· ") }
        append(p)
    }
}

/** The mark and the wordmark on the leading side, the settings gear trailing. Nothing else. */
@Composable
private fun Masthead(
    gutter: Dp,
    onSettings: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(start = gutter, end = gutter - 12.dp, top = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Mark(width = 34.dp)
        Text(
            stringResource(R.string.app_name),
            Modifier
                .weight(1f)
                .padding(start = 8.dp)
                .semantics { heading() },
            style = fixedSize(WB.type.wordmark),
            color = WB.colors.ink,
        )
        IconButton(onClick = onSettings, modifier = Modifier.size(Space.target)) {
            Icon(
                WhenBoatIcons.Settings,
                contentDescription = stringResource(R.string.settings),
                tint = WB.colors.ink2,
                modifier = Modifier.size(22.dp),
            )
        }
    }
}

/** FROM and TO joined by the dashed ferry line, with the flip button on the right. */
@Composable
private fun Route(
    state: MainUiState,
    gutter: Dp,
    actions: MainActions,
) {
    val density = LocalDensity.current
    val label = capped(WB.type.routeLabel, WB.type.routeLabelMax)
    val labelCenter = with(density) { label.lineHeight.toDp() } / 2
    val stopCenter =
        with(density) {
            WB.type.stopName.lineHeight
                .toDp()
        } / 2
    val spoken = spokenRoute(state.caption, state.fromName, state.toName)
    val chooseLabel = stringResource(R.string.change_route)
    Row(
        Modifier
            .padding(horizontal = gutter)
            .fillMaxWidth()
            .height(IntrinsicSize.Min),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        RouteRail(labelCenter, stopCenter)
        Column(
            Modifier
                .weight(1f)
                .padding(start = 12.dp, end = 8.dp)
                .clickable(role = Role.Button, onClickLabel = chooseLabel, onClick = actions.onRoute)
                .clearAndSetSemantics {
                    contentDescription = spoken
                    role = Role.Button
                    onClick(chooseLabel) {
                        actions.onRoute()
                        true
                    }
                },
        ) {
            Label("${state.caption} · ${stringResource(R.string.from)}")
            Text(state.fromName, Modifier.padding(top = 2.dp), style = WB.type.stopName, color = WB.colors.ink)
            Label(stringResource(R.string.to), Modifier.padding(top = 4.dp))
            Text(state.toName, Modifier.padding(top = 2.dp), style = WB.type.stopName, color = WB.colors.ink)
        }
        CircleButton(WhenBoatIcons.Swap, stringResource(R.string.switch_direction), actions.onFlip)
    }
}

/** The one sky surface: lead, number, detail, next, notes, the remind action, the wave and the boat. */
@Composable
private fun AnswerPanel(
    state: MainUiState,
    narrow: Boolean,
    gutter: Dp,
    reduceMotion: Boolean,
    actions: MainActions,
) {
    Column(
        Modifier
            .padding(horizontal = gutter - Space.panelOutset)
            .fillMaxWidth()
            .clip(WB.shapes.panel)
            .background(WB.colors.panel),
    ) {
        AnimatedContent(
            targetState = state,
            contentKey = { it.answerKey },
            transitionSpec = {
                if (reduceMotion) fadeIn(snap()) togetherWith fadeOut(snap()) else fadeIn(tween(200)) togetherWith fadeOut(tween(200))
            },
            label = "answer",
        ) { s ->
            val a = s.answer
            Column(
                Modifier
                    .fillMaxWidth()
                    .clickable(
                        enabled = a?.primary != null,
                        role = Role.Button,
                        onClickLabel = stringResource(R.string.action_remind),
                        onClick = actions.onAnswer,
                    ).clearAndSetSemantics {
                        contentDescription = s.spoken
                        liveRegion = LiveRegionMode.Polite
                    }.padding(start = Space.panelPaddingSides, end = Space.panelPaddingSides, top = Space.panelPaddingTop),
            ) {
                if (a != null) AnswerText(s, narrow)
            }
        }
        if (state.answer?.primary != null) RemindAction(state.reminderAt, actions.onAnswer)
        WaveWithBoat(Modifier.padding(top = if (state.answer?.primary != null) 4.dp else 20.dp))
    }
}

@Composable
private fun AnswerText(
    s: MainUiState,
    narrow: Boolean,
) {
    val a = s.answer ?: return
    val cd = s.countdown
    if (cd != null) {
        Text(cd.lead, style = WB.type.lead, color = WB.colors.blue)
        AnswerNumber(cd.quantities, narrow)
    } else {
        FittedHeadline(a.text.headline)
    }
    Text(
        detailWithDot(a.text.detail, WB.colors.blue),
        Modifier.padding(top = if (cd != null) 6.dp else 16.dp),
        style = WB.type.detail,
        color = WB.colors.ink,
    )
    a.text.next?.let { Text(it, Modifier.padding(top = 6.dp), style = WB.type.next, color = WB.colors.ink2) }
    if (a.text.notes.isNotEmpty() || a.text.zoneNote != null) {
        Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            a.text.notes.take(MAX_NOTES).forEach { note ->
                Row {
                    Icon(
                        WhenBoatIcons.Info,
                        contentDescription = null,
                        tint = WB.colors.blue,
                        modifier = Modifier.padding(top = 2.dp).size(16.dp),
                    )
                    Text(note, Modifier.padding(start = 8.dp), style = WB.type.note, color = WB.colors.ink)
                }
            }
            a.text.zoneNote?.let { Text(it, style = WB.type.zoneNote, color = WB.colors.ink2) }
        }
    }
}

/** `Remind me to leave`, or a filled bell with `Reminder set · 5:00 PM` once the OS accepted one. */
@Composable
private fun RemindAction(
    reminderAt: String?,
    onClick: () -> Unit,
) {
    val text = reminderAt?.let { stringResource(R.string.reminder_set_short, it) } ?: stringResource(R.string.action_remind)
    TextLink(
        text,
        onClick,
        Modifier.padding(start = Space.panelPaddingSides, end = Space.panelPaddingSides, top = 4.dp),
        style = WB.type.remind,
        icon = if (reminderAt != null) WhenBoatIcons.BellFilled else WhenBoatIcons.Bell,
    )
}

/** Up to three upcoming sailings as plain rows: `5:20   leave 5:00   🔔`. */
@Composable
private fun Rows(
    rows: List<RowUi>,
    gutter: Dp,
    onRow: (String) -> Unit,
) {
    val timeWidth = timeColumnWidth(rows.map { it.departs })
    Column(Modifier.padding(horizontal = gutter)) {
        rows.forEach { row -> UpcomingRow(row, timeWidth) { onRow(row.sailingId) } }
    }
}

/** The time column: 64 dp, or wider when large text needs it, the same for every row. */
@Composable
fun timeColumnWidth(times: List<String>): Dp {
    val measurer = rememberTextMeasurer()
    val style = WB.type.rowTime
    val widest = times.maxOfOrNull { measurer.measure(it, style, softWrap = false).size.width } ?: 0
    val needed = with(LocalDensity.current) { widest.toDp() } + 16.dp
    return maxOf(Space.rowTimeColumn, needed)
}

@Composable
private fun UpcomingRow(
    row: RowUi,
    timeWidth: Dp,
    onClick: () -> Unit,
) {
    val reminder = row.reminderAt?.let { stringResource(R.string.reminder_set_for, it) }
    val spoken = listOfNotNull(row.spokenDeparture, reminder?.replaceFirstChar { it.lowercase() }).joinToString(", ")
    val clickLabel = reminder ?: stringResource(R.string.action_remind)
    Column(
        Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClickLabel = clickLabel, onClick = onClick)
            .clearAndSetSemantics {
                contentDescription = spoken
                role = Role.Button
                onClick(clickLabel) {
                    onClick()
                    true
                }
            },
    ) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = Space.rowHeight).padding(vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(row.departs, Modifier.width(timeWidth), style = WB.type.rowTime, color = WB.colors.ink)
            Text(
                row.leave,
                Modifier.weight(1f),
                style = if (row.selected) WB.type.rowLeaveSelected else WB.type.rowLeave,
                color = if (row.selected) WB.colors.ink else WB.colors.ink2,
            )
            Box(Modifier.width(Space.rowTrailingColumn), contentAlignment = Alignment.CenterEnd) {
                if (row.reminderAt != null) {
                    Icon(WhenBoatIcons.BellFilled, contentDescription = null, tint = WB.colors.blue, modifier = Modifier.size(20.dp))
                }
            }
        }
        Hairline()
    }
}

/** After a cancellation: an ⓘ sentence, up to two one-tap alternatives, and a dismiss ✕. */
@Composable
private fun Notice(
    n: NoticeUi,
    gutter: Dp,
    actions: MainActions,
) {
    Row(
        Modifier
            .padding(horizontal = gutter)
            .fillMaxWidth()
            .padding(top = 14.dp)
            .semantics { liveRegion = LiveRegionMode.Polite },
    ) {
        Icon(WhenBoatIcons.Info, contentDescription = null, tint = WB.colors.blue, modifier = Modifier.padding(top = 14.dp).size(18.dp))
        Column(Modifier.weight(1f).padding(start = 10.dp, top = 12.dp)) {
            Text(n.message, style = WB.type.note, color = WB.colors.ink)
            n.alternatives.forEach { (id, label) -> TextLink(label, { actions.onNoticeAlternative(id) }, style = WB.type.remind) }
        }
        IconButton(onClick = { actions.onDismissNotice(n.key) }, modifier = Modifier.size(Space.target)) {
            Icon(
                WhenBoatIcons.Close,
                contentDescription = stringResource(R.string.dismiss),
                tint = WB.colors.ink2,
                modifier = Modifier.size(20.dp),
            )
        }
    }
}

/**
 * Nothing cached yet (the bundled timetable makes this rare): `Getting the
 * timetable…` in the panel with no wave, or the honest sentence and `Try again`.
 */
@Composable
private fun EmptyPanel(
    syncing: Boolean,
    gutter: Dp,
    onRetry: () -> Unit,
) {
    Column(
        Modifier
            .padding(horizontal = gutter - Space.panelOutset)
            .fillMaxWidth()
            .clip(WB.shapes.panel)
            .background(WB.colors.panel)
            .padding(start = Space.panelPaddingSides, end = Space.panelPaddingSides, top = Space.panelPaddingTop, bottom = 12.dp)
            .semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
    ) {
        if (syncing) {
            FittedHeadline(stringResource(R.string.getting_timetable))
            Spacer(Modifier.height(12.dp))
        } else {
            FittedHeadline(stringResource(R.string.no_data_title))
            Text(stringResource(R.string.no_data_body), Modifier.padding(top = 14.dp), style = WB.type.next, color = WB.colors.ink2)
            TextLink(stringResource(R.string.try_again), onRetry, Modifier.padding(top = 4.dp))
        }
    }
}
