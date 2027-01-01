// Hand-wired dependencies. One graph per process; Activities, receivers,
// workers and the widget all read the same local snapshot through it.
package dev.whenboat.app

import android.app.Application
import android.content.Context
import android.content.pm.PackageManager
import android.os.LocaleList
import android.os.SystemClock
import android.text.format.DateFormat
import android.util.Log
import androidx.core.content.edit
import androidx.work.Configuration
import dev.whenboat.app.age.AgeCheck
import dev.whenboat.app.data.AdvisoryRepository
import dev.whenboat.app.data.AdvisorySource
import dev.whenboat.app.data.AppPackStore
import dev.whenboat.app.data.BundledTimetable
import dev.whenboat.app.data.BusyStore
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.data.DemoSupport
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.data.DriverDefaultsCache
import dev.whenboat.app.data.ExactTimes
import dev.whenboat.app.data.HttpWhenBoatApi
import dev.whenboat.app.data.LikelyBoats
import dev.whenboat.app.data.NoAdvisories
import dev.whenboat.app.data.ParkingStore
import dev.whenboat.app.data.PlaceRouter
import dev.whenboat.app.data.PlaceSearch
import dev.whenboat.app.data.RegionContent
import dev.whenboat.app.data.RegionStore
import dev.whenboat.app.data.SandboxRules
import dev.whenboat.app.data.SyncOutcome
import dev.whenboat.app.data.SyncWorker
import dev.whenboat.app.data.TimetableCache
import dev.whenboat.app.data.TimetableRepository
import dev.whenboat.app.data.TimetableSource
import dev.whenboat.app.data.WhenBoatApi
import dev.whenboat.app.data.asset
import dev.whenboat.app.data.fetchLikelyBoats
import dev.whenboat.app.data.sameTimetable
import dev.whenboat.app.data.savingData
import dev.whenboat.app.here.AndroidLocationAccess
import dev.whenboat.app.here.AndroidLocationSource
import dev.whenboat.app.here.AndroidLocationUpdates
import dev.whenboat.app.here.HereSession
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.here.LocationAccessCheck
import dev.whenboat.app.here.LocationSource
import dev.whenboat.app.here.LocationUpdates
import dev.whenboat.app.here.RegionTravelTable
import dev.whenboat.app.here.TravelTableSource
import dev.whenboat.app.live.LiveTrips
import dev.whenboat.app.live.TripChecks
import dev.whenboat.app.locale.AppLanguage
import dev.whenboat.app.locale.AppLocales
import dev.whenboat.app.locale.currentEngineLanguage
import dev.whenboat.app.push.PushTopics
import dev.whenboat.app.push.RouteAlertStore
import dev.whenboat.app.push.RouteAlertWorker
import dev.whenboat.app.push.RouteAlerts
import dev.whenboat.app.push.clearRouteAlerts
import dev.whenboat.app.push.postRouteAlert
import dev.whenboat.app.push.pushTopics
import dev.whenboat.app.reminders.AndroidAlarmScheduler
import dev.whenboat.app.reminders.AndroidNotificationGate
import dev.whenboat.app.reminders.AndroidReminderPoster
import dev.whenboat.app.reminders.BoardLookup
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.reminders.DataStoreReminderStore
import dev.whenboat.app.reminders.FileLiveSessionStore
import dev.whenboat.app.reminders.HeadsUp
import dev.whenboat.app.reminders.InMemoryLiveSessionStore
import dev.whenboat.app.reminders.LiveSessionStore
import dev.whenboat.app.reminders.LiveStart
import dev.whenboat.app.reminders.LiveUpdate
import dev.whenboat.app.reminders.ReminderManager
import dev.whenboat.app.reminders.ReminderStore
import dev.whenboat.app.reminders.boardFor
import dev.whenboat.app.reminders.holds
import dev.whenboat.app.reminders.offers
import dev.whenboat.app.review.StoreReviews
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.ClockPreference
import dev.whenboat.app.settings.SettingsStore
import dev.whenboat.app.settings.TerminalTime
import dev.whenboat.app.settings.currentTrips
import dev.whenboat.app.settings.following
import dev.whenboat.app.settings.locationSwitchOn
import dev.whenboat.app.settings.shownGettingThere
import dev.whenboat.app.sharing.CrashReports
import dev.whenboat.app.sharing.CrashService
import dev.whenboat.app.sharing.SharedCounts
import dev.whenboat.app.sharing.crashService
import dev.whenboat.app.telemetry.TelemetryReporter
import dev.whenboat.app.trips.TripStore
import dev.whenboat.app.trips.timing
import dev.whenboat.app.trips.tripInput
import dev.whenboat.app.ui.MainUiState
import dev.whenboat.app.ui.SplashGate
import dev.whenboat.app.ui.TripsInputs
import dev.whenboat.app.ui.tripSeed
import dev.whenboat.app.variant.variantRoutes
import dev.whenboat.app.widget.WidgetUpdater
import dev.whenboat.core.engine.AnswerState
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.FeatureSettings
import dev.whenboat.core.engine.FlagAction
import dev.whenboat.core.engine.FlagAnswer
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.RuleScript
import dev.whenboat.core.engine.SharedFeature
import dev.whenboat.core.engine.TerminalWay
import dev.whenboat.core.engine.TripEntry
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.gettingThereMigration
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.nextTooFarFlag
import dev.whenboat.core.engine.tooFarWay
import dev.whenboat.core.engine.tripDecision
import dev.whenboat.core.engine.useWords
import dev.whenboat.core.model.BusyDoc
import dev.whenboat.core.model.TelemetrySource
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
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
    /** Advisory banners: the live service's list, or none for the demo. */
    val advisories: AdvisorySource = NoAdvisories(),
    /** Debug only (`whenboat.startNow`): the demo's clock was started at an instant and runs on. */
    val clockRunning: Boolean = false,
    /**
     * The commute model's device file and decision (trips/TripStore.kt):
     * outside backups, never sent. The default is an unused in-memory pair
     * for profiles built in tests without one.
     */
    val trips: TripStore = TripStore(File("/dev/null/trips.json"), File("/dev/null/trip-decision.json")),
    /** The live countdown's one session (reminders/LiveSession.kt): a file under noBackupFilesDir, or memory in tests. */
    val live: LiveSessionStore = InMemoryLiveSessionStore(),
) {
    /**
     * True for the demo's clock, pinned or running: it isn't the device's, so no alarm, widget update or
     * background work should wait for its time to pass.
     */
    val clockFrozen: Boolean get() = kind == ProfileKind.Demo

    /** Whether the open app waits for the next change: live data, or the demo's running clock. Never the pinned one. */
    val appWaits: Boolean get() = !clockFrozen || clockRunning

    /**
     * The saved settings with every terminal id as the timetable that answers
     * now names it (settings/RetiredTerminals.kt). Read-time only and never
     * saved back, as on Apple and the web: the stored ids stay as the rider
     * saved them, so a timetable from before the rename (a rollback, or
     * ingest that lags the APK) still finds the trip under the id it
     * knows. Every surface reads settings through this or [settingsData];
     * [settings] itself is for writes and for what no timetable touches.
     */
    suspend fun settingsNow(): AppSettings = settings.current().following(timetable.snapshot.value)

    /** [settingsNow] as a flow: again whenever the settings or the timetable change. */
    val settingsData: Flow<AppSettings> = combine(settings.data, timetable.snapshot) { s, snapshot -> s.following(snapshot) }

    fun now(): Instant = clock.instant()
}

private const val TAG = "WhenBoat"

/** The production service: only builds that read it take its route alerts (BuildConfig.API_BASE). */
private const val PRODUCTION_API = "https://api.whenboat.com"

/**
 * A full or failing disk surfaces as an IOException from DataStore or the
 * timetable cache. The app keeps running on what it already has; anything
 * else is a bug and still reaches the platform's crash handler.
 */
val StorageErrors =
    CoroutineExceptionHandler { _, e ->
        if (e is IOException) {
            Log.w(TAG, "storage", e)
        } else {
            Thread.currentThread().let { t -> t.uncaughtExceptionHandler?.uncaughtException(t, e) }
        }
    }

// The composition root: one entry point per app-wide event (data change, alert
// set, reset, demo switch), so it outgrows detekt's per-class function count.
@Suppress("TooManyFunctions")
class AppGraph(
    private val app: Context,
    /** Where the stores and the timetable cache live: filesDir, or a temporary folder in tests. */
    private val root: File? = null,
    val api: WhenBoatApi = HttpWhenBoatApi(BuildConfig.API_BASE, "WhenBoat-Android/${BuildConfig.VERSION_NAME}"),
    /**
     * Whether this build has the anonymous route counter at all
     * (BuildConfig.TELEMETRY_AVAILABLE, off in v1). Tests of the opt-in pass
     * true.
     */
    val telemetryAvailable: Boolean = BuildConfig.TELEMETRY_AVAILABLE,
    /** Whether this build asks to share anything (BuildConfig.SHARING_AVAILABLE). Tests of the question pass true. */
    val sharingAvailable: Boolean = BuildConfig.SHARING_AVAILABLE,
    /** The grant check (tests pass a fake); the device's own by default. */
    private val locationAccess: LocationAccessCheck? = null,
    /** The live profile's one-shot fixes (tests pass a fake); the platform LocationManager by default. */
    private val liveLocationSource: LocationSource? = null,
    /** The live profile's travel table (tests pass one); the region pack's by default. */
    private val liveTravelTable: TravelTableSource? = null,
    /** A trip's continuous fixes for the live profile (tests pass a fake); the platform LocationManager by default. */
    private val liveLocationUpdates: LocationUpdates? = null,
    /** Google's side of route alerts (tests pass a fake); Firebase on phones by default. */
    private val pushTopicsOverride: PushTopics? = null,
    /** Google's side of crash reports (tests pass a fake); Crashlytics on phones by default. */
    private val crashServiceOverride: CrashService? = null,
) {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default + StorageErrors)

    /** The clock provider: the only place the app reads the device's clock. */
    val systemClock: Clock = Clock.systemUTC()

    /** The monotonic clock (for timing a walk): unaffected by wall-clock changes. */
    fun elapsedMillis(): Long = SystemClock.elapsedRealtime()

    /** The tap splash's rate limit and its quiet around a leave alert (motion spec §17.1). */
    val splashGate = SplashGate(::elapsedMillis)

    /** The timetable's Likely boat column, in memory only. */
    val boats = LikelyBoats(::elapsedMillis) { fetchLikelyBoats(api, BuildConfig.REGION) }

    /** Travel times for the places the rider pinned. */
    val router = PlaceRouter(api, BuildConfig.REGION, scope, ::elapsedMillis)

    /** `More exact times`: the rider's choice and the router's answers about where they were. Live data only. */
    val exact by lazy { ExactTimes(File(deviceDir, "exact-times.json")) { systemClock.instant() } }

    /** The address field over the pin's map. */
    val search = PlaceSearch(api, BuildConfig.REGION)

    // Lazy: even looking up filesDir touches the disk, and the graph is built on the main thread.
    private val rootDir by lazy { root ?: app.filesDir }
    private val storeDir by lazy { File(rootDir, "datastore") }
    private val timetableDir by lazy { File(rootDir, "timetable") }

    private val liveSettings by lazy { SettingsStore.create(File(storeDir, "settings.json"), scope) }
    private val liveReminderStore by lazy { DataStoreReminderStore.create(File(storeDir, "reminders.json"), scope) }
    private val demoSettings by lazy { SettingsStore.create(File(storeDir, "demo-settings.json"), scope) }

    /** Where the trip memory lives: `noBackupFilesDir`, outside Auto Backup and device transfer. */
    private val deviceDir by lazy { root?.let { File(it, "no-backup") } ?: app.noBackupFilesDir }
    private val liveTrips by lazy {
        TripStore(File(deviceDir, "trips.json"), File(deviceDir, "trip-decision.json"), File(deviceDir, "too-far-flag.json"))
    }
    private val demoTrips by lazy {
        TripStore(File(deviceDir, "demo-trips.json"), File(deviceDir, "demo-trip-decision.json"), File(deviceDir, "demo-too-far-flag.json"))
    }
    private val demoReminderStore by lazy { DataStoreReminderStore.create(File(storeDir, "demo-reminders.json"), scope) }
    private val liveSession by lazy { FileLiveSessionStore(File(deviceDir, "live-countdown.json")) }
    private val demoSession by lazy { FileLiveSessionStore(File(deviceDir, "demo-live-countdown.json")) }

    /** When to ask for a store rating (review/StoreReviews.kt). Live data only: callers check. */
    val reviews by lazy { StoreReviews(File(deviceDir, "review.json"), systemClock, BuildConfig.VERSION_NAME, features) }

    /** The rider's age group (age/AgeCheck.kt). Live data only: the demo never asks. */
    val age = AgeCheck()

    val liveTimetable by lazy {
        TimetableRepository(
            TimetableCache(timetableDir),
            api,
            systemClock,
            BuildConfig.REGION,
            BundledTimetable.fromAssets(app, BuildConfig.REGION),
            ::elapsedMillis,
        )
    }

    /** Earlier builds' record of the pairs already reported today. */
    private val telemetryFile by lazy { File(storeDir, "telemetry.json") }

    /**
     * The anonymous route counter, or null in a build without it (v1): then
     * nothing is recorded, stored or sent, whatever the stored setting says.
     * With it, it sends only while the rider has opted in.
     */
    val telemetry: TelemetryReporter? by lazy {
        if (!telemetryAvailable) return@lazy null
        TelemetryReporter(
            store = TelemetryReporter.store(telemetryFile, scope),
            sender = { api.postTelemetry(it) },
            appVersion = BuildConfig.VERSION_NAME,
            enabled = { liveSettings.current().telemetryEnabled },
        )
    }

    /**
     * A route on screen or in a reminder (AppViewModel): counted once per pair
     * per day, from live data only, and only by a build with the counter.
     * Returns true when a count was sent.
     */
    suspend fun recordRoute(
        p: Profile,
        from: String,
        to: String,
        source: TelemetrySource,
    ): Boolean {
        val reporter = telemetry
        val snap = p.timetable.snapshot.value
        return reporter != null &&
            p.kind == ProfileKind.Live &&
            snap.hasData &&
            age.group.value.allowsSharing &&
            reporter.record(snap.region, from, to, source, snap.today(p.now()))
    }

    /**
     * Forgets route counts: the counter's own reset, or, in a build without
     * it, the file an earlier build left (its only state: counts were sent
     * straight away, never queued or retried, and had no background work).
     */
    private suspend fun clearRouteCounts() {
        val reporter = telemetry
        if (reporter != null) reporter.clear() else telemetryFile.delete()
    }

    /** What the rider chose to share, or null in a build that never asks: then nothing is sent or stored. */
    private val shared: SharedCounts? by lazy {
        if (!sharingAvailable) return@lazy null
        SharedCounts(
            store = SharedCounts.store(File(storeDir, "shared.json"), scope),
            post = api::postShared,
            appVersion = BuildConfig.VERSION_NAME,
            sends = { liveSettings.current().sharing.sends(age.group.value) },
        )
    }

    /** The rider used [feature]: counted once a day if they share feature counts, never for the demo. */
    fun used(
        p: Profile,
        feature: SharedFeature,
    ) {
        val counts = shared?.takeIf { p.kind == ProfileKind.Live } ?: return
        scope.launch {
            counts.used(
                feature,
                p.timetable.snapshot.value
                    .today(p.now()),
            )
        }
    }

    /** The leave time may use where the rider is: the switch is on and the phone allows it. */
    suspend fun locationInUse(p: Profile): Boolean =
        p.settingsNow().locationSwitchOn(p.trips.load().askedAt) && here.access.value == LocationAccess.Precise

    /** On my way started for a boat from [terminal]: the feature and, from a fresh fix only, the rough distance. */
    fun leftFor(
        p: Profile,
        terminal: String,
    ) {
        used(p, SharedFeature.OnMyWay)
        val counts = shared?.takeIf { p.kind == ProfileKind.Live } ?: return
        val meters = here.state.value.straightMeters(terminal, p.now()) ?: return
        scope.launch { counts.leftFor(p.timetable.snapshot.value.region, terminal, meters) }
    }

    /** datastore/advisories.json: backup rules exclude it (re-downloadable list, device-only dismissals). */
    val liveAdvisories: AdvisorySource by lazy {
        AdvisoryRepository(
            AdvisoryRepository.store(File(storeDir, "advisories.json"), scope),
            api,
            systemClock,
            BuildConfig.REGION,
        ) { liveTimetable.snapshot.value.manifest }
    }

    /** datastore/parking.json: excluded from backup too. */
    val parking by lazy { ParkingStore(ParkingStore.store(File(storeDir, "parking.json"), scope), api, systemClock, ::elapsedMillis) }

    /** datastore/busy.json: excluded from backup too. */
    val busy by lazy { BusyStore(BusyStore.store(File(storeDir, "busy.json"), scope), api, systemClock, ::elapsedMillis) }

    /** Demo mode's invented passenger counts, in memory only. */
    val demoBusy = MutableStateFlow<BusyDoc?>(null)

    /** Route alerts follow the live timetable only; the demo has none. */
    val routeAlerts: RouteAlerts by lazy {
        RouteAlerts(
            RouteAlertStore(File(deviceDir, "route-alerts.json")),
            pushTopicsOverride ?: pushTopics(app),
            BuildConfig.REGION,
            production = BuildConfig.API_BASE == PRODUCTION_API,
            clock = systemClock,
            timetable = {
                liveTimetable.load()
                liveTimetable.snapshot.value
            },
            syncSoon = { RouteAlertWorker.soon(app) },
            post = { message, pair -> postRouteAlert(app, message, pair) },
            clearShown = { clearRouteAlerts(app) },
            fixed = variantRoutes?.firstOrNull()?.let { RoutePair.of(it.from, it.to) },
        )
    }

    val live: Profile by lazy {
        profile(ProfileKind.Live, liveTimetable, liveSettings, liveReminderStore, systemClock, liveAdvisories)
    }

    /** This device has location, for [p]'s data: the demo answers with its default minutes, location or not. */
    fun canLocate(p: Profile): Boolean = p.kind != ProfileKind.Demo && app.packageManager.hasSystemFeature(PackageManager.FEATURE_LOCATION)

    /**
     * What the commute model reads besides the settings, for a surface that
     * isn't the main screen (the widget, the tile, a shortcut, reminders):
     * the trip memory and the decision. Reading the grant is not a location
     * request.
     */
    suspend fun tripsInputs(
        p: Profile,
        s: AppSettings,
    ): TripsInputs {
        val device = p.trips.load()
        val memory =
            p.timetable.snapshot.value
                .currentTrips(device.memory)
        return TripsInputs(
            memory,
            p.trips.decision.value,
            s.useLocation && here.refreshAccess() == LocationAccess.Precise,
            tooFarFlag = p.trips.tooFarFlag.value,
            canLocate = canLocate(p),
        )
    }

    /**
     * What the settings' migration left for the app, once (commute-model.md section 8). The seeded trips go into the
     * device file, dated the day before so they never count as today's trip, and a rider who already had location on
     * isn't asked again. The settings let go of them only once that file is on the disk. Last, the settings are
     * written without the old copy they were read with. A disk that takes no write leaves the rest for the next start,
     * and the decision the widget follows is made all the same. The demo never shows the ask.
     * Flow: docs/flows/trip.md#delete-what-an-older-version-stored
     */
    suspend fun settleTrips(p: Profile = current) {
        val s = p.settings.current()
        val snapshot = p.timetable.snapshot.value
        val carry = s.carryOver?.takeIf { it.pending }
        val now = p.now()
        if (carry != null && snapshot.hasData) {
            val yesterday = localDate(now.minus(Duration.ofDays(1)), snapshot.timeZone)
            p.trips.update { d ->
                val owed = if (p.trips.forgotten || d.seedsForgotten) emptyList() else carry.trips
                d.copy(
                    // `Estimate from my location` was on: setup counts as shown on this device, whatever the grant is now.
                    askedAt = d.askedAt ?: now.takeIf { carry.locationWasOn },
                    memory =
                        d.memory.ifEmpty {
                            owed.map { TripEntry(yesterday, null, it.from, it.to, it.at, it.at, null, it.picked, false, null, true) }
                        },
                )
            }
            if (p.trips.onDisk) saveIfPossible(p) { it.copy(carryOver = it.carryOver?.settled()) }
        }
        if (s.pendingGettingThereMigration) {
            // A stored `Walk or drive` (settings v10): Drive at each terminal the memory shows the rider drove to, once;
            // a terminal with a way of its own (the `drove` ones the migration set) keeps it.
            val memory = p.trips.load().memory
            saveIfPossible(p) { cur ->
                val ways = cur.terminals.mapValues { (_, t) -> TerminalWay(t.drove, t.gettingThere) }
                val choices = gettingThereMigration("auto", ways, memory).choices
                cur.copy(
                    terminals =
                        cur.terminals + choices.mapValues { (id, way) -> (cur.terminals[id] ?: TerminalTime()).copy(gettingThere = way) },
                    pendingGettingThereMigration = false,
                )
            }
        }
        if (s.pendingCleanup) saveIfPossible(p) { it.copy(pendingCleanup = false) }
        // The settings on the disk owe no trips any more, so that the rider forgot them has done its work.
        if (p.settings
                .current()
                .carryOver
                ?.pending != true
        ) {
            p.trips.update { it.copy(seedsForgotten = false) }
        }
        if (p.kind == ProfileKind.Demo) p.trips.update { d -> if (d.askedAt == null) d.copy(askedAt = now) else d }
        // A new travel table drops the trips' old estimates, once (TripDevice.keepEstimates).
        loadDriverDefaults(p).version?.let { version -> p.trips.update { it.keepEstimates(version) } }
        decideTrips(p)
    }

    /** Saves [change], or on a full disk, say, leaves the settings file as it was: the next start tries again. Whether it was saved. */
    private suspend fun saveIfPossible(
        p: Profile,
        change: (AppSettings) -> AppSettings,
    ): Boolean =
        try {
            p.settings.update(change)
            true
        } catch (e: IOException) {
            Log.w(TAG, "The settings file couldn't be saved", e)
            false
        }

    /** Works out the decision again (the trip with no location, now and at each clock rule's turn) and stores it. */
    suspend fun decideTrips(p: Profile = current) {
        val s = p.settingsNow()
        val snapshot = p.timetable.snapshot.value
        if (!snapshot.hasData) return
        val device = p.trips.load()
        val memory = snapshot.currentTrips(device.memory)
        val input = snapshot.tripInput(p.now(), memory, device.pick, null, tripSeed(snapshot, s), lang = engineLanguage())
        val on = s.useLocation && here.access.value == LocationAccess.Precise
        p.trips.setDecision(tripDecision(input, s.timing(on, snapshot.terminals.map { it.id }), s.pace).takeIf { it.timeline.isNotEmpty() })
    }

    /**
     * The too-far flag (docs/domain/travel-time.md "The too-far flag"): after the main screen's answer for the live
     * profile, saves, refreshes or clears the one short value (terminal, way, time) that the widget, the tile and the
     * countdown read. The screen never reads it back, and it holds no position or distance.
     */
    suspend fun syncTooFarFlag(
        p: Profile,
        main: MainUiState,
    ) {
        val route = main.route
        val answer = main.answer
        if (p.kind != ProfileKind.Live || route == null || answer == null) return
        // An answer from a saved place, or with no start, says nothing about where the rider is.
        if (main.ends?.from?.followsRider == false) return
        val s = p.settingsNow()
        val far = route.plan.tooFar.takeIf { answer.tooFar }
        val from = route.from.id
        val on = s.useLocation && here.access.value == LocationAccess.Precise
        val about = FlagAnswer(on, from, far?.mode ?: s.shownGettingThere(from).tooFarWay(), far != null)
        val action = nextTooFarFlag(p.trips.tooFarFlag.value, about, p.now())
        if (action != FlagAction.Keep) {
            p.trips.setTooFarFlag((action as? FlagAction.Write)?.flag)
            WidgetUpdater.updateAll(app)
            refreshLiveUpdate(p)
        }
    }

    /**
     * `Forget my trips`: the memory, the pick and the decision, then the surfaces that followed them. The trips a move
     * from commutes still owes the device file go first: they would come back at the next start. Settings that can't be
     * saved keep them, so the device file then says they were forgotten.
     */
    suspend fun forgetTrips(p: Profile = current) {
        val saved = saveIfPossible(p) { it.copy(carryOver = it.carryOver?.copy(trips = emptyList())) }
        p.trips.forget(owed = !saved)
        if (p === live) exact.forget()
        afterDataChange(p)
    }

    /**
     * Location (docs/domain/travel-time.md): the process's one in-memory
     * session, so a hold survives hide and show but never process death.
     * Only the visible app asks it for a fix.
     */
    val here: HereSession by lazy { HereSession(locationAccess ?: AndroidLocationAccess(app)) }

    private val liveLocation: LocationSource by lazy { liveLocationSource ?: AndroidLocationSource(app, ::elapsedMillis) }

    private val cache = root?.let { File(it, "cache") } ?: app.cacheDir

    private val packStore = AppPackStore(app::asset, File(cache, "app-pack"))

    // Read as the graph is built, not on first use: a few kilobytes, and nothing is worded before it is in place.
    private val pack = packStore.load()

    /** What the app pack in use switches off or tunes, until the process ends (docs/domain/content-packs.md). */
    val features = pack?.settings ?: FeatureSettings()

    /** The rules that came as a script; null when the pack has none. */
    val rules: RuleScript? = pack?.rules?.let { SandboxRules(app, it) }

    val offersLikelyBoats = Variant.current.likelyBoats && features.likelyBoat
    val offersParking = Variant.current.parking && features.parking

    init {
        useWords(pack?.text.orEmpty())
    }

    private val regionStore by lazy { RegionStore(BuildConfig.REGION, app::asset, File(cache, "region")) }
    private val regionRead by lazy { scope.async(Dispatchers.IO) { regionStore.load() } }

    /** The region pack in use until the process ends (docs/domain/content-packs.md), read on first use; null: none. */
    suspend fun region(): RegionContent? = regionRead.await()

    /**
     * Looks for newer packs in the background, for the next start. Every rider's app asks, whatever its
     * settings, so asking says nothing about them.
     */
    private fun checkContent() {
        scope.launch(Dispatchers.IO) {
            if (app.savingData()) return@launch
            region()?.let { regionStore.update(it.pack, api::bytes) }
            pack?.let { packStore.update(it, api::bytes) }
        }
    }

    private val liveTravel: TravelTableSource by lazy { liveTravelTable ?: RegionTravelTable(::region) }

    /**
     * The driver defaults (the table's park-and-walk minutes and boarding-line
     * windows per terminal): read once from the bundled file and kept without
     * its grids, whatever the location switch says (data/DriverDefaults.kt).
     */
    private val liveDriver by lazy {
        DriverDefaultsCache {
            // The table is read and let go (only its few numbers stay); a table a test passes in is used as it is.
            val source = liveTravel
            DriverDefaults.of(if (source is RegionTravelTable) source.readOnce() else source.table())
        }
    }
    private val demoDriver by lazy { DriverDefaultsCache { DriverDefaults.of(DemoSupport.factory?.travelTable()) } }

    private fun driverCache(p: Profile) = if (p.kind == ProfileKind.Demo) demoDriver else liveDriver

    /** [p]'s driver defaults as loaded so far: empty until [loadDriverDefaults] has read them. */
    fun driverDefaults(p: Profile): StateFlow<DriverDefaults> = driverCache(p).value

    /** [p]'s driver defaults, read on first use (off the main thread). */
    suspend fun loadDriverDefaults(p: Profile = current): DriverDefaults = driverCache(p).load()

    /** Debug demo only: where the injected fix is (`--es whenboat.demo.location`), in memory only; null is the demo's default spot. */
    @Volatile private var demoLocation: DemoLocation? = null

    private val demoTravel: TravelTableSource by lazy {
        val table by lazy { DemoSupport.factory?.travelTable() }
        TravelTableSource { table }
    }

    /** Where [p]'s fixes come from: the platform for live data; the demo's injected fix, never the OS, for the demo. */
    fun locationSource(p: Profile): LocationSource =
        if (p.kind == ProfileKind.Demo) {
            DemoSupport.factory?.locationSource(demoLocation) ?: LocationSource { _, _, _ -> null }
        } else {
            liveLocation
        }

    /** [p]'s travel table: the region pack's for live data, the synthetic one (`Demo travel times`) for the demo. */
    fun travelTable(p: Profile): TravelTableSource = if (p.kind == ProfileKind.Demo) demoTravel else liveTravel

    /** Debug demo only: moves the injected fix; a visible screen takes its next fix there straight away. */
    fun setDemoLocation(location: DemoLocation?) {
        if (!BuildConfig.DEMO_ALLOWED || location == demoLocation) return
        demoLocation = location
        if (current.kind == ProfileKind.Demo) here.moved()
    }

    private val demoPrefs by lazy { app.getSharedPreferences("demo-mode", Context.MODE_PRIVATE) }

    // Lazy, and cheap: the live profile's timetable is empty until ready() reads it
    // on a background thread (WhenBoatApplication starts that), so the main thread
    // never waits for the disk.
    private val state by lazy { MutableStateFlow(demoConfig()?.let(::demoProfile) ?: live) }
    val profile: StateFlow<Profile> by lazy { state.asStateFlow() }
    val current: Profile get() = state.value

    /** Bumped when the device's wall clock or time zone changes, so visible screens recompute. */
    private val clockChanges = MutableStateFlow(0L)
    val clockChanged: StateFlow<Long> = clockChanges.asStateFlow()

    fun onClockChanged() {
        clockChanges.value++
    }

    private fun profile(
        kind: ProfileKind,
        t: TimetableSource,
        s: SettingsStore,
        r: ReminderStore,
        clock: Clock,
        advisories: AdvisorySource = NoAdvisories(),
        clockRunning: Boolean = false,
    ) = Profile(
        trips = if (kind == ProfileKind.Demo) demoTrips else liveTrips,
        live = if (kind == ProfileKind.Demo) demoSession else liveSession,
        kind = kind,
        timetable = t,
        settings = s,
        reminderStore = r,
        reminders =
            ReminderManager(
                r,
                AndroidAlarmScheduler(app, kind.key),
                AndroidNotificationGate(app),
                AndroidReminderPoster(app, splashGate::alertSounded, kind.key),
                clock,
                { currentEngineLanguage(app) },
            ),
        clock = clock,
        advisories = advisories,
        clockRunning = clockRunning,
    )

    fun demoConfig(): DemoConfig? {
        if (!BuildConfig.DEMO_ALLOWED || !demoPrefs.getBoolean("enabled", false)) return null
        return DemoConfig(
            fixedNow = Instant.ofEpochMilli(demoPrefs.getLong("fixedNow", DemoConfig.DEFAULT_FIXED_NOW.toEpochMilli())),
            running = demoPrefs.getBoolean("running", false),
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
            // Pinned, or (`whenboat.startNow`) started there and running: an offset of the one system clock.
            if (config.running) {
                Clock.offset(systemClock, Duration.between(systemClock.instant(), config.fixedNow))
            } else {
                Clock.fixed(config.fixedNow, ZoneOffset.UTC)
            },
            clockRunning = config.running,
        )
    }

    /** Turns the debug demo on (with a config) or off (null). Live data is untouched. */
    suspend fun setDemo(config: DemoConfig?) {
        val unchanged = demoConfig() == config && (config == null) == (current.kind == ProfileKind.Live)
        if (!BuildConfig.DEMO_ALLOWED || unchanged) return
        demoPrefs.edit {
            putBoolean("enabled", config != null)
            putLong("fixedNow", (config ?: DemoConfig()).fixedNow.toEpochMilli())
            putBoolean("running", config?.running == true)
            putStringSet("cancel", config?.cancelledTrips.orEmpty())
        }
        if (config == null && current.kind == ProfileKind.Demo) current.reminders.clearAll()
        val next = config?.let(::demoProfile) ?: live
        DemoSupport.factory?.takeIf { next.kind == ProfileKind.Demo }?.let { factory ->
            next.settings.update { s -> if (s.seed == null && s.carryOver == null) factory.seedSettings(s) else s }
        }
        forgetLive(config)
        // Location belongs to the data it was looked up for: a demo band never answers live data.
        here.clear()
        here.forgetTable()
        boats.show(emptyList())
        demoBusy.value = null
        state.value = next
        afterDataChange(next)
    }

    /** A trip and the demo's countdown, like location, belong to the data they were started on. */
    private suspend fun forgetLive(config: DemoConfig?) {
        onTheWay.clear()
        if (config == null) demoSession.set(null)
    }

    /** Profile for an alarm or receiver that names one. */
    fun profileFor(key: String?): Profile? =
        when (key) {
            ProfileKind.Demo.key -> if (current.kind == ProfileKind.Demo) current else demoConfig()?.let(::demoProfile)
            else -> live
        }

    /** The engine's language for words made off-screen (reminders, the sheet's lines, notifications). */
    fun engineLanguage(): String = currentEngineLanguage(app)

    /** Bumped on every language change, so the main screen words itself again at once. */
    val languageVersion = MutableStateFlow(0)

    /** The locales the app's own resources resolved to when everything was last worded. */
    private var wordedLocales: LocaleList = app.resources.configuration.locales

    /**
     * Anything that may have changed the app's language calls this: the
     * Application's configuration changes (a system language change, and an
     * Android 13+ pick, which LocaleManager applies asynchronously, so its
     * configuration change is the moment the app's resources are in the new
     * language) and an in-app pick below Android 13 (applied at once, with no
     * configuration change). It words everything again only when the app's
     * resources now resolve to other locales, so nothing is worded from
     * resources still in the old language and one change is handled once.
     */
    fun localesMaybeChanged() {
        val now = app.resources.configuration.locales
        synchronized(this) {
            if (now == wordedLocales) return
            wordedLocales = now
        }
        languageChanged()
    }

    /**
     * The app's language changed (the rider's pick in Settings, or the
     * system's): the main screen, the trip decision's captions, the widgets,
     * the channel names and the live notification word themselves again. An armed reminder keeps the words it was armed with
     * until the engine words it again (reconcile, delivery). The tile words
     * itself each time it is shown. Only through [localesMaybeChanged].
     */
    private fun languageChanged() {
        languageVersion.value += 1
        Channels.relabel(app)
        scope.launch { afterDataChange() }
    }

    /**
     * Reset puts the language back to the system's, like every other
     * setting: Android 13+ clears the per-app language (its configuration
     * change words everything again), Android 10–12 clear the `app_language`
     * preference and switch the app's resources now (the Settings screen
     * recreates its activity; Android 13+ recreates it itself).
     */
    fun resetLanguage() {
        if (AppLocales.chosen(app) == AppLanguage.System) return
        AppLocales.set(app, AppLanguage.System)
        localesMaybeChanged()
    }

    fun clockFormat(s: AppSettings): ClockFormat =
        when (s.clock) {
            ClockPreference.H12 -> ClockFormat.H12
            ClockPreference.H24 -> ClockFormat.H24
            ClockPreference.System -> if (DateFormat.is24HourFormat(app)) ClockFormat.H24 else ClockFormat.H12
        }

    suspend fun boardLookup(p: Profile): BoardLookup {
        val alerts = p.advisories.current()
        return { r ->
            // For the reminder's pair as the timetable names it now (a renamed terminal).
            p.timetable.snapshot.value
                .marked(alerts)
                .boardFor(r, p.now())
        }
    }

    private val installing = MutableStateFlow(true)

    /** True until the bundled snapshot has been checked at startup; the UI says "Getting the timetable…" meanwhile. */
    val preparing: StateFlow<Boolean> = installing.asStateFlow()

    /** First launch, or an app update that ships a newer timetable: install the bundled snapshot. */
    suspend fun installBundledTimetable() {
        installing.value = true
        try {
            if (liveTimetable.installBundled()) afterDataChange(live)
        } finally {
            installing.value = false
        }
    }

    /**
     * Process start: cancels a retired heads-up an earlier build left set,
     * reads the cache off the main thread, installs the bundle,
     * and puts every stored alarm back. Android drops exact alarms without a
     * broadcast when the rider revokes "Alarms & reminders" (and kills the
     * app), so the next start re-arms them, inexactly if it must, and the UI
     * then shows that honest state.
     */
    suspend fun start() {
        HeadsUp.cancel(app)
        ready()
        if (sharingAvailable) {
            val crashes = CrashReports(crashServiceOverride ?: crashService(app))
            scope.launch { crashes.follow(liveSettings.data.map { it.sharing }, age.group) }
        }
        if (!telemetryAvailable) clearRouteCounts()
        installBundledTimetable()
        rearmAll()
        afterDataChange()
        routeAlerts.start()
        scope.launch { age.group.collect(routeAlerts::ageKnown) }
    }

    /**
     * Puts every stored alarm back (live, and the demo's when it has one),
     * delivering alerts missed meanwhile through :core deliver.
     */
    suspend fun rearmAll() {
        listOfNotNull(live, profileFor(ProfileKind.Demo.key)?.takeIf { it !== live }).forEach { p ->
            p.timetable.load()
            p.reminders.rearmAll(boardLookup(p), clockFormat(p.settings.current()))
        }
    }

    suspend fun liveSync(): SyncOutcome {
        liveTimetable.load()
        val before = liveTimetable.snapshot.value
        val outcome = liveTimetable.sync()
        val worked = outcome !is SyncOutcome.Failed
        // One that failed can still have brought some of its files. One that brought nothing changes nothing.
        if (worked || !liveTimetable.snapshot.value.sameTimetable(before)) {
            try {
                // The boats the operator's alerts call suspended, for the widget and the reminders.
                live.advisories.refresh()
            } catch (e: IOException) {
                Log.w("WhenBoat", "alerts not saved", e)
            }
            afterDataChange(live)
            routeAlerts.timetableChanged()
        }
        if (worked) checkContent()
        return outcome
    }

    /**
     * Waits until the saved timetables have been read (off the main thread).
     * Receivers, the widget and every data change call this before they look
     * at a snapshot, which is empty until then.
     */
    suspend fun ready() {
        live.timetable.load()
        current.timetable.load()
    }

    /** Every data or settings change funnels here: reminders, widget, countdown. */
    suspend fun afterDataChange(p: Profile = current) {
        p.timetable.load()
        // Renamed terminals are followed as the settings are read, never written back.
        val s = p.settingsNow()
        p.reminders.reconcile(boardLookup(p), clockFormat(s))
        settleTrips(p)
        if (p === current) {
            WidgetUpdater.updateAll(app)
            refreshLiveUpdate(p)
        }
        endNotices(p)
    }

    /** Deletes the notices of removed reminders that have ended: the main screen no longer shows them. */
    suspend fun endNotices(p: Profile) {
        // Until the timetable is read, a notice looks as if it offered no boat.
        p.timetable.load()
        val now = p.now()
        val snapshot =
            p.timetable.snapshot.value
                .marked(p.advisories.current())
        p.reminders.endNotices { it.holds(it.offers(snapshot, now).size, now, snapshot.timeZone) }
    }

    /**
     * The live countdown and an On my way trip (docs/domain/live-activity.md;
     * only for the profile on screen). A running trip owns the notification;
     * otherwise the countdown follows its session and [p]'s armed reminders.
     */
    suspend fun refreshLiveUpdate(p: Profile = current) {
        if (p !== current) return
        p.timetable.load()
        if (onTheWay.refresh(p)) return
        LiveUpdate.refresh(app, p, clockFormat(p.settings.current()), wallTime(p))
    }

    /**
     * The demo's clock is pinned while chronometers and alarms run on the
     * device clock, so its instants are shifted onto the device clock, read
     * through the live profile's clock provider.
     */
    fun wallTime(p: Profile): (Instant) -> Instant = { at -> if (p.clockFrozen) live.now().plus(Duration.between(p.now(), at)) else at }

    /** On my way (docs/domain/live-activity.md, layer 2): the trip, with location when every condition holds. */
    val onTheWay: LiveTrips by lazy { LiveTrips(app, this, liveLocationUpdates ?: AndroidLocationUpdates(app, ::elapsedMillis)) }

    /** The notification after a trip (docs/flows/trip-check.md). */
    val tripChecks by lazy { TripChecks(app, ::elapsedMillis) }

    /**
     * `Show on Lock Screen`: the countdown with no alert (in Woodstock, for
     * the next shuttle). False when nothing was shown (notifications not
     * allowed, or a trip owns the notification).
     */
    suspend fun showOnLockScreen(start: LiveStart): Boolean {
        val p = current
        p.timetable.load()
        return LiveUpdate.showOnLockScreen(app, p, start, clockFormat(p.settings.current()), wallTime(p))
    }

    /**
     * `Remove from Lock Screen`, or the rider swiped away the countdown with
     * [notificationId]. Another alert's turn may have come.
     */
    suspend fun endLiveUpdate(
        p: Profile = current,
        notificationId: Int? = null,
    ) {
        LiveUpdate.end(app, p, notificationId)
        refreshLiveUpdate(p)
    }

    /**
     * The rider removed the alert with [key] (for [sailingId]): that boat's
     * countdown goes with it (never a trip), and the next alert's may start.
     */
    suspend fun reminderRemoved(
        key: String,
        sailingId: String? = null,
    ) {
        LiveUpdate.reminderRemoved(app, current, key, sailingId)
        refreshLiveUpdate()
    }

    /**
     * Settings → Reset all data. It keeps nothing the rider set or chose. The
     * timetable that ships in the app is put back straight away (no network
     * needed), then a sync is queued for when there is a connection.
     */
    suspend fun resetAll() {
        resetLanguage()
        setDemo(null)
        here.clear()
        live.reminders.clearAll()
        liveSettings.reset()
        liveTrips.clear()
        exact.clear()
        routeAlerts.reset()
        liveTimetable.clear()
        liveAdvisories.clear()
        if (Variant.current.parking) parking.clear()
        if (Variant.current.howFull) busy.clear()
        clearRouteCounts()
        shared?.clear()
        HeadsUp.cancel(app)
        onTheWay.clear()
        LiveUpdate.cancelAll(app)
        liveSession.set(null)
        reviews.clear()
        installBundledTimetable()
        afterDataChange(live)
        SyncWorker.syncSoon(app)
    }
}

val Context.graph: AppGraph get() = (applicationContext as WhenBoatApplication).graph

open class WhenBoatApplication :
    Application(),
    Configuration.Provider {
    val graph: AppGraph by lazy { AppGraph(this) }

    /**
     * WorkManager starts on demand with this configuration (its startup
     * initializer is removed in the manifest). On a full or broken disk it can't
     * open its database and would throw on a background thread, killing the
     * app on every launch; the handlers log instead. The app answers from its
     * own cache and the bundled timetable, and only the background refresh
     * waits until the disk recovers.
     */
    override val workManagerConfiguration: Configuration
        get() =
            Configuration
                .Builder()
                .setInitializationExceptionHandler { e -> Log.w(TAG, "background refresh unavailable: WorkManager can't start", e) }
                .setSchedulingExceptionHandler { e -> Log.w(TAG, "background refresh unavailable: WorkManager can't schedule", e) }
                .build()

    // Below Android 13 the rider's language pick (Settings → Display → Language) applies to the
    // application's own context, which receivers, workers and widgets use (locale/AppLanguage.kt).
    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(AppLocales.wrap(base))
    }

    override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
        super.onConfigurationChanged(newConfig)
        // A system language change resets the application's resources below Android 13: put the pick back.
        AppLocales.reapply(this)
        // The resources are in the new configuration now: if the language changed (the system's, or an
        // Android 13+ pick), the screen, widgets and channel names word themselves again, once.
        graph.localesMaybeChanged()
    }

    override fun onCreate() {
        super.onCreate()
        // The app pack's words are in place before anything is said.
        graph
        Channels.ensure(this)
        Channels.removeRetired(this)
        Channels.relabel(this)
        // Off the main thread: read the cache, answer from the bundled timetable
        // before the first sync (no network needed), and re-arm stored alarms.
        graph.scope.launch { graph.start() }
        SyncWorker.schedulePeriodic(this)
    }
}
