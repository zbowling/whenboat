// A directions tap on Android (docs/design/directions.md, "Android"): one
// tap, no chooser, nothing stored. Each start is tried in its own `try`,
// catching ActivityNotFoundException, so no <queries> are needed and the
// app never asks what is installed.
package dev.whenboat.app.ui

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build

/**
 * The intents a tap tries, in order: (1) the Google Maps link in an app
 * that isn't a browser (Google Maps, or another app that claims it), with
 * `FLAG_ACTIVITY_REQUIRE_NON_BROWSER` on API 30 and later (on 29 the flag
 * doesn't exist, so this may open a browser directly); (2) the `geo:` pin
 * in whatever maps app the rider has, with the system's own default; (3)
 * the Google Maps link with no flag, so a browser.
 */
fun directionsIntents(
    ui: DirectionsUi,
    sdk: Int = Build.VERSION.SDK_INT,
): List<Intent> {
    val google = Uri.parse(ui.googleMaps)
    val app =
        Intent(Intent.ACTION_VIEW, google).addCategory(Intent.CATEGORY_BROWSABLE).apply {
            if (sdk >= Build.VERSION_CODES.R) addFlags(Intent.FLAG_ACTIVITY_REQUIRE_NON_BROWSER)
        }
    return listOf(app, Intent(Intent.ACTION_VIEW, Uri.parse(ui.geo)), Intent(Intent.ACTION_VIEW, google))
}

/**
 * Starts the first of [intents] something handles, through [start] (which
 * throws ActivityNotFoundException when nothing does); the one started, or
 * null when none was (nothing happens: there is nothing the rider can do).
 */
fun startFirst(
    intents: List<Intent>,
    start: (Intent) -> Unit,
): Intent? =
    intents.firstOrNull { intent ->
        try {
            start(intent)
            true
        } catch (
            @Suppress("SwallowedException") _: ActivityNotFoundException,
        ) {
            // Nothing takes this one: the next in the chain.
            false
        }
    }

/** A directions tap from [context] (the activity; any other context starts a new task). */
fun openDirections(
    context: Context,
    ui: DirectionsUi,
): Intent? {
    val newTask = context !is Activity
    return startFirst(directionsIntents(ui)) { intent ->
        if (newTask) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
    }
}
