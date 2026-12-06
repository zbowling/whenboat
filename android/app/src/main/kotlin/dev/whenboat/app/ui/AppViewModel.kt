package dev.whenboat.app.ui

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import dev.whenboat.app.Profile
import dev.whenboat.app.ProfileKind
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.graph
import dev.whenboat.app.reminders.ReminderState
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.CommuteSettings
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.Override
import dev.whenboat.core.engine.chooseDirection
import dev.whenboat.core.model.TelemetrySource
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.ZoneId

/** Refresh stale data on open when the last sync is older than this. */
private const val STALE_AFTER_HOURS = 6L
private const val MILLIS_PER_SECOND = 1000L

@OptIn(ExperimentalCoroutinesApi::class)
class AppViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val g = app.graph
    val profile: StateFlow<Profile> = g.profile
    val nav = Navigator()

    val settings: StateFlow<AppSettings> =
        profile.flatMapLatest { it.settings.data }.stateIn(viewModelScope, SharingStarted.Eagerly, AppSettings())
    val reminders: StateFlow<ReminderState> =
        profile.flatMapLatest { it.reminderStore.state }.stateIn(viewModelScope, SharingStarted.Eagerly, ReminderState())
    val snapshot: StateFlow<TimetableSnapshot> =
        profile.flatMapLatest { it.timetable.snapshot }.stateIn(viewModelScope, SharingStarted.Eagerly, g.current.timetable.snapshot.value)

    private val browse = MutableStateFlow<BrowseRoute?>(null)

    /** Bumped only at the instant the visible text can change: no per-second ticking. */
    private val tick = MutableStateFlow(0L)
    private val syncState = MutableStateFlow(false)
    val syncing: StateFlow<Boolean> = syncState
    val editing = MutableStateFlow<CommuteSettings?>(null)
    val editor = SettingsEditor(g, profile, viewModelScope) { browse.value = null }
    val sheets =
        ReminderSheetController(g, profile, settings, reminders, viewModelScope) { from, to ->
            recordRoute(from, to, TelemetrySource.Reminder)
        }

    val main: StateFlow<MainUiState?> =
        combine(
            combine(profile, snapshot, settings) { p, snap, s -> Triple(p, snap, s) },
            reminders,
            browse,
            tick,
        ) { (p, snap, s), r, b, _ ->
            mainUiState(UiInputs(snap, s, r.reminders, p.now(), ZoneId.systemDefault().id, g.clockFormat(s), r.notices), b)
        }.stateIn(viewModelScope, SharingStarted.Eagerly, null)

    init {
        // One wake-up per text change, never a ticking loop.
        viewModelScope.launch {
            main.filterNotNull().map { it.nextChange }.distinctUntilChanged().collectLatest { next ->
                val p = profile.value
                if (next != null && !p.clockFrozen) {
                    delay(Duration.between(p.now(), next).toMillis().coerceAtLeast(1))
                    tick.value++
                }
            }
        }
        // Anonymous route counts (live data only, setting on, once per pair per day).
        viewModelScope.launch {
            main
                .filterNotNull()
                .map { m -> m.route?.let { Triple(it.from.id, it.to.id, it.source) } }
                .distinctUntilChanged()
                .collectLatest { r -> if (r != null) recordRoute(r.first, r.second, r.third) }
        }
    }

    private suspend fun recordRoute(
        from: String,
        to: String,
        source: TelemetrySource,
    ) {
        val p = profile.value
        val snap = snapshot.value
        if (p.kind == ProfileKind.Live && snap.hasData) g.telemetry.record(snap.region, from, to, source, snap.today(p.now()))
    }

    /** While the app is visible: refresh stale data, then poll realtime at the manifest's pace. */
    suspend fun whileVisible() {
        val p = profile.value
        tick.value++
        if (p.kind == ProfileKind.Live && isStale(p.timetable.snapshot.value, p)) syncNow()
        var seconds = p.timetable.realtimePollSeconds()
        while (seconds != null) {
            if (p.timetable.refreshRealtime()) g.afterDataChange(p)
            delay(seconds * MILLIS_PER_SECOND)
            seconds = p.timetable.realtimePollSeconds()
        }
    }

    private fun isStale(
        snap: TimetableSnapshot,
        p: Profile,
    ): Boolean {
        val last = snap.lastSyncAt ?: return true
        return !snap.hasData || Duration.between(last, p.now()) > Duration.ofHours(STALE_AFTER_HOURS)
    }

    fun syncNow() {
        if (syncState.value) return
        viewModelScope.launch {
            syncState.value = true
            try {
                val p = profile.value
                if (p.kind == ProfileKind.Live) g.liveSync() else g.afterDataChange(p)
            } finally {
                syncState.value = false
            }
        }
    }

    fun openTimetable() {
        val m = main.value?.route ?: return
        nav.push(Screen.Timetable(m.from.id, m.to.id, null))
    }

    fun openEditor(id: String?) {
        val snap = snapshot.value
        editing.value = settings.value.commutes.firstOrNull { it.id == id } ?: run {
            val home = snap.terminal("alameda-seaplane") ?: snap.terminals.firstOrNull()
            CommuteSettings(
                id = "c" + System.currentTimeMillis().toString(Character.MAX_RADIX),
                name = "",
                region = snap.region,
                operatorId =
                    snap.manifest
                        ?.operators
                        ?.firstOrNull()
                        ?.id,
                home = home?.id.orEmpty(),
                work = home?.destinations?.firstOrNull().orEmpty(),
            )
        }
        nav.push(Screen.EditCommute(id))
    }

    /** With a commute: a manual flip until the next window end. Browsing: swap the pair. */
    fun flipDirection() {
        val route = main.value?.route ?: return
        val choice = route.choice
        val commute = route.commute
        if (browse.value != null || choice == null || commute == null) {
            setBrowse(BrowseRoute(route.to.id, route.from.id))
            return
        }
        val now = profile.value.now()
        editor.update { s ->
            if (choice.overridden) {
                s.copy(overrides = s.overrides - commute.id)
            } else {
                val flipped = if (choice.direction == Direction.Morning) Direction.Evening else Direction.Morning
                s.copy(overrides = s.overrides + (commute.id to Override(flipped, now.toEpochMilli())))
            }
        }
    }

    /** Viewing another pair never touches armed reminders. */
    fun setBrowse(route: BrowseRoute?) {
        browse.value = route
        if (route != null && settings.value.commutes.isEmpty()) {
            editor.update { it.copy(browse = it.browse.copy(from = route.from, to = route.to)) }
        }
    }

    fun handleLink(uri: Uri) {
        when (val link = DeepLink.parse(uri)) {
            is DeepLink.Board -> {
                nav.reset()
                setBrowse(if (isAutomaticCommuteRoute(link)) null else BrowseRoute(link.from, link.to))
            }

            is DeepLink.Sailing -> {
                openSailing(link.id)
            }

            null -> {
                Unit
            }
        }
    }

    /** A widget link to the default commute's current direction shows the normal commute view. */
    private fun isAutomaticCommuteRoute(link: DeepLink.Board): Boolean {
        val s = settings.value
        val commute = s.defaultCommute?.takeIf { it.id == link.commute } ?: return false
        val choice = chooseDirection(commute.toCommute(snapshot.value.timeZone), profile.value.now(), s.overrides[commute.id])
        return choice.from == link.from && choice.to == link.to
    }

    /** Opens the full timetable on the sailing's date with its reminder sheet. */
    fun openSailing(sailingId: String) {
        val parts = DeepLink.sailingParts(sailingId) ?: return
        nav.reset(Screen.Timetable(parts.from, parts.to, parts.date))
        sheets.open(parts.from, parts.to, parts.date, sailingId)
    }
}
