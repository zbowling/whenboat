// "On my way" (docs/domain/live-activity.md, layer 2): a trip the rider
// started, for one dated sailing, shown the whole time by one notification.
// Without location it says `You have` to be-there-by, then `Departs in`. With
// location (WhenBoat only, the switch on, a precise grant, walk or drive,
// exact alarms allowed) each fix gives one claim: `On track for`, `Might
// make`, `Can't walk to … in time` (after two precise fixes that agree, with
// one alert per trip) or `You're at the terminal`. Every word is :core
// liveContent's.
//
// The trip lives in this process's memory: its follow, the bands and the
// pending "can't" are never written anywhere, logged or sent, and nothing
// restores a trip with location after the process ends (the plain countdown
// comes back). A trip started without location is noted in the countdown's
// session (only the instant On my way was tapped) so a look after a process
// death still shows it. Location runs only inside TripService (a `location`
// foreground service), started from the visible app, and stops at the gate.
package dev.whenboat.app.live

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import dev.whenboat.app.AppGraph
import dev.whenboat.app.Profile
import dev.whenboat.app.ProfileKind
import dev.whenboat.app.R
import dev.whenboat.app.Variant
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.here.FIX_TIMEOUT
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.here.LocationUpdates
import dev.whenboat.app.reminders.AndroidNotificationGate
import dev.whenboat.app.reminders.Channels
import dev.whenboat.app.reminders.LiveNotification
import dev.whenboat.app.reminders.LivePost
import dev.whenboat.app.reminders.LiveSession
import dev.whenboat.app.reminders.LiveStart
import dev.whenboat.app.reminders.LiveUpdate
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.currentPair
import dev.whenboat.app.settings.gettingThereFrom
import dev.whenboat.app.settings.locationSwitchOn
import dev.whenboat.app.settings.typedTime
import dev.whenboat.core.engine.Band
import dev.whenboat.core.engine.Fix
import dev.whenboat.core.engine.HereStatus
import dev.whenboat.core.engine.LiveBand
import dev.whenboat.core.engine.LiveContent
import dev.whenboat.core.engine.LiveFace
import dev.whenboat.core.engine.LiveFollow
import dev.whenboat.core.engine.LiveHere
import dev.whenboat.core.engine.LiveLine
import dev.whenboat.core.engine.LiveMemory
import dev.whenboat.core.engine.LiveResult
import dev.whenboat.core.engine.LiveSettings
import dev.whenboat.core.engine.LiveStatus
import dev.whenboat.core.engine.LiveTrip
import dev.whenboat.core.engine.OffReason
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.TravelDemo
import dev.whenboat.core.engine.TravelLookup
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.TravelTuning
import dev.whenboat.core.engine.TripCheckInput
import dev.whenboat.core.engine.TripPair
import dev.whenboat.core.engine.TripStopped
import dev.whenboat.core.engine.evaluate
import dev.whenboat.core.engine.liveContent
import dev.whenboat.core.engine.paceBand
import dev.whenboat.core.engine.travelBand
import dev.whenboat.core.engine.tripCheck
import dev.whenboat.core.engine.tripCheckRule
import dev.whenboat.core.model.DepartureBoard
import dev.whenboat.core.model.TravelTable
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.time.Duration
import java.time.Instant

/** The engine evaluates at most once every 20 s (the `agrees` spacing). */
private const val EVALUATE_SPACING_MILLIS = 20_000L

@Suppress("TooManyFunctions", "LargeClass") // One entry point per event a trip answers, as the page lists them.
class LiveTrips(
    private val app: Context,
    private val graph: AppGraph,
    /** The platform's continuous fixes for the live profile; the demo never reaches the OS. */
    private val updates: LocationUpdates,
) {
    /** What runs, in memory only. */
    private data class Running(
        /** This trip, whichever boat it follows by now. */
        val id: Long,
        val profile: String,
        val session: LiveSession,
        val mode: TravelMode,
        val follow: LiveFollow,
        val memory: LiveMemory = LiveMemory(),
        val here: LiveHere? = null,
        /** The last band found for each end (`agrees` reads it). */
        val previous: Band? = null,
        val previousOther: Band? = null,
        val lastEvaluated: Long? = null,
        /** What the notification shows now (compared without the compact timer's start). */
        val shown: Any? = null,
        val notification: Notification? = null,
        /** The posted face's `staleAt` and its fallback: what the notification must show from then (iOS's staleDate). */
        val staleSwitch: Pair<Instant, LiveFace>? = null,
        /** Location runs (the service and its updates). */
        val locating: Boolean = false,
        /** The trip ever had location: then nothing of it is written down. */
        val everLocated: Boolean = false,
        val departure: Instant? = null,
        val ferry: LiveLine? = null,
    ) {
        override fun toString(): String = "Running(redacted)"
    }

    private val lock = Mutex()
    private val followed = MutableStateFlow<String?>(null)

    /** Also follows in-memory changes during a located trip, including a stop from the notification. */
    val sailing = followed.asStateFlow()

    private var lastId = 0L
    private val identified = MutableStateFlow<Long?>(null)

    /** The running trip, the same for as long as it runs: its boat can change, so [stop] is given this. */
    val trip = identified.asStateFlow()

    private val named = MutableStateFlow<LiveLine?>(null)

    /** The trip's boat as its notification names it (`5:20 ferry`), for a panel that shows another one. */
    val ferry = named.asStateFlow()

    private val held = MutableStateFlow<TripPair?>(null)

    /**
     * The running trip's two terminals, which the main screen keeps until it ends; null with none running.
     * Flow: docs/flows/trip.md#keep-a-trip-in-progress
     */
    val pair = held.asStateFlow()

    private var running: Running? = null
        set(value) {
            field = value
            identified.value = value?.id
            held.value = value?.session?.let { TripPair(it.fromId, it.toId) }
            followed.value = value?.follow?.sailingId
            named.value = value?.ferry
            if (value == null) graph.reviews.tripEnded()
        }
    private var stopUpdates: AutoCloseable? = null
    private var demoFixes: Job? = null

    /** A trip owns the live notification now. */
    val active: Boolean get() = running != null

    /** The trip has its own channel, which can be blocked even when the app can post. */
    fun channelEnabled(): Boolean =
        app.getSystemService(NotificationManager::class.java).getNotificationChannel(Channels.ON_MY_WAY)?.importance !=
            NotificationManager.IMPORTANCE_NONE

    /** The notification the location service must show the moment it starts; null when no trip wants one. */
    fun foregroundNotification(): Notification? = running?.takeIf { it.locating }?.notification

    /**
     * On my way: the answer or reminder sheet button ([start]), or the countdown's or
     * the leave alert's notification action ([reminderKey], or neither for the
     * countdown). Only ever called from the visible app: a URL, a widget, the
     * tile, a worker or a receiver never starts one (LiveTripSourceTest).
     * One branch per countdown or alert a trip starts from, as the page lists them.
     * Flow: docs/flows/live-countdown.md#start-a-trip
     */
    @Suppress("CyclomaticComplexMethod", "ReturnCount", "LongMethod")
    suspend fun start(
        p: Profile,
        start: LiveStart? = null,
        reminderKey: String? = null,
        fromAnswer: Boolean = false,
    ): Boolean {
        if (!Variant.onMyWay || active || !channelEnabled()) return false
        // Notifications not allowed (after the ask): the trip could never be shown, so nothing changes. The
        // countdown stays, as on iOS, where On my way isn't offered without Live Activities.
        if (!AndroidNotificationGate(app).notificationsAllowed()) return false
        val now = p.now()
        val existing = p.live.current()?.takeIf { it.dismissAt == null && !it.onTrip }
        val session =
            when {
                start != null && existing?.picked == start.sailingId -> {
                    existing.copy(
                        accessMinutes = start.accessMinutes,
                        marginMinutes = start.marginMinutes,
                        mode = start.mode.wire,
                        fromPlace = start.fromPlace,
                    )
                }

                start != null -> {
                    LiveUpdate.linkSession(start)
                }

                reminderKey != null && existing?.reminderKey == reminderKey -> {
                    existing
                }

                reminderKey != null -> {
                    p.reminderStore
                        .current()
                        .reminders
                        .firstOrNull { it.key == reminderKey }
                        ?.let(LiveUpdate::alertSession)
                }

                else -> {
                    existing
                }
            } ?: return false
        if (fromPlace(p, start, session)) return false
        val s = p.settingsNow()
        // One rule for every entry point, as on iOS: the settings at the tap.
        val mode =
            liveTripMode(s.gettingThereFrom(session.fromId).wire, s.typedTime(session.fromId)?.ownTime == true)
        val locate = canLocate(p, s, mode)
        val follow = session.liveFollow(trip = null).copy(trip = LiveTrip(now, located = locate))
        val noted = session.copy(mode = mode.wire, onTrip = true, tripStartedAt = if (locate) null else now.toEpochMilli())
        lock.withLock {
            // A trip may have started while the answer was asking for notification permission.
            if (running != null || graph.current !== p || !channelEnabled()) return false
            // Only when the engine offers it: never for a boat that won't sail, or beyond the 90-minute horizon.
            // The trip's first look reads this same timetable, so a newer one can't move it to another boat here.
            val snapshot = p.timetable.snapshot.value
            if (!offersOnMyWay(p, snapshot, session, mode, now, start?.sailingId.takeIf { fromAnswer })) return false
            // One countdown at a time: the trip takes the place of whichever is up, also another boat's.
            listOfNotNull(session, p.live.current()).forEach { LiveUpdate.cancelCountdown(app, it.notificationId) }
            graph.tripChecks.dismiss()
            p.live.set(noted)
            close()
            running =
                Running(
                    id = ++lastId,
                    profile = p.kind.key,
                    session = noted,
                    mode = mode,
                    follow = follow,
                    here = if (locate) LiveHere(mode, HereStatus.Pending) else null,
                    locating = locate,
                    everLocated = locate,
                )
            look(p, now, snapshot)
        }
        if (locate) startLocation(p, mode)
        graph.leftFor(p, session.fromId)
        return true
    }

    /**
     * The trip was set from a saved place: a trip follows the rider from where
     * they are, so none starts, whichever button asked. An alert or a
     * countdown set from where they were stays able to start one, whatever the
     * screen says now.
     */
    private suspend fun fromPlace(
        p: Profile,
        start: LiveStart?,
        session: LiveSession,
    ): Boolean =
        start?.fromPlace
            ?: p.reminderStore
                .current()
                .reminders
                .firstOrNull { it.key == session.reminderKey }
                ?.fromPlace
            ?: session.fromPlace

    /** The engine's `offers.onMyWay` for [session]'s boat now, as the sheet offers it. */
    @Suppress("LongParameterList") // The engine's inputs.
    private suspend fun offersOnMyWay(
        p: Profile,
        snapshot: TimetableSnapshot,
        session: LiveSession,
        mode: TravelMode,
        now: Instant,
        expectedSailing: String?,
    ): Boolean {
        val s = p.settingsNow()
        val settings =
            LiveUpdate.settings(
                session.accessMinutes,
                session.marginMinutes,
                mode,
                s,
                graph.clockFormat(s),
                graph.engineLanguage(),
            )
        val reminders = p.reminderStore.current().reminders
        val follow = session.liveFollow(trip = null)
        val r = LiveUpdate.evaluate(session, follow, snapshot, reminders, now, settings)
        if (r.status != LiveStatus.Show || r.content?.face?.onMyWay != true) return false
        // Starting a trip can undo a last-call switch, but must never send the answer to a replacement boat.
        return expectedSailing == null ||
            LiveUpdate
                .evaluate(
                    session,
                    follow.copy(trip = LiveTrip(now, located = false)),
                    snapshot,
                    reminders,
                    now,
                    settings,
                ).let { it.status == LiveStatus.Show && it.follow.sailingId == expectedSailing }
    }

    /**
     * Runs [block] with the trip to itself. A trip that ended in it frees the
     * place on the Lock Screen, so the countdown looks whether an alert's turn has come.
     */
    private suspend fun during(block: suspend () -> Unit) {
        val before = running
        lock.withLock { block() }
        if (before != null && running == null) profileOf(before)?.let { graph.refreshLiveUpdate(it) }
    }

    /**
     * A data change, an alarm or the app opening: the trip (if any) looks again. True when a trip owns the
     * notification; false once this look has ended it.
     */
    suspend fun refresh(p: Profile): Boolean =
        lock.withLock {
            val r = running
            if (r != null) return@withLock r.profile == p.kind.key && look(p, p.now()).let { running != null }
            val session = p.live.current()?.takeIf { it.onTrip } ?: return@withLock false
            val startedAt = session.tripStartedAt
            if (startedAt == null || !Variant.onMyWay) {
                // A trip with location is never restored after its process ended, and no trip is where On my way
                // is off (a phone build's trip left in storage under the Horizon OS build): the countdown comes back.
                cancelNotification()
                // Without its start the countdown that comes back follows no trip (liveFollow).
                p.live.set(session.copy(onTrip = false, tripStartedAt = null))
                return@withLock false
            }
            running =
                Running(
                    id = ++lastId,
                    profile = p.kind.key,
                    session = session,
                    mode = TravelMode.of(session.mode) ?: TravelMode.Walk,
                    follow = session.liveFollow(),
                )
            look(p, p.now())
            running != null
        }

    /** An alarm, the screen coming on, a channel or app block change: the gate, then the content. */
    suspend fun tick() {
        val p = profileOf(running) ?: return
        during {
            val r = running ?: return@during
            if (r.locating) gate(p, r, p.now())?.let { applyGate(p, it) }
            if (running != null) look(p, p.now())
        }
    }

    /** One fix from the trip's location (TripService or the demo): the gate first, then at most one evaluation per 20 s. */
    suspend fun onFix(fix: Fix?) {
        val p = profileOf(running) ?: return
        during {
            val r = running?.takeIf { it.locating } ?: return@during
            val now = p.now()
            gate(p, r, now)?.let { stop ->
                applyGate(p, stop)
                if (running != null) look(p, now)
                return@during
            }
            if (fix == null) return@during
            val elapsed = graph.elapsedMillis()
            if (r.lastEvaluated != null && elapsed - r.lastEvaluated < EVALUATE_SPACING_MILLIS) return@during
            running = withBands(p, r, fix, now).copy(lastEvaluated = elapsed)
            look(p, now)
        }
    }

    /** `Stop` (the notification's action) or the rider swiping it away: location stops and the trip ends. */
    suspend fun stop(expectedTrip: Long? = null) {
        during {
            val r = running ?: return@during
            if (expectedTrip != null && r.id != expectedTrip) return@during
            val p = profileOf(r)
            close()
            TripService.finish(keepNotification = false)
            cancelNotification()
            running = null
            p?.let {
                cancelCheck(it, r)
                endSession(it, r)
            }
        }
    }

    /** The location service couldn't start (Android refused it): the trip carries on without location. */
    suspend fun foregroundRefused() {
        val p = profileOf(running) ?: return
        during {
            if (running?.locating != true) return@during
            withoutLocation()
            look(p, p.now())
        }
    }

    /** Reset, or leaving the demo: no trip survives its data. */
    suspend fun clear() {
        lock.withLock {
            close()
            TripService.finish(keepNotification = false)
            cancelNotification()
            graph.tripChecks.cancel()
            graph.tripChecks.dismiss()
            running = null
        }
    }

    // ── Location ──

    /** The switch, and in the commute model this device's answered setup ask ([locationSwitchOn]). */
    private suspend fun locationOn(
        p: Profile,
        s: AppSettings,
    ): Boolean = s.locationSwitchOn(p.trips.load().askedAt)

    /** With location only when every condition of the gate already holds (else a trip without location). */
    private suspend fun canLocate(
        p: Profile,
        s: AppSettings,
        mode: TravelMode,
    ): Boolean =
        mode.estimated &&
            locationOn(p, s) &&
            graph.here.refreshAccess() == LocationAccess.Precise &&
            exactAllowed() &&
            AndroidNotificationGate(app).notificationsAllowed() &&
            (p.kind == ProfileKind.Live || p.kind == ProfileKind.Demo)

    private fun exactAllowed(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S || app.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()

    /** The live profile: the location service, then the platform's updates once it's in the foreground. The demo: injected fixes. */
    private fun startLocation(
        p: Profile,
        mode: TravelMode,
    ) {
        if (p.kind == ProfileKind.Demo) {
            demoFixes =
                graph.scope.launch {
                    val source = graph.locationSource(p)
                    while (isActive && running?.locating == true) {
                        onFix(source.currentFix(mode, p::now, FIX_TIMEOUT))
                        delay(EVALUATE_SPACING_MILLIS)
                    }
                }
            return
        }
        try {
            ContextCompat.startForegroundService(app, Intent(app, TripService::class.java))
        } catch (_: IllegalStateException) {
            graph.scope.launch { foregroundRefused() }
        }
    }

    /** The service is in the foreground: the updates start now (never before, never without it). */
    fun foregroundStarted() {
        val r = running?.takeIf { it.locating } ?: return
        val p = profileOf(r) ?: return
        stopUpdates?.close()
        stopUpdates = updates.start(r.mode, p::now) { fix -> graph.scope.launch { onFix(fix) } }
        if (stopUpdates == null) graph.scope.launch { foregroundRefused() }
    }

    private fun close() {
        stopUpdates?.close()
        stopUpdates = null
        demoFixes?.cancel()
        demoFixes = null
    }

    /** Location stops; the notification stays (DETACH) and the trip goes on without it. */
    private fun withoutLocation() {
        close()
        TripService.finish(keepNotification = true)
        running =
            running?.let { r ->
                r.copy(locating = false, here = null, follow = r.follow.copy(trip = r.follow.trip?.copy(located = false)))
            }
    }

    private suspend fun gate(
        p: Profile,
        r: Running,
        now: Instant,
    ): GateStop? {
        val nm = app.getSystemService(NotificationManager::class.java)
        val trip = r.follow.trip ?: return GateStop.NotLocated
        return tripGate(
            GateInputs(
                notificationPosted = nm.activeNotifications.any { it.tag == null && it.id == NOTIFICATION_ID },
                channelBlocked = !channelEnabled(),
                notificationsEnabled = AndroidNotificationGate(app).notificationsAllowed(),
                located = trip.located && r.locating,
                stopped = trip.stopped != null,
                now = now,
                departure = r.departure ?: Instant.MAX,
                startedAt = trip.startedAt,
                switchOn = locationOn(p, p.settings.current()),
                precise = graph.here.refreshAccess() == LocationAccess.Precise,
                exactAlarms = exactAllowed(),
            ),
        )
    }

    private suspend fun applyGate(
        p: Profile,
        stop: GateStop,
    ) {
        val r = running ?: return
        if (stop.endsTrip) {
            close()
            TripService.finish(keepNotification = false)
            cancelNotification()
            running = null
            cancelCheck(p, r)
            endSession(p, r)
        } else {
            withoutLocation()
        }
    }

    /** travelBand for each end of the trip, with the three outputs the claim reads (paceBand). */
    private suspend fun withBands(
        p: Profile,
        r: Running,
        fix: Fix,
        now: Instant,
    ): Running {
        val table = graph.travelTable(p).table()
        val (from, to) =
            p.timetable.snapshot.value
                .currentPair(r.session.fromId, r.session.toId)

        // Only the last usable band agrees (travel-time.md): one older than maxAge says nothing, as on iOS.
        fun usable(b: Band?) = b?.takeIf { Duration.between(it.observedAt, now) <= TravelTuning.maxAge(r.mode) }
        val main = band(table, from, r.mode, fix, now, usable(r.previous))
        val other = band(table, to, r.mode, fix, now, usable(r.previousOther))
        val here =
            LiveHere(
                mode = r.mode,
                status = if (main.live != null) HereStatus.Band else HereStatus.Off,
                offReason = main.off,
                band = main.live,
                other = other.live,
                demo = main.demo,
            )
        return r.copy(here = here, previous = main.found ?: r.previous, previousOther = other.found ?: r.previousOther)
    }

    private class Looked(
        val live: LiveBand?,
        val found: Band?,
        val off: OffReason?,
        val demo: TravelDemo,
    )

    /** travelBand for one end ([tripLiveBand]). */
    @Suppress("LongParameterList") // travelBand's inputs.
    private fun band(
        table: TravelTable?,
        terminal: String,
        mode: TravelMode,
        fix: Fix,
        now: Instant,
        previous: Band?,
    ): Looked {
        val (l, live) = tripLiveBand(table, terminal, mode, fix, now, previous)
        return when (l) {
            is TravelLookup.Off -> Looked(null, null, l.reason, TravelDemo(table = table?.synthetic == true, location = fix.injected))
            is TravelLookup.Found -> Looked(live, l.band, null, l.demo)
        }
    }

    // ── The content ──

    /** The engine at [now] with the trip's follow, memory and bands; then the notification, the next look and location. */
    @Suppress("LongMethod", "CyclomaticComplexMethod", "ReturnCount")
    internal suspend fun look(
        p: Profile,
        now: Instant,
        snapshot: TimetableSnapshot = p.timetable.snapshot.value,
    ) {
        val r = running ?: return
        val s = p.settingsNow()
        val settings =
            LiveUpdate.settings(
                r.session.accessMinutes,
                r.session.marginMinutes,
                r.mode,
                s,
                graph.clockFormat(s),
                graph.engineLanguage(),
            )
        val board = LiveUpdate.board(snapshot, r.session.fromId, r.session.toId, r.follow.sailingId, now)
        val alert =
            p.reminderStore
                .current()
                .reminders
                .firstOrNull { it.sailingId == r.follow.sailingId }
                ?.live
        val result = liveContent(board, r.follow, now, settings, alert, r.here, r.memory)
        val content = result.content
        noticeArrival(p, result)
        when {
            result.status == LiveStatus.Keep || (content == null && result.status == LiveStatus.Show) -> {
                // No board, or one that doesn't verify the date: the last post stays, but never past its own truth.
                staleSwitch(p, r, now)
                return
            }

            content == null -> {
                // Gone after departure, or a late look past the end: it ends at once.
                close()
                TripService.finish(keepNotification = false)
                cancelNotification()
                running = null
                cancelCheck(p, r)
                endSession(p, r)
                return
            }

            result.status == LiveStatus.End -> {
                close()
                TripService.finish(keepNotification = true)
                val dismissAt = content.face.dismissAt ?: now
                if (now < dismissAt) post(p, r, content, final = true, now) else cancelNotification()
                running = null
                cancelCheck(p, r)
                p.live.set(r.session.copy(onTrip = false, tripStartedAt = null, dismissAt = dismissAt.toEpochMilli()))
                LiveUpdate.markEnded(p, r.session.with(r.follow))
                return
            }
        }
        var next = r.copy(follow = result.follow, memory = result.memory, departure = content.face.departure, ferry = content.face.ferry)
        if (content.stopLocation && next.locating) {
            running = next
            withoutLocationKeepingClaims()
            next = running!!
        }
        planCheck(p, s, board, next, settings, now)
        val key = shownKey(content, now)
        if (key != next.shown || content.alert != null) {
            val (post, n) = post(p, next, content, final = false, now)
            next = next.copy(shown = key, notification = n, staleSwitch = LiveNotification.staleSwitch(content, post))
            scheduleLook(
                p,
                listOfNotNull(post.alarmAt, content.face.departure.takeIf { it > now }).minOrNull(),
                post.exact || next.locating,
            )
        }
        running = next
        // Only a trip that never had location is written down: the instant On my way was tapped and the timetable's rolls.
        if (!next.everLocated) {
            p.live.set(
                next.session.with(next.follow).copy(
                    onTrip = true,
                    tripStartedAt =
                        next.follow.trip
                            ?.startedAt
                            ?.toEpochMilli(),
                ),
            )
        }
    }

    /**
     * The check for the boat the trip follows now. Once that boat has left it stands as set, so it shows only once.
     * Never on the demo's pinned clock, whose time doesn't pass.
     * Flow: docs/flows/trip-check.md#keep-it-with-the-trip
     */
    @Suppress("LongParameterList") // What the look already read.
    private suspend fun planCheck(
        p: Profile,
        s: AppSettings,
        board: DepartureBoard?,
        r: Running,
        settings: LiveSettings,
        now: Instant,
    ) {
        val departure = r.departure
        val sailing = board?.sailings?.firstOrNull { it.id == r.follow.sailingId }
        if (departure == null || sailing == null) return
        if (!p.appWaits || now >= departure) return
        val boat = evaluate(sailing, now, Plan(accessMinutes = settings.accessMinutes, marginMinutes = settings.marginMinutes))
        val input =
            TripCheckInput(
                scheduled = boat.scheduled,
                departure = departure,
                cancelled = !boat.usable,
                stopped = r.follow.trip?.stopped,
                timeZone = board.timeZone,
                parking = graph.tripParking(p, s, board.from.id, boat.scheduled, settings.marginMinutes),
            )
        val check =
            if (graph.features.tripCheck) {
                val ruling = graph.rules?.tripCheck(input, now, settings.lang) ?: tripCheckRule(input, now)
                tripCheck(input, now, settings.clock, settings.lang, ruling)
            } else {
                null
            }
        graph.tripChecks.plan(check, now, board.from.id, board.to.id)
    }

    /**
     * The trip ended. Before its boat left (`Stop`, a swipe, a sailing gone from the timetable) nothing is asked;
     * after it, the check still comes.
     */
    private fun cancelCheck(
        p: Profile,
        r: Running,
    ) {
        if (r.departure == null || p.now() < r.departure) graph.tripChecks.cancel()
    }

    /**
     * A look that keeps the last post (no verified board): once the posted
     * face's `staleAt` has come, its fallback replaces it, as iOS switches at
     * its staleDate by itself.
     */
    private fun staleSwitch(
        p: Profile,
        r: Running,
        now: Instant,
    ) {
        val (at, fallback) = r.staleSwitch ?: return
        if (now < at) return
        val content = LiveContent(face = fallback, fallback = null, alert = null, stopLocation = false)
        val (_, n) = post(p, r, content, final = false, now)
        running = r.copy(shown = shownKey(content, now), notification = n, staleSwitch = null)
    }

    /** The engine stopped location (arrived, the last boat's "can't", the cap): the last band still backs its claim until it expires. */
    private fun withoutLocationKeepingClaims() {
        close()
        TripService.finish(keepNotification = true)
        running = running?.copy(locating = false)
    }

    /** What the rider sees; the compact timer's start is the post instant, and the bar moves in whole minutes. */
    private fun shownKey(
        content: LiveContent,
        now: Instant,
    ): Any {
        fun strip(f: dev.whenboat.core.engine.LiveFace?) =
            f?.copy(compact = f.compact?.let { c -> c.copy(timer = c.timer?.copy(start = Instant.EPOCH)) })
        return listOf(strip(content.face), strip(content.fallback), LiveNotification.bar(content.face, now)?.progress)
    }

    private fun post(
        p: Profile,
        r: Running,
        content: LiveContent,
        final: Boolean,
        now: Instant,
    ): Pair<LivePost, Notification> {
        val post = LiveNotification.decide(content, exactAllowed() || p.clockFrozen, final)
        val wall = graph.wallTime(p)
        val open = LiveUpdate.openSailing(app, NOTIFICATION_ID, post.face.sailingId)
        // The Lock Screen that hides sensitive content shows only the fallback: no claim, no arrival.
        val public =
            content.fallback?.takeIf { !final }?.let { f ->
                LiveNotification.build(app, Channels.ON_MY_WAY, LiveNotification.parts(f, now, final = false), now, wall, open, null)
            }
        Channels.ensure(app)
        val n =
            LiveNotification.build(
                context = app,
                channel = Channels.ON_MY_WAY,
                parts = LiveNotification.parts(post.face, now, final),
                now = now,
                wallTime = wall,
                contentIntent = open,
                deleteIntent = intent(ACTION_STOP, "dismissed"),
                actions = if (final) emptyList() else listOf(stopAction()),
                private = true,
                publicVersion = public,
                alert = content.alert != null,
                foreground = r.locating && !final,
            )
        try {
            NotificationManagerCompat.from(app).notify(NOTIFICATION_ID, n)
        } catch (_: SecurityException) {
            // Notifications withdrawn: the gate ends the trip at its next look.
        }
        return post to n
    }

    private fun stopAction(): NotificationCompat.Action =
        NotificationCompat.Action.Builder(R.drawable.ic_stat_whenboat, app.getString(R.string.stop), intent(ACTION_STOP, "stop")).build()

    private fun intent(
        action: String,
        path: String,
    ): PendingIntent =
        PendingIntent.getBroadcast(
            app,
            NOTIFICATION_ID,
            Intent(app, TripReceiver::class.java).setAction(action).setData("whenboat-trip://$path".toUri()),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    /**
     * The next look: band expiry, `staleAt`, `nextChangeAt` and `P` use an
     * exact, allow-while-idle, waking alarm on the monotonic clock (the
     * location service may be asleep in Doze); without exact alarms, a trip
     * without location gets an inexact one (it posts only the fallback).
     * Flow: docs/flows/live-countdown.md#schedule-the-next-look
     */
    private fun scheduleLook(
        p: Profile,
        at: Instant?,
        exact: Boolean,
    ) {
        val am = app.getSystemService(AlarmManager::class.java)
        val pi = intent(ACTION_LOOK, "look")
        if (at == null || p.clockFrozen) {
            am.cancel(pi)
            return
        }
        val trigger = graph.elapsedMillis() + Duration.between(p.now(), at).toMillis().coerceAtLeast(0)
        try {
            if (exact && exactAllowed()) {
                am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, trigger, pi)
            } else {
                am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, trigger, pi)
            }
        } catch (_: SecurityException) {
            am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, trigger, pi)
        }
    }

    private fun cancelNotification() {
        app.getSystemService(NotificationManager::class.java).cancel(NOTIFICATION_ID)
        app.getSystemService(AlarmManager::class.java).cancel(intent(ACTION_LOOK, "look"))
    }

    /**
     * The rider reached the terminal: a good moment, once the boat has left. In memory only.
     * Flow: docs/flows/store-review.md#notice-a-good-moment
     */
    private fun noticeArrival(
        p: Profile,
        result: LiveResult,
    ) {
        if (p.kind != ProfileKind.Live || result.status != LiveStatus.Show) return
        if (result.follow.trip?.stopped == TripStopped.Arrived) result.content?.let { graph.reviews.arrived(it.face.departure) }
    }

    /** The trip ended or was stopped: the countdown for that boat doesn't come back. */
    private suspend fun endSession(
        p: Profile,
        r: Running,
    ) {
        val until = r.departure ?: p.now()
        p.live.set(r.session.copy(onTrip = false, tripStartedAt = null, dismissAt = maxOf(until, p.now()).toEpochMilli()))
        // Its boat without a roll that came from location (`with`), which is never written down.
        LiveUpdate.markEnded(p, r.session.with(r.follow))
    }

    private fun profileOf(r: Running?): Profile? = r?.let { graph.profileFor(it.profile) }

    companion object {
        /** The trip's own notification id (the location service posts with a null tag, like the horn). */
        const val NOTIFICATION_ID = 0x0B0A7
        const val ACTION_STOP = "dev.whenboat.app.action.TRIP_STOP"
        const val ACTION_LOOK = "dev.whenboat.app.action.TRIP_LOOK"
    }
}

/**
 * A trip's travelBand to [terminal] for one fix, and the engine's band for it.
 * A drive's parking and walk to the gate is always the table's (null), as the
 * main screen plans it (`tripHereRoute`): the commute model has no parking
 * setting, and a migrated rider's stored browse-era parking is never read (it
 * could only make a claim rosier).
 */
@Suppress("LongParameterList") // travelBand's inputs.
internal fun tripLiveBand(
    table: TravelTable?,
    terminal: String,
    mode: TravelMode,
    fix: Fix,
    now: Instant,
    previous: Band?,
): Pair<TravelLookup, LiveBand?> {
    val l = travelBand(table, terminal, mode, fix, now, null, previous)
    if (l !is TravelLookup.Found) return l to null
    val b = l.band
    val paced = paceBand(table, terminal, mode, fix, null, previous, b)
    return l to
        LiveBand(
            loMinutes = b.loMinutes,
            hiMinutes = b.hiMinutes,
            reachMinutes = b.reachMinutes,
            floorMinutes = paced?.floorMinutes ?: minOf(b.hiMinutes, b.loMinutes + TravelTuning.AGE_PAD_MINUTES),
            observedAt = b.observedAt,
            confident = b.confident,
            precise = paced?.precise == true,
            agrees = paced?.agrees == true,
        )
}
