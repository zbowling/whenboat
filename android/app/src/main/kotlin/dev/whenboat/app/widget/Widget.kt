// Native home-screen widget (RemoteViews), small and medium, in the calm v3
// style (docs/design/surfaces.md): one sky panel, `Leave` / `5:00` /
// `5:20 ferry` / `to Alameda Seaplane`, the wave along the bottom with the boat
// (hidden below 120 dp of width). It shows the absolute leave-by time, never a
// countdown, and redraws once at the next instant its text can change, using a
// non-waking alarm. No polling.
package dev.whenboat.app.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import androidx.core.net.toUri
import dev.whenboat.app.MainActivity
import dev.whenboat.app.R
import dev.whenboat.app.graph
import dev.whenboat.app.reminders.async
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WidgetUiState
import dev.whenboat.app.ui.widgetUiState
import java.time.ZoneId

object WidgetUpdater {
    private const val MEDIUM_MIN_WIDTH_DP = 250
    private const val SMALL_MIN_WIDTH_DP = 110f
    private const val SMALL_MIN_HEIGHT_DP = 110f

    /** Below this width the boat is dropped and only the wave remains (tokens.md). */
    private const val BOAT_MIN_WIDTH_DP = 120

    /** The headline size when the answer isn't a leave-by time (`No more boats today`). */
    private const val MESSAGE_SP = 24f
    private const val TIME_SP = 52f
    private const val MESSAGE_LINES = 3
    private val NARROW_SIZE = SizeF(SMALL_MIN_WIDTH_DP, SMALL_MIN_HEIGHT_DP)
    private val SMALL_SIZE = SizeF(BOAT_MIN_WIDTH_DP.toFloat(), SMALL_MIN_HEIGHT_DP)
    private val MEDIUM_SIZE = SizeF(MEDIUM_MIN_WIDTH_DP.toFloat(), SMALL_MIN_HEIGHT_DP)

    suspend fun updateAll(context: Context) {
        val mgr = AppWidgetManager.getInstance(context) ?: return
        val ids = mgr.getAppWidgetIds(ComponentName(context, LeaveWidgetProvider::class.java))
        val pi = refreshIntent(context)
        val am = context.getSystemService(AlarmManager::class.java)
        if (ids.isEmpty()) {
            am.cancel(pi)
            return
        }
        val g = context.graph
        val p = g.current
        val s = p.settings.current()
        val state =
            widgetUiState(UiInputs(p.timetable.snapshot.value, s, emptyList(), p.now(), ZoneId.systemDefault().id, g.clockFormat(s)))
        for (id in ids) mgr.updateAppWidget(id, views(context, state, mgr.getAppWidgetOptions(id)))
        val next = state.nextUpdate
        if (next == null || p.clockFrozen) am.cancel(pi) else am.set(AlarmManager.RTC, next.toEpochMilli(), pi)
    }

    private fun refreshIntent(context: Context): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            0,
            Intent(context, LeaveWidgetProvider::class.java).setAction(LeaveWidgetProvider.ACTION_REFRESH),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    fun views(
        context: Context,
        state: WidgetUiState,
        options: Bundle?,
    ): RemoteViews =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            RemoteViews(
                mapOf(
                    NARROW_SIZE to render(context, state, R.layout.widget_small, boat = false),
                    SMALL_SIZE to render(context, state, R.layout.widget_small),
                    MEDIUM_SIZE to render(context, state, R.layout.widget_medium),
                ),
            )
        } else {
            val width = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) ?: 0
            if (width >= MEDIUM_MIN_WIDTH_DP) {
                render(context, state, R.layout.widget_medium)
            } else {
                render(context, state, R.layout.widget_small, boat = width >= BOAT_MIN_WIDTH_DP)
            }
        }

    fun render(
        context: Context,
        state: WidgetUiState,
        layout: Int,
        boat: Boolean = true,
    ): RemoteViews =
        RemoteViews(context.packageName, layout).apply {
            val leave = state.leave
            val ferry = state.ferry
            // Leave states stack the engine's `Leave 5:00` as `Leave` / `5:00`; others show its headline as one line.
            setText(R.id.widget_lead, leave?.lead)
            setTextViewText(R.id.widget_big, leave?.time ?: state.headline)
            setTextViewTextSize(R.id.widget_big, TypedValue.COMPLEX_UNIT_SP, if (leave != null) TIME_SP else MESSAGE_SP)
            // A time never wraps; a sentence such as `No more boats today` may take three lines.
            setInt(R.id.widget_big, "setMaxLines", if (leave != null) 1 else MESSAGE_LINES)
            setText(R.id.widget_ferry, ferry?.ferry ?: state.detail)
            setText(R.id.widget_destination, ferry?.destination)
            setViewVisibility(R.id.widget_demo, if (state.demo) View.VISIBLE else View.GONE)
            setViewVisibility(R.id.widget_boat, if (boat) View.VISIBLE else View.GONE)
            if (layout == R.layout.widget_medium) {
                val route = state.fromName != null && state.toName != null
                setViewVisibility(R.id.widget_route, if (route) View.VISIBLE else View.GONE)
                setTextViewText(R.id.widget_from_label, state.fromLabel.orEmpty())
                setTextViewText(R.id.widget_from_name, state.fromName.orEmpty())
                setTextViewText(R.id.widget_to_name, state.toName.orEmpty())
                setText(R.id.widget_next, state.next)
            }
            setContentDescription(
                R.id.widget_root,
                listOfNotNull(state.headline, state.detail, state.next, context.getString(R.string.demo_marker).takeIf { state.demo })
                    .joinToString(". "),
            )
            val open = Intent(Intent.ACTION_VIEW, state.deepLink.toUri(), context, MainActivity::class.java)
            setOnClickPendingIntent(
                R.id.widget_root,
                PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT),
            )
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
            async { WidgetUpdater.updateAll(context) }
            return
        }
        super.onReceive(context, intent)
    }

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        async { WidgetUpdater.updateAll(context) }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle,
    ) {
        async { WidgetUpdater.updateAll(context) }
    }

    override fun onDisabled(context: Context) {
        async { WidgetUpdater.updateAll(context) } // no widgets left: cancels the refresh alarm
    }

    companion object {
        const val ACTION_REFRESH = "dev.whenboat.app.action.WIDGET_REFRESH"
    }
}
