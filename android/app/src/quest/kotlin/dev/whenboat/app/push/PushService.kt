package dev.whenboat.app.push

import android.content.Context

/** Horizon OS has no Google Play services, so this build has no route alerts. Rules: docs/domain/route-alerts.md. */
@Suppress("UnusedParameter") // The phones' Firebase needs the context.
fun pushTopics(context: Context): PushTopics = NoPushTopics
