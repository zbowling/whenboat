package dev.whenboat.app

import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.view.View
import android.widget.FrameLayout
import androidx.core.app.NotificationCompat
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import dev.whenboat.app.live.TripChecks
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.reminders.LiveNotification
import dev.whenboat.app.reminders.LiveUpdate
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.HereStatus
import dev.whenboat.core.engine.LiveBand
import dev.whenboat.core.engine.LiveCannotSeen
import dev.whenboat.core.engine.LiveClaim
import dev.whenboat.core.engine.LiveContent
import dev.whenboat.core.engine.LiveFollow
import dev.whenboat.core.engine.LiveHere
import dev.whenboat.core.engine.LiveMemory
import dev.whenboat.core.engine.LiveSettings
import dev.whenboat.core.engine.LiveStatus
import dev.whenboat.core.engine.LiveTrip
import dev.whenboat.core.engine.LiveVariant
import dev.whenboat.core.engine.TravelDemo
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripCheck
import dev.whenboat.core.engine.liveContent
import dev.whenboat.core.engine.parseInstant
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowSystem
import java.io.File
import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNotNull

/**
 * The live countdown and On my way as Android draws them (Robolectric's
 * Android 16 notification templates, the system's own layouts): each state
 * the engine can be in, built by the app's mapping (LiveNotification) from
 * :core liveContent on the demo's board. Goldens in src/test/screenshots
 * (`live_*`); a copy goes to `whenboat.liveDemoDir` when that property is set.
 * The device's chip and the promoted Lock Screen layout aren't drawn here:
 * they need SystemUI.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w412dp-h900dp-xxhdpi")
class LiveNotificationScreenshotTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val options = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.01f))
    private val tz = "America/Los_Angeles"
    private val snap = Demo.snapshot()
    private val s520 = Demo.reminder.sailingId

    private fun at(t: String) = parseInstant("2026-12-07T$t-08:00")

    private val settings = LiveSettings(15, 5, TravelMode.Walk, "usual", LiveVariant.WhenBoat, LiveUpdate.NOUN, tz, ClockFormat.H12)

    /** The night palette (`+night`): the background the shade draws behind the templates. */
    private val dark get() = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES

    private fun result(
        now: Instant,
        follow: LiveFollow = LiveFollow(s520),
        here: LiveHere? = null,
        memory: LiveMemory = LiveMemory(),
        clock: ClockFormat = ClockFormat.H12,
    ): Pair<LiveStatus, LiveContent> {
        val board = LiveUpdate.board(snap, Demo.reminder.fromId, Demo.reminder.toId, follow.sailingId, now)
        val r = liveContent(board, follow, now, settings.copy(clock = clock, mode = here?.mode ?: settings.mode), null, here, memory)
        return r.status to assertNotNull(r.content)
    }

    /** A precise band that agrees with an earlier one, at [observed]. */
    private fun band(
        lo: Int,
        hi: Int,
        reach: Int,
        observed: Instant,
    ) = LiveBand(lo, hi, reach, minOf(hi, lo + 3), observed, confident = true, precise = true, agrees = true)

    private fun here(
        b: LiveBand,
        mode: TravelMode = TravelMode.Walk,
    ) = LiveHere(mode, HereStatus.Band, band = b, demo = TravelDemo())

    private fun trip(located: Boolean = true) = LiveFollow(s520, trip = LiveTrip(at("17:00:00"), located))

    private fun capture(
        name: String,
        now: Instant,
        status: LiveStatus,
        content: LiveContent,
        trip: Boolean = false,
        fallback: Boolean = false,
    ) {
        val final = status == LiveStatus.End
        val face = if (fallback) content.fallback!! else content.face
        val parts = LiveNotification.parts(face, now, final)
        val open = LiveUpdate.openSailing(context, 1, face.sailingId)
        val actions =
            when {
                final -> emptyList()
                trip -> listOf(NotificationCompat.Action.Builder(R.drawable.ic_stat_whenboat, "Stop", open).build())
                face.onMyWay -> listOf(NotificationCompat.Action.Builder(R.drawable.ic_stat_whenboat, "On my way", open).build())
                else -> emptyList()
            }
        Channels.ensure(context)
        val n =
            LiveNotification.build(
                context,
                if (trip) Channels.ON_MY_WAY else Channels.COUNTDOWN,
                parts,
                now,
                // The chronometer counts on the device clock (Robolectric's, paused): the engine's instants are moved onto it.
                { t -> Instant.ofEpochMilli(ShadowSystem.currentTimeMillis()).plus(Duration.between(now, t)) },
                open,
                null,
                actions,
            )
        draw(name, n)
    }

    private fun draw(
        name: String,
        n: Notification,
    ) {
        val b = Notification.Builder.recoverBuilder(context, n)
        val views = b.createBigContentView() ?: b.createContentView()
        val parent = FrameLayout(context)
        val view = views.apply(context, parent)
        val px = context.resources.displayMetrics.density
        view.measure(
            View.MeasureSpec.makeMeasureSpec((412 * px).toInt(), View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED),
        )
        view.layout(0, 0, view.measuredWidth, view.measuredHeight)
        val bitmap = Bitmap.createBitmap(view.measuredWidth, maxOf(1, view.measuredHeight), Bitmap.Config.ARGB_8888)
        bitmap.eraseColor(if (dark) Color.BLACK else Color.WHITE)
        view.draw(Canvas(bitmap))
        bitmap.captureRoboImage("src/test/screenshots/live_$name.png", roborazziOptions = options)
        System.getProperty("whenboat.liveDemoDir")?.let { dir ->
            File(dir).mkdirs()
            File("src/test/screenshots/live_$name.png").takeIf { it.exists() }?.copyTo(File(dir, "live_$name.png"), overwrite = true)
        }
    }

    // ── Layer 1: the countdown ──

    @Test fun countdown() = result(at("16:48:00")).let { (s, c) -> capture("countdown", at("16:48:00"), s, c) }

    @Test fun leaveNow() = result(at("17:00:00")).let { (s, c) -> capture("leave_now", at("17:00:00"), s, c) }

    /** At last call the countdown follows the 6:05; the 5:20 keeps its plain line until it leaves. */
    @Test fun nextBoat() = result(at("17:04:00")).let { (s, c) -> capture("next_boat", at("17:04:00"), s, c) }

    /** Without exact alarms: the fallback, which stays true however long it shows (`Departs in`, no arrival). */
    @Test fun fallback() = result(at("16:48:00")).let { (s, c) -> capture("countdown_fallback", at("16:48:00"), s, c, fallback = true) }

    /** After the day's last boat's last call: `No more boats today`, the next-day line and the boat's own line. */
    @Test
    fun lastBoat() {
        val board = assertNotNull(LiveUpdate.board(snap, Demo.reminder.fromId, Demo.reminder.toId, s520, at("16:48:00")))
        val last = board.sailings.filter { it.serviceDate == "2026-12-07" }.maxBy { parseInstant(it.scheduledDeparture) }
        val now = parseInstant(last.scheduledDeparture).minus(Duration.ofMinutes(15))
        result(now, LiveFollow(last.id)).let { (s, c) -> capture("last_boat", now, s, c) }
    }

    // ── Layer 2: On my way ──

    @Test fun onTheWay() =
        result(at("17:01:00"), trip(located = false)).let { (s, c) -> capture("trip_you_have", at("17:01:00"), s, c, trip = true) }

    @Test fun onTrack() =
        result(at("17:03:00"), trip(), here(band(6, 11, 4, at("17:03:00")))).let { (s, c) ->
            capture("trip_on_track", at("17:03:00"), s, c, trip = true)
        }

    @Test fun mightMake() =
        result(at("17:03:01"), trip(), here(band(6, 12, 4, at("17:03:01")))).let { (s, c) ->
            capture("trip_might_make", at("17:03:01"), s, c, trip = true)
        }

    /** Two precise fixes that agree: `Can't walk to the 5:20 ferry in time` over the next boat and its arrival. */
    @Test fun cannot() =
        result(
            at("17:14:30"),
            trip(),
            here(band(11, 21, 6, at("17:14:00.001"))),
            LiveMemory(LiveCannotSeen(s520, at("17:13:30"))),
        ).let { (s, c) -> capture("trip_cannot", at("17:14:30"), s, c, trip = true) }

    /** On my way by bike (travel-time.md "Bike"): the engine's `Can't bike to the 5:20 ferry in time`. */
    @Test fun cannotByBike() =
        result(
            at("17:14:30"),
            trip(),
            here(band(10, 19, 9, at("17:14:00.001")), TravelMode.Bike),
            LiveMemory(LiveCannotSeen(s520, at("17:13:30"))),
        ).let { (s, c) ->
            assertEquals(
                "Can't bike to the 5:20 ferry in time",
                c.face.lines
                    .firstOrNull()
                    ?.text,
            )
            capture("trip_bike_cannot", at("17:14:30"), s, c, trip = true)
        }

    /**
     * A bike at a firm reach 0 is not at the gate (reach 0 is anything within about 500 m, and a
     * bike cell can hold both shores of the estuary): the trip stays On track and keeps location.
     */
    @Test fun nearTheTerminalByBike() =
        result(at("17:12:00"), trip(), here(band(1, 3, 0, at("17:12:00")), TravelMode.Bike)).let { (s, c) ->
            assertEquals(LiveClaim.OnTrack, c.face.claim)
            capture("trip_bike_near_terminal", at("17:12:00"), s, c, trip = true)
        }

    @Test fun atTheTerminal() =
        result(at("17:12:00"), trip(), here(band(0, 3, 0, at("17:12:00")))).let { (s, c) ->
            capture("trip_at_terminal", at("17:12:00"), s, c, trip = true)
        }

    /** What a Lock Screen that hides sensitive content shows of a claim: the trip's fallback. */
    @Test fun tripPublicVersion() =
        result(at("17:03:00"), trip(), here(band(6, 11, 4, at("17:03:00")))).let { (s, c) ->
            capture("trip_public", at("17:03:00"), s, c, trip = true, fallback = true)
        }

    // ── Dark, 24-hour time and the largest font scale (whenboat-design §4) ──

    @Test
    @Config(qualifiers = "+night")
    fun countdownDark() = result(at("16:48:00")).let { (s, c) -> capture("countdown_dark", at("16:48:00"), s, c) }

    @Test
    @Config(qualifiers = "+night")
    fun cannotDark() =
        result(
            at("17:14:30"),
            trip(),
            here(band(11, 21, 6, at("17:14:00.001"))),
            LiveMemory(LiveCannotSeen(s520, at("17:13:30"))),
        ).let { (s, c) -> capture("trip_cannot_dark", at("17:14:30"), s, c, trip = true) }

    @Test fun countdown24h() =
        result(
            at("16:48:00"),
            clock = ClockFormat.H24,
        ).let { (s, c) -> capture("countdown_24h", at("16:48:00"), s, c) }

    @Test
    fun countdownLargestText() {
        RuntimeEnvironment.setFontScale(2f)
        result(at("16:48:00")).let { (s, c) -> capture("countdown_font_200", at("16:48:00"), s, c) }
    }

    @Test
    fun cannotLargestText() {
        RuntimeEnvironment.setFontScale(2f)
        result(
            at("17:14:30"),
            trip(),
            here(band(11, 21, 6, at("17:14:00.001"))),
            LiveMemory(LiveCannotSeen(s520, at("17:13:30"))),
        ).let { (s, c) -> capture("trip_cannot_font_200", at("17:14:30"), s, c, trip = true) }
    }

    /** The boat left: final content, not ongoing, until its arrival. */
    @Test fun departed() =
        result(at("17:20:00"), trip(located = false)).let { (s, c) -> capture("trip_departed", at("17:20:00"), s, c, trip = true) }

    /** After the trip (docs/flows/trip-check.md), for a rider who drove on a day parking costs. */
    @Test
    @Config(application = Application::class)
    fun afterTheTrip() {
        val checks = TripChecks(context) { 0L }
        val check =
            TripCheck(
                at("17:25:00"),
                "Did you make the 5:20 ferry?",
                "Remember to pay for parking",
                "Made it",
                "Missed it",
            )
        checks.show(checks.intent(check, Demo.reminder.fromId, Demo.reminder.toId))
        val nm = context.getSystemService(NotificationManager::class.java)
        val n = nm.activeNotifications.single().notification
        // Posted now on Robolectric's paused clock, which the shade reads.
        n.`when` = ShadowSystem.currentTimeMillis()
        draw("after_trip", n)
    }
}
