// The engine's live content as an Android notification (docs/domain/
// live-activity.md, "Android: Live Update", the notification-part table).
// Every word is :core liveContent's; the system draws only the chronometer's
// digits and the ProgressStyle bar. Shared by the countdown (LiveUpdate) and
// the trip (live/LiveTrips.kt), so both read the same mapping.
package dev.whenboat.app.reminders

import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.core.graphics.drawable.IconCompat
import dev.whenboat.app.R
import dev.whenboat.core.engine.LiveContent
import dev.whenboat.core.engine.LiveFace
import dev.whenboat.core.engine.LiveGlyph
import dev.whenboat.core.engine.LiveLayer
import dev.whenboat.core.engine.LiveLine
import java.time.Duration
import java.time.Instant

/** ProgressStyle's limits (36.1 framework): more segments collapse into one; points only strictly inside. */
private const val MAX_SEGMENTS = 10
private const val MAX_POINTS = 4
private const val SECONDS_PER_MINUTE = 60L

/** What one post says and does, worked out from a [LiveFace] alone. Pure, so tests read it without Android. */
data class LiveParts(
    /** The headline, else `lines[0]` (plain). */
    val title: String,
    /** The arrival (unless `lines[1]` already gives it), then the remaining line (plain), joined with ` · `. */
    val text: String?,
    /** The tags, then the big row's lead (`Leave in`, `You have`, `Departs in`), else the timed line's lead to the same instant. */
    val subText: String?,
    /** The chronometer's target: the big row's, else the compact timer's; null shows no time at all. */
    val chronometerTo: Instant?,
    /** `Now` in `leaveNow`: it takes the chip's place of the timer. */
    val shortCritical: String?,
    /** The bar: segment lengths in minutes, points (minutes from its start), the fill at the post. Null: no bar. */
    val bar: LiveBar?,
    /** `setTimeoutAfter`: `endAt`, or `dismissAt` for final content. */
    val removeAt: Instant?,
    /** Ongoing and promoted, except final content. */
    val ongoing: Boolean,
    val glyph: LiveGlyph?,
    /** One sentence with no relative duration, for TalkBack's ticker. */
    val spoken: String,
)

data class LiveBar(
    val segments: List<Int>,
    val points: List<Int>,
    val progress: Int,
    /** The boat rides the fill on the countdown; on a trip the boat is the destination, never a moving thing. */
    val tracker: Boolean,
)

/** Which face to post and when to look again (the exact-alarm rule). */
data class LivePost(
    val face: LiveFace,
    /** The face posted is the fallback: without exact alarms nothing whose truth ends before `endAt` is posted. */
    val fallback: Boolean,
    /** When the app must look again, or null. */
    val alarmAt: Instant?,
    /** That look must be exact: the posted face stops being true at [alarmAt]. */
    val exact: Boolean,
)

object LiveNotification {
    /**
     * The face to post and the next look (live-activity.md, "Keeping it current
     * without push"). With exact alarms: the face, and an exact alarm at the
     * earlier of its `staleAt` and `nextChangeAt`. Without: the face only when
     * it stays true until `endAt`, else its fallback (never `Leave in`, `Leave
     * now`, `You have` or a claim), and an inexact look at `nextChangeAt`.
     * Final content needs no look.
     */
    fun decide(
        content: LiveContent,
        exactAllowed: Boolean,
        final: Boolean,
    ): LivePost {
        val face = content.face
        if (final) return LivePost(face, fallback = false, alarmAt = null, exact = false)
        val stale = face.staleAt
        val lasts = stale == null || stale >= face.endAt
        return if (exactAllowed || lasts) {
            val at = listOfNotNull(stale?.takeIf { !lasts }, face.nextChangeAt).minOrNull()
            LivePost(face, fallback = false, alarmAt = at, exact = exactAllowed && at != null)
        } else {
            LivePost(content.fallback ?: face, fallback = content.fallback != null, alarmAt = face.nextChangeAt, exact = false)
        }
    }

    /**
     * What the notification must show once the posted face's `staleAt` comes:
     * its fallback (iOS switches at its staleDate by itself). Null when the
     * post is already the fallback, or the face lasts until its end.
     */
    fun staleSwitch(
        content: LiveContent,
        post: LivePost,
    ): Pair<Instant, LiveFace>? {
        val at = post.face.staleAt?.takeIf { !post.fallback && it < post.face.endAt }
        val fallback = content.fallback
        return if (at != null && fallback != null) at to fallback else null
    }

    fun parts(
        face: LiveFace,
        now: Instant,
        final: Boolean,
    ): LiveParts {
        val headline = face.big.headline
        val title =
            headline?.text ?: face.lines
                .getOrNull(0)
                ?.let(::plain)
                .orEmpty()
        val target = face.big.target ?: face.compact?.timer?.target
        // The words before the chronometer: the big row's lead, else the timed line that counts to the same instant
        // (`8:10 ferry departs in` under `No more boats today`), so the digits never stand alone like a clock time.
        // With no such words there's no chronometer at all.
        val leadLine = if (face.big.lead != null) null else face.lines.firstOrNull { it?.timer != null && it.timer == target }
        val lead = face.big.lead?.text ?: leadLine?.text
        // Every line the title doesn't already give: under a headline both lines (`Last boat of the day`,
        // `8:10 ferry cancelled` stay), else lines[1]; never the timed line the header already counts.
        val rest =
            (if (headline != null) face.lines else face.lines.drop(1))
                .filterNotNull()
                .filter { it !== leadLine }
                .map(::plain)
        val second = face.lines.getOrNull(1)?.let(::plain)
        val arrival =
            face.arrival
                ?.line
                ?.text
                ?.takeUnless { a -> second?.contains(a.lowercase()) == true }
        val text = (listOfNotNull(arrival) + rest).joinToString(" · ").ifEmpty { null }
        val counted = target?.takeIf { lead != null }
        val subText = (face.tags.map { it.text } + listOfNotNull(lead?.takeIf { counted != null })).joinToString(" · ").ifEmpty { null }
        return LiveParts(
            title = title,
            text = text,
            subText = subText,
            chronometerTo = counted,
            shortCritical = face.compact?.text?.text,
            bar = bar(face, now),
            removeAt = if (final) face.dismissAt ?: face.endAt else face.endAt,
            ongoing = !final,
            glyph = face.compact?.glyph,
            spoken = face.spoken,
        )
    }

    /** A timed line's plain form: Android draws one chronometer, in the header, never inside the text. */
    private fun plain(l: LiveLine): String = (if (l.timer != null) l.plain ?: l else l).text

    /**
     * Segments `start → marks → end` in whole minutes (each at least 1), the
     * marks as points strictly inside, the fill at [now]. Sorted before they
     * are built, so a short walk's buoy can never put a segment backwards.
     */
    @Suppress("ReturnCount") // No bar, an empty axis, or the bar.
    internal fun bar(
        face: LiveFace,
        now: Instant,
    ): LiveBar? {
        val p = face.progress ?: return null
        val total = minutes(p.start, p.end)
        if (total <= 0) return null
        val inside =
            p.marks
                .map { minutes(p.start, it.at) }
                .filter { it in 1 until total }
                .distinct()
                .sorted()
        val bounds = listOf(0) + inside + total
        val segments = bounds.zipWithNext { a, b -> b - a }.filter { it > 0 }
        val shaped = if (segments.size > MAX_SEGMENTS) listOf(total) else segments
        return LiveBar(
            segments = shaped,
            points = inside.take(MAX_POINTS),
            progress = minutes(p.start, now).coerceIn(0, total),
            tracker = face.layer == LiveLayer.Countdown,
        )
    }

    private fun minutes(
        from: Instant,
        to: Instant,
    ): Int = Math.floorDiv(Duration.between(from, to).seconds, SECONDS_PER_MINUTE).toInt()

    /** The status-bar icon for what the number counts to. Buoy and dock glyphs come from `make assets` (not yet made). */
    @Suppress("UnusedParameter")
    fun smallIcon(glyph: LiveGlyph?): Int = R.drawable.ic_stat_whenboat

    /**
     * Builds the notification. [wallTime] maps an engine instant onto the
     * device clock (the demo's clock is pinned; the chronometer isn't).
     */
    @Suppress("LongParameterList") // The parts, the channel and the platform's intents and actions.
    fun build(
        context: Context,
        channel: String,
        parts: LiveParts,
        now: Instant,
        wallTime: (Instant) -> Instant,
        contentIntent: PendingIntent,
        deleteIntent: PendingIntent?,
        actions: List<NotificationCompat.Action> = emptyList(),
        private: Boolean = false,
        publicVersion: Notification? = null,
        alert: Boolean = false,
        /** The trip's location service shows it: shown at once, never deferred. */
        foreground: Boolean = false,
    ): Notification {
        val b =
            NotificationCompat
                .Builder(context, channel)
                .setSmallIcon(smallIcon(parts.glyph))
                .setColor(ContextCompat.getColor(context, R.color.notification_accent))
                .setContentTitle(parts.title)
                .setContentText(parts.text)
                .setSubText(parts.subText)
                .setTicker(parts.spoken)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setOngoing(parts.ongoing)
                .setOnlyAlertOnce(!alert)
                .setSilent(!alert)
                // Kept off watches (owner decision 16): a bridged copy wouldn't follow the reposts.
                .setLocalOnly(true)
                .setContentIntent(contentIntent)
                .setVisibility(if (private) NotificationCompat.VISIBILITY_PRIVATE else NotificationCompat.VISIBILITY_PUBLIC)
        if (parts.ongoing) b.setRequestPromotedOngoing(true)
        if (foreground) b.setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        deleteIntent?.let(b::setDeleteIntent)
        publicVersion?.let(b::setPublicVersion)
        val target = parts.chronometerTo
        if (target != null) {
            // A system timer counts down; the app never redraws it per minute.
            b
                .setShowWhen(true)
                .setWhen(wallTime(target).toEpochMilli())
                .setUsesChronometer(true)
                .setChronometerCountDown(true)
        } else {
            b.setShowWhen(false)
        }
        parts.shortCritical?.let(b::setShortCriticalText)
        parts.removeAt?.let { b.setTimeoutAfter(Duration.between(now, it).toMillis().coerceAtLeast(1)) }
        actions.forEach(b::addAction)
        val bar = parts.bar
        if (bar != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.BAKLAVA) b.setStyle(style(context, bar))
        return b.build()
    }

    /** The bar in the design's style: accent segments, the marks as points, the dock at the end. */
    @RequiresApi(Build.VERSION_CODES.BAKLAVA)
    private fun style(
        context: Context,
        bar: LiveBar,
    ): NotificationCompat.ProgressStyle {
        val accent = ContextCompat.getColor(context, R.color.notification_accent)
        val style =
            NotificationCompat
                .ProgressStyle()
                .setProgressSegments(bar.segments.map { NotificationCompat.ProgressStyle.Segment(it).setColor(accent) })
                .setProgressPoints(bar.points.map { NotificationCompat.ProgressStyle.Point(it).setColor(accent) })
                .setProgress(bar.progress)
        if (bar.tracker) {
            // The countdown: the boat rides the fill toward the dock (a dock glyph from `make assets` is still to come).
            style
                .setProgressTrackerIcon(IconCompat.createWithResource(context, R.drawable.widget_mark))
                .setProgressEndIcon(IconCompat.createWithResource(context, R.drawable.widget_dot_to))
        } else {
            // A trip: the boat waits at the dock, the destination, never a moving thing (as on iOS).
            style.setProgressEndIcon(IconCompat.createWithResource(context, R.drawable.widget_mark))
        }
        return style
    }
}
