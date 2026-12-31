// Calm v3 main screen (docs/design/README.md): masthead, route with the dashed
// ferry line, the sky answer panel with its track (the wave, the boats, the
// buoy and the pier: TrackFoot.kt), up to three rows, "Full timetable" and the
// footnote. With location in use, the `Getting there` row sits in the route,
// between the journey line and FROM (TravelModeRow.kt). At accessibility font sizes the answer panel comes
// first, directly under the masthead, and the route follows it.
package dev.whenboat.app.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.EaseInOut
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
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
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.reminders.NoticeKind
import dev.whenboat.app.ui.theme.MAX_COLUMN
import dev.whenboat.app.ui.theme.NARROW_WIDTH
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.fixedSize
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ArriveProblem
import dev.whenboat.core.engine.BoatLabel
import dev.whenboat.core.engine.LiveLine
import dev.whenboat.core.engine.Spoken
import dev.whenboat.core.engine.said
import dev.whenboat.core.engine.tr
import kotlinx.coroutines.delay

/** From this system font scale on, the answer panel moves above the route (design: AX1+). */
const val ACCESSIBILITY_FONT_SCALE = 1.5f

/** The design shows at most three notes in the panel; more live in the timetable. */
private const val MAX_NOTES = 3

/** Below this window height (a phone in landscape) the answer comes before the route, so it's on the first screen. */
internal val SHORT_WINDOW = 480.dp

/** First launch: the bundled timetable usually answers well within this, so nothing is said before it. */
private const val QUIET_START_MS = 1_500L

/** The controls that open another screen: back from it, focus returns to the one that opened it. */
internal class Openers {
    val timetable = FocusRequester()
    val setup = FocusRequester()
}

/**
 * [returnedFrom]: the screen Back just closed (Navigator.returnedFrom).
 * Keyboard and D-pad focus goes back to the control that opened it, then
 * [onFocusReturned] ([ReturnFocus]). [motion]: whether the track's ambient may
 * run and whether this is the activity's first track (it draws on).
 */
@Composable
fun MainScreen(
    state: MainUiState?,
    syncing: Boolean,
    reduceMotion: Boolean,
    actions: MainActions,
    modifier: Modifier = Modifier,
    advisoryActions: AdvisoryActions = AdvisoryActions(),
    returnedFrom: Screen? = null,
    onFocusReturned: () -> Unit = {},
    motion: TrackMotion = TrackMotion.Still,
) {
    val openers = remember { Openers() }
    val window = LocalWindowInfo.current.containerSize
    val (width, height) = with(LocalDensity.current) { window.width.toDp() to window.height.toDp() }
    // Beside the timetable (TwoColumns.kt) there is no link to it.
    val beside = LocalTimetableBeside.current
    ReturnFocus(returnedFrom, onFocusReturned) { screen ->
        // The links are there only once there's data; "Set up my commute" only without a commute.
        val links = state != null && state.hasData
        when {
            screen is Screen.Timetable -> openers.timetable.takeIf { links && !beside }
            screen is Screen.EditCommute -> openers.setup.takeIf { state != null && state.hasData && !state.hasCommute }
            else -> null
        }
    }
    val narrow = width <= NARROW_WIDTH
    val gutter = if (narrow) Space.gutterNarrow else Space.gutter
    val answerFirst =
        LocalDensity.current.fontScale >= ACCESSIBILITY_FONT_SCALE || height < SHORT_WINDOW ||
            (beside && height < SHORT_PANEL)
    val pane = stringResource(R.string.app_name)
    val scroll = rememberScrollState()
    ScrollToPanel(scroll, actions, reduceMotion)
    Column(
        modifier
            .fillMaxSize()
            .background(WB.colors.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .verticalScroll(scroll)
            // Coming back from another screen, TalkBack says where it is.
            .semantics { paneTitle = pane },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.widthIn(max = MAX_COLUMN).fillMaxWidth()) {
            MainContent(state, syncing, narrow, gutter, answerFirst, reduceMotion, motion, actions, advisoryActions, openers)
        }
    }
}

/** A boat tapped in a row further down the page, or in the full timetable: the page goes back to its top, where the panel shows it. */
@Composable
internal fun ScrollToPanel(
    scroll: ScrollState,
    actions: MainActions,
    reduceMotion: Boolean,
) {
    val inView by rememberUpdatedState(actions.onPanelInView)
    LaunchedEffect(actions.panelAsked) {
        if (!actions.panelAsked) return@LaunchedEffect
        try {
            if (reduceMotion) scroll.scrollTo(0) else scroll.animateScrollTo(0)
        } finally {
            // Also when the rider's own drag stops the scroll, so the next tap starts another.
            inView()
        }
    }
}

@Composable
private fun MainContent(
    state: MainUiState?,
    syncing: Boolean,
    narrow: Boolean,
    gutter: Dp,
    answerFirst: Boolean,
    reduceMotion: Boolean,
    motion: TrackMotion,
    actions: MainActions,
    advisoryActions: AdvisoryActions,
    openers: Openers,
) {
    // The rail's caption (track-continuum.md §5): the panel shows it, the rows echo it.
    val caption = rememberTrackCaption()
    Column {
        Masthead(gutter)
        if (state == null || !state.hasData) {
            Spacer(Modifier.height(Space.mastheadToRoute))
            EmptyPanel(syncing, gutter, actions.onRetry)
            return@Column
        }
        // One advisory banner, directly above the answer panel. It is never part of the answer.
        val banner = state.advisory
        if (answerFirst) {
            Spacer(Modifier.height(16.dp))
            Popping(banner) {
                Column {
                    AdvisoryBanner(it, gutter, advisoryActions)
                    Spacer(Modifier.height(16.dp))
                }
            }
            AnswerPanel(state, narrow, gutter, reduceMotion, actions, motion = motion, caption = caption, first = true)
            Popping(state.parking) { ParkingLine(it, gutter) }
            Popping(state.busy) { BusySection(it, state.ferry, gutter) }
            Popping(actions.onExact) { ExactAsk(gutter, it) }
            Spacer(Modifier.height(16.dp))
            Route(state, gutter, actions)
        } else {
            Spacer(Modifier.height(16.dp))
            Route(state, gutter, actions)
            Popping(banner) {
                Column {
                    Spacer(Modifier.height(Space.routeToBanner))
                    AdvisoryBanner(it, gutter, advisoryActions)
                }
            }
            Spacer(Modifier.height(if (banner != null) Space.bannerToPanel else Space.routeToPanel))
            AnswerPanel(state, narrow, gutter, reduceMotion, actions, motion = motion, caption = caption)
            Popping(state.parking) { ParkingLine(it, gutter) }
            Popping(state.busy) { BusySection(it, state.ferry, gutter) }
            Popping(actions.onExact) { ExactAsk(gutter, it) }
        }
        PoppingEach(state.notices, { it.key }) { n -> Notice(n, gutter, actions) }
        // Beside the timetable (TwoColumns.kt) the rows and the link to it are its job, as on iPad.
        val beside = LocalTimetableBeside.current
        if (!beside) {
            Spacer(Modifier.height(Space.panelToRows))
            Rows(state.rows, gutter, actions.onRow, departed = state.departed, washed = caption.washed, there = state.there)
        }
        Column(Modifier.padding(horizontal = gutter).padding(top = if (beside) 12.dp else Space.rowsToLink - 12.dp)) {
            if (!beside) {
                TextLink(stringResource(R.string.full_timetable), actions.onTimetable, Modifier.focusRequester(openers.timetable))
            }
            if (!state.hasCommute && !state.tripModel) {
                TextLink(stringResource(R.string.setup_commute), actions.onSetup, Modifier.focusRequester(openers.setup))
            }
            if (state.browsingAwayFromCommute &&
                !state.tripModel
            ) {
                TextLink(stringResource(R.string.back_to_commute), actions.onBackToCommute)
            }
            // The engine's footnote; with a band label its OpenStreetMap attribution is a link.
            FootnoteText(
                state.footnote,
                state.footnoteSpoken,
                state.footnoteLinks,
                style = WB.type.footnote,
                color = WB.colors.ink2,
                modifier = Modifier.padding(top = 12.dp, bottom = 24.dp),
            )
        }
    }
}

/**
 * A note with its ⓘ: the glyph scales with the note's text and sits centred on
 * the first line, at any font size.
 */
@Composable
fun InfoLine(text: String) {
    val style = WB.type.note
    val density = LocalDensity.current
    val size = maxOf(16.dp, with(density) { style.fontSize.toDp() } * 1.05f)
    val line = with(density) { style.lineHeight.toDp() }
    Row {
        Icon(
            WhenBoatIcons.Info,
            contentDescription = null,
            tint = WB.colors.blue,
            modifier = Modifier.padding(top = ((line - size) / 2).coerceAtLeast(0.dp)).size(size),
        )
        Text(text, Modifier.padding(start = 8.dp), style = style, color = WB.colors.ink)
    }
}

/** The detail with its middle dot in [accent] (`blue`; Woodstock's `ink2`): `Leave work by 5:00 · 5:20 ferry`. */
fun detailWithDot(
    detail: String,
    accent: Color,
) = buildAnnotatedString {
    val parts = detail.split(" · ")
    parts.forEachIndexed { i, p ->
        // A no-break space keeps the dot with the part before it when the line wraps, and `6:55 AM` and `20 min` stay whole.
        if (i > 0) withStyle(SpanStyle(color = accent)) { append("\u00A0· ") }
        append(p.keepNumbersWhole().keepLastLetter())
    }
}

/** The mark and the wordmark. Nothing else. */
@Composable
private fun Masthead(gutter: Dp) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(start = gutter, end = gutter, top = 12.dp)
            .heightIn(min = Space.target),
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
    }
}

/** How far the dots fading out after TO may reach into the gap below the route; the route keeps room for the rest. */
internal val TAIL_OVERHANG = 8.dp

/**
 * FROM and TO joined by the dashed ferry line, with the flip button on the
 * right. With the engine's journey line, `You · 0.6 mi away · 15 min walk`
 * above FROM with its dimmed dot and dotted leg, and with location in use the
 * `Getting there` row between them; after TO, the dots fading out.
 */
@Composable
private fun Route(
    state: MainUiState,
    gutter: Dp,
    actions: MainActions,
) {
    if (state.ends != null) {
        EndsRoute(state, gutter, actions) { marks, spot -> StopsRow(state, marks, spot, actions) }
        return
    }
    val marks = remember { JourneyMarks() }
    val line = state.journey?.line
    // The directions button (docs/design/directions.md): ending the journey line, else beside FROM's name.
    val directions = state.directions
    val spot = remember { DirectionsSpot() }
    val modes: (@Composable (Modifier) -> Unit)? =
        if (state.gettingThere == null && !state.locationOff) {
            null
        } else {
            { place ->
                GettingThereRow(
                    state.gettingThere,
                    state.fromName,
                    state.fromMinutes,
                    actions.onGettingThere,
                    actions.onTypedTime,
                    place,
                    state.locationInvite(actions),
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
                    0.dp,
                    modes,
                    actions.onTurnOnLocation.takeIf { state.locationOff },
                )
                StopsRow(state, marks, spot.takeIf { directions != null && line == null }, actions)
                if (state.hint) {
                    TripHint(true, Modifier.padding(start = RAIL_TO_TEXT))
                } else {
                    // Room for the dots after TO, less TO's own and what may reach into the gap below.
                    Spacer(Modifier.height((TAIL_BELOW_TO - Space.target / 2 - TAIL_OVERHANG).coerceAtLeast(0.dp)))
                }
            }
        }
    }
}

/** `Not your trip? Tap to change.` TalkBack hears what a tap does on the stops instead. */
@Composable
internal fun TripHint(
    shows: Boolean,
    modifier: Modifier = Modifier,
) {
    if (!shows) return
    Text(
        stringResource(R.string.trip_hint),
        modifier.padding(top = 6.dp).clearAndSetSemantics {},
        style = WB.type.zoneNote,
        color = WB.colors.ink2,
    )
}

/** The two stops, each a button that opens the picker on it, and the flip button. */
@Composable
private fun StopsRow(
    state: MainUiState,
    marks: JourneyMarks,
    spot: DirectionsSpot?,
    actions: MainActions,
) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).padding(start = RAIL_TO_TEXT, end = 8.dp)) { RouteStops(state, marks, spot, actions.onRoute) }
        // The hint names the direction it shows next; the route above then says the new one.
        CircleButton(
            WhenBoatIcons.Swap,
            stringResource(R.string.switch_direction),
            actions.onFlip,
            clickLabel = stringResource(R.string.flip_to, state.toName, state.fromName),
            iconModifier = Modifier.halfTurn(state.fromName to state.toName),
        )
    }
}

/** A stop's room above and below its words, where they are taller than its target. */
private val STOP_ROOM = 5.dp

/** 1 on the frame the two [ends] trade places, on its way to 0; another route doesn't move. */
@Composable
private fun swapped(ends: Pair<String, String>): () -> Float {
    if (!LocalMoves.current) return { 0f }
    val before = remember { mutableStateOf(ends to false) }
    if (before.value.first != ends) before.value = ends to (before.value.first == ends.second to ends.first)
    val left = changing(ends)
    return { if (before.value.second) left.value else 0f }
}

/** The flip button's arrows turn over when the [ends] trade places. */
@Composable
private fun Modifier.halfTurn(ends: Pair<String, String>): Modifier {
    val left = swapped(ends)
    return graphicsLayer { rotationZ = -180f * left() }
}

/**
 * The two stops on one edge, the caption over FROM's name. The rail's dots
 * show which way the boat goes; TalkBack hears it (`From …`, `To …`), FROM led
 * by the caption. Only the displayed names use the catalog's short forms.
 */
@Composable
private fun RouteStops(
    state: MainUiState,
    marks: JourneyMarks,
    spot: DirectionsSpot?,
    onChoose: (RouteStop) -> Unit,
) {
    val caption = if (state.tripModel) state.spokenCaption.orEmpty() else state.caption
    val heardFrom = state.journey?.takeIf { it.line != null }?.spokenFrom(state.fromName)
    // On a flip each name comes from the other's place.
    val apart =
        with(LocalDensity.current) {
            maxOf(
                WB.type.stopName.lineHeight
                    .toDp() + STOP_ROOM * 2,
                Space.target,
            ).toPx()
        }
    val swap = swapped(state.fromName to state.toName)

    @Composable
    fun Stop(
        name: String,
        mark: RailMark,
        first: Boolean,
    ) = NameWithDirections(
        name,
        WB.type.stopName,
        spot.takeIf { first },
        // The rail measures the name's place, outside the padding: only its picture moves.
        textModifier =
            Modifier.onGloballyPositioned(mark.placed).padding(0.dp).graphicsLayer {
                translationY = swap() * if (first) apart else -apart
                alpha = 1f - 0.7f * swap().coerceIn(0f, 1f)
            },
        arrow = true,
        onTextLayout = if (first) mark.firstLine else mark.lastLine,
    )
    StopButton(
        spokenFromStop(caption, state.fromName, heardFrom, rememberEngineLanguage()),
        stringResource(R.string.change_from),
        { onChoose(RouteStop.From) },
    ) {
        if (state.caption.isNotEmpty()) Label(state.caption.forWrapping(), Modifier.padding(bottom = 4.dp))
        Stop(
            state.route
                ?.from
                ?.shortName
                .orEmpty()
                .ifBlank { state.fromName },
            marks.from,
            true,
        )
    }
    StopButton(stringResource(R.string.stop_to, state.toName), stringResource(R.string.change_to), { onChoose(RouteStop.To) }) {
        Stop(
            state.route
                ?.to
                ?.shortName
                .orEmpty()
                .ifBlank { state.toName },
            marks.to,
            false,
        )
    }
}

/** One stop: heard as [spoken], and what a tap does is [choose]. */
@Composable
private fun StopButton(
    spoken: String,
    choose: String,
    onClick: () -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) = Column(
    Modifier
        .fillMaxWidth()
        .clickable(role = Role.Button, onClickLabel = choose, onClick = onClick)
        .clearAndSetSemantics {
            contentDescription = spoken
            role = Role.Button
            // The stops a flip or a pick changes are spoken; the countdown never is.
            liveRegion = LiveRegionMode.Polite
            onClick(choose) {
                onClick()
                true
            }
        }.heightIn(min = Space.target)
        .padding(vertical = STOP_ROOM),
    verticalArrangement = Arrangement.Center,
    content = content,
)

/** The engine's `noServiceToday`: the pair has no trips today (`No boats today`, the next boat on another day). */
internal val MainUiState.noServiceToday: Boolean get() = answer?.state == AnswerState.NoServiceToday

/** Between the words and the wave's box in a quiet panel: the study's `.quiet .wave` (woodstock.md, States). */
private val QUIET_TO_WAVE = 30.dp

/** The answer's words come in over this long, and the panel's height with them; the old ones are gone sooner. */
private const val ANSWER_MS = 280
private const val ANSWER_OUT_MS = 120

/** How far the new words rise into place. */
private val ANSWER_RISE = 12.dp

/**
 * The one sky surface: lead, number, detail, next, notes, the remind action,
 * and the track at its foot (the wave, the boats, the buoy, the pier and the
 * boarding label's lane; TrackFoot.kt).
 *
 * [quietWithoutService] is Woodstock's: on the engine's `noServiceToday` the
 * panel holds only the words and the wave, 30 dp apart, with no `Remind me to
 * leave` and no tap to remind (woodstock.md, States). WhenBoat leaves it off
 * and offers tomorrow's boat in every state.
 *
 * [first]: the panel comes before the route, so it says the soonest arrival
 * that the row under TO has, when a time can't be met.
 */
@Composable
internal fun AnswerPanel(
    state: MainUiState,
    narrow: Boolean,
    gutter: Dp,
    reduceMotion: Boolean,
    actions: MainActions,
    quietWithoutService: Boolean = false,
    motion: TrackMotion = TrackMotion.Still,
    caption: TrackCaption = rememberTrackCaption(),
    first: Boolean = false,
) {
    fun MainUiState.quiet() = quietWithoutService && noServiceToday

    // With a boat to catch, the panel is a button and has the remind action; never when it is quiet, and never at
    // the gate (`atTerminal`): the rider is already there, so there is no leaving to be reminded of (as on Apple).
    // A picked boat past its leave time keeps `On my way`, with no leave time left to be reminded of.
    fun MainUiState.leavable() = answer?.primary != null && !quiet() && answer.atTerminal != true

    fun MainUiState.remindable() = leavable() && (answer?.primary?.secondsRemaining ?: -1) >= 0
    Column(
        Modifier
            .padding(horizontal = gutter - Space.panelOutset)
            .fillMaxWidth()
            .clip(WB.shapes.panel)
            .background(WB.colors.panel),
    ) {
        // Everything above the foot. Its height changes with the words (a note comes at the switch and goes
        // at the sail-off, `Remind me to leave` comes and goes): it eases to the new height over the text's
        // change, so the track below never jumps on the frame its boats change (motion spec §6).
        // Under Remove animations the change is immediate, like the text.
        val resize = if (reduceMotion) Modifier else Modifier.animateContentSize(tween(ANSWER_MS, easing = Settle))
        val density = LocalDensity.current
        Column(resize) {
            AnimatedContent(
                targetState = state,
                contentKey = { it.answerKey },
                transitionSpec = {
                    val rise = with(density) { ANSWER_RISE.roundToPx() }
                    val change =
                        if (reduceMotion) {
                            fadeIn(snap()) togetherWith fadeOut(snap())
                        } else {
                            // The old words leave first, so the two never cross.
                            (
                                fadeIn(tween(ANSWER_MS - ANSWER_OUT_MS, ANSWER_OUT_MS)) +
                                    slideInVertically(tween(ANSWER_MS, ANSWER_OUT_MS, Settle)) { rise }
                            ) togetherWith
                                fadeOut(tween(ANSWER_OUT_MS))
                        }
                    // The column around it owns the height: this one takes its new size at once.
                    change using SizeTransform(clip = false) { _, _ -> snap() }
                },
                label = "answer",
            ) { s ->
                val a = s.answer
                val remindLabel = stringResource(R.string.action_remind)
                // One element whose label is the engine's spoken summary (track.panelSpoken: with the boarding
                // sentence while a boat is likely boarding). It isn't a live region: TalkBack would re-read the
                // whole summary every minute as the countdown moves, and nothing is announced when boarding starts.
                // Only with a boat to catch is it also a button (the remind action below is the main one).
                val remindable = s.remindable()
                val tap =
                    if (remindable) {
                        Modifier.clickable(role = Role.Button, onClickLabel = remindLabel, onClick = actions.onAnswer)
                    } else {
                        Modifier
                    }
                Column(
                    Modifier
                        .fillMaxWidth()
                        .then(tap)
                        .clearAndSetSemantics {
                            contentDescription = if (first) s.panelFirstSpoken else s.panelSpoken
                            if (remindable) {
                                role = Role.Button
                                onClick(remindLabel) {
                                    actions.onAnswer()
                                    true
                                }
                            }
                        }.padding(start = Space.panelPaddingSides, end = Space.panelPaddingSides, top = Space.panelPaddingTop),
                ) {
                    if (a != null) AnswerText(s, narrow, first)
                }
            }
            val remindable = state.remindable()
            // Too far away there is no trip to start (travel-time.md "Too far from here"), nor from a saved place.
            val trip =
                actions.onStopTrip
                    ?: actions.onMyWay.takeIf { state.leavable() && state.answer?.tooFar != true && state.ends?.from !is FromEnd.Place }
            val hasActions = remindable || state.back != null || trip != null
            Popping(state.boat, makesRoom = false) { PanelBoat(it, actions.onBoat) }
            if (hasActions) AnswerActions(state.reminderAt, state.reminderDelivery, actions, trip, remindable, state.back)
            // The boat rises BOAT_RISE above the wave's box, so a quiet panel's 30 dp is measured to the wave itself.
            val waveTop =
                when {
                    state.quiet() -> QUIET_TO_WAVE - BOAT_RISE
                    hasActions || state.boat != null -> 4.dp
                    else -> 20.dp
                }
            Spacer(Modifier.height(waveTop))
        }
        // The rail: a group of the day's boats on the timetable, each a button that shows its caption (never a
        // progress bar). The panel above still speaks the answer.
        TrackFoot(state.track, reduceMotion, motion, caption)
    }
}

/** `Likely boat: Argo`, on a line of its own over the actions: a tap finds that boat in Live boats. */
@Composable
private fun PanelBoat(
    boat: BoatLabel,
    onBoat: (BoatLabel) -> Unit,
) {
    val shows = tr(rememberEngineLanguage(), "boat.show")
    TextLink(
        boat.line,
        { onBoat(boat) },
        Modifier
            .padding(start = Space.panelPaddingSides, end = Space.panelPaddingSides, top = 4.dp)
            .semantics { onClick(shows, null) },
        style = WB.type.remind,
        icon = WhenBoatIcons.Heading,
    )
}

/**
 * Over the answer when no boat gets the rider there in time: why, and the boat
 * they may be on. The row under TO has the soonest arrival, and so does the panel when it is [first].
 * Flow: docs/flows/arrive-by.md#say-when-it-cant-be-done
 */
@Composable
private fun ArriveProblemLines(
    problem: ArriveProblem,
    first: Boolean,
) {
    Column(Modifier.padding(bottom = 14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(problem.title.text.forWrapping(), style = WB.type.link, color = WB.colors.ink)
        listOfNotNull(problem.aboard, problem.soonest.takeIf { first }).forEach {
            Text(it.text.forWrapping(), style = WB.type.next, color = WB.colors.ink2)
        }
        Box(Modifier.padding(top = 8.dp)) { Hairline() }
    }
}

@Composable
private fun AnswerText(
    s: MainUiState,
    narrow: Boolean,
    first: Boolean,
) {
    val a = s.answer ?: return
    val cd = s.countdown
    val arrive = s.ends?.arrive
    arrive?.problem?.let { ArriveProblemLines(it, first) }
    if (cd != null) {
        Text(cd.lead, style = WB.type.lead, color = WB.colors.lead)
        AnswerNumber(cd.quantities, narrow)
    } else {
        // `Shuttle service` over `Suspended`.
        a.text.lead?.let { Text(it, style = WB.type.lead, color = WB.colors.lead) }
        // `Leave now` is the answer itself, so it takes the number's colour; other headlines are ink.
        FittedHeadline(a.text.headline, color = if (a.state == AnswerState.LeaveNow) WB.colors.num else WB.colors.ink)
    }
    Text(
        detailWithDot(a.text.detail, WB.colors.dot),
        Modifier.padding(top = if (cd != null) 6.dp else 16.dp),
        style = WB.type.detail,
        color = WB.colors.ink,
    )
    // The row under TO already says the soonest arrival.
    arrive?.there?.takeIf { arrive.problem == null }?.let {
        Text(detailWithDot(it.text, WB.colors.dot), Modifier.padding(top = 2.dp), style = WB.type.detail, color = WB.colors.ink)
    }
    // With a time set, what missing this boat means stands in for `Next option`.
    val next = if (arrive?.there == null) a.text.next else arrive.next?.text
    next?.let { Text(it.forWrapping(), Modifier.padding(top = 6.dp), style = WB.type.next, color = WB.colors.ink2) }
    if (a.text.notes.isNotEmpty() || a.text.zoneNote != null) {
        Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            a.text.notes
                .take(MAX_NOTES)
                .forEach { note -> InfoLine(note.forWrapping()) }
            a.text.zoneNote?.let { Text(it, style = WB.type.zoneNote, color = WB.colors.ink2) }
        }
    }
}

/**
 * `Remind me to leave`, or a filled bell with `Reminder set · 5:00 PM` once the
 * OS accepted one; `about 5:00 PM` when Android could only promise an inexact
 * alarm, `notifications are off` when it can't be heard at all (as on Apple), and
 * `battery use restricted` when Android holds it until the app is opened.
 * With a picked boat, [back] (`Show 5:20 ferry`) goes to the one the answer
 * would choose, at the far edge of the same line or under it where they don't fit.
 */
@Composable
private fun AnswerActions(
    reminderAt: String?,
    delivery: ReminderDelivery,
    actions: MainActions,
    trip: (() -> Unit)?,
    remindable: Boolean,
    back: Spoken?,
) {
    val text =
        when {
            reminderAt == null -> stringResource(R.string.action_remind)
            delivery == ReminderDelivery.NotificationsOff -> stringResource(R.string.reminder_set_notifications_off)
            delivery == ReminderDelivery.Restricted -> stringResource(R.string.reminder_set_restricted)
            delivery == ReminderDelivery.About -> timedString(R.string.reminder_set_short_inexact, reminderAt)
            else -> stringResource(R.string.reminder_set_short, reminderAt)
        }.keepNumbersWhole()
    // Location is off: greyed, and a tap says what it needs.
    val greyed = actions.onStopTrip == null && actions.onMyWayNeedsLocation
    val needed = tr(rememberEngineLanguage(), "location.needed")
    if (actions.onStopTrip != null) actions.tripFerry?.let { TripBoat(it) }
    FlowRow(
        Modifier.fillMaxWidth().padding(start = Space.panelPaddingSides, end = Space.panelPaddingSides, top = 4.dp),
        horizontalArrangement = if (back != null && trip == null) Arrangement.SpaceBetween else Arrangement.spacedBy(12.dp),
    ) {
        Popping(trip, makesRoom = false) { onTrip ->
            val press = remember { MutableInteractionSource() }
            Box(
                Modifier
                    .sizeIn(minWidth = Space.target, minHeight = Space.target)
                    .clickable(press, LocalIndication.current, role = Role.Button, onClick = onTrip)
                    .semantics {
                        liveRegion = LiveRegionMode.Polite
                        if (greyed) stateDescription = needed
                    },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    stringResource(if (actions.onStopTrip != null) R.string.stop else R.string.on_my_way),
                    Modifier
                        .gives(press)
                        .alpha(if (greyed) GREYED else 1f)
                        .background(WB.colors.blue, WB.shapes.button)
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    style = WB.type.remind,
                    color = WB.colors.bg,
                )
            }
        }
        Popping(Unit.takeIf { remindable }, makesRoom = false) {
            TextLink(
                text,
                actions.onAnswer,
                style = WB.type.remind,
                icon = reminderIcon(reminderAt != null, delivery) ?: WhenBoatIcons.Bell,
                iconModifier = Modifier.rings(reminderAt != null),
            )
        }
        Popping(back, makesRoom = false) { to ->
            TextLink(
                to.text.keepNumbersWhole(),
                actions.onBackToNext,
                Modifier.semantics { contentDescription = to.spoken },
                style = WB.type.remind,
            )
        }
    }
}

/** `On my way · 5:20 ferry`: which boat `Stop` is about, while the panel shows another one. */
@Composable
private fun TripBoat(ferry: LiveLine) {
    val label = stringResource(R.string.on_my_way)
    val heard = said(rememberEngineLanguage(), "$label · ${ferry.spoken}")
    Text(
        "$label · ${ferry.text}".forWrapping(),
        Modifier
            .padding(start = Space.panelPaddingSides, end = Space.panelPaddingSides, top = 12.dp)
            .clearAndSetSemantics { contentDescription = heard },
        style = WB.type.zoneNote,
        color = WB.colors.ink,
    )
}

/**
 * Up to three upcoming sailings as a table (SailingTable.kt): the day over the
 * rows that depart on it, the column heads, then the rows. Above them, the
 * boat you're on ([departed]), quiet and never a button, until its timetable
 * arrival.
 */
@Composable
internal fun Rows(
    rows: List<RowUi>,
    gutter: Dp,
    onRow: (String) -> Unit,
    departed: RowUi? = null,
    washed: String? = null,
    there: Boolean = false,
) {
    val all = listOfNotNull(departed) + rows
    val lines = all.map { it.line() }
    val table = tableColumns(lines)
    val timeWidth = stackedTimeWidth(lines)
    val settled = rememberSettled()
    Column(Modifier.padding(horizontal = gutter)) {
        all.forEachIndexed { i, row ->
            if (i == 0 || all[i - 1].tableDay != row.tableDay) TableDay(row.tableDay, Modifier.padding(top = if (i == 0) 0.dp else 18.dp))
            if (i == 0) TableHead(table, arrives = if (there) "ends.column" else "table.arrives")
            key(row.sailingId) {
                Box(Modifier.glides(settled(), i)) {
                    UpcomingRow(row, table, timeWidth, row.sailingId == washed) { onRow(row.sailingId) }
                }
            }
        }
    }
}

/** The wash's corners: the row's own box, softened. */
private val ROW_WASH_SHAPE = RoundedCornerShape(8.dp)

@Composable
private fun UpcomingRow(
    row: RowUi,
    table: TableColumns,
    timeWidth: Dp,
    washed: Boolean,
    onClick: () -> Unit,
) {
    val words = rememberChromeWords()
    val reminder = row.reminderAt?.let { spokenReminder(it, row.reminderDelivery, words) }
    val spoken = rowSpoken(row.spokenDeparture, null, reminder, row.busy, rememberEngineLanguage())
    // The rail's caption names this sailing: an 8 % `blue` wash, fading with the caption (track-continuum.md §5).
    val wash by animateFloatAsState(if (washed) ROW_ECHO_ALPHA else 0f, tween(CAPTION_FADE_MS, easing = EaseInOut), label = "wash")
    Column(
        Modifier
            .fillMaxWidth()
            .background(WB.colors.blue.copy(alpha = wash), ROW_WASH_SHAPE)
            .rowAction(row.shows, spoken, stringResource(R.string.action_show_ferry), onClick),
    ) {
        TableRow(row.line(), table, timeWidth)
    }
}

/**
 * After a cancellation: an ⓘ sentence, up to two one-tap alternatives, and a
 * dismiss ✕. After a fresh earlier estimate moved an alert: the engine's
 * confirmation (only as-is when the alert will really sound on time) and its
 * summary.
 */
@Composable
internal fun Notice(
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
        Column(Modifier.weight(1f).padding(top = 12.dp)) {
            if (n.kind == NoticeKind.Moved) {
                MovedLine(n)
            } else {
                InfoLine(n.message.forWrapping())
            }
            n.alternatives.forEach { (id, label) ->
                TextLink(
                    label.keepNumbersWhole(),
                    { actions.onNoticeAlternative(id) },
                    Modifier.padding(start = 24.dp),
                    style = WB.type.remind,
                )
            }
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
 * `Boat horn set for 4:57 PM` with the bell it has in the reminder sheet, then
 * the engine's summary in `ink2`. An inexact alert or one that can't sound says
 * so instead, in the words the answer panel's remind action uses.
 */
@Composable
private fun MovedLine(n: NoticeUi) {
    val at = n.at.orEmpty()
    val text =
        when (n.delivery) {
            ReminderDelivery.OnTime -> n.message
            ReminderDelivery.About -> timedString(R.string.reminder_set_short_inexact, at)
            ReminderDelivery.NotificationsOff -> stringResource(R.string.reminder_set_notifications_off)
            ReminderDelivery.Restricted -> stringResource(R.string.reminder_set_restricted)
        }.keepNumbersWhole()
    val style = WB.type.note
    val density = LocalDensity.current
    val size = maxOf(16.dp, with(density) { style.fontSize.toDp() } * 1.05f)
    val line = with(density) { style.lineHeight.toDp() }
    Row {
        Icon(
            reminderIcon(true, n.delivery) ?: WhenBoatIcons.BellFilled,
            contentDescription = null,
            tint = WB.colors.blue,
            modifier = Modifier.padding(top = ((line - size) / 2).coerceAtLeast(0.dp)).size(size),
        )
        Column(Modifier.padding(start = 8.dp)) {
            Text(text, style = style, color = WB.colors.ink)
            n.detail?.let { Text(it.forWrapping(), Modifier.padding(top = 4.dp), style = WB.type.zoneNote, color = WB.colors.ink2) }
        }
    }
}

/**
 * Nothing cached yet (the bundled timetable makes this rare): `Getting the
 * timetable…` in the panel with no wave, or the honest sentence and `Try again`.
 */
@Composable
internal fun EmptyPanel(
    syncing: Boolean,
    gutter: Dp,
    onRetry: () -> Unit,
) {
    // The bundle normally answers within a moment of the first launch: say nothing until it's clearly taking longer.
    var waited by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        delay(QUIET_START_MS)
        waited = true
    }
    if (syncing && !waited) return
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
