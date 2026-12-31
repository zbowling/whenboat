// Quick Settings tile (docs/design/surfaces.md, "Android extras"): label
// `Leave 5:00`, subtitle `5:20 ferry`, the mark as its icon and no app name.
// It is the widget's glance text, computed from local data each time the
// panel opens (and on any store change while it listens), so it never counts
// down and never polls. Active (accent) only while a leave alert is set for
// that sailing. A tap opens the reminder sheet for that sailing over the main
// screen.
package dev.whenboat.app.tile

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import androidx.core.net.toUri
import dev.whenboat.app.MainActivity
import dev.whenboat.app.R
import dev.whenboat.app.graph
import dev.whenboat.app.locale.AppLocales
import dev.whenboat.app.locale.currentEngineLanguage
import dev.whenboat.app.reminders.AndroidNotificationGate
import dev.whenboat.app.ui.ChromeWords
import dev.whenboat.app.ui.TileUiState
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.tileUiState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.time.ZoneId

class LeaveTileService : TileService() {
    // Below Android 13, the rider's language pick (locale/AppLanguage.kt) as it is when the service starts. The tile's
    // words come from the application's resources, which follow a later pick too.
    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(AppLocales.wrap(newBase))
    }

    private var scope: CoroutineScope? = null
    private var shown: TileUiState? = null

    override fun onStartListening() {
        super.onStartListening()
        val s = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
        scope?.cancel()
        scope = s
        s.launch {
            // While listening, follow the stores: setting or removing an alert from the
            // sheet this tile opened shows up at once. No timer: the panel reopening
            // recomputes, so `Leave 5:00` is never stale.
            states().flowOn(Dispatchers.Default).collect { state ->
                shown = state
                render(state)
            }
        }
    }

    override fun onStopListening() {
        scope?.cancel()
        scope = null
        super.onStopListening()
    }

    override fun onClick() {
        super.onClick()
        val id = shown?.sailingId
        val intent =
            if (id != null) {
                Intent(Intent.ACTION_VIEW, "whenboat://remind?sailing=${Uri.encode(id)}".toUri(), this, MainActivity::class.java)
            } else {
                Intent(this, MainActivity::class.java)
            }.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (isLocked) unlockAndRun { open(intent) } else open(intent)
    }

    private fun open(intent: Intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startActivityAndCollapse(
                PendingIntent.getActivity(
                    this,
                    0,
                    intent,
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
                ),
            )
        } else {
            // Android 10-13 only: the PendingIntent overload arrived in 14, where this one throws.
            @Suppress("DEPRECATION")
            @SuppressLint("StartActivityAndCollapseDeprecated")
            startActivityAndCollapse(intent)
        }
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    private fun states(): Flow<TileUiState> {
        val g = graph
        return flow {
            // A cold process may still be installing the bundled timetable; don't flash "No timetable yet".
            withTimeoutOrNull(PREPARE_TIMEOUT_MS) { g.preparing.first { !it } }
            emitAll(
                g.profile.flatMapLatest { p ->
                    // The same plan as the app's, with the boarding-line windows for the engine's note.
                    val driver = g.loadDriverDefaults(p)
                    p.trips.load()
                    combine(
                        p.timetable.snapshot,
                        p.settingsData,
                        p.reminderStore.state,
                        p.trips.decision,
                        p.trips.tooFarFlag,
                    ) { snapshot, s, r, _, _ ->
                        val gate = AndroidNotificationGate(this@LeaveTileService)
                        tileUiState(
                            UiInputs(
                                snapshot.marked(p.advisories.current()),
                                s,
                                r.armed,
                                p.now(),
                                ZoneId.systemDefault().id,
                                g.clockFormat(s),
                                silencedSounds = gate.silencedSounds(),
                                backgroundRestricted = gate.backgroundRestricted(),
                                driver = driver,
                                trips = g.tripsInputs(p, s),
                                words = ChromeWords.from(applicationContext.resources),
                                lang = currentEngineLanguage(this@LeaveTileService),
                            ),
                        )
                    }
                },
            )
        }
    }

    private fun render(st: TileUiState) {
        val tile = qsTile ?: return
        tile.icon = Icon.createWithResource(this, R.drawable.ic_stat_whenboat)
        tile.label = st.label
        // Synthetic data is always marked (debug demo only), first so a narrow tile can't cut it off.
        tile.subtitle =
            listOfNotNull(applicationContext.getString(R.string.demo_marker_short).takeIf { st.demo }, st.subtitle).joinToString(" · ")
        tile.state = if (st.armed) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        tile.contentDescription = st.description
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            tile.stateDescription = st.stateDescription
        }
        tile.updateTile()
    }

    private companion object {
        const val PREPARE_TIMEOUT_MS = 2_000L
    }
}
