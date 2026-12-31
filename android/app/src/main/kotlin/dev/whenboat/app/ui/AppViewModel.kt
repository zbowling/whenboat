package dev.whenboat.app.ui

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import dev.whenboat.app.BuildConfig
import dev.whenboat.app.Profile
import dev.whenboat.app.ProfileKind
import dev.whenboat.app.StorageErrors
import dev.whenboat.app.Variant
import dev.whenboat.app.askForParking
import dev.whenboat.app.askForPassengerCounts
import dev.whenboat.app.data.DriverDefaults
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.data.VisibleRefresh
import dev.whenboat.app.data.isStale
import dev.whenboat.app.graph
import dev.whenboat.app.live.LiveFeatures
import dev.whenboat.app.locale.currentEngineLanguage
import dev.whenboat.app.passengerCounts
import dev.whenboat.app.reminders.AndroidNotificationGate
import dev.whenboat.app.reminders.LiveStart
import dev.whenboat.app.reminders.ReminderState
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.CommuteSettings
import dev.whenboat.app.sharing.SharingPrompt
import dev.whenboat.app.shortcuts.Shortcuts
import dev.whenboat.app.ui.bay.BayHome
import dev.whenboat.app.ui.bay.BaySource
import dev.whenboat.app.ui.bay.BayStage
import dev.whenboat.app.variant.variantLiveBoats
import dev.whenboat.app.widget.WidgetUpdater
import dev.whenboat.core.engine.AgeGroup
import dev.whenboat.core.engine.BoatLabel
import dev.whenboat.core.engine.BoatLink
import dev.whenboat.core.engine.DateWindow
import dev.whenboat.core.engine.Direction
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.Override
import dev.whenboat.core.engine.RoutePair
import dev.whenboat.core.engine.SharedFeature
import dev.whenboat.core.engine.SharingAction
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.addDays
import dev.whenboat.core.engine.boatLabel
import dev.whenboat.core.engine.boatSlug
import dev.whenboat.core.engine.chooseDirection
import dev.whenboat.core.engine.findBoat
import dev.whenboat.core.engine.routeAlertWay
import dev.whenboat.core.model.TelemetrySource
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.mapNotNull
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

private const val COMMUTE_ID_LENGTH = 8

private const val SAVED_UI = "ui"
private const val ROUTE_PICKER = "routeStop"
private const val ADVISORY_LIST = "advisoryList"

/** How long a shortcut or the tile waits for the bundled timetable on a cold start. */
private const val PREPARE_TIMEOUT_MS = 3_000L

/** The service days a tapped route alert looks for a boat in, from yesterday. */
private const val NEXT_WAY_DAYS = 9

/** Out of sight this long, a picked boat is forgotten (docs/domain/leave-time.md "A picked sailing"). */
private const val PICK_AWAY_MINUTES = 5L

/** How long a boat tapped on another trip's timetable waits for that trip to be on the main screen. */
private const val TRIP_SHOWS_MS = 3_000L

/** Microdegrees in a degree. */
private const val MICRO = 1e6

/** The main screen's tabs ([AppViewModel.mainTab]). */
const val TAB_NEXT = 0
const val TAB_LIVE = 1
const val TAB_SETTINGS = 2

/** The boat the answer's likely boat leads to in Live boats. [missed]: the first live report didn't have it. */
data class SoughtBoat(
    val boat: BoatLabel,
    /** When the rider asked for it, in epoch milliseconds: a report from before then doesn't say. */
    val since: Long,
    val missed: Boolean = false,
    /** The boat's name as a shared link has it: any report whose name reads the same is it. */
    val slug: String? = null,
) {
    /** Where it is in a live report's names; null when it isn't reporting. */
    fun among(names: List<String>): Int? =
        if (slug == null) findBoat(names, boat.name) else names.indexOfFirst { boatSlug(it) == slug }.takeIf { it >= 0 }
}

/**
 * Live boats, on the answer's likely boat (`LiveBoatsScreen` picks it).
 *
 * Flow: docs/flows/live-boats.md#find-the-boat-from-the-answer
 */
fun AppViewModel.findBoat(boat: BoatLabel) {
    selectTab(TAB_LIVE)
    soughtBoat.value = SoughtBoat(boat, profile.value.now().toEpochMilli())
}

/** Live boats with nothing over it, on the boat of a shared link. */
private fun AppViewModel.openShared(link: BoatLink) {
    nav.reset()
    showRoutePicker(null)
    showAdvisoryList(false)
    sheets.close()
    val name = link.boat.split('-').joinToString(" ") { word -> word.replaceFirstChar { it.uppercase() } }
    selectTab(TAB_LIVE)
    val label = boatLabel(name, null, null, currentEngineLanguage(getApplication()))
    soughtBoat.value = SoughtBoat(label, profile.value.now().toEpochMilli(), slug = link.boat)
    sharedLink.value = link
}

@OptIn(ExperimentalCoroutinesApi::class)
@Suppress("TooManyFunctions", "LargeClass") // One entry point per screen action, as the screens call them.
class AppViewModel(
    app: Application,
    private val saved: SavedStateHandle,
) : AndroidViewModel(app) {
    private val g = app.graph

    /**
     * What undermines an armed reminder right now: sounds that can't be heard
     * (notifications off, or a blocked channel) and restricted battery use.
     */
    val gate = AndroidNotificationGate(app)

    /** viewModelScope, where a full disk (an IOException from a store) never crashes the app. */
    private val scope = CoroutineScope(viewModelScope.coroutineContext + StorageErrors)
    val profile: StateFlow<Profile> = g.profile
    val nav = Navigator()

    val settings: StateFlow<AppSettings> =
        // As the timetable names each saved terminal now (Profile.settingsData): read-time, never saved.
        profile.flatMapLatest { it.settingsData }.stateIn(viewModelScope, SharingStarted.Eagerly, AppSettings.fresh())
    val reminders: StateFlow<ReminderState> =
        profile.flatMapLatest { it.reminderStore.state }.stateIn(viewModelScope, SharingStarted.Eagerly, ReminderState())
    val snapshot: StateFlow<TimetableSnapshot> =
        profile.flatMapLatest { it.timetable.snapshot }.stateIn(viewModelScope, SharingStarted.Eagerly, g.current.timetable.snapshot.value)

    /**
     * Each terminal's driver defaults (data/DriverDefaults.kt): the usual
     * parking and the boarding-line windows, read once from the bundled
     * table whatever the location switch says. Empty until read.
     */
    val driver: StateFlow<DriverDefaults> =
        profile.flatMapLatest { g.driverDefaults(it) }.stateIn(viewModelScope, SharingStarted.Eagerly, g.driverDefaults(g.current).value)

    /** The cached advisory list and dismissals: banners only, never the answer. */
    val advisories = AdvisoryController(profile, viewModelScope, scope, g::afterDataChange)

    /**
     * The likely boats, the saved parking document and the past passenger counts, saved or the demo's.
     * The answer doesn't wait for them to be read.
     */
    val rowFacts: StateFlow<RowFacts> =
        combine(
            g.boats.sailings,
            (if (g.offersParking) g.parking.saved else flowOf(null)).onStart { emit(null) },
            profile.flatMapLatest { g.passengerCounts(it) }.onStart { emit(null) },
            ::RowFacts,
        ).stateIn(viewModelScope, SharingStarted.Eagerly, RowFacts())

    private val browse = MutableStateFlow<BrowseRoute?>(null)

    /** The boat the rider picked for the panel: in memory only, for the trip it was picked on. */
    private val picked = MutableStateFlow<PickedBoat?>(null)

    /** Sounded leave alerts whose boat the rider left for the next one: the panel no longer holds it. In memory only. */
    private val released = MutableStateFlow<Set<String>>(emptySet())
    private var hiddenAt: Instant? = null

    /** Bumped only at the instant the visible text can change (and on return, and on a clock change): no per-second ticking. */
    private val tick = MutableStateFlow(0L)

    /** Recomputes everything that depends on "now": the main screen's tick, the device clock or zone changing. */
    val clockTick: StateFlow<Long> =
        combine(tick, g.clockChanged) { t, c -> t + c }.stateIn(viewModelScope, SharingStarted.Eagerly, 0L)
    private val syncState = MutableStateFlow(false)
    private var syncJob: Job? = null

    /** A sync is running, or the bundled timetable is still being installed at startup. */
    val syncing: StateFlow<Boolean> =
        combine(syncState, g.preparing) { s, p -> s || p }.stateIn(viewModelScope, SharingStarted.Eagerly, true)
    val editing = MutableStateFlow<CommuteSettings?>(null)

    /** The main screen's tab: [TAB_NEXT] (the answer), [TAB_LIVE] (Live boats) or [TAB_SETTINGS]. */
    val mainTab = MutableStateFlow(TAB_NEXT)

    /** The rider's own view of the Live boats map, kept while the app runs; null is the whole bay. */
    val liveView = MutableStateFlow<BayView?>(null)

    /** The 3D Live boats map, kept the same way; null where there is only the 2D map. */
    val liveBay =
        if (BuildConfig.HORIZON_OS || !g.features.bay3d) {
            null
        } else {
            BayStage(
                if (variantLiveBoats == null) BayHome.Bay else BayHome.Estuary,
                BaySource(getApplication(), g.api, g.scope),
                g::elapsedMillis,
            ).also { addCloseable(it::close) }
        }

    /** The boat the answer led to, until Live boats has found it or the rider leaves the tab. */
    val soughtBoat = MutableStateFlow<SoughtBoat?>(null)

    /** The shared link the app was opened from, until the rider leaves Live boats. */
    val sharedLink = MutableStateFlow<BoatLink?>(null)

    private var showJob: Job? = null

    /** Where the rider is, for the 3D Live boats map (latitude, longitude): one fix, kept only by the map while it shows. */
    suspend fun placeOnMap(): Pair<Double, Double>? {
        val p = profile.value
        return g.here.onMap(g.locationSource(p), p::now)?.let { it.latE6 / MICRO to it.lonE6 / MICRO }
    }

    /** The answer's last fix, for the Live boats map to open on at once; null when there is none that still counts. */
    fun recentPlace(): Pair<Double, Double>? = g.here.recentOnMap(profile.value.now())?.let { it.latE6 / MICRO to it.lonE6 / MICRO }

    /**
     * Live boats hides the answer, so the trip isn't on screen there (no look is
     * recorded, no realtime poll); back on Next boat it is shown again. A show
     * still loading when the rider leaves again is cancelled, and never marks
     * the trip visible behind Live boats. Settings counts as the answer: what it
     * changes needs a fix and the latest times.
     */
    fun selectTab(tab: Int) {
        val from = mainTab.value
        if (from == tab) return
        soughtBoat.value = null
        sharedLink.value = null
        mainTab.value = tab
        // Between the answer and Settings nothing is hidden or shown again.
        if (from != TAB_LIVE && tab != TAB_LIVE) return
        showJob?.cancel()
        if (tab == TAB_LIVE) {
            trips.onHide()
            g.reviews.hidden()
            used(SharedFeature.LiveBoats)
        } else {
            showJob =
                scope.launch {
                    val p = profile.value
                    if (p.settingsNow().tripModel) trips.onShow(p)
                    if (mainTab.value == TAB_LIVE) trips.onHide()
                }
        }
    }

    private val pickingStop = MutableStateFlow(RouteStop.entries.firstOrNull { it.name == saved.get<String>(ROUTE_PICKER) })

    /** The route picker, on the stop it changes, and the notices list, over whichever screen is on top. */
    val routePicker: StateFlow<RouteStop?> = pickingStop.asStateFlow()
    val advisoryList = saved.getStateFlow(ADVISORY_LIST, false)

    /** Null closes it. */
    fun showRoutePicker(stop: RouteStop?) {
        saved[ROUTE_PICKER] = stop?.name
        pickingStop.value = stop
    }

    fun showAdvisoryList(shown: Boolean) {
        saved[ADVISORY_LIST] = shown
    }

    /** Next boat with nothing over it but, until its caller closes it, the reminder sheet. */
    private fun toAnswer() {
        nav.reset()
        selectTab(TAB_NEXT)
        showRoutePicker(null)
        showAdvisoryList(false)
    }

    val editor = SettingsEditor(g, profile, scope) { browse.value = null }
    val sheets =
        ReminderSheetController(
            g,
            profile,
            settings,
            reminders,
            scope,
            onArmed = { from, to ->
                // An alert the rider set for the trip on screen is a look that counts as a pick (memory only).
                trips.alertSet(from, to)
                recordRoute(from, to, TelemetrySource.Reminder)
                used(SharedFeature.Reminders)
            },
            // So is a trip the rider sets off on.
            onTripStarted = { from, to -> trips.alertSet(from, to) },
            hereFor = { from, to -> here.hereFor(from, to).takeUnless { main.value?.startsElsewhere(from, to) == true } },
            planOf = { from, to -> main.value?.planShown(from, to) },
            leavesFromPlace = { from, to -> main.value?.leavesFromPlace(from, to) == true },
            trips = { trips.inputs.value },
            notificationsAllowed = gate::notificationsAllowed,
            canAskNotifications = gate::canAsk,
        )

    /** The commute model on the main screen: the trip, the ask, the pick, the memory (ui/TripController.kt). */
    val trips: TripController =
        TripController(g, profile, settings, snapshot, scope) {
            val m = main.value
            val boat = m?.nextAnswer?.primary?.let { p -> m.board?.sailings?.firstOrNull { it.id == p.sailingId } }
            LookNow(
                boat?.let {
                    dev.whenboat.core.engine
                        .parseInstant(it.scheduledDeparture)
                },
                m?.est,
            )
        }

    /** Where the rider leaves from, where they go and when they need to be there (ui/EndsController.kt). */
    val ends: EndsController =
        EndsController(g, profile, settings, snapshot, { trips }, scope, { main.value }) { picked.value = null }

    /** The answer's rows or the full timetable are on screen: not Live boats, Settings and its pages, or the first run's setup. */
    private val timetableShown =
        combine(nav.stack, mainTab, trips.setup) { stack, tab, setup ->
            when (stack.last()) {
                Screen.Main -> tab == TAB_NEXT && setup == SetupUi.None
                is Screen.Timetable -> true
                is Screen.EditCommute, Screen.TripMemory -> false
            }
        }

    /** The in-memory location state and the grant: the main screen and the reminder sheet only. */
    private val hereInputs = combine(g.here.state, g.here.access, g.here.table, ::HereInputs)

    val main: StateFlow<MainUiState?> =
        combine(
            combine(profile, snapshot, settings, g.languageVersion) { p, snap, s, _ -> Triple(p, snap, s) },
            reminders,
            browse,
            combine(clockTick, rowFacts) { _, facts -> facts },
            combine(
                advisories.state,
                hereInputs,
                driver,
                trips.inputs,
                combine(picked, released, ends.inputs, ::Triple),
            ) { adv, located, d, t, boat ->
                Triple(adv, located, d) to (t to boat)
            },
        ) { (p, snap, s), r, b, facts, (rest, shown) ->
            val (t, boat) = shown
            val (adv, located, d) = rest
            val inputs =
                UiInputs(
                    snap.marked(adv),
                    s,
                    r.armed,
                    p.now(),
                    ZoneId.systemDefault().id,
                    g.clockFormat(s),
                    r.notices,
                    gate.silencedSounds(),
                    gate.backgroundRestricted(),
                    adv,
                    located,
                    driver = d,
                    trips = t,
                    // Read each time: a region change in Settings applies at the next recompute.
                    units = deviceDistanceUnits(),
                    // Read each time too: the app's language can change while the model lives.
                    words = ChromeWords.from(getApplication<Application>().resources),
                    lang = currentEngineLanguage(getApplication()),
                    picked = boat.first,
                    held = heldBoats(r.reminders, boat.second),
                    ends = boat.third,
                ).with(facts)
            mainUiState(inputs, b)
        }.stateIn(viewModelScope, SharingStarted.Eagerly, null)

    /** Location: the switch, the grant, fixes while visible, the sheet's default (in memory only). */
    val here = HereController(g, profile, settings, main, editor, scope)

    /** `Help improve WhenBoat?`, once, after the trip is set up. */
    val sharing =
        SharingPrompt(
            available = profile.map { g.sharingAvailable && it.kind == ProfileKind.Live },
            settings = profile.flatMapLatest { it.settingsData },
            age = g.age.group,
            setUp = trips.setup.map { it == SetupUi.None },
            onTrip = sheets.onTrip.map { it != null },
            scope = viewModelScope,
            update = editor::update,
        )

    init {
        // The store says the rider is under 18: an earlier yes is over.
        scope.launch {
            g.age.group.collect { group ->
                if (group == AgeGroup.Child || group == AgeGroup.Teen) {
                    editor.update { it.copy(sharing = it.sharing.after(SharingAction.Minor)) }
                }
            }
        }
        // Read once per profile, off the main thread; the main screen recomputes when they arrive.
        scope.launch { profile.collect { g.loadDriverDefaults(it) } }
        // Where the rider was, if Android ended the process while the app was in the background.
        SavedUi.decode(saved[SAVED_UI])?.let { ui ->
            nav.restore(ui.stack)
            editing.value = ui.editing
            if (ui.settingsTab) mainTab.value = TAB_SETTINGS
            ui.sheet?.let { sheets.restore(it.toState()) }
        }
        scope.launch {
            combine(nav.stack, sheets.state, editing, mainTab) { stack, sheet, draft, tab ->
                SavedUi(stack, SavedSheet.kept(sheet), draft.takeIf { stack.any { it is Screen.EditCommute } }, tab == TAB_SETTINGS)
            }.distinctUntilChanged().collect { saved[SAVED_UI] = it.encode() }
        }
        // One wake-up per text change, never a ticking loop. A clock change re-arms the wait.
        scope.launch {
            combine(main.filterNotNull().map { it.nextChange }.distinctUntilChanged(), g.clockChanged) { next, _ -> next }
                .collectLatest { next ->
                    val p = profile.value
                    if (next != null && p.appWaits) {
                        delay(Duration.between(p.now(), next).toMillis().coerceAtLeast(1))
                        tick.value++
                    }
                }
        }
        // Another trip, or the other direction: the pick goes, and isn't there on the way back.
        scope.launch {
            main.filterNotNull().mapNotNull { it.route }.collect { route ->
                if (picked.value?.on(route) == null) picked.value = null
            }
        }
        // The too-far flag for the surfaces without location: saved, refreshed or cleared after each answer.
        scope.launch { main.filterNotNull().collect { g.syncTooFarFlag(profile.value, it) } }
        // A removed reminder's notice that has ended is deleted, not only hidden.
        scope.launch { main.filterNotNull().collect { g.endNotices(profile.value) } }
        // Anonymous route counts: only in a build with the counter (none in
        // v1), then live data only, opted in, once per pair per day.
        if (g.telemetryAvailable) {
            scope.launch {
                main
                    .filterNotNull()
                    .map { m -> m.route?.let { Triple(it.from.id, it.to.id, it.source) } }
                    .distinctUntilChanged()
                    .collectLatest { r -> if (r != null) recordRoute(r.first, r.second, r.third) }
            }
        }
    }

    private suspend fun recordRoute(
        from: String,
        to: String,
        source: TelemetrySource,
    ) {
        g.recordRoute(profile.value, from, to, source)
    }

    /**
     * While the app is visible (cancelled when it stops): bring stale data up to
     * date and wait for it, then poll realtime at the pace the manifest
     * advertises and try a sync that failed again. A first launch on the bundled
     * timetable, which advertises no realtime, starts polling once the live
     * manifest says it's available.
     */
    suspend fun whileVisible() {
        val p = profile.value
        // Away for a while: the panel is about the next boat again.
        if (hiddenAt?.let { Duration.between(it, p.now()) >= Duration.ofMinutes(PICK_AWAY_MINUTES) } == true) picked.value = null
        hiddenAt = null
        // Is the saved timetable stale? Only known once it has been read.
        p.timetable.load()
        // Flow: docs/flows/store-review.md#count-the-days
        if (p.kind == ProfileKind.Live) {
            g.reviews.seen(
                p.timetable.snapshot.value
                    .today(p.now()),
                p.trips.load().askedAt,
            )
        }
        tick.value++
        // The widget's text sizes follow the system font size when it is drawn: coming back
        // from Settings → Font size, redraw it now rather than at its next change.
        WidgetUpdater.updateAll(getApplication())
        if (p.settingsNow().tripModel && mainTab.value != TAB_LIVE) {
            trips.onShow(p)
            // The rider may have opened Live boats while the trips were loading.
            if (mainTab.value == TAB_LIVE) trips.onHide()
        }
        coroutineScope {
            launch { countOnceAgeIsKnown(p) }
            // Location: a fix on show when there's no usable band, then one before each band expires.
            launch { here.whileVisible(p) }
            // Advisories: as the view becomes visible (if the last try was ≥ 60 s ago), then every 5 minutes.
            launch { advisories.pollWhileVisible(p) }
            // Likely boats: only while a timetable is on screen, and never beside demo data.
            if (g.offersLikelyBoats && p.kind == ProfileKind.Live) launch { g.boats.askWhile(timetableShown) }
            launch { g.askForParking(p, timetableShown) }
            launch { g.askForPassengerCounts(p, timetableShown) }
            VisibleRefresh(
                source = p.timetable,
                needsSync = {
                    p.kind == ProfileKind.Live &&
                        p.timetable.snapshot.value
                            .isStale(p.now())
                },
                sync = { syncNow().join() },
                afterRealtime = { g.afterDataChange(p) },
                answerShown = mainTab.map { it != TAB_LIVE },
                connected = getApplication<Application>().online(),
            ).run()
        }
    }

    /**
     * The app came forward: that is an open, and the widget, location and route alerts count as used while they are on.
     * The store's answer about age can come after the screen; nothing is counted if the app is hidden by then.
     */
    private suspend fun countOnceAgeIsKnown(p: Profile) {
        g.age.group.first { it != AgeGroup.Unanswered }
        used(SharedFeature.Open)
        used(SharedFeature.OpenMonth)
        if (WidgetUpdater.placed(getApplication())) used(SharedFeature.Widget)
        if (g.locationInUse(p)) used(SharedFeature.Location)
        if (g.routeAlerts.inUse()) used(SharedFeature.RouteAlerts)
    }

    /** The app went to the background: like Apple, it comes back to the commute, not a pair browsed earlier. */
    fun onBackground() {
        // A show still loading never marks the trip visible once the app is in the background.
        showJob?.cancel()
        trips.onHide()
        g.reviews.hidden()
        sharing.left()
        hiddenAt = profile.value.now()
        if (settings.value.commutes.isNotEmpty() || settings.value.tripModel) browse.value = null
    }

    /** Starts a sync (or joins the one running). */
    fun syncNow(): Job {
        syncJob?.takeIf { it.isActive }?.let { return it }
        return scope
            .launch {
                syncState.value = true
                try {
                    val p = profile.value
                    if (p.kind == ProfileKind.Live) g.liveSync() else g.afterDataChange(p)
                } finally {
                    syncState.value = false
                }
            }.also { syncJob = it }
    }

    /** The panel shows [sailingId] of the trip on screen, or the next boat again (null). */
    fun showBoat(sailingId: String?) {
        val route = main.value?.route
        if (sailingId == null) {
            released.value +=
                reminders.value.reminders
                    .filter { it.sounded }
                    .map { it.key }
        }
        picked.value = if (sailingId == null || route == null) null else PickedBoat(route.from.id, route.to.id, sailingId)
    }

    private val panelAsk = MutableStateFlow(false)

    /** A tapped row's boat is in the panel, which the main screen still has to bring into view. */
    val panelAsked: StateFlow<Boolean> = panelAsk.asStateFlow()

    fun panelInView() {
        panelAsk.value = false
    }

    /**
     * A tap on a sailing's row, on the main screen or in the full timetable:
     * its boat shows in the panel. The one already there stays, and is no
     * pick of its own. Another trip's boat (the timetable of a tapped alert)
     * brings its trip to the main screen.
     */
    fun onRow(
        from: String,
        to: String,
        sailingId: String,
    ) {
        fun MainUiState.onTrip() = route?.let { it.from.id == from && it.to.id == to } == true
        panelAsk.value = true
        val m = main.value
        if (m?.onTrip() == true) {
            if (m.answer?.leavingFor != sailingId) showBoat(sailingId)
            return
        }
        setBrowse(BrowseRoute(from, to))
        scope.launch {
            val shown = withTimeoutOrNull(TRIP_SHOWS_MS) { main.filterNotNull().first { it.onTrip() } }
            if (shown != null && shown.answer?.leavingFor != sailingId) showBoat(sailingId)
        }
    }

    fun openTimetable() {
        val m = main.value?.route ?: return
        // Opening the timetable is acting on the trip on screen: the look counts at once.
        trips.actedOn()
        nav.push(Screen.Timetable(m.from.id, m.to.id, null))
        used(SharedFeature.Timetable)
    }

    /** Counted once a day, if the rider shares feature counts. */
    fun used(feature: SharedFeature) = g.used(profile.value, feature)

    fun openEditor(id: String?) {
        val snap = snapshot.value
        editing.value = settings.value.commutes.firstOrNull { it.id == id } ?: run {
            val home = snap.terminal("alameda-seaplane") ?: snap.terminals.firstOrNull()
            CommuteSettings(
                id = "c" + UUID.randomUUID().toString().take(COMMUTE_ID_LENGTH),
                name = "",
                region = snap.region,
                home = home?.id.orEmpty(),
                work = home?.destinations?.firstOrNull().orEmpty(),
            )
        }
        nav.push(Screen.EditCommute(id))
    }

    /** With a commute: a manual flip until the next window end. Browsing: swap the pair. */
    fun flipDirection() {
        val route = main.value?.route ?: return
        if (route.trip != null) {
            // The commute model: the way back is a pick, shown and remembered at once.
            browse.value = null
            trips.pick(TripPair(route.to.id, route.from.id))
        } else {
            flipCommute(route)
        }
    }

    private fun flipCommute(route: RouteContext) {
        val choice = route.choice
        val commute = route.commute
        if (browse.value != null || choice == null || commute == null) {
            setBrowse(BrowseRoute(route.to.id, route.from.id))
            return
        }
        val now = profile.value.now()
        val flipped = if (choice.direction == Direction.Morning) Direction.Evening else Direction.Morning
        editor.update { s ->
            if (choice.overridden) {
                s.copy(overrides = s.overrides - commute.id)
            } else {
                s.copy(overrides = s.overrides + (commute.id to Override(flipped, now.toEpochMilli())))
            }
        }
        // The rider did what "Evening commute" / "Morning commute" does: launchers rank it.
        Shortcuts.reportUsed(getApplication(), Shortcuts.idFor(flipped))
    }

    /**
     * The main screen's `Getting there` row (docs/design/mode-picker.md):
     * Settings' write, and FROM (the route on screen's) back to WhenBoat's
     * estimate for any choice but `Custom time`.
     */
    fun chooseGettingThere(choice: GettingThere) =
        trips.gettingThere(
            choice,
            main.value
                ?.route
                ?.from
                ?.id,
        )

    /** The row's `Time to {FROM}` dialog: FROM's typed minutes, as Settings' `Time to` row writes them. */
    fun typeTimeToFrom(minutes: Int) {
        main.value
            ?.route
            ?.from
            ?.id
            ?.let { trips.typedMinutes(it, minutes) }
    }

    /**
     * Viewing another pair never touches armed reminders. Only a pair the
     * timetable serves and this product shows ([BrowseRoute.inProduct]) is taken, and
     * saved when there's no commute.
     */
    fun setBrowse(
        route: BrowseRoute?,
        loaded: AppSettings = settings.value,
    ) {
        if (route != null && !shows(route)) return
        if (loaded.tripModel) {
            // The commute model: a pair the rider chose is a pick (it wins until it lapses), never a session-only view.
            browse.value = null
            if (route != null) trips.pick(TripPair(route.from, route.to))
            return
        }
        browse.value = route
        if (route != null && loaded.commutes.isEmpty()) {
            editor.update { it.copy(browse = it.browse.copy(from = route.from, to = route.to)) }
        }
    }

    /**
     * A deep link, a notification, the widget, a shortcut or the tile. On a cold
     * start the screen's flows still hold defaults, so this waits for the stored
     * settings, reminders and the (bundled) timetable before deciding anything.
     * Links naming a date or terminals the timetable doesn't have, or a pair
     * this product doesn't show (Woodstock: anything but the shuttle), are ignored.
     */
    fun handleLink(uri: Uri): Job? {
        val link = DeepLink.parse(uri) ?: return null
        return scope.launch {
            awaitPrepared()
            when (link) {
                is DeepLink.Board -> showBoard(link)
                is DeepLink.Sailing -> showSailing(link.id)
                is DeepLink.Commute -> showCommute(link.direction)
                is DeepLink.Remind -> remind(link.sailingId)
                is DeepLink.Boat -> openShared(link.link)
            }
        }
    }

    private suspend fun awaitPrepared() {
        withTimeoutOrNull(PREPARE_TIMEOUT_MS) { g.preparing.first { !it } }
    }

    private suspend fun showBoard(link: DeepLink.Board) {
        val s = profile.value.settingsNow()
        val route = BrowseRoute(link.from, link.to)
        if (link.eitherWay) return showEitherWay(route, s)
        if (!shows(route)) return
        toAnswer()
        // A widget's own link shows the trip the app chooses (location included): tapping a widget is never a pick.
        val automatic = if (s.tripModel) link.auto else isAutomaticCommuteRoute(link, s)
        setBrowse(route.takeUnless { automatic }, s)
    }

    /**
     * A route alert's tap: the main screen with its banner, on the way the
     * rider is already shown when it runs between the same two terminals, else
     * the way whose boat leaves next.
     * Flow: docs/flows/route-alerts.md#open-the-route
     */
    private suspend fun showEitherWay(
        route: BrowseRoute,
        s: AppSettings,
    ) {
        val first = nextWay(route)
        val ways = listOf(first, BrowseRoute(first.to, first.from))
        val served = ways.firstOrNull(::shows) ?: return
        toAnswer()
        advisories.fetchNow()
        if (withTimeoutOrNull(PREPARE_TIMEOUT_MS) { ridersRoute(s) } !in ways) setBrowse(served, s)
    }

    /**
     * The rider's route once it is known. The main screen shows the default
     * pair while the trip is still being read, which is nobody's route.
     */
    private suspend fun ridersRoute(s: AppSettings): BrowseRoute? {
        if (!s.tripModel) return main.mapNotNull { it?.route }.first().let { BrowseRoute(it.from.id, it.to.id) }
        val trip = trips.choice.filterNotNull().first()
        return trip.from?.let { from -> trip.to?.let { BrowseRoute(from, it) } }
    }

    private fun nextWay(route: BrowseRoute): BrowseRoute {
        val snap = snapshot.value
        val now = profile.value.now()

        // Yesterday's service day too: its last boats can leave after midnight.
        fun boats(
            from: String,
            to: String,
        ) = snap.board(from, to, DateWindow(addDays(snap.today(now), -1), NEXT_WAY_DAYS), now)?.sailings.orEmpty()
        val pair = RoutePair.of(route.from, route.to)
        val (from, to) = routeAlertWay(pair, boats(pair.a, pair.b), boats(pair.b, pair.a), now)
        return BrowseRoute(from, to)
    }

    /**
     * The `morning` / `evening` shortcuts. In the commute model (`Your trip` /
     * `Your way back`, commute-model.md "Other features") they are picks of
     * the first trip (the seed: the rider's own pick in setup, or the migrated
     * commute) and its reverse. With no seed they open the trip the app
     * chooses, never a pair nobody chose. Without the commute model: the
     * default commute in that direction, like the flip button.
     */
    @Suppress("ReturnCount") // The commute model's pick, a commute model with no seed, then no commute yet.
    private suspend fun showCommute(direction: Direction) {
        toAnswer()
        browse.value = null
        sheets.close()
        val p = profile.value
        val s = p.settingsNow()
        if (s.tripModel) {
            val seed = s.seed ?: return
            trips.pick(if (direction == Direction.Morning) TripPair(seed.from, seed.to) else TripPair(seed.to, seed.from))
            Shortcuts.reportUsed(getApplication(), Shortcuts.idFor(direction))
            return
        }
        if (p.settingsNow().defaultCommute == null) {
            openEditor(null)
            return
        }
        p.settings.update { withDirection(it, p.timetable.snapshot.value.timeZone, direction, p.now()) }
        Shortcuts.reportUsed(getApplication(), Shortcuts.idFor(direction))
    }

    /**
     * "Remind me for the next boat" and the tile: the reminder sheet for
     * [sailingId], or for the boat the main screen answers with, over the main
     * screen. Nothing is armed until the rider taps "Set leave alert". With no
     * boat to catch, the main screen's honest answer is all that shows.
     */
    private suspend fun remind(sailingId: String?) {
        val p = profile.value
        if (sailingId != null && !servesSailing(sailingId)) return
        toAnswer()
        browse.value = null
        sheets.close()
        // A cold start: read the stores, not the screen's defaults.
        val s = p.settingsNow()
        val r = p.reminderStore.current()
        val inputs =
            UiInputs(
                p.timetable.snapshot.value
                    .marked(p.advisories.current()),
                s,
                r.armed,
                p.now(),
                ZoneId.systemDefault().id,
                g.clockFormat(s),
                driver = g.loadDriverDefaults(p),
                lang = currentEngineLanguage(getApplication()),
                // The tile and the shortcut read the decision, as the tile itself shows it; the main screen's own
                // choice only while it is on screen.
                trips =
                    if (s.tripModel) {
                        g
                            .tripsInputs(
                                p,
                                s,
                            ).copy(choice = trips.choice.value?.takeIf { trips.isVisible })
                    } else {
                        TripsInputs()
                    },
            )
        // With a hold in memory for this route: the first sailing catchable under the sheet's own default.
        val choice = here.remindChoice(inputs, sailingId)
        val typed = sailingId ?: mainUiState(inputs, null).answer?.primary?.sailingId
        val id = choice.sailingId ?: typed
        val parts = id?.let(DeepLink::sailingParts) ?: return
        sheets.open(parts.from, parts.to, parts.date, id, s, r.armed, choice.here, chosenByLocation = id != typed)
        Shortcuts.reportUsed(getApplication(), Shortcuts.REMIND_NEXT)
    }

    /** A widget link to the default commute's current direction shows the normal commute view. */
    private fun isAutomaticCommuteRoute(
        link: DeepLink.Board,
        s: AppSettings,
    ): Boolean {
        val commute = s.defaultCommute?.takeIf { it.id == link.commute } ?: return false
        val choice = chooseDirection(commute.toCommute(snapshot.value.timeZone), profile.value.now(), s.overrides[commute.id])
        return choice.from == link.from && choice.to == link.to
    }

    /** A pair the timetable serves and this product shows. */
    private fun shows(route: BrowseRoute): Boolean = snapshot.value.serves(route) && route.inProduct()

    private fun servesSailing(sailingId: String): Boolean =
        DeepLink.sailingParts(sailingId)?.let { shows(BrowseRoute(it.from, it.to)) } == true

    /**
     * On my way from a notification action (the non-exported alias only, never
     * a link): the trip for the countdown's boat, or [reminderKey]'s alert's.
     * The app is visible, so its location service may start.
     */
    fun onMyWay(
        profileKey: String?,
        reminderKey: String?,
    ) {
        scope.launch {
            awaitPrepared()
            val p = g.profileFor(profileKey)?.takeIf { it === g.current } ?: return@launch
            // The answer, wherever the app was: it shows the trip and `Stop`, also when another trip already runs.
            toAnswer()
            sheets.close()
            val stored = p.reminderStore.current()
            // The same mode rule as the sheet and iOS: the settings at the tap.
            g.onTheWay.start(p, reminderKey = reminderKey)
            // The alert's own trip is on screen, a pick like any opened alert's, with its boat in the panel.
            stored.reminders.firstOrNull { it.key == reminderKey }?.let {
                holdAgain(setOf(it.key))
                setBrowse(BrowseRoute(it.fromId, it.toId), p.settingsNow())
            }
            sheets.readLockScreen()
        }
    }

    /** The panel is about the boat of a sounded alert again, whatever was picked since. */
    private fun holdAgain(keys: Set<String>) {
        released.value -= keys
        picked.value = null
    }

    /** Woodstock's `Show on Lock Screen` under the answer: the next shuttle and the one after (decision 13a; built but off). */
    @Suppress("ReturnCount") // No answer, no primary, no route: nothing to show.
    fun showNextOnLockScreen() {
        if (!LiveFeatures.WOODSTOCK_COUNTDOWN) return
        val m = main.value ?: return
        val primary = m.nextAnswer?.primary ?: return
        val route = m.route ?: return
        scope.launch {
            val p = profile.value
            val s = p.settingsNow()
            val (plan, _) = planFor(s, route.from.id, route.to.id, p.now(), p.timetable.snapshot.value.timeZone)
            g.showOnLockScreen(LiveStart(route.from.id, route.to.id, primary.sailingId, plan.accessMinutes, plan.marginMinutes))
            sheets.readLockScreen()
        }
    }

    /** A boat offered in a notice: the full timetable at its row, with its reminder sheet pre-filled from the stores. */
    fun openSailing(sailingId: String) {
        scope.launch { showSailing(sailingId, withSheet = true) }
    }

    /**
     * The full timetable at the sailing's row, over the answer. The panel
     * behind it holds the boat of an alert that has sounded again, whatever
     * was picked since.
     */
    private suspend fun showSailing(
        sailingId: String,
        withSheet: Boolean = false,
    ) {
        val p = profile.value
        val parts = DeepLink.sailingParts(sailingId)?.takeIf { servesSailing(sailingId) } ?: return
        // The timetable over the answer, never over another tab.
        toAnswer()
        val s = p.settingsNow()
        val stored = p.reminderStore.current()
        val sounded = stored.reminders.filter { it.sounded && it.sailingId == sailingId }.map { it.key }
        if (sounded.isNotEmpty()) holdAgain(sounded.toSet())
        // A notification for a sailing is an explicit open of its pair: a pick, even of the trip already shown.
        if (s.tripModel) trips.pick(TripPair(parts.from, parts.to))
        nav.reset(Screen.Timetable(parts.from, parts.to, parts.date, focus = sailingId))
        if (withSheet) sheets.open(parts.from, parts.to, parts.date, sailingId, s, stored.armed) else sheets.close()
    }
}
