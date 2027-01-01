// WhenBoat's route block (docs/design/arrive-by.md): the two stops, with where
// the rider leaves from above them, and where they go and by when below.
package dev.whenboat.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.whenboat.app.trips.FromChoice
import dev.whenboat.app.trips.PlaceChoice
import dev.whenboat.app.trips.TripEnds
import dev.whenboat.app.ui.theme.Space
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.arriveByLabel
import dev.whenboat.core.engine.tr

/** What the two rows can do. */
data class EndsActions(
    val onLeavingFrom: () -> Unit = {},
    /** `Leaving from`, on `Custom time`. */
    val onCustomTime: () -> Unit = {},
    val onArriveBy: () -> Unit = {},
    val onLeave: (FromChoice) -> Unit = {},
    val onClearTime: () -> Unit = {},
)

/** What a row says once something is set. */
internal class EndContent(
    val title: String,
    /** Under the title; ` · ` between its parts is layout. */
    val detail: String?,
    val spoken: String,
    /** The dots: false while the app has no minutes for this part. */
    val counted: Boolean,
    /** The detail asks for the minutes, in blue. */
    val asks: Boolean = false,
    /** Between the title and the detail: the soonest there is, when the time can't be met. */
    val soonest: String? = null,
    val finding: Boolean = false,
)

/** `From where · how long`, the row above FROM. Null: the blue text. */
internal fun fromContent(
    state: MainUiState,
    lang: String,
): EndContent? {
    fun said(vararg parts: String?) = EndsText.heard(listOfNotNull(tr(lang, "ends.from"), *parts).joinToString(DOT_SEPARATOR), lang)

    fun counted(
        title: String,
        detail: String,
    ) = EndContent(title, detail, said(title, detail), counted = true)

    fun minutes(n: Int) = EndsText.minutes(n, GettingThere.Other, PlaceLeg.To, lang)
    return when (val from = state.ends?.from) {
        null, FromEnd.Unset -> {
            null
        }

        FromEnd.Here -> {
            val line = state.journey?.line
            val title = tr(lang, "ends.here")
            // `You` is the title here.
            val detail =
                line
                    ?.text
                    ?.split(DOT_SEPARATOR)
                    ?.drop(1)
                    ?.joinToString(DOT_SEPARATOR)
                    ?.ifEmpty { null }
            EndContent(
                title,
                detail,
                said(title, line?.spoken ?: detail),
                counted = line?.leg != null,
                finding = line?.finding == true,
            )
        }

        is FromEnd.Own -> {
            counted(minutes(from.minutes), tr(lang, "ends.ownTime"))
        }

        is FromEnd.Usual -> {
            counted(tr(lang, "ends.usual"), minutes(from.minutes))
        }

        is FromEnd.Place -> {
            val title = from.place.label(lang)
            val detail = from.minutes?.let { EndsText.minutes(it, from.mode, PlaceLeg.To, lang) } ?: tr(lang, "ends.setMinutes")
            EndContent(title, detail, said(title, detail), counted = from.minutes != null, asks = from.minutes == null)
        }
    }
}

/** `Arrive by 9:00` and where they go, the row below TO. Null: the blue text. */
internal fun toContent(
    state: MainUiState,
    lang: String,
): EndContent? {
    val ends = state.ends
    val time = ends?.time
    val problem = ends?.arrive?.problem
    val by = problem?.row ?: state.arriveBy
    if (ends == null || time == null || by == null) return null
    val detail = EndsText.going(ends.to, lang)
    val minutes = ends.to.minutes
    return EndContent(
        by.text,
        detail,
        EndsText.heard(listOfNotNull(by.spoken, problem?.soonest?.spoken, detail).joinToString(DOT_SEPARATOR), lang),
        counted = (minutes ?: 0) > 0,
        asks = minutes == null,
        soonest = problem?.soonest?.text,
    )
}

/** Between a row's icon and its dots. */
private val ICON = 18.dp
private val ICON_REACH = ICON / 2 + 4.dp
private val ROW_INSET = 10.dp

/** Between a row's words and the directions glyph. */
private val WORDS_TO_GLYPH = 14.dp

/** The rows above FROM and below TO, around [stops], the two stops' own. */
@Composable
internal fun EndsRoute(
    state: MainUiState,
    gutter: Dp,
    actions: MainActions,
    /** The stops and the flip button, given the marks and the spot for directions after FROM's name. */
    stops: @Composable (JourneyMarks, DirectionsSpot?) -> Unit,
) {
    val lang = rememberEngineLanguage()
    val from = fromContent(state, lang)
    val to = toContent(state, lang)
    val marks = remember { JourneyMarks() }
    val directions = state.directions
    val spot = remember { DirectionsSpot() }
    // Directions to FROM: on the You line, else after FROM's name (docs/design/directions.md).
    val onYouLine = state.ends?.from == FromEnd.Here && from?.detail != null
    val glyph = spot.takeIf { directions != null }
    // The location sheet's `Set a custom time` with no row for the terminal's own minutes, which a saved place's isn't:
    // `Leaving from`, with the minutes in view.
    // Flow: docs/flows/time-to-terminal.md#invite-the-rider-to-turn-location-on
    if (from == null || state.ends?.from is FromEnd.Place) {
        LaunchedEffect(actions.customTimeAsked) {
            if (actions.customTimeAsked) {
                actions.onCustomTimeAsked()
                actions.ends.onCustomTime()
            }
        }
    }
    WithDirections(directions, spot, first = false, actions.onDirections) {
        Box(Modifier.padding(horizontal = gutter).fillMaxWidth().height(IntrinsicSize.Min)) {
            EndsRail(marks, from, to)
            Column {
                if (from == null) {
                    Invite(tr(lang, "ends.setFrom"), "set-leaving-from", actions.ends.onLeavingFrom)
                } else {
                    EndRow(
                        from,
                        marks.you,
                        tr(lang, "ends.clearFrom"),
                        "leaving-from",
                        actions.ends.onLeavingFrom,
                        { actions.ends.onLeave(FromChoice.None) },
                        glyph.takeIf { onYouLine },
                    )
                    Modes(state, actions)
                }
                stops(marks, glyph.takeUnless { onYouLine })
                if (to == null) {
                    Invite(tr(lang, "ends.setBy"), "set-arrive-by", actions.ends.onArriveBy)
                } else {
                    EndRow(to, marks.by, tr(lang, "ends.clearBy"), "arrive-by", actions.ends.onArriveBy, actions.ends.onClearTime)
                }
                TripHint(state.hint, Modifier.padding(start = RAIL_TO_TEXT))
            }
        }
    }
}

@Composable
private fun Invite(
    text: String,
    tag: String,
    onClick: () -> Unit,
) = TextLink(text, onClick, Modifier.padding(start = RAIL_TO_TEXT).testTag(tag), style = WB.type.remind)

/** The ways between the place and FROM. The minutes of a saved place are its own; the others are the terminal's. */
@Suppress("UnusedReceiverParameter") // Only ever a part of the block's column.
@Composable
private fun ColumnScope.Modes(
    state: MainUiState,
    actions: MainActions,
) {
    val place = Modifier.padding(start = RAIL_TO_TEXT - CAPSULE_INSET)
    val from = state.ends?.from
    if (from is FromEnd.Place) {
        PlaceModeRow(from, state.placeMinutes, { actions.ends.onLeave(FromChoice.Place(it)) }, place)
    } else if (state.gettingThere != null || state.locationOff) {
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

/**
 * The ways between a saved place and the ferry. `Custom time` asks for the
 * minutes; until the rider picks them the way in use stays, unless [own] from
 * before bring it back.
 */
@Composable
private fun PlaceModeRow(
    from: FromEnd.Place,
    own: Int?,
    onChoose: (PlaceChoice) -> Unit,
    modifier: Modifier,
) {
    val lang = rememberEngineLanguage()
    var asking by rememberSaveable { mutableStateOf(false) }
    TravelModeRow(
        from.mode,
        { way ->
            if (way != GettingThere.Other || own != null) onChoose(PlaceChoice(from.place.id, way))
            if (way == GettingThere.Other) asking = true
        },
        modifier,
    )
    if (asking) {
        MinutesDialog(
            tr(lang, "ends.howLongTo", "place" to from.place.label(lang)),
            own,
            onChoose = {
                onChoose(PlaceChoice(from.place.id, GettingThere.Other, it))
                asking = false
            },
            onDismiss = { asking = false },
            choices = TripEnds.MINUTE_CHOICES,
        )
    }
}

@Composable
private fun EndRow(
    content: EndContent,
    mark: RailMark,
    clear: String,
    tag: String,
    onOpen: () -> Unit,
    onClear: () -> Unit,
    glyph: DirectionsSpot? = null,
) {
    Row {
        Row(
            Modifier
                .weight(1f)
                .heightIn(min = Space.target)
                .clickable(role = Role.Button, onClick = onOpen)
                .testTag(tag)
                .clearAndSetSemantics {
                    contentDescription = content.spoken
                    role = Role.Button
                    onClick {
                        onOpen()
                        true
                    }
                }.padding(start = RAIL_TO_TEXT, top = ROW_INSET, bottom = ROW_INSET),
            verticalAlignment = Alignment.Bottom,
        ) {
            Column(Modifier.weight(1f, fill = false)) {
                StopName(
                    content.title,
                    Modifier.onGloballyPositioned(mark.placed),
                    WB.type.stopName,
                    arrow = true,
                    onTextLayout = mark.firstLine,
                )
                content.soonest?.let {
                    Text(
                        it.forWrapping(),
                        Modifier.padding(top = 2.dp),
                        style = WB.type.zoneNote.copy(fontWeight = FontWeight.Medium),
                        color = WB.colors.ink,
                    )
                }
                content.detail?.let {
                    DotSeparatedText(
                        it,
                        style = WB.type.zoneNote,
                        color = if (content.asks) WB.colors.blue else WB.colors.ink2,
                        modifier = Modifier.padding(top = 2.dp),
                    )
                }
            }
            if (glyph != null) {
                val size = with(LocalDensity.current) { (WB.type.zoneNote.fontSize * GLYPH_RATIO).toDp() }
                DirectionsGlyph(glyph, Modifier.padding(start = WORDS_TO_GLYPH, end = WORDS_TO_GLYPH).size(size))
            }
        }
        IconButton(onClear, Modifier.size(Space.target).testTag("clear-$tag")) {
            Icon(WhenBoatIcons.Close, contentDescription = clear, tint = WB.colors.ink2, modifier = Modifier.size(20.dp))
        }
    }
}

private const val GLYPH_RATIO = 1.25f

private val DOT_ON = 0.5.dp
private val DOT_OFF = 6.dp
private val DOT_WIDTH = 2.5.dp

/**
 * The rail with both ends: the stops and the ferry line, the pin and the flag
 * level with their rows, and dots only for a part of the trip the app counts.
 */
@Composable
private fun EndsRail(
    marks: JourneyMarks,
    from: EndContent?,
    to: EndContent?,
) {
    val sea = WB.colors.sea
    val ferryAlpha = WB.colors.routeAlpha
    val quiet = WB.colors.ink2.copy(alpha = YOU_ALPHA)
    val spin = findingSpin(from?.finding == true)
    var top by remember { mutableFloatStateOf(Float.NaN) }
    Box(Modifier.width(RAIL_WIDTH).fillMaxHeight().onGloballyPositioned { top = it.positionInRoot().y }) {
        Canvas(Modifier.width(RAIL_WIDTH).fillMaxHeight()) {
            val fromY = marks.from.y - top
            val toY = marks.to.y - top
            if (fromY.isNaN() || toY.isNaN()) return@Canvas
            drawStops(fromY, toY, sea, ferryAlpha)
            val stop = (STOP_RADIUS + DOT_GAP).toPx()
            val reach = ICON_REACH.toPx()

            fun leg(
                start: Float,
                end: Float,
            ) {
                if (end <= start) return
                drawLine(
                    color = quiet,
                    start = Offset(size.width / 2, start),
                    end = Offset(size.width / 2, end),
                    strokeWidth = DOT_WIDTH.toPx(),
                    cap = StrokeCap.Round,
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(DOT_ON.toPx(), DOT_OFF.toPx())),
                )
            }
            val youY = marks.you.y - top
            if (from?.counted == true && !youY.isNaN()) leg(youY + reach, fromY - stop)
            val byY = marks.by.y - top
            if (to?.counted == true && !byY.isNaN()) leg(toY + stop, byY - reach)
            if (from?.finding == true && !youY.isNaN()) {
                val r = SPINNER_RADIUS.toPx()
                drawArc(
                    color = quiet,
                    startAngle = spin.value,
                    sweepAngle = SPINNER_SWEEP,
                    useCenter = false,
                    topLeft = Offset(size.width / 2 - r, youY - r),
                    size = Size(2 * r, 2 * r),
                    style = Stroke(width = SPINNER_WIDTH.toPx(), cap = StrokeCap.Round),
                )
            }
        }

        @Composable
        fun Mark(
            icon: ImageVector,
            mark: RailMark,
        ) = Icon(
            icon,
            contentDescription = null,
            tint = sea,
            modifier =
                Modifier.size(ICON).graphicsLayer {
                    val y = mark.y - top
                    alpha = if (y.isNaN()) 0f else 1f
                    translationY = if (y.isNaN()) 0f else y - size.height / 2
                },
        )
        if (from != null && !from.finding) Mark(WhenBoatIcons.PinFilled, marks.you)
        if (to != null) Mark(WhenBoatIcons.Flag, marks.by)
    }
}
