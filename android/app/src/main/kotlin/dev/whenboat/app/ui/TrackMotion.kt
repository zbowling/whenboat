// The platform's motion signals for the answer panel's track (motion
// spec §7): Remove animations (animator duration scale 0) and Battery Saver,
// both watched while the screen shows, and what the activity passes down.
// Rules: docs/design/motion-accessibility.md.
package dev.whenboat.app.ui

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.database.ContentObserver
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.Stable
import androidx.compose.runtime.State
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import dev.whenboat.app.ui.theme.animationsDisabled
import java.time.Instant

/**
 * What the activity lets the track's foot do (spec §7, §8). The foot itself
 * adds the rest: its lifecycle is resumed, it is on screen, the answer is
 * still current, and motion isn't removed.
 */
@Stable
class TrackMotion(
    /** Wave motion is on, no sheet or dialog covers the main screen, and Battery Saver is off. */
    val ambient: Boolean,
    /** The clock provider: the ambient runs only while the shown answer is still valid at its `now`. */
    val now: () -> Instant,
    /**
     * False until this activity has shown a track that counts down; the first
     * one draws the wave on and fades the boats in where they are (a cold
     * launch, or the first data after `Getting the timetable…`). A foot at
     * rest doesn't spend it. Null: never (tests, previews).
     */
    val entered: MutableState<Boolean>? = null,
    /**
     * A tap on a boat or the buoy asks for the splash (spec §17.1). What may
     * sound is the player's decision (`SplashPlayer`: the sound setting, the
     * ringer, once a second); nothing by default (tests, previews).
     */
    val splash: () -> Unit = {},
) {
    companion object {
        /** No ambient and no entrance: the still foot (screenshot tests freeze the ambient at phase 0). */
        val Still = TrackMotion(ambient = false, now = { Instant.EPOCH })
    }
}

/**
 * Remove animations (Settings → Accessibility, or the developer animator
 * scale at 0), watched while composed: motion then switches immediately and
 * the track stays still.
 */
@Composable
fun rememberAnimationsDisabled(): State<Boolean> {
    val context = LocalContext.current
    val state = remember(context) { mutableStateOf(animationsDisabled(context)) }
    DisposableEffect(context) {
        val observer =
            object : ContentObserver(Handler(Looper.getMainLooper())) {
                override fun onChange(selfChange: Boolean) {
                    state.value = animationsDisabled(context)
                }
            }
        val uri = Settings.Global.getUriFor(Settings.Global.ANIMATOR_DURATION_SCALE)
        context.contentResolver.registerContentObserver(uri, false, observer)
        state.value = animationsDisabled(context)
        onDispose { context.contentResolver.unregisterContentObserver(observer) }
    }
    return state
}

/** Battery Saver (`PowerManager.isPowerSaveMode`), watched with ACTION_POWER_SAVE_MODE_CHANGED while composed. */
@Composable
fun rememberPowerSaveMode(): State<Boolean> {
    val context = LocalContext.current
    val power = remember(context) { context.getSystemService(PowerManager::class.java) }
    val state = remember(context) { mutableStateOf(power?.isPowerSaveMode == true) }
    DisposableEffect(context) {
        val receiver =
            object : BroadcastReceiver() {
                override fun onReceive(
                    c: Context,
                    intent: Intent,
                ) {
                    state.value = power?.isPowerSaveMode == true
                }
            }
        // A system broadcast: delivered to a receiver that isn't exported.
        ContextCompat.registerReceiver(
            context,
            receiver,
            IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED),
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
        state.value = power?.isPowerSaveMode == true
        onDispose { context.unregisterReceiver(receiver) }
    }
    return state
}
