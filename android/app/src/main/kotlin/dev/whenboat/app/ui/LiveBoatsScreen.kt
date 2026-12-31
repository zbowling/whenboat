// The Live boats tab: where the operator's boats are now (data/Vessels.kt), on
// the miniature Bay or the 2D map, with the list over it. A plain chart stands
// in for the 2D map until its basemap loads, or if it can't. It polls only
// while the screen is resumed. Positions are shown, never used: the answer
// still comes from the timetable.
package dev.whenboat.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import dev.whenboat.app.R
import dev.whenboat.app.bay.BayAction
import dev.whenboat.app.data.LiveBoatsScope
import dev.whenboat.app.data.LiveOperator
import dev.whenboat.app.data.LiveTerminal
import dev.whenboat.app.data.Vessel
import dev.whenboat.app.data.VesselsDoc
import dev.whenboat.app.ui.bay.BayChoice
import dev.whenboat.app.ui.bay.BayStage
import dev.whenboat.app.ui.bay.BayTable
import dev.whenboat.app.ui.share.BoatPicture
import dev.whenboat.app.ui.share.ShareBoatSheet
import dev.whenboat.app.ui.share.ShareButton
import dev.whenboat.app.ui.share.shareable
import dev.whenboat.app.ui.share.sharedTripLine
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.BoatLink
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.LiveOpening
import dev.whenboat.core.engine.afterGate
import dev.whenboat.core.engine.boatFacts
import dev.whenboat.core.engine.clockTime
import dev.whenboat.core.engine.instantOrNull
import dev.whenboat.core.engine.liveOpening
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Instant
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

private const val POLL_MS = 15_000L

/** How long the last report is shown without a newer one. */
private const val KEEP_MS = 120_000L

/** The API's limit for a live feed: a newest position older than this isn't shown as live. */
private const val FEED_STALE_MS = 300_000L

/** How long the boats of a report too old to show wait for a newer one's answer. */
private const val QUICK_ANSWER_MS = 1_000L

/** From this age a boat's line says how old its report is. */
private const val OLD_REPORT_MS = 120_000L
private const val MINUTE_MS = 60_000L

/**
 * Whether the last report may still be shown when no newer one has come: for
 * 2 minutes after it came, and only while its newest position ([observedAt],
 * null when it gives none) is 5 minutes old or less.
 * Flow: docs/flows/live-boats.md#poll-while-the-tab-is-open
 */
internal fun keepsReport(
    fetchedAt: Long,
    observedAt: String?,
    now: Long,
): Boolean {
    val newest = instantOrNull(observedAt)?.toEpochMilli()
    return now - fetchedAt <= KEEP_MS && (newest == null || now - newest <= FEED_STALE_MS)
}

/** From this width the list is a sidebar beside the map; narrower, a sheet over its bottom. */
private val SIDEBAR_FROM = 720.dp

/** A screen under this height (a phone on its side) is too short for a sheet: there the sidebar starts at [SHORT_SIDEBAR_FROM]. */
private val SHORT = 480.dp
private val SHORT_SIDEBAR_FROM = 600.dp
private val SIDEBAR_WIDTH = 360.dp

/** Whether a [width] by [height] screen shows the list as a sidebar. */
internal fun showsSidebar(
    width: Dp,
    height: Dp,
): Boolean = width >= if (height < SHORT) SHORT_SIDEBAR_FROM else SIDEBAR_FROM

/** How much of a drag's speed carries on, in seconds, when picking the stop it was heading for. */
private const val FLING = 0.2f

/** From this font scale a boat's row drops its picture. */
internal const val LARGE_TEXT = 1.5f
private val SHEET_CORNER = 20.dp

/** The words a boat's line is built from (string resources), so the line is testable without them. */
data class LiveWords(
    val dockedLeaves: String,
    val dockedTo: String,
    val arrived: String,
    val toVia: String,
    val toDue: String,
    val to: String,
    val idleAt: String,
    val eventAt: String,
    val eventFrom: String,
    val idle: String,
    val waiting: String,
    val seen: String,
    /** The engine language of the gate at the end of a line. */
    val lang: String = "en",
)

/**
 * One boat's line under its name.
 * Flow: docs/flows/live-boats.md#say-what-a-boat-is-doing
 */
fun vesselLine(
    v: Vessel,
    name: (String?) -> String?,
    time: (String?) -> String?,
    w: LiveWords,
): String {
    val t = v.trip
    val to = name(t?.to)
    val at = name(v.at)
    return when {
        t == null || to == null -> idleLine(v, at, name, time, w)
        v.state == "docked" && at == to -> atGate(w.arrived.format(at), t.nextStopGate.takeIf { t.nextStop == v.at }, w)
        v.state == "docked" && at != null -> dockedLine(at, to, time(t.scheduledDeparture).takeIf { at == name(t.from) }, w)
        else -> underwayLine(to, name(t.nextStop), time(t.nextStopScheduled), t.nextStopGate, w)
    }
}

/** A line about reaching the next stop, ending with the gate the boat arrives at, where there is one. */
private fun atGate(
    line: String,
    gate: String?,
    w: LiveWords,
): String = afterGate(line, gate, w.lang).keepLastLetter()

/** A boat with no trip: docked with its terminal's next sailing, on special event service, docked, or nowhere in particular. */
private fun idleLine(
    v: Vessel,
    at: String?,
    name: (String?) -> String?,
    time: (String?) -> String?,
    w: LiveWords,
): String {
    val n = v.nextSailing
    val leaves = n?.let { time(it.scheduledDeparture) }
    val bound = n?.let { name(it.to) }
    return when {
        at != null && leaves != null && bound != null -> w.waiting.format(at, leaves, bound)
        v.event?.docked == true -> w.eventAt.format(v.event.name)
        at != null -> w.idleAt.format(at)
        v.event != null -> w.eventFrom.format(v.event.name)
        else -> w.idle
    }
}

/**
 * A boat's line, ending with how long ago the boat was seen once that is 2 minutes or more.
 * Flow: docs/flows/live-boats.md#say-how-old-a-boats-report-is
 */
fun withAge(
    line: String,
    observedAt: String,
    now: Long,
    w: LiveWords,
): String {
    val seen = instantOrNull(observedAt) ?: return line
    val age = now - seen.toEpochMilli()
    return if (age >= OLD_REPORT_MS) "$line · ${w.seen.format(age / MINUTE_MS)}" else line
}

/** A route's boats, under its name. */
data class RouteGroup(
    val id: String,
    val name: String,
    /** `#RRGGBB`, or null. */
    val color: String?,
    /** Its operator's name when the list has boats of several, else null. */
    val operator: String?,
    val boats: List<Vessel>,
)

/** Boats on no route, or on special event service: all of them, or one operator's. */
data class IdleGroup(
    val operator: String?,
    val boats: List<Vessel>,
)

/** The list's groups, in its order. */
data class BoatGroups(
    val routes: List<RouteGroup>,
    val events: List<IdleGroup>,
    val idle: List<IdleGroup>,
)

/** The route a boat is on, or waiting for at its terminal: id, name and color. */
private fun Vessel.route(): Triple<String, String, String?>? =
    trip?.let { Triple(it.routeId, it.routeName, it.routeColor) }
        ?: nextSailing?.let { Triple(it.routeId, it.routeName, it.routeColor) }

/**
 * Boats by route (routes by name), then those on special event service, then the boats on no route:
 * the way riders look for a boat. A route is its id: a group has its first boat's name and color for it.
 * With boats of several operators, each group names its own.
 * Flow: docs/flows/live-boats.md#group-boats-by-route
 */
fun byRoute(
    vessels: List<Vessel>,
    operators: List<LiveOperator> = emptyList(),
): BoatGroups {
    val operatorOf = { v: Vessel -> if (operators.size > 1) operators.firstOrNull { it.id == v.operator }?.name else null }
    val groups =
        vessels
            .mapNotNull { v -> v.route()?.let { it to v } }
            .groupBy { (route) -> route.first }
            .map { (id, on) ->
                val (route, first) = on.first()
                RouteGroup(id, route.second, route.third, operatorOf(first), on.map { it.second })
            }.sortedBy { it.name }
    // In the operators' order, so the groups keep their places as boats come and go.
    val byOperator = { boats: List<Vessel> ->
        val named = boats.groupBy(operatorOf)
        (operators.map { it.name } + null).mapNotNull { name -> named[name]?.let { IdleGroup(name, it) } }
    }
    val (events, idle) = vessels.filter { it.route() == null }.partition { it.event != null }
    return BoatGroups(groups, byOperator(events), byOperator(idle))
}

private fun dockedLine(
    at: String,
    to: String,
    leaves: String?,
    w: LiveWords,
) = if (leaves != null) w.dockedLeaves.format(at, leaves, to) else w.dockedTo.format(at, to)

private fun underwayLine(
    to: String,
    next: String?,
    due: String?,
    gate: String?,
    w: LiveWords,
) = when {
    next != null && next != to && due != null -> atGate(w.toVia.format(to, next, due), gate, w)
    due != null -> atGate(w.toDue.format(to, due), gate, w)
    else -> w.to.format(to)
}

/** Calls [moved] when a finger starts to move what is under it, and leaves the gesture to it. */
private fun Modifier.onMapMoved(moved: () -> Unit) =
    pointerInput(Unit) {
        awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
            do {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                val finger = event.changes.firstOrNull { it.id == down.id }
                if (finger != null && (finger.position - down.position).getDistance() > viewConfiguration.touchSlop) {
                    moved()
                    break
                }
            } while (event.changes.any { it.pressed })
        }
    }

@Composable
fun LiveBoatsScreen(
    load: suspend () -> VesselsDoc?,
    loadStyle: StyleLoader,
    timeZone: String,
    clock: ClockFormat,
    now: () -> Long,
    /** The rider's own view of the map, kept by the caller through tab changes; null is the whole bay. */
    view: BayView?,
    onView: (BayView?) -> Unit,
    modifier: Modifier = Modifier,
    /** A one-route app's docks and boats: the map and the list show only those, with no route headings. */
    only: LiveBoatsScope? = null,
    /** The miniature Bay, which opens first; null leaves the 2D map alone. */
    bay: BayStage? = null,
    /** Animations are off: the 3D camera jumps, and boats don't glide. */
    reduceMotion: Boolean = false,
    /** Boats in 3D glide between reports (Wave motion, and not Battery Saver). */
    glide: Boolean = true,
    /** The answer's last fix (latitude, longitude) while it still counts: the maps open on it at once. */
    recent: () -> Pair<Double, Double>? = { null },
    /** Takes a fix for the maps (latitude, longitude); null while location is off. */
    locate: (suspend () -> Pair<Double, Double>?)? = null,
    /** The boat the answer led here. [onSought] gets null once it is found or the rider picks a boat themselves. */
    sought: SoughtBoat? = null,
    onSought: (SoughtBoat?) -> Unit = {},
    /** The shared link the app was opened from: what became of its trip is over the list. */
    link: BoatLink? = null,
) {
    val routeHeads = only == null
    var doc by remember { mutableStateOf<VesselsDoc?>(null) }
    var fetchedAt by remember { mutableLongStateOf(0L) }
    var loaded by remember { mutableStateOf(false) }
    // When the last poll finished, success or not.
    var polledAt by remember { mutableLongStateOf(0L) }
    // When the next one is due; null while one is running.
    var nextAt by remember { mutableStateOf<Long?>(null) }
    // The rider came back to a report too old to show, and the answer to a newer request hasn't come.
    var late by remember { mutableStateOf(false) }
    val tooOld = { doc?.let { !keepsReport(fetchedAt, it.observedAt, now()) } == true }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            late = tooOld()
            while (true) {
                nextAt = null
                // A quick answer replaces an old report in place; without one its boats go and the docks stay.
                val clearing =
                    launch {
                        if (late) {
                            delay(QUICK_ANSWER_MS)
                            doc = doc?.cleared
                        }
                    }
                val got = load()
                clearing.cancel()
                if (got != null) {
                    doc = got
                    fetchedAt = now()
                } else if (tooOld()) {
                    doc = doc?.cleared
                }
                late = false
                loaded = true
                polledAt = now()
                nextAt = polledAt + POLL_MS
                delay(POLL_MS)
            }
        }
    }
    val words =
        LiveWords(
            dockedLeaves = stringResource(R.string.live_docked_leaves),
            dockedTo = stringResource(R.string.live_docked_to),
            arrived = stringResource(R.string.live_arrived),
            toVia = stringResource(R.string.live_to_via),
            toDue = stringResource(R.string.live_to_due),
            to = stringResource(R.string.live_to),
            idleAt = stringResource(R.string.live_idle_at),
            eventAt = stringResource(R.string.live_event_at),
            eventFrom = stringResource(R.string.live_event_from),
            idle = stringResource(R.string.live_idle),
            waiting = stringResource(R.string.live_waiting),
            seen = stringResource(R.string.live_seen),
            lang = rememberEngineLanguage(),
        )
    // Every place keeps its name in the list, the scope's docks under the app's own; the map and the list show the scope's.
    val names = remember(doc, only) { doc?.terminals.orEmpty().associate { it.id to it.shortName } + only?.docks.orEmpty() }
    val d = remember(doc, only) { doc?.let { only?.of(it) ?: it } }
    val name: (String?) -> String? = { id -> id?.let { names[it] } }
    val time: (String?) -> String? = { iso -> instantOrNull(iso)?.let { clockTime(it, timeZone, clock) } }
    val line: (Vessel) -> String = { withAge(vesselLine(it, name, time, words), it.observedAt, polledAt, words) }
    val colors = WB.colors
    val type = WB.type
    var stop by rememberSaveable { mutableStateOf(SheetStop.Part) }
    var focus by remember { mutableStateOf<BoatFocus?>(null) }
    var picked by remember { mutableStateOf<String?>(null) }
    // The boat being shared, as it was reported when the rider tapped `Share`.
    var sharing by remember { mutableStateOf<Vessel?>(null) }
    val share: (Vessel) -> Unit = { sharing = it }
    sharing?.let { v ->
        ShareBoatSheet(
            remember(v) { shareable(v, name, now()) },
            timeZone,
            clock,
            reduceMotion,
            now,
            scene = { bay?.picture(v.id, BoatPicture.WIDTH, BoatPicture.HEIGHT, Instant.ofEpochMilli(now())) },
            onClose = { sharing = null },
        )
    }
    val listState = rememberLazyListState()
    // One route with at most one boat out: the panel is that boat, and a list only when another joins it.
    val one = only != null && (d?.vessels.orEmpty().size < 2 || d?.status != "live")
    val single = d?.vessels?.singleOrNull()?.takeIf { one && d.status == "live" }
    val scope = rememberCoroutineScope()
    // The list's order, so a boat tapped on the map can be scrolled to: two rows before the first route's boats.
    val order =
        remember(d, routeHeads, one) {
            if (d?.status != "live" || one) {
                emptyList()
            } else {
                val (routes, events, idle) = byRoute(d.vessels, d.operators)
                buildList {
                    add(null)
                    for (r in routes) {
                        if (routeHeads) add(null)
                        addAll(r.boats.map { it.id })
                    }
                    for (g in events + idle) {
                        if (routeHeads) add(null)
                        addAll(g.boats.map { it.id })
                    }
                }
            }
        }
    // The miniature Bay from the first live report, unless it can't be drawn; the 2D map otherwise.
    val table = bay?.takeIf { !it.failed && (d?.status == "live" || it.opened) }
    val solid = table?.takeIf { !it.flat }
    LaunchedEffect(d, solid) { bay?.takeIf { !it.flat }?.show(d, picked, animated = glide && !reduceMotion) }
    // Turning motion off stops what is moving.
    LaunchedEffect(glide, reduceMotion) { if (!glide || reduceMotion) bay?.calm(camera = reduceMotion) }
    // A picked boat docks the sheet part open, with room for both the boat and its entry.
    val dock: (String) -> Unit = { id ->
        picked = id
        stop = SheetStop.Part
        val i = order.indexOf(id)
        if (i >= 0) scope.launch { listState.animateScrollToItem(i) }
    }
    // No boat is picked any more. The 3D map goes back to the view from before the pick; the 2D one stays.
    val unpick: () -> Unit = {
        picked = null
        bay?.unpick(animated = solid != null && !reduceMotion)
    }
    val moves = remember { MapMoves() }
    // A tap on either map: on a boat, or on none.
    val onMapTap: (String?) -> Unit = { id ->
        if (id == null) {
            unpick()
        } else {
            onSought(null)
            dock(id)
            if (solid != null) solid.focus(id, !reduceMotion) else moves.picked()
        }
    }
    // Browsing the list opens it.
    val browsing =
        remember {
            object : NestedScrollConnection {
                override fun onPostScroll(
                    consumed: Offset,
                    available: Offset,
                    source: NestedScrollSource,
                ): Offset {
                    if (consumed.y < 0 && source == NestedScrollSource.UserInput) stop = SheetStop.Open
                    return Offset.Zero
                }
            }
        }
    // The rider on the map: there from the start while location is on, moving with the boats, and gone with the screen.
    val placeNow by rememberUpdatedState(locate)
    val recentNow by rememberUpdatedState(recent)
    var me by remember { mutableStateOf<Pair<Double, Double>?>(null) }
    LaunchedEffect(polledAt) { if (me != null) placeNow?.invoke()?.let { me = it } }
    LaunchedEffect(lifecycle, locate == null) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (me == null && placeNow != null) {
                val at = recentNow() ?: placeNow?.invoke()
                if (me == null) me = at
                if (at == null) delay(POLL_MS)
            }
        }
    }
    LaunchedEffect(me, bay) { me?.let { (lat, lon) -> bay?.showMe(lat, lon, centred = false, animated = false) } }
    // The maps open on them and their dock, again only when that changes enough to matter, and never once the rider has moved the map.
    val docks = d?.terminals.orEmpty()
    val opening =
        remember(me, docks, only) {
            me?.let { (lat, lon) ->
                liveOpening(lat, lon, docks.map { LiveOpening.Place(it.id, it.lat, it.lon, it.kind) }, bothDocks = only != null)
            }
        }
    LaunchedEffect(opening, me == null, docks.isEmpty(), bay?.flat) {
        val at = me ?: return@LaunchedEffect
        if (docks.isEmpty()) return@LaunchedEffect
        bay?.open(opening, at.first, at.second, animated = !reduceMotion)
        // A view of their own that the app kept wins.
        if (view == null) moves.open(opening)
    }
    DisposableEffect(bay, locate == null) {
        onDispose {
            me = null
            moves.leave()
            bay?.leave(closed = false)
        }
    }
    DisposableEffect(bay) { onDispose { bay?.leave(closed = true) } }
    val solidNow by rememberUpdatedState(solid)
    val onLocate: (() -> Unit)? =
        locate?.let {
            {
                scope.launch {
                    it()?.let { at ->
                        me = at
                        val table3d = solidNow
                        if (table3d != null) {
                            table3d.showMe(at.first, at.second, centred = true, animated = !reduceMotion)
                        } else {
                            moves.toRider()
                        }
                    }
                }
            }
        }
    val mapLabel = stringResource(if (one) R.string.live_map_label_one else R.string.live_map_label)
    val listLabel = stringResource(if (one) R.string.live_list_one else R.string.live_list)

    // The map fills the screen; the list floats over it: a sidebar on a wide screen, a sheet along the bottom on a phone.
    BoxWithConstraints(modifier.fillMaxSize().background(colors.panel)) {
        val sidebar = showsSidebar(maxWidth, maxHeight)
        // One route's sheet keeps its shorter stop when a second boat joins, so the map never shifts.
        val short = only != null
        val sheetHeight = maxHeight * stop.share(short)
        // The map is always framed above the part-open sheet, so it stays still as the sheet moves.
        val framed = maxHeight * SheetStop.Part.share(short)
        // Moving the map takes the sheet out of the way.
        val moved = if (sidebar) Modifier else Modifier.onMapMoved { stop = SheetStop.Low }
        var dragged by remember { mutableStateOf<Dp?>(null) }
        val tall = maxHeight
        val rest by rememberUpdatedState(sheetHeight)
        val shown = if (d?.status == "live") d.vessels else emptyList()
        val insets =
            if (sidebar) PaddingValues(start = SIDEBAR_WIDTH + 16.dp) else PaddingValues(bottom = framed)
        var controls by remember { mutableStateOf(0.dp to 0.dp) }
        if (solid != null) {
            BayTable(
                solid,
                sidebar = if (sidebar) SIDEBAR_WIDTH + 16.dp else 0.dp,
                footer = if (sidebar) 0.dp else framed,
                cover = if (sidebar) 0.dp else dragged ?: sheetHeight,
                controls = controls,
                onPick = onMapTap,
                label = mapLabel,
                now = { java.time.Instant.ofEpochMilli(now()) },
                modifier = Modifier.fillMaxSize().then(moved),
                animated = !reduceMotion,
            )
        } else if (d != null && d.terminals.isNotEmpty()) {
            val full = Modifier.fillMaxSize().then(moved).semantics { contentDescription = mapLabel }
            // The basemap; the plain chart until it loads, or if it can't.
            BayMap(d.terminals, shown, loadStyle, insets, focus, onMapTap, view, { if (!moves.nearMe) onView(it) }, me, moves, full) {
                BayChart(d.terminals, shown, full.padding(insets))
            }
        }
        val density = LocalDensity.current
        // The 2D map has something to show, and the rider has moved it.
        val mapped = d?.terminals?.isNotEmpty() == true
        val ownView = view != null || moves.nearMe
        // They wrap when the list leaves too little room for both.
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp, if (sidebar || bay == null) Alignment.End else Alignment.Start),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            itemVerticalAlignment = Alignment.CenterVertically,
            modifier =
                Modifier
                    .align(if (sidebar || bay == null) Alignment.TopEnd else Alignment.TopStart)
                    .windowInsetsPadding(WindowInsets.safeDrawing)
                    .widthIn(max = if (sidebar) this@BoxWithConstraints.maxWidth - SIDEBAR_WIDTH - 16.dp else Dp.Infinity)
                    .onSizeChanged { controls = with(density) { it.width.toDp() to it.height.toDp() } }
                    .padding(if (sidebar || bay == null) 16.dp else 12.dp),
        ) {
            // On the side with room, so the others stay where they are.
            val keep: @Composable () -> Unit = { Popping(solid?.takeIf { it.onBoat }, makesRoom = false) { KeepOnBoat(it, !reduceMotion) } }
            if (sidebar) keep()
            if (table != null) BayChoice(table)
            // Back to the whole bay: in 2D, once the rider has their own view.
            if (solid != null || (mapped && ownView)) {
                MapIcon(WhenBoatIcons.Map, stringResource(R.string.live_reset)) {
                    unpick()
                    if (solid != null) {
                        solid.reset(!reduceMotion)
                    } else {
                        moves.wholeBay()
                        onView(null)
                    }
                }
            }
            if (onLocate != null && (solid != null || mapped)) {
                MapIcon(WhenBoatIcons.Pin, stringResource(R.string.live_locate), onClick = onLocate)
            }
            if (!sidebar) keep()
        }
        val pick: (Vessel) -> Unit = {
            onSought(null)
            if (sidebar) picked = it.id else dock(it.id)
            if (solid != null && solid.shows(it.id)) {
                solid.focus(it.id, !reduceMotion)
            } else {
                // A boat past the edge of the 3D map is shown on the 2D one.
                solid?.flat = true
                moves.toBoat()
                focus = BoatFocus(it)
            }
        }
        // The boat the answer led here, picked in the first live report that lands after the rider asked for it.
        // One that isn't there is said to be missing, and never moves the map later.
        val found = if (d?.status == "live") sought?.let { s -> s.among(d.vessels.map { it.name }) } else null
        LaunchedEffect(d, fetchedAt, sought) {
            if (d?.status != "live" || sought == null) return@LaunchedEffect
            if (sought.missed || fetchedAt < sought.since) return@LaunchedEffect
            val boat = found?.let { d.vessels[it] }
            if (boat == null) {
                onSought(sought.copy(missed = true))
                return@LaunchedEffect
            }
            // The list has the report's rows from the next frame.
            withFrameNanos {}
            pick(boat)
            // A sidebar's list goes to it too: the rider hasn't seen its row, as they have in a pick of their own.
            scope.launch { listState.animateScrollToItem(order.indexOf(boat.id).coerceAtLeast(0)) }
        }
        val trip = link?.let { sharedTripLine(it, name, now, timeZone, clock) }
        val silent = sought?.takeIf { it.missed && found == null && d?.status == "live" }?.boat?.silent
        val shape = if (sidebar) RoundedCornerShape(16.dp) else RoundedCornerShape(topStart = SHEET_CORNER, topEnd = SHEET_CORNER)
        Column(
            modifier =
                Modifier
                    .then(
                        if (sidebar) {
                            Modifier
                                .windowInsetsPadding(WindowInsets.safeDrawing)
                                .padding(16.dp)
                                .width(SIDEBAR_WIDTH)
                                // One boat is a card as tall as its words.
                                .then(if (one) Modifier else Modifier.fillMaxHeight())
                        } else {
                            Modifier
                                .align(Alignment.BottomCenter)
                                .fillMaxWidth()
                                .height(dragged ?: sheetHeight)
                        },
                    ).shadow(12.dp, shape)
                    .clip(shape)
                    .background(colors.bg),
        ) {
            val title: @Composable () -> Unit = {
                if (single != null) {
                    // The boat is the title. A tap centres it, every time.
                    val gap = if (sidebar) 6.dp else 0.dp
                    BoatRow(
                        single,
                        line(single),
                        picked = false,
                        pick,
                        onUnpick = null,
                        onShare = share,
                        Modifier.padding(top = gap),
                    )
                } else {
                    Text(
                        stringResource(if (one) R.string.live_title_one else R.string.live_title),
                        style = type.stopName.copy(fontWeight = FontWeight.SemiBold),
                        color = colors.ink,
                        modifier = Modifier.padding(horizontal = 16.dp).padding(top = if (sidebar) 16.dp else 0.dp).semantics { heading() },
                    )
                }
                LiveBoatsStatus(
                    d,
                    loaded,
                    late,
                    nextAt,
                    now,
                    time,
                    flashes = glide && !reduceMotion,
                    one = one,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                )
                for (said in listOfNotNull(trip, silent)) {
                    Text(
                        said,
                        style = type.next,
                        color = colors.ink,
                        modifier =
                            Modifier
                                .padding(horizontal = 16.dp, vertical = 4.dp)
                                .semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }
            }
            // At the largest text sizes the one boat's title is taller than the part-open sheet: it scrolls with the rest.
            val titleScrolls = one && LocalDensity.current.fontScale >= LARGE_TEXT
            // What a finger drags to resize the sheet: the handle and the title.
            val resize =
                Modifier.draggable(
                    rememberDraggableState { dy ->
                        val height = (dragged ?: rest) - with(density) { dy.toDp() }
                        dragged = height.coerceIn(tall * SheetStop.Low.share, tall * SheetStop.Open.share)
                    },
                    Orientation.Vertical,
                    onDragStopped = { speed ->
                        dragged?.let { stop = SheetStop.nearest((it - with(density) { (speed * FLING).toDp() }) / tall, short) }
                        dragged = null
                    },
                )
            Column(Modifier.fillMaxWidth().then(if (sidebar) Modifier else resize)) {
                if (!sidebar) {
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .height(28.dp)
                            .clickable { stop = stop.tapped }
                            .semantics { contentDescription = listLabel },
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(Modifier.size(40.dp, 5.dp).clip(CircleShape).background(colors.ink2))
                    }
                }
                if (!titleScrolls) title()
            }
            val browse = if (sidebar) Modifier else Modifier.nestedScroll(browsing)
            LazyColumn(state = listState, modifier = Modifier.fillMaxWidth().weight(1f, fill = !(sidebar && one)).then(browse)) {
                if (titleScrolls) item { Column { title() } }
                // Always there, so a boat's place in the list is its place in `order`.
                item {
                    Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
                        if (d?.status == "live") BayAction(picked, remember { FocusRequester() })
                    }
                }
                if (d?.status == "live") {
                    val (routes, events, idle) = byRoute(d.vessels, d.operators)
                    for (r in if (one) emptyList() else routes) {
                        if (routeHeads) {
                            item(
                                key = "r:" + r.id,
                            ) { GroupTitle("${r.name} (${r.boats.size})", r.operator, routeColor(r.color)) }
                        }
                        items(r.boats, key = { "a:" + it.id }) {
                            BoatRow(it, line(it), it.id == picked, pick, unpick, share)
                        }
                    }
                    for (g in if (one) emptyList() else events) {
                        if (routeHeads) item { GroupTitle(stringResource(R.string.live_special_events, g.boats.size), g.operator) }
                        items(g.boats, key = { "e:" + it.id }) {
                            BoatRow(it, line(it), it.id == picked, pick, unpick, share)
                        }
                    }
                    for (g in if (one) emptyList() else idle) {
                        if (routeHeads) item { GroupTitle(stringResource(R.string.live_not_in_service, g.boats.size), g.operator) }
                        items(g.boats, key = { "i:" + it.id }) {
                            BoatRow(it, line(it), it.id == picked, pick, unpick, share)
                        }
                    }
                    if (d.vessels.isEmpty()) item { Note(stringResource(if (one) R.string.live_none_one else R.string.live_none)) }
                }
                item {
                    Column(Modifier.fillMaxWidth().padding(vertical = 16.dp)) {
                        Note(stringResource(if (one) R.string.live_note_one else R.string.live_note))
                        single?.let { boat ->
                            boat.facts?.let { boatFacts(it, rememberEngineLanguage()) }?.takeUnless { it.isEmpty }?.let { facts ->
                                BoatOnWater(boat.name, facts, Modifier.padding(vertical = 8.dp))
                            }
                        }
                        d?.attribution?.let { Note(it) }
                    }
                }
            }
        }
    }
}

/** A round button over the map, as tall as the choice of map beside it. */
@Composable
private fun MapIcon(
    icon: ImageVector,
    label: String,
    modifier: Modifier = Modifier,
    on: Boolean = false,
    onClick: () -> Unit,
) {
    IconButton(
        onClick,
        modifier
            .shadow(6.dp, CircleShape)
            .clip(CircleShape)
            .background(if (on) WB.colors.blue else WB.colors.bg)
            .size(54.dp),
    ) {
        Icon(icon, contentDescription = label, tint = if (on) WB.colors.bg else WB.colors.blue, modifier = Modifier.size(24.dp))
    }
}

/** Keeps the 3D map on the picked boat: a drag then turns the map around it. */
@Composable
private fun KeepOnBoat(
    stage: BayStage,
    animated: Boolean,
) {
    val on = stage.pinned
    MapIcon(
        if (on) WhenBoatIcons.PushpinOn else WhenBoatIcons.Pushpin,
        stringResource(R.string.live_keep),
        Modifier.semantics { toggleableState = ToggleableState(on) },
        on = on,
    ) { stage.keep(!on, animated) }
}

/** A route's `#RRGGBB` as a color, or null. */
private fun routeColor(hex: String?): Color? = hex?.let { runCatching { Color(android.graphics.Color.parseColor(it)) }.getOrNull() }

@Composable
private fun GroupTitle(
    text: String,
    /** Whose boats these are, when the list has several operators' boats. */
    operator: String?,
    color: Color? = null,
) {
    Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 20.dp, bottom = 4.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            // The route's color, as its boats have on the map.
            if (color != null) {
                Box(Modifier.size(12.dp).clip(RoundedCornerShape(3.dp)).background(color))
                Spacer(Modifier.size(8.dp))
            }
            GroupText(text)
        }
        if (operator != null) Text(operator, style = WB.type.footnote, color = WB.colors.ink2)
    }
}

@Composable
private fun GroupText(text: String) {
    Text(
        text.uppercase(),
        style = WB.type.footnote.copy(fontWeight = FontWeight.SemiBold, letterSpacing = 0.8.sp),
        color = WB.colors.ink2,
        modifier = Modifier.semantics { heading() },
    )
}

@Composable
private fun Note(text: String) {
    Text(text, style = WB.type.footnote, color = WB.colors.ink2, modifier = Modifier.padding(16.dp, 4.dp))
}

@Composable
private fun BoatRow(
    v: Vessel,
    line: String,
    picked: Boolean,
    onPick: (Vessel) -> Unit,
    /** Null for a boat on its own: it is the panel's title, never marked, with nothing ruled off under it. */
    onUnpick: (() -> Unit)?,
    onShare: (Vessel) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = WB.colors
    val unselect = stringResource(R.string.live_unselect)
    val lang = rememberEngineLanguage()
    val facts = remember(v.facts, lang) { v.facts?.let { boatFacts(it, lang) }?.takeUnless { it.isEmpty } }
    // Alone, the boat is on the water in the panel under its title, always there.
    val afloat = facts != null && (picked || onUnpick == null)
    val onTrip = v.trip != null
    val route = routeColor(v.trip?.routeColor ?: v.nextSailing?.routeColor) ?: colors.blue
    Column(
        modifier
            .fillMaxWidth()
            .background(if (picked) colors.blue.copy(alpha = 0.12f) else Color.Transparent)
            // The row again unselects its boat.
            .clickable(onClickLabel = if (picked) unselect else null) { if (picked) onUnpick?.invoke() else onPick(v) }
            .semantics { if (onUnpick == null) heading() else selected = picked },
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.padding(start = 16.dp, top = 10.dp, end = 16.dp, bottom = if (picked && afloat) 0.dp else 10.dp),
        ) {
            if (LocalDensity.current.fontScale < LARGE_TEXT && !afloat) {
                Image(painterResource(portrait(v.name)), contentDescription = null, modifier = Modifier.size(64.dp, 42.dp))
            }
            Column(Modifier.weight(1f)) {
                // Beside the name's first line, also when a long name wraps: the dot's centre half a cap height above its baseline.
                val capHalf = with(LocalDensity.current) { 6.sp.roundToPx() }
                Row(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                    Box(
                        Modifier
                            .alignBy { it.measuredHeight / 2 + capHalf }
                            .size(10.dp)
                            .clip(CircleShape)
                            .then(
                                when {
                                    onTrip -> Modifier.background(route)

                                    // Waiting at its terminal for the next sailing: a ring.
                                    v.nextSailing != null -> Modifier.border(2.dp, route, CircleShape)

                                    // The rule's gray would vanish on a marked row.
                                    else -> Modifier.background(if (picked) colors.ink2.copy(alpha = 0.45f) else colors.rule)
                                },
                            ),
                    )
                    Text(
                        v.name,
                        style = WB.type.stopName.copy(fontWeight = FontWeight.SemiBold),
                        color = colors.ink,
                        modifier = Modifier.alignByBaseline(),
                    )
                }
                DotSeparatedText(line, style = WB.type.next, color = colors.ink2)
                // The marked boat's figures say it below.
                if (!afloat) facts?.line?.let { Text(it, style = WB.type.footnote, color = colors.ink2) }
            }
            if (v.state == "underway" && v.speedKnots != null) {
                Text(stringResource(R.string.live_knots, v.speedKnots.roundToInt()), style = WB.type.next, color = colors.ink2)
            }
            if (picked || onUnpick == null) {
                Row {
                    ShareButton({ onShare(v) })
                    if (onUnpick != null) {
                        IconButton(onClick = onUnpick, modifier = Modifier.size(48.dp)) {
                            Icon(WhenBoatIcons.Close, contentDescription = unselect, tint = colors.ink2, modifier = Modifier.size(20.dp))
                        }
                    }
                }
            }
        }
        if (picked && facts != null) BoatOnWater(v.name, facts, Modifier.padding(bottom = 12.dp))
        if (onUnpick != null) HorizontalDivider(color = colors.rule, modifier = Modifier.padding(horizontal = 16.dp))
    }
}

/** Terminals as dots, boats as arrows along their bearing; labels never overlap. The stand-in for [BayMap]. */
@Composable
private fun BayChart(
    terminals: List<LiveTerminal>,
    vessels: List<Vessel>,
    modifier: Modifier = Modifier,
) {
    val colors = WB.colors
    val measurer = rememberTextMeasurer()
    val labelStyle = TextStyle(fontSize = 12.sp, color = colors.ink2)
    val boatStyle = TextStyle(fontSize = 12.sp, color = colors.ink, fontWeight = FontWeight.SemiBold)
    Canvas(modifier) {
        val all = terminals.map { it.lat to it.lon } + vessels.map { it.lat to it.lon }
        if (all.isEmpty()) return@Canvas
        val pad = 28.dp.toPx()
        val minLat = all.minOf { it.first }
        val maxLat = all.maxOf { it.first }
        val minLon = all.minOf { it.second }
        val maxLon = all.maxOf { it.second }
        val kx = cos((minLat + maxLat) / 2 * PI / 180)
        val spanX = max((maxLon - minLon) * kx, 0.01)
        val spanY = max(maxLat - minLat, 0.01)
        val s = min((size.width - 2 * pad) / spanX, (size.height - 2 * pad) / spanY)
        val ox = (size.width - spanX * s) / 2
        val oy = (size.height - spanY * s) / 2

        fun pt(
            lat: Double,
            lon: Double,
        ) = Offset((ox + (lon - minLon) * kx * s).toFloat(), (size.height - oy - (lat - minLat) * s).toFloat())

        val placed = mutableListOf<Rect>()

        fun fits(r: Rect) = r.left >= 0 && r.right <= size.width && placed.none { it.overlaps(r) }
        val dot = 5.dp.toPx()
        for (p in all) {
            val o = pt(p.first, p.second)
            placed += Rect(o.x - dot, o.y - dot, o.x + dot, o.y + dot)
        }
        for (t in terminals) drawCircle(colors.ink2, radius = 3.dp.toPx(), center = pt(t.lat, t.lon))
        for (v in vessels) {
            val o = pt(v.lat, v.lon)
            val fill = if (v.trip != null) colors.blue else colors.ink2.copy(alpha = 0.45f)
            val bearing = v.bearing
            if (bearing != null && v.state == "underway") {
                val u = 1.dp.toPx()
                val arrow =
                    Path().apply {
                        moveTo(o.x, o.y - 11 * u)
                        lineTo(o.x + 7 * u, o.y + 8 * u)
                        lineTo(o.x, o.y + 4 * u)
                        lineTo(o.x - 7 * u, o.y + 8 * u)
                        close()
                    }
                rotate(bearing.toFloat(), pivot = o) { drawPath(arrow, fill) }
            } else {
                drawCircle(colors.bg, radius = 7.dp.toPx(), center = o)
                drawCircle(fill, radius = 5.5.dp.toPx(), center = o)
            }
            if (v.trip != null && v.state == "underway") {
                val m = measurer.measure(v.name, boatStyle)
                val left = o.x + 9.dp.toPx()
                val top = o.y - m.size.height - 4.dp.toPx()
                val r = Rect(left, top, left + m.size.width, top + m.size.height)
                if (fits(r)) {
                    placed += r
                    drawText(m, topLeft = r.topLeft)
                }
            }
        }
        // Terminals a boat is at or bound for are labelled first.
        val busy = vessels.flatMap { listOfNotNull(it.at, it.trip?.to, it.trip?.nextStop) }.toSet()
        for (t in terminals.sortedByDescending { it.id in busy }) {
            val o = pt(t.lat, t.lon)
            val m = measurer.measure(t.shortName, labelStyle)
            val w = m.size.width.toFloat()
            val h = m.size.height.toFloat()
            val gap = 7.dp.toPx()
            val r =
                listOf(o.x + gap, o.x - gap - w)
                    .map { left -> Rect(left, o.y - h / 2, left + w, o.y + h / 2) }
                    .firstOrNull(::fits)
            if (r != null) {
                placed += r
                drawText(m, topLeft = r.topLeft)
            }
        }
    }
}

/** The main screen's tabs, at the bottom where Android puts them. */
@Composable
fun MainTabBar(
    selected: Int,
    onSelect: (Int) -> Unit,
) {
    val colors = WB.colors
    NavigationBar(containerColor = colors.panel, tonalElevation = 0.dp) {
        listOf(R.string.tab_next, R.string.tab_live, R.string.settings).forEachIndexed { i, label ->
            NavigationBarItem(
                selected = selected == i,
                onClick = { onSelect(i) },
                icon = {
                    val tint = if (selected == i) colors.blue else colors.ink2
                    if (i == TAB_SETTINGS) {
                        Icon(WhenBoatIcons.Settings, contentDescription = null, tint = tint, modifier = Modifier.size(24.dp))
                    } else {
                        TabGlyph(i == TAB_LIVE, tint)
                    }
                },
                label = { Text(stringResource(label), style = WB.type.footnote.copy(fontWeight = FontWeight.Medium)) },
                colors =
                    NavigationBarItemDefaults.colors(
                        selectedTextColor = colors.ink,
                        unselectedTextColor = colors.ink2,
                        indicatorColor = colors.bg,
                    ),
            )
        }
    }
}

/** A clock face for Next boat, a heading arrow for Live boats: line glyphs on the 24 grid. */
@Composable
private fun TabGlyph(
    live: Boolean,
    tint: Color,
) {
    Canvas(Modifier.size(24.dp)) {
        val u = size.minDimension / 24f
        val stroke = Stroke(width = 1.7f * u, cap = StrokeCap.Round, join = StrokeJoin.Round)
        if (live) {
            val p =
                Path().apply {
                    moveTo(12 * u, 3 * u)
                    lineTo(19 * u, 20 * u)
                    lineTo(12 * u, 16 * u)
                    lineTo(5 * u, 20 * u)
                    close()
                }
            drawPath(p, tint, style = stroke)
        } else {
            drawCircle(tint, radius = 9 * u, center = Offset(12 * u, 12 * u), style = stroke)
            drawLine(tint, Offset(12 * u, 12 * u), Offset(12 * u, 7 * u), strokeWidth = 1.7f * u, cap = StrokeCap.Round)
            drawLine(tint, Offset(12 * u, 12 * u), Offset(15.5f * u, 14 * u), strokeWidth = 1.7f * u, cap = StrokeCap.Round)
        }
    }
}
