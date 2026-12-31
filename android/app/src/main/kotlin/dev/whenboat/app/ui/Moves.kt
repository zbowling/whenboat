// The small moves (docs/design/motion-accessibility.md, "Small moves"): what
// appears pops in, what goes away pops out, and what is left glides to its new
// place. The state behind them changes at once; the moves only play the way
// there, so nothing waits for them. [LocalMoves] is off under Remove
// animations, and wherever nobody turns it on (previews, still pictures).
package dev.whenboat.app.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.EaseIn
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.VectorConverter
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.offset
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.round
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Whether the small moves play. */
val LocalMoves = staticCompositionLocalOf { false }

private const val OUT_MS = 150
private const val GLIDE_MS = 300
private const val FADE_MS = 180
private const val SCREEN_MS = 280
private const val RING_MS = 700

/** A row waits this much longer than the one above it. */
private const val STAGGER_MS = 35L
private const val POP_FROM = 0.92f
private const val OUT_TO = 0.96f

/** How far a button gives under a finger: the wide ones, and the round ones. */
internal const val PRESS = 0.96f
internal const val PRESS_ROUND = 0.88f

private const val SETTLE_START = 0.2f
private const val SETTLE_RISE = 0.8f
private const val SETTLE_END = 0.2f

/** Quick at first, then it settles. */
internal val Settle = CubicBezierEasing(SETTLE_START, SETTLE_RISE, SETTLE_END, 1f)

/** A little past its place, then back. */
internal fun <T> springy(): AnimationSpec<T> = spring(dampingRatio = 0.6f, stiffness = 500f)

private fun <T> glide(): AnimationSpec<T> = tween(GLIDE_MS, easing = Settle)

private val PopIn =
    fadeIn(tween(FADE_MS)) + scaleIn(spring(dampingRatio = 0.6f, stiffness = 500f), initialScale = POP_FROM)
private val PopOut = fadeOut(tween(OUT_MS, easing = EaseIn)) + scaleOut(tween(OUT_MS, easing = EaseIn), targetScale = OUT_TO)

/**
 * [item]'s piece of the page: it pops in when there is one and pops out, as it
 * last was, when there is none. With [makesRoom] what is under it moves over
 * as it comes and goes. One that is there from the start is simply there.
 */
@Composable
internal fun <T : Any> Popping(
    item: T?,
    modifier: Modifier = Modifier,
    makesRoom: Boolean = true,
    content: @Composable (T) -> Unit,
) {
    if (!LocalMoves.current) {
        item?.let { content(it) }
        return
    }
    val last = remember { Held(item) }
    if (item != null) last.value = item
    AnimatedVisibility(
        visible = item != null,
        modifier = modifier,
        enter = if (makesRoom) PopIn + expandVertically(tween(GLIDE_MS, easing = Settle)) else PopIn,
        exit = if (makesRoom) PopOut + shrinkVertically(tween(GLIDE_MS, easing = Settle)) else PopOut,
        label = "pop",
    ) {
        last.value?.let { content(it) }
    }
}

/** Written while composing and read in the same pass, so it is no state. */
private class Held<T>(
    var value: T,
)

/** [Popping] for a list: each of [items], known by its [id], pops in and out by itself. */
@Composable
internal fun <T : Any> PoppingEach(
    items: List<T>,
    id: (T) -> String,
    content: @Composable (T) -> Unit,
) {
    if (!LocalMoves.current) {
        items.forEach { content(it) }
        return
    }
    val going = remember { mutableStateMapOf<String, T>() }
    val started = remember { Held(false) }
    val here = items.map(id).toSet()
    (items + going.filterKeys { it !in here }.values).forEach { item ->
        val k = id(item)
        key(k) {
            val seen = remember { MutableTransitionState(!started.value) }
            seen.targetState = k in here
            AnimatedVisibility(
                visibleState = seen,
                enter = PopIn + expandVertically(tween(GLIDE_MS, easing = Settle)),
                exit = PopOut + shrinkVertically(tween(GLIDE_MS, easing = Settle)),
                label = "pop",
            ) { content(item) }
            LaunchedEffect(seen.isIdle, seen.currentState, k in here) {
                if (k !in here && seen.isIdle && !seen.currentState) going.remove(k)
            }
        }
    }
    SideEffect {
        started.value = true
        items.forEach { if (going[id(it)] != it) going[id(it)] = it }
    }
}

/** Gives under a finger, down to [to], and springs back. */
@Composable
internal fun Modifier.gives(
    press: InteractionSource,
    to: Float = PRESS,
): Modifier {
    if (!LocalMoves.current) return this
    val down by press.collectIsPressedAsState()
    val scale by animateFloatAsState(if (down) to else 1f, springy(), label = "press")
    return graphicsLayer {
        scaleX = scale
        scaleY = scale
    }
}

/** Fades in whenever [what] becomes something else (null never fades); what is there first is simply there, unless it [comesIn]. */
@Composable
internal fun Modifier.arrives(
    what: Any?,
    comesIn: Boolean = false,
): Modifier {
    if (!LocalMoves.current) return this
    val shown = changing(what, comesIn, tween(FADE_MS))
    return graphicsLayer { alpha = if (what == null) 1f else 1f - shown.value }
}

/** 1 on the very frame [what] changes, on its way to 0 by [spec]. */
@Composable
internal fun changing(
    what: Any?,
    comesIn: Boolean = false,
    spec: AnimationSpec<Float> = springy(),
): Animatable<Float, *> {
    val started = remember { Held(comesIn) }
    val left = remember(what) { Animatable(if (started.value) 1f else 0f) }
    LaunchedEffect(left) {
        started.value = true
        left.animateTo(0f, spec)
    }
    return left
}

/** The bell rings once when [set] turns true: a reminder was just accepted. */
@Composable
internal fun Modifier.rings(set: Boolean): Modifier {
    if (!LocalMoves.current) return this
    val angle = remember { Animatable(0f) }
    val was = remember { Held(set) }
    LaunchedEffect(set) {
        if (set && !was.value) {
            angle.animateTo(
                0f,
                keyframes {
                    durationMillis = RING_MS
                    16f at 105
                    -13f at 245
                    8f at 385
                    -4f at 525
                },
            )
        } else {
            angle.snapTo(0f)
        }
        was.value = set
    }
    return graphicsLayer {
        transformOrigin = TransformOrigin(0.5f, 0.15f)
        rotationZ = angle.value
    }
}

/**
 * A row in a list that changes: one that was not there rises into place,
 * [order] rows after the first, and one that stays glides to where it is now.
 * [settled] is false while the list itself has only just come.
 */
@Composable
internal fun Modifier.glides(
    settled: Boolean,
    order: Int,
): Modifier {
    if (!LocalMoves.current) return this
    val scope = rememberCoroutineScope()
    val rise = remember { Animatable(if (settled) 1f else 0f) }
    LaunchedEffect(rise) {
        if (rise.value == 0f) return@LaunchedEffect
        delay(STAGGER_MS * order)
        rise.animateTo(0f, glide())
    }
    var place by remember { mutableStateOf(IntOffset.Zero) }
    var moving by remember { mutableStateOf<Animatable<IntOffset, *>?>(null) }
    return onPlaced { place = it.positionInParent().round() }
        .offset {
            val m = moving ?: Animatable(place, IntOffset.VectorConverter).also { moving = it }
            if (m.targetValue != place) scope.launch { m.animateTo(place, glide()) }
            IntOffset(0, m.value.y - place.y)
        }.graphicsLayer {
            alpha = 1f - rise.value
            translationY = rise.value * 10.dp.toPx()
        }
}

/** True once the piece that asks has been on screen: what comes after that moves. */
@Composable
internal fun rememberSettled(): () -> Boolean {
    val settled = remember { Held(false) }
    SideEffect { settled.value = true }
    return { settled.value }
}

/** The screens: one opened slides in from the end as the one under it moves off a little, and Back plays it the other way. */
@Composable
internal fun ScreenMoves(
    stack: List<Screen>,
    content: @Composable (Screen) -> Unit,
) {
    if (!LocalMoves.current) {
        content(stack.last())
        return
    }
    AnimatedContent(
        targetState = stack,
        contentKey = { it.last() },
        transitionSpec = {
            val way = if (targetState.size >= initialState.size) 1 else -1
            sideways(way)
        },
        label = "screen",
    ) { content(it.last()) }
}

/** A page comes in from the side it is on: [way] 1 for the end side, -1 for the start. */
internal fun sideways(way: Int): ContentTransform {
    val fade = tween<Float>(FADE_MS)
    return (fadeIn(fade) + slideInHorizontally(tween(SCREEN_MS, easing = Settle)) { way * it / 6 }) togetherWith
        (fadeOut(fade) + slideOutHorizontally(tween(SCREEN_MS, easing = Settle)) { -way * it / 12 })
}
