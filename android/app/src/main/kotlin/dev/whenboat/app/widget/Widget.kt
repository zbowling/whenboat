// Native home-screen widget (RemoteViews), small and medium, in the calm v3
// style (docs/design/surfaces.md): one sky panel, `Leave` / `5:00` /
// `5:20 ferry` / `to Alameda Seaplane`, the wave along the bottom with the boat
// (hidden below 120 dp of width). It shows the absolute leave-by time, never a
// countdown, and redraws once at the next instant its text can change, using a
// non-waking alarm that is exact when allowed, always backed by a 10-minute
// window (Android drops exact alarms without a word when the rider revokes
// "Alarms & reminders"), so "Leave 5:00" doesn't outlive 5:00. No polling.
package dev.whenboat.app.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.text.TextPaint
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import androidx.core.net.toUri
import dev.whenboat.app.MainActivity
import dev.whenboat.app.R
import dev.whenboat.app.graph
import dev.whenboat.app.locale.currentEngineLanguage
import dev.whenboat.app.reminders.INEXACT_WINDOW
import dev.whenboat.app.reminders.async
import dev.whenboat.app.ui.ChromeWords
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WidgetUiState
import dev.whenboat.app.variant.variantWidgetUiState
import dev.whenboat.core.engine.tr
import java.time.ZoneId

private const val WORD_JOINER = '\u2060'

/**
 * A headline of words (`09:35 出发`, the glance title in a language whose time
 * comes first) wraps only at its spaces: a Chinese word's characters are held
 * together with word joiners (U+2060, invisible, never a break), so the small
 * widget never shows `09:35 出` / `发` (zh-Hans on a 24-hour clock).
 * A headline with no space (`今天没有更多渡轮`) is a sentence and
 * still wraps between any two characters, and a word too wide for the line
 * still breaks. The words are the engine's; TalkBack reads the widget's
 * spoken text, not this.
 */
internal fun String.wordsWhole(): String {
    if (' ' !in this) return this
    val out = StringBuilder()
    for ((i, c) in withIndex()) {
        if (i > 0 && isHan(this[i - 1]) && isHan(c)) out.append(WORD_JOINER)
        out.append(c)
    }
    return out.toString()
}

private fun isHan(c: Char): Boolean = Character.UnicodeScript.of(c.code) == Character.UnicodeScript.HAN

object WidgetUpdater {
    private const val SMALL_MIN_WIDTH_DP = 110f
    private const val SMALL_MIN_HEIGHT_DP = 110f

    /** Below this width the boat is dropped and only the wave remains (tokens.md). */
    private const val BOAT_MIN_WIDTH_DP = 120

    /** The headline size when the answer isn't a leave-by time (`No more boats today`). */
    private const val MESSAGE_SP = 24f

    /** The leave-by time's size. WidgetNumberClipTest ties the layouts' shadow radius to it. */
    internal const val TIME_SP = 52f
    private const val MESSAGE_LINES = 3

    /** The small stack's padding at each side (widget_small.xml). */
    private const val SMALL_SIDE_PADDING_DP = 16f

    /** Kept free at the time's end, for the measure's rounding and the font's own side bearing. */
    private const val TIME_FIT_SLACK_DP = 4f

    /** The time's weight and tracking (widget_small.xml's widget_big). */
    private const val TIME_WEIGHT = 700
    private const val TIME_TRACKING = -0.035f

    /**
     * A widget has a fixed box, so its text grows with the system font size only
     * up to here; beyond it lines would be cut by the wave or the edge.
     */
    internal const val MAX_TEXT_SCALE = 1.3f

    /** The rider has the widget on a Home Screen. */
    fun placed(context: Context): Boolean =
        AppWidgetManager.getInstance(context)?.getAppWidgetIds(ComponentName(context, LeaveWidgetProvider::class.java))?.isNotEmpty() ==
            true

    /** From this font scale the small stack drops its last line (`to Alameda Seaplane`) rather than clip it. */
    private const val DROP_DESTINATION_SCALE = 1.3f

    /** Inexact refreshes may come this late (the smallest window Android allows). */
    private val REFRESH_WINDOW_MS = INEXACT_WINDOW.toMillis()

    /** Between the FROM and TO names when the route has no captions. */
    private const val STOP_GAP_DP = 8

    // Text sizes from surfaces.md, in sp.
    private const val LEAD_SP = 15f
    private const val NOTE_SP = 13f
    private const val LABEL_SP = 11f

    /** The stack every layout has… */
    private val STACK_SP =
        mapOf(
            R.id.widget_lead to LEAD_SP,
            R.id.widget_demo to LABEL_SP,
            R.id.widget_ferry to LEAD_SP,
            R.id.widget_destination to NOTE_SP,
        )

    /** …and the medium layout's route column. */
    private val ROUTE_SP =
        mapOf(
            R.id.widget_from_label to LABEL_SP,
            R.id.widget_from_name to LEAD_SP,
            R.id.widget_to_label to LABEL_SP,
            R.id.widget_to_name to LEAD_SP,
            R.id.widget_next to NOTE_SP,
        )
    private val NARROW_SIZE = SizeF(SMALL_MIN_WIDTH_DP, SMALL_MIN_HEIGHT_DP)
    private val SMALL_SIZE = SizeF(BOAT_MIN_WIDTH_DP.toFloat(), SMALL_MIN_HEIGHT_DP)

    /**
     * The smallest box (dp) in which the medium layout's two columns show
     * every line whole at this font scale (measured by ScreenshotTest's fit
     * check). A smaller box, such as a short 4×2 on a small phone, gets the
     * small stack, which needs less. A Pixel's 4×2 is about 360 × 223.
     */
    fun mediumMinSize(fontScale: Float): SizeF =
        when {
            fontScale <= 1f -> SizeF(MEDIUM_WIDTH_DP, MEDIUM_HEIGHT_DP)
            fontScale < MAX_TEXT_SCALE -> SizeF(MEDIUM_WIDTH_LARGER_DP, MEDIUM_HEIGHT_LARGER_DP)
            else -> SizeF(MEDIUM_WIDTH_LARGEST_DP, MEDIUM_HEIGHT_LARGEST_DP)
        }

    private const val MEDIUM_WIDTH_DP = 300f
    private const val MEDIUM_HEIGHT_DP = 180f
    private const val MEDIUM_WIDTH_LARGER_DP = 330f
    private const val MEDIUM_HEIGHT_LARGER_DP = 200f
    private const val MEDIUM_WIDTH_LARGEST_DP = 360f
    private const val MEDIUM_HEIGHT_LARGEST_DP = 220f

    /** The layout Android 10–11 get for a box of [widthDp] × [heightDp]; 12+ choose from the same sizes themselves. */
    fun layoutFor(
        widthDp: Float,
        heightDp: Float,
        fontScale: Float,
    ): Int {
        val medium = mediumMinSize(fontScale)
        return if (widthDp >= medium.width && heightDp >= medium.height) R.layout.widget_medium else R.layout.widget_small
    }

    suspend fun updateAll(context: Context) {
        val mgr = AppWidgetManager.getInstance(context) ?: return
        val ids = mgr.getAppWidgetIds(ComponentName(context, LeaveWidgetProvider::class.java))
        val pi = refreshIntent(context)
        val backup = refreshIntent(context, backup = true)
        val am = context.getSystemService(AlarmManager::class.java)
        if (ids.isEmpty()) {
            am.cancel(pi)
            am.cancel(backup)
            return
        }
        val g = context.graph
        val p = g.current
        val s = p.settingsNow()
        // WhenBoat's default commute, or Woodstock's remembered direction (the flavor's VariantUi.kt).
        val state =
            variantWidgetUiState(
                UiInputs(
                    p.timetable.snapshot.value
                        .marked(p.advisories.current()),
                    s,
                    emptyList(),
                    p.now(),
                    ZoneId.systemDefault().id,
                    g.clockFormat(s),
                    // The same plan as the app's (the boarding-line windows included): never a later answer on the widget.
                    driver = g.loadDriverDefaults(p),
                    trips = g.tripsInputs(p, s),
                    words = ChromeWords.from(context.resources),
                    lang = currentEngineLanguage(context),
                ),
            )
        for (id in ids) mgr.updateAppWidget(id, views(context, state, mgr.getAppWidgetOptions(id)))
        val next = state.nextUpdate
        if (next == null || p.clockFrozen) {
            am.cancel(pi)
            am.cancel(backup)
        } else {
            scheduleRefresh(am, next.toEpochMilli(), pi, backup)
        }
    }

    /**
     * Non-waking (RTC): a widget only matters once the screen is on, and the
     * launcher redraws it then. Exact when the rider allows exact alarms, and
     * always a 10-minute window after the change as well ([backup]), instead
     * of Android's default, which can run an hour late. Revoking "Alarms &
     * reminders" removes the exact alarm (and ends the process) without a
     * broadcast; the window survives it, so the widget still moves on. Each
     * redraw sets both again for the next change, so the backup only fires
     * when the exact alarm didn't.
     */
    fun scheduleRefresh(
        am: AlarmManager,
        at: Long,
        pi: PendingIntent,
        backup: PendingIntent,
    ) {
        am.setWindow(AlarmManager.RTC, at, REFRESH_WINDOW_MS, backup)
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()
        try {
            if (exact) am.setExact(AlarmManager.RTC, at, pi) else am.cancel(pi)
        } catch (_: SecurityException) {
            am.cancel(pi)
        }
    }

    private fun refreshIntent(
        context: Context,
        backup: Boolean = false,
    ): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            if (backup) 1 else 0,
            Intent(context, LeaveWidgetProvider::class.java).setAction(LeaveWidgetProvider.ACTION_REFRESH),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    fun views(
        context: Context,
        state: WidgetUiState,
        options: Bundle?,
    ): RemoteViews =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // The small stacks' time fits the widget's own width (portrait), when the launcher says it.
            val width = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)?.takeIf { it > 0 }?.toFloat()
            RemoteViews(
                mapOf(
                    NARROW_SIZE to render(context, state, R.layout.widget_small, boat = false, widthDp = width),
                    SMALL_SIZE to render(context, state, R.layout.widget_small, widthDp = width),
                    mediumMinSize(context.resources.configuration.fontScale) to render(context, state, R.layout.widget_medium),
                ),
            )
        } else {
            // Portrait: the narrowest width and the tallest height the launcher reports.
            val width = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) ?: 0
            val height = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT) ?: 0
            val layout = layoutFor(width.toFloat(), height.toFloat(), context.resources.configuration.fontScale)
            render(
                context,
                state,
                layout,
                boat = layout == R.layout.widget_medium || width >= BOAT_MIN_WIDTH_DP,
                widthDp = width.toFloat().takeIf { it > 0 && layout == R.layout.widget_small },
            )
        }

    fun render(
        context: Context,
        state: WidgetUiState,
        layout: Int,
        boat: Boolean = true,
        widthDp: Float? = null,
    ): RemoteViews =
        RemoteViews(context.packageName, layout).apply {
            val leave = state.leave
            val ferry = state.ferry
            val fontScale = context.resources.configuration.fontScale
            val scale = minOf(fontScale, MAX_TEXT_SCALE)
            // Leave states stack the engine's `Leave 5:00` as `Leave` / `5:00`; others show its headline as one line.
            setText(R.id.widget_lead, leave?.lead)
            setTextViewText(R.id.widget_big, leave?.time ?: state.headline.wordsWhole())
            val big = if (leave != null) fitTime(context, leave.time, TIME_SP * scale, widthDp) else MESSAGE_SP * scale
            setTextViewTextSize(R.id.widget_big, TypedValue.COMPLEX_UNIT_DIP, big)
            // A time never wraps; a sentence such as `No more boats today` may take three lines.
            setInt(R.id.widget_big, "setMaxLines", if (leave != null) 1 else MESSAGE_LINES)
            colourHeadline(context, leave != null)
            setText(R.id.widget_ferry, ferry?.ferry ?: state.detail)
            // At large text sizes the destination (also on the medium widget's route) is dropped before anything clips.
            val dropDestination = fontScale >= DROP_DESTINATION_SCALE && (layout != R.layout.widget_medium || state.toName != null)
            setText(R.id.widget_destination, ferry?.destination?.takeUnless { dropDestination })
            setTextSizes(layout, scale)
            setViewVisibility(R.id.widget_demo, if (state.demo) View.VISIBLE else View.GONE)
            // Large text: the short marker, so it still fits next to `Leave`.
            setTextViewText(
                R.id.widget_demo,
                context.getString(
                    if (fontScale >=
                        DROP_DESTINATION_SCALE
                    ) {
                        R.string.demo_marker_short
                    } else {
                        R.string.demo_marker
                    },
                ),
            )
            setViewVisibility(R.id.widget_boat, if (boat) View.VISIBLE else View.GONE)
            if (layout == R.layout.widget_medium) setRoute(context, state)
            setContentDescription(
                R.id.widget_root,
                listOfNotNull(state.spoken, state.spokenNext, context.getString(R.string.demo_marker).takeIf { state.demo })
                    .joinToString(tr(state.lang, "punct.sentenceJoin")),
            )
            val open = Intent(Intent.ACTION_VIEW, state.deepLink.toUri(), context, MainActivity::class.java)
            setOnClickPendingIntent(
                R.id.widget_root,
                PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT),
            )
        }

    /**
     * The medium layout's right column: FROM/TO in the route style and the
     * engine's next line. Without a [WidgetUiState.fromLabel] (Woodstock, whose
     * route has no captions) the captions go and a small gap separates the names.
     */
    private fun RemoteViews.setRoute(
        context: Context,
        state: WidgetUiState,
    ) {
        val route = state.fromName != null && state.toName != null
        setViewVisibility(R.id.widget_route, if (route) View.VISIBLE else View.GONE)
        val captions = state.fromLabel != null
        setViewVisibility(R.id.widget_from_label, if (captions) View.VISIBLE else View.GONE)
        setViewVisibility(R.id.widget_to_label, if (captions) View.VISIBLE else View.GONE)
        // Set both ways, like the headline colour: a launcher reapplies new views to the ones it shows, so a gap
        // left over from a state without captions (WhenBoat's `Set up your commute`) would push TO down for good.
        val gap = if (captions) 0 else (STOP_GAP_DP * context.resources.displayMetrics.density).toInt()
        setViewPadding(R.id.widget_to_name, 0, gap, 0, 0)
        setTextViewText(R.id.widget_from_label, state.fromLabel.orEmpty())
        setTextViewText(R.id.widget_from_name, state.fromName.orEmpty())
        setTextViewText(R.id.widget_to_name, state.toName.orEmpty())
        setText(R.id.widget_next, state.next)
    }

    /**
     * The leave time (`5:16`) in `widget_num`, every other headline (`No boats
     * today`, `Timetable expired`) in `widget_ink`: in Woodstock yellow means
     * only the time to leave (docs/design/woodstock.md, role table). Both are
     * always set, because a launcher reapplies new views to the ones it already
     * shows, so a colour left out would keep the last one. WhenBoat's num is its
     * ink, so its widget looks the same either way.
     */
    private fun RemoteViews.colourHeadline(
        context: Context,
        leave: Boolean,
    ) {
        val colour = if (leave) R.color.widget_num else R.color.widget_ink
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // Resolved by the launcher, so a colour that follows night mode keeps following it.
            setColorStateList(R.id.widget_big, "setTextColor", colour)
        } else if (context.getColor(R.color.widget_num) != context.getColor(R.color.widget_ink)) {
            // Android 10–11 only take a resolved colour, which would stop following night mode. Only Woodstock needs
            // one, and its widget set is the same in both modes; WhenBoat keeps the layout's ink, which follows it.
            setTextColor(R.id.widget_big, context.getColor(colour))
        }
    }

    /**
     * The leave time's size (dp) in a small widget [widthDp] wide: [sizeDp] when the time
     * fits its line, else the size at which it does. A five-character time (`09:35` on a
     * 24-hour clock, `10:10` on any) is wider than a phone's 2×2 small stack at 52 sp, and
     * its single line lost its end (`09:3`, vi store screenshots). The medium
     * layout, and a widget whose width isn't known, keep [sizeDp].
     */
    internal fun fitTime(
        context: Context,
        time: String,
        sizeDp: Float,
        widthDp: Float?,
    ): Float {
        val room = (widthDp ?: 0f) - 2 * SMALL_SIDE_PADDING_DP - TIME_FIT_SLACK_DP
        if (room <= 0f) return sizeDp
        val paint =
            TextPaint(TextPaint.ANTI_ALIAS_FLAG).apply {
                typeface = Typeface.create(context.resources.getFont(R.font.arimo), TIME_WEIGHT, false)
                letterSpacing = TIME_TRACKING
                fontFeatureSettings = "tnum"
                textSize = sizeDp
            }
        val wide = paint.measureText(time)
        return if (wide <= room) sizeDp else sizeDp * room / wide
    }

    /** The layout's text at [scale] × its design size, fixed (dp) so the launcher doesn't scale it again. */
    private fun RemoteViews.setTextSizes(
        layout: Int,
        scale: Float,
    ) {
        val sizes = if (layout == R.layout.widget_medium) STACK_SP + ROUTE_SP else STACK_SP
        sizes.forEach { (id, sp) -> setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_DIP, sp * scale) }
    }

    private fun RemoteViews.setText(
        id: Int,
        text: String?,
    ) {
        if (text.isNullOrEmpty()) {
            setViewVisibility(id, View.GONE)
        } else {
            setViewVisibility(id, View.VISIBLE)
            setTextViewText(id, text)
        }
    }
}

class LeaveWidgetProvider : AppWidgetProvider() {
    override fun onReceive(
        context: Context,
        intent: Intent,
    ) {
        if (intent.action == ACTION_REFRESH) {
            async(context) { WidgetUpdater.updateAll(context) }
            return
        }
        super.onReceive(context, intent)
    }

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        async(context) { WidgetUpdater.updateAll(context) }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle,
    ) {
        async(context) { WidgetUpdater.updateAll(context) }
    }

    override fun onDisabled(context: Context) {
        async(context) { WidgetUpdater.updateAll(context) } // no widgets left: cancels the refresh alarm
    }

    companion object {
        const val ACTION_REFRESH = "dev.whenboat.app.action.WIDGET_REFRESH"
    }
}
