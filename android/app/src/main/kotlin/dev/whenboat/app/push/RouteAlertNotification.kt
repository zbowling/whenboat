// Shows a route alert as a notification that opens its route, and takes route alerts down again.
// Rules: docs/domain/route-alerts.md.
package dev.whenboat.app.push

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import dev.whenboat.app.MainActivity
import dev.whenboat.app.R
import dev.whenboat.app.locale.currentEngineLanguage
import dev.whenboat.app.reminders.AndroidNotificationGate
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.ui.DeepLink
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.routeAlertTitle

/** Every route alert shares this id; its tag tells them apart. */
private const val ROUTE_ALERT_ID = 0x0A1E

/** Takes down every route alert still showing. */
fun clearRouteAlerts(context: Context) {
    val nm = context.getSystemService(NotificationManager::class.java)
    nm.activeNotifications.filter { it.id == ROUTE_ALERT_ID }.forEach { nm.cancel(it.tag, it.id) }
}

/** Posts [m], replacing an earlier version of the same alert. False when notifications aren't allowed. */
fun postRouteAlert(
    context: Context,
    m: RouteAlertMessage,
    pair: RoutePair,
): Boolean {
    if (!AndroidNotificationGate(context).notificationsAllowed()) return false
    Channels.ensure(context)
    Channels.ensureRouteAlerts(context)
    val open =
        PendingIntent.getActivity(
            context,
            m.tag.hashCode(),
            Intent(Intent.ACTION_VIEW, DeepLink.boardLink(pair.a, pair.b, eitherWay = true).toUri(), context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    val n =
        NotificationCompat
            .Builder(context, if (m.sound) Channels.ROUTE_ALERTS else Channels.ROUTE_ALERTS_QUIET)
            .setSmallIcon(R.drawable.ic_stat_whenboat)
            .setColor(ContextCompat.getColor(context, R.color.notification_accent))
            .setContentTitle(routeAlertTitle(m.source, m.operator, currentEngineLanguage(context)))
            .setContentText(m.header)
            .setStyle(NotificationCompat.BigTextStyle().bigText(m.header))
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setAutoCancel(true)
            .setContentIntent(open)
            .build()
    return try {
        NotificationManagerCompat.from(context).notify(m.tag, ROUTE_ALERT_ID, n)
        true
    } catch (_: SecurityException) {
        // The grant went away between the check and the post.
        false
    }
}
