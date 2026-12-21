package dev.whenboat.app.woodstock

import android.app.Notification
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.view.View
import android.widget.FrameLayout
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.reminders.LiveNotification
import dev.whenboat.app.reminders.LiveUpdate
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.LiveFollow
import dev.whenboat.core.engine.LiveMarkKind
import dev.whenboat.core.engine.LiveSettings
import dev.whenboat.core.engine.LiveVariant
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.liveContent
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowSystem
import java.io.File
import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * Woodstock's `Show on Lock Screen` (docs/domain/live-activity.md, "Woodstock:
 * the next shuttle", decision 13a): the countdown for the next shuttle and the
 * one after, no On my way, and missing one is calm (no old-boat line). The
 * notification is drawn with Robolectric's Android 16 templates.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w412dp-h900dp-xxhdpi")
class WoodstockLiveTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val snap = ShuttleFixture.snapshot()
    private val settings =
        LiveSettings(8, 2, TravelMode.Walk, "usual", LiveVariant.Woodstock, LiveUpdate.NOUN, ShuttleFixture.ZONE, ClockFormat.H12)

    private fun firstAfter(now: Instant): String {
        val board = assertNotNull(snap.mainBoard(Docks.ALAMEDA, Docks.JACK_LONDON, now))
        return board.sailings.first { parseInstant(it.scheduledDeparture) > now.plus(Duration.ofMinutes(10)) }.id
    }

    private fun content(now: Instant) =
        liveContent(
            LiveUpdate.board(snap, Docks.ALAMEDA, Docks.JACK_LONDON, firstAfter(now), now),
            LiveFollow(firstAfter(now)),
            now,
            settings,
        )

    @Test
    fun theNextShuttleAndTheOneAfterWithNoOnMyWay() {
        val now = ShuttleFixture.TUE
        val face = assertNotNull(content(now).content).face
        assertFalse(face.onMyWay, "no trips in Woodstock v1 (13b)")
        val p = LiveNotification.parts(face, now, final = false)
        assertTrue(p.title.startsWith("Leave by "), p.title)
        assertTrue(p.text!!.contains("Then "), p.text)
        assertEquals("Leave here in", p.subText!!.substringAfterLast(" · "))
        // The fainter second boat is one of the bar's points (the next shuttle's mark), when it's on the axis.
        val next = face.progress?.marks?.firstOrNull { it.kind == LiveMarkKind.Next }
        if (next != null) assertTrue(assertNotNull(p.bar).points.isNotEmpty())
        draw("woodstock_live_next_shuttle", face, now)
    }

    /** Missing one is calm: at last call it simply follows the next shuttle, with no note and no old-boat line. */
    @Test
    fun missingOneIsCalm() {
        val now = ShuttleFixture.TUE
        val first = assertNotNull(content(now).content).face
        val later = first.lastCall
        val r =
            liveContent(
                LiveUpdate.board(snap, Docks.ALAMEDA, Docks.JACK_LONDON, first.sailingId, later),
                LiveFollow(first.sailingId),
                later,
                settings,
            )
        val face = assertNotNull(r.content).face
        assertTrue(face.sailingId != first.sailingId)
        val p = LiveNotification.parts(face, later, final = false)
        assertFalse(p.text.orEmpty().contains("Past your leave time"), p.text)
        assertFalse(face.lines.any { it?.timer != null }, "no old-boat line")
        draw("woodstock_live_missed_one", face, later)
    }

    private fun draw(
        name: String,
        face: dev.whenboat.core.engine.LiveFace,
        now: Instant,
    ) {
        Channels.ensure(context)
        val open = LiveUpdate.openSailing(context, 1, face.sailingId)
        val n =
            LiveNotification.build(
                context,
                Channels.COUNTDOWN,
                LiveNotification.parts(face, now, final = false),
                now,
                { t -> Instant.ofEpochMilli(ShadowSystem.currentTimeMillis()).plus(Duration.between(now, t)) },
                open,
                null,
            )
        val b = Notification.Builder.recoverBuilder(context, n)
        val views = b.createBigContentView() ?: b.createContentView()
        val view = views.apply(context, FrameLayout(context))
        val px = context.resources.displayMetrics.density
        view.measure(
            View.MeasureSpec.makeMeasureSpec((412 * px).toInt(), View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED),
        )
        view.layout(0, 0, view.measuredWidth, view.measuredHeight)
        val bitmap = Bitmap.createBitmap(view.measuredWidth, maxOf(1, view.measuredHeight), Bitmap.Config.ARGB_8888)
        bitmap.eraseColor(Color.WHITE)
        view.draw(Canvas(bitmap))
        bitmap.captureRoboImage("src/testWoodstock/screenshots/$name.png", roborazziOptions = options)
        System.getProperty("whenboat.liveDemoDir")?.let { dir ->
            File(dir).mkdirs()
            File("src/testWoodstock/screenshots/$name.png").takeIf { it.exists() }?.copyTo(File(dir, "$name.png"), overwrite = true)
        }
    }
}
