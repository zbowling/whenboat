// Native home-screen widget (RemoteViews), small and medium. It shows the
// absolute leave-by time ("Leave 5:00"), never a countdown, and redraws once
// at the next instant its text can change, using a non-waking alarm. No polling.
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
    private const val SMALL_MIN_HEIGHT_DP = 40f
    private const val MEDIUM_MIN_HEIGHT_DP = 100f
    private val SMALL_SIZE = SizeF(SMALL_MIN_WIDTH_DP, SMALL_MIN_HEIGHT_DP)
    private val MEDIUM_SIZE = SizeF(MEDIUM_MIN_WIDTH_DP.toFloat(), MEDIUM_MIN_HEIGHT_DP)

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
    ): RemoteViews {
        val small = render(context, state, R.layout.widget_small)
        val medium = render(context, state, R.layout.widget_medium)
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            RemoteViews(mapOf(SMALL_SIZE to small, MEDIUM_SIZE to medium))
        } else {
            val width = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) ?: 0
            if (width >= MEDIUM_MIN_WIDTH_DP) medium else small
        }
    }

    fun render(
        context: Context,
        state: WidgetUiState,
        layout: Int,
    ): RemoteViews =
        RemoteViews(context.packageName, layout).apply {
            // The 2×1 layout shows only leave-by, the ferry and the demo marker.
            val compact = layout == R.layout.widget_small
            setTextViewText(R.id.widget_headline, state.headline)
            setText(R.id.widget_detail, state.detail)
            setText(R.id.widget_caption, state.caption.takeUnless { compact })
            setText(R.id.widget_next, state.next.takeUnless { compact })
            setViewVisibility(R.id.widget_demo, if (state.demo) View.VISIBLE else View.GONE)
            setContentDescription(R.id.widget_root, listOfNotNull(state.headline, state.detail, state.next).joinToString(". "))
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
