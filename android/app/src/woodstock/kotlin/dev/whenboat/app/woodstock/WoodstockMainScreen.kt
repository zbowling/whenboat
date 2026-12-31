// Woodstock by WhenBoat's main screen, study D "Harbor night"
// (docs/design/woodstock.md, "The screen"): the masthead with `by WhenBoat`,
// the direction switch in place of the route pickers, the route block with
// the dock labels, the `Getting there` row while location is in use
// (docs/design/mode-picker.md), then WhenBoat's own advisory banner, answer
// panel, rows and notices (the shared composables, in Woodstock's colours),
// `Full timetable ›` and the footer `8 min to the dock + 2 min margin`. On a
// day with no boats (Monday) the panel is quiet, as in the study: no rows, no
// `Remind me to leave`, and 30 dp between the words and the wave. At
// accessibility font sizes the answer comes before the route; the switch
// stays above it, because it decides what the answer is.
package dev.whenboat.app.woodstock

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.whenboat.app.R
import dev.whenboat.app.live.LiveFeatures
import dev.whenboat.app.ui.ACCESSIBILITY_FONT_SCALE
import dev.whenboat.app.ui.AdvisoryActions
import dev.whenboat.app.ui.AdvisoryBanner
import dev.whenboat.app.ui.AnswerPanel
import dev.whenboat.app.ui.BellGlyph
import dev.whenboat.app.ui.DirectionsSpot
import dev.whenboat.app.ui.DotSeparatedText
import dev.whenboat.app.ui.EmptyPanel
import dev.whenboat.app.ui.ExactAsk
import dev.whenboat.app.ui.GettingThereRow
import dev.whenboat.app.ui.JourneyLead
import dev.whenboat.app.ui.JourneyMarks
import dev.whenboat.app.ui.JourneyRail
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.Mark
import dev.whenboat.app.ui.NameWithDirections
import dev.whenboat.app.ui.NameWithGlyph
import dev.whenboat.app.ui.Notice
import dev.whenboat.app.ui.Popping
import dev.whenboat.app.ui.PoppingEach
import dev.whenboat.app.ui.RAIL_TO_TEXT
import dev.whenboat.app.ui.ReturnFocus
import dev.whenboat.app.ui.Rows
import dev.whenboat.app.ui.SHORT_WINDOW
import dev.whenboat.app.ui.Screen
import dev.whenboat.app.ui.ScrollToPanel
import dev.whenboat.app.ui.TAIL_BELOW_TO
import dev.whenboat.app.ui.TAIL_OVERHANG
import dev.whenboat.app.ui.TextLink
import dev.whenboat.app.ui.TrackMotion
import dev.whenboat.app.ui.WhenBoatIcons
import dev.whenboat.app.ui.WithBell
import dev.whenboat.app.ui.WithDirections
import dev.whenboat.app.ui.locationInvite
import dev.whenboat.app.ui.noServiceToday
import dev.whenboat.app.ui.rememberTrackCaption
import dev.whenboat.app.ui.slidingCapsule
import dev.whenboat.app.ui.theme.MAX_COLUMN
import dev.whenboat.app.ui.theme.NARROW_WIDTH
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.fixedSize

/** Masthead → switch, switch → route and route → panel (the study's spacing; tokens.md's from the panel down). */
private val MASTHEAD_TO_SWITCH = 16.dp
private val SWITCH_TO_ROUTE = 24.dp
private val ROUTE_TO_PANEL = 24.dp

/** The `Getting there` row → FROM's name (mode-picker.md, Placement). */
private val MODES_TO_FROM = 8.dp

/** Between the two stops: room for a ride line (`7 min ride`), which the engine doesn't give. */
private val BETWEEN_STOPS = 10.dp

/** The footer sits at least this far below `Full timetable`. */
private val LINK_TO_FOOTER = 16.dp

private val CAPSULE = RoundedCornerShape(percent = 50)

/** `›` after `Full timetable`: 8 × 13, as in the study, stroked 1.8. */
private const val CHEVRON_WIDTH = 8f
private const val CHEVRON_HEIGHT = 13f
private const val CHEVRON_STROKE = 1.8f
private val LinkChevron: ImageVector =
    ImageVector
        .Builder("linkChevron", CHEVRON_WIDTH.dp, CHEVRON_HEIGHT.dp, CHEVRON_WIDTH, CHEVRON_HEIGHT)
        .apply {
            addPath(
                pathData = addPathNodes("M1.5 1.5 6.5 6.5 1.5 11.5"),
                fill = null,
                stroke = SolidColor(Color.Black),
                strokeLineWidth = CHEVRON_STROKE,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            )
        }.build()

private class WoodstockOpeners {
    val timetable = FocusRequester()
}

/**
 * [returnedFrom]: the screen Back just closed. Keyboard and D-pad focus goes
 * back to the control that opened it, then [onFocusReturned]. [motion]: the
 * shared track's ambient and entrance (one yellow boat, the later-sailing
 * mark; TrackFoot.kt).
 */
@Composable
fun WoodstockMainScreen(
    ui: WoodstockUiState,
    syncing: Boolean,
    reduceMotion: Boolean,
    actions: MainActions,
    modifier: Modifier = Modifier,
    advisoryActions: AdvisoryActions = AdvisoryActions(),
    returnedFrom: Screen? = null,
    onFocusReturned: () -> Unit = {},
    motion: TrackMotion = TrackMotion.Still,
) {
    val openers = remember { WoodstockOpeners() }
    // The rail's caption (track-continuum.md §5): the panel shows it, the rows echo it.
    val caption = rememberTrackCaption()
    val state = ui.main
    ReturnFocus(returnedFrom, onFocusReturned) { screen ->
        when (screen) {
            is Screen.Timetable -> openers.timetable.takeIf { state != null && state.hasData }
            else -> null
        }
    }
    val window = LocalWindowInfo.current.containerSize
    val (width, height) = with(LocalDensity.current) { window.width.toDp() to window.height.toDp() }
    val narrow = width <= NARROW_WIDTH
    val gutter = if (narrow) Space.gutterNarrow else Space.gutter
    val largeText = LocalDensity.current.fontScale >= ACCESSIBILITY_FONT_SCALE
    val answerFirst = largeText || height < SHORT_WINDOW
    val pane = stringResource(R.string.app_name)
    val scroll = rememberScrollState()
    ScrollToPanel(scroll, actions, reduceMotion)
    BoxWithConstraints(
        modifier
            .fillMaxSize()
            .background(WB.colors.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing),
    ) {
        val viewport = maxHeight
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(scroll)
                .semantics { paneTitle = pane },
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            // At least the screen's height, so the footer sits at the bottom when the content is shorter.
            Column(Modifier.widthIn(max = MAX_COLUMN).fillMaxWidth().heightIn(min = viewport)) {
                Masthead(gutter)
                Spacer(Modifier.height(MASTHEAD_TO_SWITCH))
                DirectionSwitch(ui.direction, { actions.onDirection(it.route) }, gutter - Space.panelOutset, stacked = largeText)
                if (state == null || !state.hasData) {
                    Spacer(Modifier.height(SWITCH_TO_ROUTE))
                    EmptyPanel(syncing, gutter, actions.onRetry)
                } else {
                    val banner = state.advisory
                    if (answerFirst) {
                        Spacer(Modifier.height(SWITCH_TO_ROUTE))
                        Popping(banner) {
                            Column {
                                AdvisoryBanner(it, gutter, advisoryActions)
                                Spacer(Modifier.height(Space.bannerToPanel))
                            }
                        }
                        AnswerPanel(
                            state,
                            narrow,
                            gutter,
                            reduceMotion,
                            actions,
                            quietWithoutService = true,
                            motion = motion,
                            caption = caption,
                        )
                        LockScreenLink(state, gutter, actions.onShowOnLockScreen)
                        Popping(actions.onExact) { ExactAsk(gutter, it) }
                        Spacer(Modifier.height(ROUTE_TO_PANEL))
                        RouteBlock(ui, gutter, actions)
                    } else {
                        Spacer(Modifier.height(SWITCH_TO_ROUTE))
                        RouteBlock(ui, gutter, actions)
                        Popping(banner) {
                            Column {
                                Spacer(Modifier.height(Space.routeToBanner))
                                AdvisoryBanner(it, gutter, advisoryActions)
                            }
                        }
                        Spacer(Modifier.height(if (banner != null) Space.bannerToPanel else ROUTE_TO_PANEL))
                        AnswerPanel(
                            state,
                            narrow,
                            gutter,
                            reduceMotion,
                            actions,
                            quietWithoutService = true,
                            motion = motion,
                            caption = caption,
                        )
                        LockScreenLink(state, gutter, actions.onShowOnLockScreen)
                        Popping(actions.onExact) { ExactAsk(gutter, it) }
                    }
                    PoppingEach(state.notices, { it.key }) { n -> Notice(n, gutter, actions) }
                    // A day with no boats shows no rows (the study's Monday):
                    // the panel names the next boat and the link sits right under it.
                    if (!state.noServiceToday) {
                        Spacer(Modifier.height(Space.panelToRows))
                        Rows(state.rows, gutter, actions.onRow, washed = caption.washed)
                    }
                    TimetableLink(
                        actions.onTimetable,
                        Modifier.padding(horizontal = gutter).padding(top = Space.rowsToLink - 12.dp).focusRequester(openers.timetable),
                    )
                }
                Spacer(Modifier.weight(1f))
                // Broken only at a dot, which is then dropped (`… margin` / `Demo timetable`).
                DotSeparatedText(
                    ui.footer,
                    style = WB.type.footnote,
                    color = WB.colors.ink2,
                    modifier = Modifier.padding(horizontal = gutter).padding(top = LINK_TO_FOOTER, bottom = 24.dp),
                    spoken = ui.footerSpoken,
                    links = ui.footerLinks,
                )
            }
        }
    }
}

/**
 * `Show on Lock Screen` under the answer (docs/domain/live-activity.md,
 * "Woodstock: the next shuttle", decision 13a): the countdown for the next
 * shuttle and the one after, in notifications. Built but off
 * (docs/design/woodstock.md "Not in v1"), as on iOS.
 */
@Composable
private fun LockScreenLink(
    state: MainUiState,
    gutter: Dp,
    onShow: () -> Unit,
) {
    if (!LiveFeatures.WOODSTOCK_COUNTDOWN || state.noServiceToday || state.answer?.primary == null) return
    TextLink(stringResource(R.string.show_on_lock_screen), onShow, Modifier.padding(horizontal = gutter).padding(top = 4.dp))
}

/** The mark, `Woodstock` and `by WhenBoat` (one heading for TalkBack). */
@Composable
private fun Masthead(gutter: Dp) {
    val spoken = stringResource(R.string.woodstock_full_name)
    Row(
        Modifier
            .fillMaxWidth()
            .padding(start = gutter, end = gutter, top = 12.dp)
            .heightIn(min = Space.target),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            Modifier
                .weight(1f)
                .clearAndSetSemantics {
                    contentDescription = spoken
                    heading()
                },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Mark(width = 34.dp)
            Text(
                stringResource(R.string.app_name),
                Modifier.padding(start = 8.dp).alignByBaseline(),
                style = fixedSize(WB.type.wordmark.copy(letterSpacing = (-0.2).sp)),
                color = WB.colors.ink,
                maxLines = 1,
            )
            Text(
                stringResource(R.string.woodstock_by),
                Modifier.padding(start = 6.dp).alignByBaseline(),
                style = fixedSize(WB.type.zoneNote),
                color = WB.colors.ink2,
                maxLines = 1,
            )
        }
    }
}

/**
 * `Towards Oakland` | `Towards Alameda`: a two-way segmented control with no
 * track. The chosen half is a `panel` capsule with a 1.5 dp `ink` outline and a
 * bold `ink` label; the other is a medium `ink2` label. Tapping the other half
 * chooses it at once; tapping the chosen one does nothing. TalkBack 16 says
 * `selected. Towards Oakland, Tab, 1 of 2. In list. 2 items` and `Towards
 * Alameda, Tab, 2 of 2, Double-tap to activate` (docs/platforms/android.md,
 * "Woodstock: TalkBack"). From AX1 the halves stack.
 */
@Composable
private fun DirectionSwitch(
    selected: ShuttleDirection,
    onSelect: (ShuttleDirection) -> Unit,
    inset: Dp,
    stacked: Boolean,
) {
    val group = Modifier.padding(horizontal = inset).fillMaxWidth().selectableGroup()
    if (stacked) {
        Column(group, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            ShuttleDirection.entries.forEach { d -> Half(d, d == selected, onSelect, Modifier.fillMaxWidth(), face = true) }
        }
    } else {
        Row(group.slidingCapsule(selected.ordinal, ShuttleDirection.entries.size, WB.colors.ink)) {
            ShuttleDirection.entries.forEach { d -> Half(d, d == selected, onSelect, Modifier.weight(1f)) }
        }
    }
}

@Composable
private fun Half(
    direction: ShuttleDirection,
    selected: Boolean,
    onSelect: (ShuttleDirection) -> Unit,
    modifier: Modifier,
    /** Draws its own capsule; side by side the row draws the one that slides. */
    face: Boolean = false,
) {
    val capsule =
        if (selected && face) {
            Modifier.background(WB.colors.panel, CAPSULE).border(1.5.dp, WB.colors.ink, CAPSULE)
        } else {
            Modifier
        }
    Row(
        modifier
            .heightIn(min = Space.target)
            .clip(CAPSULE)
            .then(capsule)
            .selectable(selected = selected, role = Role.Tab, onClick = { if (!selected) onSelect(direction) })
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Text(
            stringResource(direction.labelRes),
            style = WB.type.body.copy(fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium),
            color = if (selected) WB.colors.ink else WB.colors.ink2,
            textAlign = TextAlign.Center,
        )
    }
}

/**
 * FROM and TO with their dock labels on the dashed `sea` line, hollow dot at
 * FROM, filled at TO, the dots fading out after TO. With the engine's journey
 * line, `You · 0.3 mi away · 6 min walk` above FROM with its dimmed dot and
 * dotted leg, and with location in use the `Getting there` row between them
 * (mode-picker.md, Woodstock; its `Time to` dialog is titled with the dock's
 * label); the ferry dash between the docks stays at full strength. No
 * captions and no flip. One element for TalkBack with the official names
 * after the labels, FROM in the engine's spokenFrom. It is a polite live
 * region, but after a switch TalkBack 16 says only `selected`; the new route
 * is read when focused.
 */
@Composable
private fun RouteBlock(
    ui: WoodstockUiState,
    gutter: Dp,
    actions: MainActions,
) {
    val stopCenter =
        with(LocalDensity.current) {
            WB.type.stopName.lineHeight
                .toDp()
        } / 2
    val marks = remember { JourneyMarks() }
    val line = ui.main?.journey?.line
    // The directions button (docs/design/directions.md, Woodstock): ending the journey line, else beside FROM's dock.
    val directions = ui.main?.directions
    val spot = remember { DirectionsSpot() }
    // Route alerts for the app's one route, on or off (docs/domain/route-alerts.md "The bell").
    val bellSpot = remember { DirectionsSpot() }
    val modes: (@Composable (Modifier) -> Unit)? =
        ui.main?.takeIf { it.gettingThere != null || it.locationOff }?.let { main ->
            { place ->
                GettingThereRow(
                    main.gettingThere,
                    ui.fromLabel,
                    main.fromMinutes,
                    actions.onGettingThere,
                    actions.onTypedTime,
                    place,
                    main.locationInvite(actions),
                )
            }
        }
    WithDirections(directions, spot, first = line != null, actions.onDirections) {
        Box(Modifier.padding(horizontal = gutter).fillMaxWidth().height(IntrinsicSize.Min)) {
            JourneyRail(marks, line)
            Column {
                JourneyLead(
                    line,
                    marks,
                    spot.takeIf { directions != null },
                    MODES_TO_FROM,
                    modes,
                    actions.onTurnOnLocation.takeIf {
                        ui.main?.locationOff ==
                            true
                    },
                )
                WithBell(actions.bell, bellSpot) {
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .padding(start = RAIL_TO_TEXT)
                            .clearAndSetSemantics {
                                contentDescription = ui.spokenRoute
                                liveRegion = LiveRegionMode.Polite
                            },
                    ) {
                        NameWithDirections(
                            ui.fromLabel,
                            WB.type.stopName,
                            spot.takeIf { directions != null && line == null },
                            textModifier = Modifier.onGloballyPositioned(marks.from.placed),
                            onTextLayout = marks.from.firstLine,
                        )
                        Spacer(Modifier.height(BETWEEN_STOPS))
                        NameWithGlyph(
                            ui.toLabel,
                            WB.type.stopName,
                            actions.bell?.let { bell -> { m -> BellGlyph(bell, bellSpot, m) } },
                            textModifier = Modifier.onGloballyPositioned(marks.to.placed),
                            onTextLayout = marks.to.lastLine,
                        )
                        // Room for the dots after TO, less what may reach into the gap below.
                        Spacer(Modifier.height((TAIL_BELOW_TO - stopCenter - TAIL_OVERHANG).coerceAtLeast(0.dp)))
                    }
                }
            }
        }
    }
}

/** `Full timetable ›`: 16 semibold `ink`, the chevron `ink2`, in a 48 dp target. */
@Composable
private fun TimetableLink(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier
            .heightIn(min = Space.target)
            .clickable(role = Role.Button, onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(stringResource(R.string.full_timetable), style = WB.type.link, color = WB.colors.ink)
        Icon(
            LinkChevron,
            contentDescription = null,
            tint = WB.colors.ink2,
            modifier = Modifier.padding(start = 6.dp).size(CHEVRON_WIDTH.dp, CHEVRON_HEIGHT.dp),
        )
    }
}
