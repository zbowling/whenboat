// The splash a tapped boat or buoy makes (motion spec §17.1): very
// quiet, very short, at most once a second, and silent whenever the phone or
// the rider asked for quiet. The sound is web/brand/splash (original,
// synthesized; `make assets` copies it to res/raw/whenboat_splash.wav).
// Rules: docs/design/motion-accessibility.md.
package dev.whenboat.app.ui

import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import dev.whenboat.app.R
import dev.whenboat.core.engine.ReminderSound

/**
 * When the splash last played and when a leave alert last sounded, on the
 * monotonic clock ([elapsedMillis], `AppGraph.elapsedMillis`). One per
 * process, so the alert a receiver posts quiets a tap on the screen.
 */
class SplashGate(
    private val elapsedMillis: () -> Long,
) {
    private var splashAt: Long? = null

    @Volatile private var alertAt: Long? = null

    /** A leave alert was posted just now: no splash for the next 3 s. */
    fun alertSounded() {
        alertAt = elapsedMillis()
    }

    /**
     * Whether a tap now may splash ([splashAllowed]); if so, it counts as
     * played. Main thread only.
     */
    fun take(
        sound: ReminderSound,
        ringerNormal: Boolean,
        doNotDisturb: Boolean,
    ): Boolean {
        val now = elapsedMillis()
        val ok = splashAllowed(sound, ringerNormal, doNotDisturb, splashAt?.let { now - it }, alertAt?.let { now - it })
        if (ok) splashAt = now
        return ok
    }
}

/**
 * Plays the splash through a SoundPool as `USAGE_ASSISTANCE_SONIFICATION`
 * (a touch sound: it mixes under the rider's music and never takes audio
 * focus), at [SPLASH_GAIN], and only when [gate] lets it: `Default sound`
 * isn't `Quiet`, the ringer mode is normal (never on vibrate or silent),
 * Do Not Disturb is off, a second since the last one, 3 s since a leave alert.
 * [prepare] loads the sound (call it off the main thread); a tap before it has
 * loaded is silent. [release] when the screen goes.
 */
class SplashPlayer(
    private val context: Context,
    private val gate: SplashGate,
) {
    /** Null until [prepare] and after [release]. Visible for tests. */
    @Volatile
    internal var pool: SoundPool? = null
        private set

    @Volatile private var loaded: Int? = null

    fun prepare() {
        if (pool != null) return
        val attributes =
            AudioAttributes
                .Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
        val p =
            SoundPool
                .Builder()
                .setMaxStreams(1)
                .setAudioAttributes(attributes)
                .build()
        p.setOnLoadCompleteListener { _, id, status -> if (status == 0) loaded = id }
        p.load(context, R.raw.whenboat_splash, 1)
        pool = p
    }

    /** A tap asked for the splash; [sound] is the rider's `Default sound`. True when it played. */
    fun play(sound: ReminderSound): Boolean {
        val id = loaded
        val ringer = context.getSystemService(AudioManager::class.java)?.ringerMode == AudioManager.RINGER_MODE_NORMAL
        val filter = context.getSystemService(NotificationManager::class.java)?.currentInterruptionFilter
        val doNotDisturb = filter != null && filter != NotificationManager.INTERRUPTION_FILTER_ALL
        val plays = id != null && gate.take(sound, ringer, doNotDisturb)
        if (plays) pool?.play(id, SPLASH_GAIN, SPLASH_GAIN, 1, 0, 1f)
        return plays
    }

    fun release() {
        pool?.release()
        pool = null
        loaded = null
    }
}
