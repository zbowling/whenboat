package dev.whenboat.app.sharing

import android.content.Context

/** The Horizon OS build has none of Google's libraries, so it has no crash reports. Rules: docs/flows/sharing.md. */
@Suppress("UnusedParameter") // The phones' Firebase needs the context.
fun crashService(context: Context): CrashService = NoCrashService
