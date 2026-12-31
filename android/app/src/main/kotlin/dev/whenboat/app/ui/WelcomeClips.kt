// `You're all set`: what else the app can do, one drawn clip each
// (docs/flows/welcome.md). The same clips open from Settings. They are drawn
// with the app's own colors and words, so they follow the language and dark
// mode, and stay still with animations removed.
package dev.whenboat.app.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import dev.whenboat.app.R
import dev.whenboat.app.Variant
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.core.engine.tr
import dev.whenboat.core.engine.welcomeText
import kotlin.math.abs
import kotlin.math.roundToInt

private enum class Clip(
    val key: String,
) {
    OnMyWay("clips.onMyWay"),
    Boats("clips.boats"),
    Horn("clips.horn"),
}

/** On my way needs the phone's own countdown, which the Horizon OS build doesn't have. */
private val clips = Clip.entries.filter { it != Clip.OnMyWay || Variant.onMyWay }

private const val SAIL_MS = 7_000
private const val CLIP_MINUTES = 14
private val clipHeight = 220.dp

/** The first launch's last screen. */
@Composable
internal fun ClipsScreen(
    onDone: () -> Unit,
    top: @Composable () -> Unit,
) {
    val lang = rememberEngineLanguage()
    val title = welcomeText(lang, "clips.title")
    WelcomePage(
        welcomeText(lang, "done.title"),
        top,
        buttons = {
            Text(
                welcomeText(lang, "done.again", "title" to title),
                Modifier.padding(bottom = 8.dp),
                style = WB.type.note,
                color = WB.colors.ink2,
            )
            PrimaryButton(welcomeText(lang, "done.show"), onDone)
        },
    ) {
        Text(welcomeText(lang, "done.body"), Modifier.padding(top = 8.dp, bottom = 20.dp), style = WB.type.body, color = WB.colors.ink)
        Clips()
    }
}

/** Settings' `What it can do`. */
@Composable
internal fun ClipsPage(onBack: () -> Unit) {
    val title = welcomeText(rememberEngineLanguage(), "clips.title")
    WelcomePage(
        title,
        top = {},
        buttons = { PrimaryButton(stringResource(R.string.sharing_done), onBack) },
    ) {
        Column(Modifier.padding(top = 20.dp)) { Clips() }
    }
}

@Composable
private fun Clips() {
    val lang = rememberEngineLanguage()
    val pages = rememberPagerState { clips.size }
    // The next clip shows at the edge, so the swipe explains itself.
    val peek = PaddingValues(end = 36.dp)
    HorizontalPager(pages, contentPadding = peek, pageSpacing = 12.dp, verticalAlignment = Alignment.Top) { i ->
        val clip = clips[i]
        Column(Modifier.fillMaxWidth()) {
            // A drawing of what the words under it say.
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(clipHeight)
                    .clip(WB.shapes.panel)
                    .background(WB.colors.panel)
                    .clearAndSetSemantics {},
                contentAlignment = Alignment.Center,
            ) {
                when (clip) {
                    Clip.OnMyWay -> OnMyWayClip(lang)
                    Clip.Boats -> BoatsClip()
                    Clip.Horn -> HornClip(lang)
                }
            }
            Text(
                welcomeText(lang, clip.key),
                Modifier.padding(top = 14.dp).semantics { heading() },
                style = WB.type.stopName,
                color = WB.colors.ink,
            )
            Text(welcomeText(lang, clip.key + "Body"), Modifier.padding(top = 4.dp), style = WB.type.body, color = WB.colors.ink)
        }
    }
    Row(
        Modifier.fillMaxWidth().padding(top = 16.dp).clearAndSetSemantics {},
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
    ) {
        repeat(clips.size) { i ->
            Box(
                Modifier
                    .size(8.dp)
                    .clip(CircleShape)
                    .background(if (i == pages.currentPage) WB.colors.blue else WB.colors.rule),
            )
        }
    }
}

/** 0 to 1 and back, over and over; halfway and still with animations removed. */
@Composable
private fun sailing(): State<Float> {
    if (!LocalMoves.current) return remember { mutableFloatStateOf(STILL) }
    val run = rememberInfiniteTransition(label = "clip")
    return run.animateFloat(0f, 1f, infiniteRepeatable(tween(SAIL_MS, easing = LinearEasing), RepeatMode.Reverse), label = "sail")
}

private const val STILL = 0.5f

/** The Lock Screen's countdown. */
@Composable
private fun OnMyWayClip(lang: String) {
    val at = sailing()
    val colors = WB.colors
    Column(
        Modifier
            .padding(horizontal = 20.dp)
            .fillMaxWidth()
            .clip(WB.shapes.panel)
            .background(colors.bg)
            .border(WB.shapes.hairline, colors.rule, WB.shapes.panel)
            .padding(18.dp),
    ) {
        Text(tr(lang, "live.youHave"), style = WB.type.lead, color = colors.lead, maxLines = 1)
        Text(stringResource(R.string.minutes_short, CLIP_MINUTES), style = WB.type.title, color = colors.num, maxLines = 1)
        Text(tr(lang, "live.onTrack"), style = WB.type.note, color = colors.ink, maxLines = 1)
        BoxWithConstraints(Modifier.fillMaxWidth().padding(top = 10.dp).height(30.dp)) {
            val room = constraints.maxWidth
            val boat = 44.dp
            Canvas(Modifier.fillMaxSize()) {
                val y = size.height - 3.dp.toPx()
                drawLine(colors.sea.copy(alpha = 0.35f), Offset(0f, y), Offset(size.width, y), 4.dp.toPx(), StrokeCap.Round)
            }
            Mark(
                Modifier.offset { IntOffset(((room - boat.toPx()) * at.value).roundToInt(), 0) },
                width = boat,
                hull = colors.boat,
            )
        }
    }
}

/** A boat between two shores. */
@Composable
private fun BoatsClip() {
    val at = sailing()
    val colors = WB.colors
    BoxWithConstraints(Modifier.fillMaxSize().background(colors.sea.copy(alpha = 0.18f))) {
        val w = constraints.maxWidth.toFloat()
        val h = constraints.maxHeight.toFloat()
        val from = Offset(w * 0.24f, h * 0.3f)
        val bend = Offset(w * 0.52f, h * 0.36f)
        val to = Offset(w * 0.76f, h * 0.72f)
        Canvas(Modifier.fillMaxSize()) {
            val west =
                Path().apply {
                    lineTo(w * 0.34f, 0f)
                    quadraticTo(w * 0.27f, h * 0.24f, w * 0.18f, h * 0.36f)
                    quadraticTo(w * 0.1f, h * 0.5f, 0f, h * 0.6f)
                    close()
                }
            val east =
                Path().apply {
                    moveTo(w, h * 0.3f)
                    quadraticTo(w * 0.84f, h * 0.5f, w * 0.8f, h * 0.7f)
                    quadraticTo(w * 0.76f, h * 0.88f, w * 0.6f, h)
                    lineTo(w, h)
                    close()
                }
            drawPath(west, colors.bg)
            drawPath(east, colors.bg)
            val way =
                Path().apply {
                    moveTo(from.x, from.y)
                    quadraticTo(bend.x, bend.y, to.x, to.y)
                }
            val dash = PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 7.dp.toPx()))
            drawPath(way, colors.blue, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, pathEffect = dash))
            for (dock in listOf(from, to)) {
                drawCircle(colors.bg, 7.dp.toPx(), dock)
                drawCircle(colors.blue, 5.dp.toPx(), dock)
            }
        }
        val boat = 52.dp
        Mark(
            Modifier.offset {
                val t = 0.15f + at.value * 0.7f
                val x = (1 - t) * (1 - t) * from.x + 2 * t * (1 - t) * bend.x + t * t * to.x
                val y = (1 - t) * (1 - t) * from.y + 2 * t * (1 - t) * bend.y + t * t * to.y
                IntOffset((x - boat.toPx() / 2).roundToInt(), (y - boat.toPx() * 0.4f).roundToInt())
            },
            width = boat,
            hull = colors.boat,
        )
    }
}

/** The reminder, and the horn sounding. */
@Composable
private fun HornClip(lang: String) {
    val at = sailing()
    val colors = WB.colors
    Column(Modifier.padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        NotificationCard(tr(lang, "reminder.title"), tr(lang, "live.leaveIn") + " " + stringResource(R.string.minutes_short, 5))
        Box(Modifier.fillMaxWidth().height(110.dp).padding(top = 14.dp), contentAlignment = Alignment.Center) {
            Canvas(Modifier.fillMaxSize()) {
                val middle = Offset(size.width / 2, size.height / 2)
                for (i in 1..RINGS) {
                    // Each ring brightens as the sound reaches it.
                    val near = 1f - abs(at.value * RINGS - i).coerceAtMost(1f)
                    val r = (24 + i * 16).dp.toPx()
                    for (start in listOf(-35f, 145f)) {
                        drawArc(
                            colors.blue.copy(alpha = 0.2f + 0.8f * near),
                            start,
                            70f,
                            useCenter = false,
                            topLeft = Offset(middle.x - r, middle.y - r),
                            size = Size(2 * r, 2 * r),
                            style = Stroke(3.dp.toPx(), cap = StrokeCap.Round),
                        )
                    }
                }
            }
            Icon(WhenBoatIcons.BellFilled, contentDescription = null, Modifier.size(40.dp), tint = colors.blue)
        }
    }
}

private const val RINGS = 3
