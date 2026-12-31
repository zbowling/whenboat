// The line under the Live boats title: how old the newest report is and when
// the next one is asked for, counted every second while live. Its dot and text
// flash when a newer report lands. Rules: docs/flows/live-boats.md.
package dev.whenboat.app.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import dev.whenboat.app.R
import dev.whenboat.app.data.VesselsDoc
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private const val SECOND_MS = 1000L
private const val SECONDS_PER_MINUTE = 60
private const val RING_MS = 900
private const val RINGS = 2
private const val LIT_MS = 1800
private const val RING_ALPHA = 0.6f

/** How many times its own size a ring spreads to. */
private const val RING_REACH = 3f

/** How old a report is, in whole seconds; never negative. */
internal fun reportAge(
    observedMs: Long,
    nowMs: Long,
): Int = ((nowMs - observedMs) / SECOND_MS).coerceAtLeast(0).toInt()

/** Whole seconds until the next poll, rounded up; null once it is due or while one is running ([nextMs] null). */
internal fun untilNextPoll(
    nextMs: Long?,
    nowMs: Long,
): Int? = nextMs?.takeIf { it > nowMs }?.let { ((it - nowMs + SECOND_MS - 1) / SECOND_MS).toInt() }

@Composable
internal fun LiveBoatsStatus(
    doc: VesselsDoc?,
    /** The first poll has finished. */
    loaded: Boolean,
    /** The report is too old to show, and the answer to a newer request hasn't come. */
    late: Boolean,
    /** When the next poll is due; null while one is running. */
    nextAt: Long?,
    now: () -> Long,
    time: (String?) -> String?,
    /** Animations and Wave motion are on: a newer report flashes. */
    flashes: Boolean,
    /** One boat runs the route: the words speak of it alone. */
    one: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val colors = WB.colors
    val style = WB.type.next
    if (late) {
        Text(stringResource(R.string.live_updating), style = style, color = colors.ink2, modifier = modifier)
        return
    }
    if (doc == null || doc.status != "live") {
        val why =
            when {
                doc == null && !loaded -> ""
                one -> stringResource(R.string.live_unavailable_one)
                doc?.status == "off" -> stringResource(R.string.live_off)
                else -> stringResource(R.string.live_unavailable)
            }
        Text(why, style = style, color = colors.ink2, modifier = modifier)
        return
    }
    val at = everySecond(now, doc, nextAt)
    val ring = remember { Animatable(1f) }
    val lit = remember { Animatable(0f) }
    var seen by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(doc.observedAt, flashes) {
        val newer = doc.observedAt != seen
        seen = doc.observedAt
        ring.snapTo(1f)
        lit.snapTo(0f)
        if (!newer || !flashes) return@LaunchedEffect
        launch {
            lit.snapTo(1f)
            lit.animateTo(0f, tween(LIT_MS, easing = LinearOutSlowInEasing))
        }
        repeat(RINGS) {
            ring.snapTo(0f)
            ring.animateTo(1f, tween(RING_MS, easing = LinearOutSlowInEasing))
        }
    }
    val observed = doc.observedAt?.let { parseInstant(it).toEpochMilli() }
    val age = observed?.let { reportAge(it, at) }
    val words =
        when {
            age == null -> stringResource(R.string.live_updated)
            age < SECONDS_PER_MINUTE -> stringResource(R.string.live_updated_seconds, age)
            else -> stringResource(R.string.live_updated_at, time(doc.observedAt).orEmpty())
        }
    val left = untilNextPoll(nextAt, at)
    // The countdown goes under the age when large text leaves no room beside it.
    FlowRow(
        horizontalArrangement = Arrangement.SpaceBetween,
        itemVerticalAlignment = Alignment.CenterVertically,
        modifier = modifier.fillMaxWidth(),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(
                Modifier
                    .size(8.dp)
                    .drawBehind {
                        val t = ring.value
                        if (t < 1f) {
                            val radius = size.minDimension / 2 * (1 + (RING_REACH - 1) * t)
                            drawCircle(colors.blue.copy(alpha = RING_ALPHA * (1 - t)), radius)
                        }
                    }.clip(CircleShape)
                    .background(colors.blue),
            )
            Text(words, style = style, color = lerp(colors.ink2, colors.blue, lit.value), modifier = Modifier.padding(end = 12.dp))
        }
        Text(
            if (left == null) stringResource(R.string.live_updating) else stringResource(R.string.live_next_update, left),
            style = style,
            color = colors.ink2,
        )
    }
}

/** The time now, read again at each whole second while the screen is resumed, and whenever a poll changes something. */
@Composable
private fun everySecond(
    now: () -> Long,
    vararg polled: Any?,
): Long {
    val clock by rememberUpdatedState(now)
    var at by remember(*polled) { mutableLongStateOf(now()) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle, *polled) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                at = clock()
                delay(SECOND_MS - at.mod(SECOND_MS))
            }
        }
    }
    return at
}
