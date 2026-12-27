package dev.whenboat.app.ui

import android.util.Log
import dev.whenboat.app.Profile
import dev.whenboat.app.data.ADVISORY_POLL
import dev.whenboat.app.data.AdvisoryState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.io.IOException

/**
 * The advisory banner for the screens (docs/domain/advisories.md): the current
 * profile's cached list and dismissals, the ✕, and the fetch while a view is
 * visible. The banner never touches the answer or a reminder; the boats the
 * same list marks do (docs/domain/suspensions.md).
 */
@OptIn(ExperimentalCoroutinesApi::class)
class AdvisoryController(
    private val profile: StateFlow<Profile>,
    stateScope: CoroutineScope,
    /** Where a dismissal is written (a full disk is logged there, never a crash). */
    private val scope: CoroutineScope,
    /** Runs when the boats the operator's alerts call suspended changed (docs/domain/suspensions.md). */
    private val onSuspensions: suspend (Profile) -> Unit = {},
) {
    val state: StateFlow<AdvisoryState> =
        profile.flatMapLatest { it.advisories.state }.stateIn(stateScope, SharingStarted.Eagerly, AdvisoryState())

    fun dismiss(key: String) {
        scope.launch { profile.value.advisories.dismiss(key) }
    }

    /**
     * Fetches the list now, however recent the last try: a tapped route alert
     * is about a notice the cached list may not have yet.
     */
    fun fetchNow() {
        scope.launch { fetch(profile.value, force = true) }
    }

    /**
     * While a view is visible: when it becomes visible if the last try was at
     * least 60 s ago, then every 5 minutes. Cancel to stop. (The background
     * refresh fetches the list too, for the boats it marks.)
     */
    suspend fun pollWhileVisible(p: Profile) {
        var force = false
        while (true) {
            fetch(p, force)
            force = true
            delay(ADVISORY_POLL.toMillis())
        }
    }

    private suspend fun fetch(
        p: Profile,
        force: Boolean,
    ) {
        try {
            val before = p.advisories.current().suspensions()
            // The widget and the tile show the marked boats too.
            if (p.advisories.refresh(force) && p.advisories.current().suspensions() != before) onSuspensions(p)
        } catch (e: IOException) {
            // A full disk: the banner keeps the list it had.
            Log.w("WhenBoat", "advisories not saved", e)
        }
    }
}
