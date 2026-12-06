// Hand-wired dependencies. One graph per process; Activities, receivers,
// workers and the widget all read the same local snapshot through it.
package dev.whenboat.app

import android.app.Application
import android.content.Context
import android.text.format.DateFormat
import androidx.core.content.edit
import dev.whenboat.app.data.BundledTimetable
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.data.DemoSupport
import dev.whenboat.app.data.HttpWhenBoatApi
import dev.whenboat.app.data.SyncOutcome
import dev.whenboat.app.data.SyncWorker
import dev.whenboat.app.data.TimetableCache
import dev.whenboat.app.data.TimetableRepository
import dev.whenboat.app.data.TimetableSource
import dev.whenboat.app.reminders.AndroidAlarmScheduler
import dev.whenboat.app.reminders.AndroidNotificationGate
import dev.whenboat.app.reminders.AndroidReminderPoster
import dev.whenboat.app.reminders.BoardLookup
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.reminders.DataStoreReminderStore
import dev.whenboat.app.reminders.HeadsUp
import dev.whenboat.app.reminders.LiveUpdate
import dev.whenboat.app.reminders.ReminderManager
import dev.whenboat.app.reminders.ReminderStore
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.ClockPreference
import dev.whenboat.app.settings.SettingsStore
import dev.whenboat.app.telemetry.TelemetryReporter
import dev.whenboat.app.widget.WidgetUpdater
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.DateWindow
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.io.File
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

enum class ProfileKind(
    val key: String,
) {
    Live("live"),
    Demo("demo"),
}

/** A coherent set of stores + timetable + clock. Demo data never touches the live stores. */
class Profile(
    val kind: ProfileKind,
    val timetable: TimetableSource,
    val settings: SettingsStore,
    val reminderStore: ReminderStore,
    val reminders: ReminderManager,
    val clock: Clock,
) {
    /** True for the demo's pinned clock: nothing should wait for time to pass. */
    val clockFrozen: Boolean get() = kind == ProfileKind.Demo

    fun now(): Instant = clock.instant()
}

// The composition root: one entry point per app-wide event (data change, alert
// set, reset, demo switch), so it outgrows detekt's per-class function count.
@Suppress("TooManyFunctions")
class AppGraph(
    private val app: Context,
) {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    val api = HttpWhenBoatApi(BuildConfig.API_BASE, "WhenBoat-Android/${BuildConfig.VERSION_NAME}")
    private val systemClock: Clock = Clock.systemUTC()
    private val storeDir = File(app.filesDir, "datastore")

    private val liveSettings by lazy { SettingsStore.create(File(storeDir, "settings.json"), scope) }
    private val liveReminderStore by lazy { DataStoreReminderStore.create(File(storeDir, "reminders.json"), scope) }
    private val demoSettings by lazy { SettingsStore.create(File(storeDir, "demo-settings.json"), scope) }
    private val demoReminderStore by lazy { DataStoreReminderStore.create(File(storeDir, "demo-reminders.json"), scope) }

    val liveTimetable by lazy {
        TimetableRepository(
            TimetableCache(File(app.filesDir, "timetable")),
            api,
            systemClock,
            BuildConfig.REGION,
            BundledTimetable.fromAssets(app, BuildConfig.REGION),
        )
    }

    val telemetry by lazy {
        TelemetryReporter(
            store = TelemetryReporter.store(File(storeDir, "telemetry.json"), scope),
            sender = { api.postTelemetry(it) },
            appVersion = BuildConfig.VERSION_NAME,
            enabled = { liveSettings.current().telemetryEnabled },
        )
    }

    val live: Profile by lazy { profile(ProfileKind.Live, liveTimetable, liveSettings, liveReminderStore, systemClock) }

    private val demoPrefs = app.getSharedPreferences("demo-mode", Context.MODE_PRIVATE)
    private val state = MutableStateFlow(demoConfig()?.let(::demoProfile) ?: live)
    val profile: StateFlow<Profile> = state.asStateFlow()
    val current: Profile get() = state.value

    private fun profile(
        kind: ProfileKind,
        t: TimetableSource,
        s: SettingsStore,
        r: ReminderStore,
        clock: Clock,
    ) = Profile(
        kind = kind,
        timetable = t,
        settings = s,
        reminderStore = r,
        reminders =
            ReminderManager(
                r,
                AndroidAlarmScheduler(app, kind.key),
                AndroidNotificationGate(app),
                AndroidReminderPoster(app),
                clock,
            ),
        clock = clock,
    )

    fun demoConfig(): DemoConfig? {
        if (!BuildConfig.DEMO_ALLOWED || !demoPrefs.getBoolean("enabled", false)) return null
        return DemoConfig(
            fixedNow = Instant.ofEpochMilli(demoPrefs.getLong("fixedNow", DemoConfig.DEFAULT_FIXED_NOW.toEpochMilli())),
            cancelledTrips = demoPrefs.getStringSet("cancel", emptySet()).orEmpty(),
        )
    }

    private fun demoProfile(config: DemoConfig): Profile? {
        val factory = DemoSupport.factory ?: return null
        return profile(
            ProfileKind.Demo,
            factory.create(app, config),
            demoSettings,
            demoReminderStore,
            Clock.fixed(config.fixedNow, ZoneOffset.UTC),
        )
    }

    /** Turns the debug demo on (with a config) or off (null). Live data is untouched. */
    suspend fun setDemo(config: DemoConfig?) {
        val unchanged = demoConfig() == config && (config == null) == (current.kind == ProfileKind.Live)
        if (!BuildConfig.DEMO_ALLOWED || unchanged) return
        demoPrefs.edit {
            putBoolean("enabled", config != null)
            putLong("fixedNow", (config ?: DemoConfig()).fixedNow.toEpochMilli())
            putStringSet("cancel", config?.cancelledTrips.orEmpty())
        }
        if (config == null && current.kind == ProfileKind.Demo) current.reminders.clearAll()
        val next = config?.let(::demoProfile) ?: live
        DemoSupport.factory?.takeIf { next.kind == ProfileKind.Demo }?.let { factory ->
            next.settings.update { s -> if (s.commutes.isEmpty()) factory.seedSettings(s) else s }
        }
        state.value = next
        afterDataChange(next)
    }

    /** Profile for an alarm or receiver that names one. */
    fun profileFor(key: String?): Profile? =
        when (key) {
            ProfileKind.Demo.key -> if (current.kind == ProfileKind.Demo) current else demoConfig()?.let(::demoProfile)
            else -> live
        }

    fun clockFormat(s: AppSettings): ClockFormat =
        when (s.clock) {
            ClockPreference.H12 -> ClockFormat.H12
            ClockPreference.H24 -> ClockFormat.H24
            ClockPreference.System -> if (DateFormat.is24HourFormat(app)) ClockFormat.H24 else ClockFormat.H12
        }

    fun boardLookup(p: Profile): BoardLookup =
        { r ->
            p.timetable.snapshot.value
                .board(r.fromId, r.toId, DateWindow(r.serviceDate, 2), p.now())
        }

    private val installing = MutableStateFlow(true)

    /** True until the bundled snapshot has been checked at startup; the UI says "Getting the timetable…" meanwhile. */
    val preparing: StateFlow<Boolean> = installing.asStateFlow()

    /** First launch, or an app update that ships a newer timetable: install the bundled snapshot. */
    suspend fun installBundledTimetable() {
        try {
            if (liveTimetable.installBundled()) afterDataChange(live)
        } finally {
            installing.value = false
        }
    }

    suspend fun liveSync(): SyncOutcome {
        val outcome = liveTimetable.sync()
        if (outcome !is SyncOutcome.Failed) afterDataChange(live)
        return outcome
    }

    /** Every data or settings change funnels here: reminders, widget, heads-up, countdown. */
    suspend fun afterDataChange(p: Profile = current) {
        val s = p.settings.current()
        p.reminders.reconcile(boardLookup(p), clockFormat(s))
        if (p === current) {
            WidgetUpdater.updateAll(app)
            HeadsUp.reschedule(app, p, s)
            refreshLiveUpdate(p)
        }
    }

    /**
     * The live countdown follows [p]'s armed reminders (only for the profile on
     * screen). The demo's clock is pinned while the chronometer runs on the
     * device clock, so its target is shifted onto the device clock, read
     * through the live profile's clock provider.
     */
    suspend fun refreshLiveUpdate(p: Profile = current) {
        if (p !== current) return
        LiveUpdate.refresh(app, p, clockFormat(p.settings.current())) { at ->
            if (p.clockFrozen) live.now().plus(Duration.between(p.now(), at)) else at
        }
    }

    /** A one-off reminder replaces the routine heads-up for the same sailing and starts its countdown. */
    suspend fun reminderArmed(sailingId: String) {
        HeadsUp.dismissFor(app, sailingId)
        refreshLiveUpdate()
    }

    /** Settings → Reset all data. */
    suspend fun resetAll() {
        setDemo(null)
        live.reminders.clearAll()
        liveSettings.reset()
        liveTimetable.clear()
        telemetry.clear()
        HeadsUp.cancel(app)
        LiveUpdate.cancelAll(app)
        WidgetUpdater.updateAll(app)
        try {
            SyncWorker.syncSoon(app)
        } catch (_: IllegalStateException) {
            // WorkManager not initialised (JVM tests); the next app start syncs.
        }
    }
}

val Context.graph: AppGraph get() = (applicationContext as WhenBoatApplication).graph

class WhenBoatApplication : Application() {
    val graph: AppGraph by lazy { AppGraph(this) }

    override fun onCreate() {
        super.onCreate()
        Channels.ensure(this)
        // Answer from the bundled timetable before the first sync (no network needed).
        graph.scope.launch { graph.installBundledTimetable() }
        // WorkManager is absent in some JVM test environments; the app works without it.
        try {
            SyncWorker.schedulePeriodic(this)
        } catch (_: IllegalStateException) {
            // Not initialised in JVM tests.
        }
    }
}
