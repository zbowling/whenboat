// The live countdown (docs/domain/live-activity.md, layer 1 and "Android:
// Live Update"): one ongoing, silent notification whose every word is :core
// liveContent's, with a system chronometer, and on Android 16 a ProgressStyle
// bar promoted to a Live Update (the status-bar chip shows the mark and the
// timer, never the app name). Earlier versions get the same ongoing
// notification and chronometer without the bar.
//
// It starts when a leave alert is armed (three hours before leave-by for a
// later one, WhenBoat only), or from `Show on Lock Screen` with no alert
// (in Woodstock, for the next shuttle). One shows at a time: with several
// alerts, `:core countdownAlert` says whose turn it is, and an alarm brings the
// next one when the first boat has left. It follows the engine:
// `Leave here in` to leave-by, `Leave now` until last call, then the next boat
// with the old one named until it leaves; a cancelled boat rolls with its
// note; the last boat says `No more boats today`. The horn alert and a
// cancellation notice take its place at the reminder's notification id
// (ArmedReminder.notificationId) and remove it before they post; when the
// horn is dismissed, or the app opens, it comes back following the boat the
// engine names. It ends with final content (non-ongoing, no chip), when the
// rider removes the alert or swipes it away, on Reset, and by itself at
// `endAt` (setTimeoutAfter). Without exact alarms it never posts content
// whose truth ends before `endAt`: it posts the engine's fallback instead.
//
// Typed only: nothing here reads location. A trip (On my way) is the trip
// controller's (live/), which takes the notification over.
package dev.whenboat.app.reminders

import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.net.toUri
import dev.whenboat.app.MainActivity
import dev.whenboat.app.Profile
import dev.whenboat.app.R
import dev.whenboat.app.Variant
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.locale.currentEngineLanguage
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.currentPair
import dev.whenboat.app.ui.DeepLink
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.CountdownAlert
import dev.whenboat.core.engine.DateWindow
import dev.whenboat.core.engine.ENGLISH
import dev.whenboat.core.engine.LiveContent
import dev.whenboat.core.engine.LiveFace
import dev.whenboat.core.engine.LiveFollow
import dev.whenboat.core.engine.LiveResult
import dev.whenboat.core.engine.LiveSettings
import dev.whenboat.core.engine.LiveStatus
import dev.whenboat.core.engine.LiveVariant
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.countdownAlert
import dev.whenboat.core.engine.liveContent
import dev.whenboat.core.engine.liveUpdateStartsAt
import dev.whenboat.core.engine.localDate
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.tooFarFromFlag
import dev.whenboat.core.model.DepartureBoard
import java.time.Instant
import java.time.ZoneId
import java.util.concurrent.ConcurrentHashMap

/** Where a countdown starts: the sailing, and the minutes and margin it plans with. */
data class LiveStart(
    val fromId: String,
    val toId: String,
    val sailingId: String,
    val accessMinutes: Int,
    val marginMinutes: Int,
    val mode: TravelMode = TravelMode.Walk,
    /** From a saved place: a countdown, but no trip. */
    val fromPlace: Boolean = false,
)

@Suppress("TooManyFunctions") // One entry point per event the countdown answers, as the page lists them.
object LiveUpdate {
    /** The countdown's notification tag: its id may be the reminder's, shared with the alert, which has no tag. */
    internal const val TAG = "countdown"

    /** The noun every engine string uses, in both products. */
    const val NOUN = "ferry"

    /** The class name of the non-exported activity alias that starts a trip (AndroidManifest.xml). */
    const val ON_MY_WAY = "dev.whenboat.app.OnMyWay"
    const val EXTRA_REMINDER = "reminder"

    /** Which alert's countdown should be up now, and when the next one's turn comes. */
    data class Plan(
        /** Null when it's no alert's turn, or too early for its countdown: one that is up then stays. */
        val show: ArmedReminder?,
        /** The next instant another alert's countdown starts, or takes the place of the one that is up. */
        val nextStart: Instant?,
    )

    /**
     * One countdown at a time (docs/domain/live-activity.md, "One countdown at a time"): `:core countdownAlert`
     * says whose turn it is and [liveUpdateStartsAt] how early it may start. [session] is the countdown there is,
     * and [busyUntil] the departure of the boat the rider started one for. An alert whose countdown the rider
     * removed keeps its turn and shows nothing. Pure.
     * Flow: docs/flows/live-countdown.md#pick-one-alerts-countdown
     */
    fun plan(
        reminders: List<ArmedReminder>,
        now: Instant,
        session: LiveSession? = null,
        busyUntil: Instant? = null,
    ): Plan {
        val alerts =
            reminders.map {
                val fireAt = Instant.ofEpochMilli(it.fireAt)
                // One that has sounded stays so, also when the phone's clock is set back.
                CountdownAlert(it.key, it.leaveBy, if (it.sounded) minOf(fireAt, now) else fireAt, parseInstant(it.scheduledDeparture))
            }

        fun startsBy(
            at: Instant,
            showing: String?,
        ): ArmedReminder? {
            val key = countdownAlert(alerts, showing, busyUntil, at)
            return reminders.firstOrNull { it.key == key && !it.countdownEnded && liveUpdateStartsAt(it.leaveBy) <= at }
        }
        val up = session?.alertUp
        val show = startsBy(now, up)
        val holder = show?.key ?: up
        // The answer can change only when an alert's countdown may start, when one sounds, or when a boat leaves.
        val next =
            (alerts.flatMap { listOf(liveUpdateStartsAt(it.leaveBy), it.fireAt, it.departure) } + listOfNotNull(busyUntil))
                .filter { it > now }
                .sorted()
                .firstOrNull { at -> startsBy(at, holder)?.let { it.key != holder } == true }
        return Plan(show, next)
    }

    /**
     * When the boat of the rider's own countdown leaves, by the timetable: the one an On my way trip follows, or the
     * one `Show on Lock Screen` was opened for (never one it rolled on to). Null for an alert's countdown.
     */
    private fun busyUntil(
        session: LiveSession?,
        snapshot: TimetableSnapshot,
        now: Instant,
    ): Instant? {
        val sailing =
            when {
                session == null || session.dismissAt != null -> null
                session.onTrip -> session.follow.sailingId
                session.source == LiveSource.Link -> session.picked
                else -> null
            } ?: return null
        val followed = session!!.follow.boats[sailing]?.let { Instant.ofEpochMilli(it.departure) }
        val board = if (followed == null) board(snapshot, session.fromId, session.toId, sailing, now) else null
        return followed ?: board?.sailings?.firstOrNull { it.id == sailing }?.let { parseInstant(it.scheduledDeparture) }
    }

    /**
     * The board a countdown reads: its pair as the timetable names it now,
     * from the followed boat's service date for two days (the next boat, the
     * next-day line, a trip past midnight).
     */
    fun board(
        snapshot: TimetableSnapshot,
        fromId: String,
        toId: String,
        sailingId: String,
        now: Instant,
    ): DepartureBoard? {
        val (from, to) = snapshot.currentPair(fromId, toId)
        val date = sailingId.split(":").getOrNull(1)?.takeIf { it.length == ISO_DATE } ?: localDate(now, snapshot.timeZone)
        return snapshot.board(from, to, DateWindow(date, 2), now)
    }

    private const val ISO_DATE = 10

    /** The engine's settings for a countdown or trip from [fromId] with these minutes. */
    @Suppress("LongParameterList")
    fun settings(
        accessMinutes: Int,
        marginMinutes: Int,
        mode: TravelMode,
        s: AppSettings,
        clock: ClockFormat,
        lang: String = ENGLISH,
    ): LiveSettings =
        LiveSettings(
            accessMinutes = accessMinutes,
            marginMinutes = marginMinutes,
            mode = mode,
            pace = s.pace,
            variant = if (Variant.current == Variant.Woodstock) LiveVariant.Woodstock else LiveVariant.WhenBoat,
            noun = NOUN,
            deviceZone = ZoneId.systemDefault().id,
            clock = clock,
            lang = lang,
        )

    /** The engine's content for [session] now, with the armed alert for its boat (the floor). */
    @Suppress("LongParameterList") // liveContent's inputs, read from the app's stores.
    fun evaluate(
        session: LiveSession,
        follow: LiveFollow,
        snapshot: TimetableSnapshot,
        reminders: List<ArmedReminder>,
        now: Instant,
        settings: LiveSettings,
    ): LiveResult {
        val board = board(snapshot, session.fromId, session.toId, follow.sailingId, now)
        val alert = reminders.firstOrNull { it.sailingId == follow.sailingId }?.live
        return liveContent(board, follow, now, settings, alert)
    }

    /**
     * Brings the countdown in line with [profile]: starts the one for the alert
     * whose turn it is ([plan]), posts what the engine says for the session,
     * and schedules the next look. [wallTime] maps the profile's clock to the
     * device's (the demo's clock is pinned; the system's chronometer isn't).
     */
    suspend fun refresh(
        context: Context,
        profile: Profile,
        clock: ClockFormat,
        wallTime: (Instant) -> Instant,
    ) {
        val now = profile.now()
        val (session, reminders, plan) = turn(context, profile, now)
        val nm = context.getSystemService(NotificationManager::class.java)
        if (session == null || session.onTrip) {
            // A trip owns its own notification (live/); with no session there's nothing to show.
            removeCountdowns(nm, nm.activeNotifications.toList(), keep = null)
            schedule(context, profile, plan.nextStart, exact = false, wallTime)
            return
        }
        if (session.dismissAt != null) {
            schedule(context, profile, soonest(Instant.ofEpochMilli(session.dismissAt), plan.nextStart), exact = false, wallTime)
            return
        }
        show(context, profile, session, reminders, plan.nextStart, clock, wallTime)
    }

    /** The countdown to have up, with the alerts and the [Plan] it was chosen from. */
    private data class Turn(
        val session: LiveSession?,
        val reminders: List<ArmedReminder>,
        val plan: Plan,
    )

    /**
     * The countdown to have up now: the one there is, with its alert's minutes as the rider last set them, or the one
     * of the alert whose turn it is. While the app's too-far flag is fresh for its terminal and way it ends instead of
     * counting down to a leave time the rider can't make (a trip is the rider's own); its alert stays armed, and the
     * countdown isn't started again for that boat ([end]). The next alert's turn then comes in the same look, so each
     * pass ends another alert's countdown or is the last.
     */
    private suspend fun turn(
        context: Context,
        profile: Profile,
        now: Instant,
    ): Turn {
        profile.trips.load()
        val snapshot = profile.timetable.snapshot.value
        var session = profile.live.current()?.let { settle(it, profile.reminderStore.current().reminders, now) }
        while (true) {
            val reminders = profile.reminderStore.current().reminders
            val plan = planOf(reminders, now, session, snapshot)
            val next = plan.show?.takeIf { it.key != session?.alertUp } ?: resetAlert(session, reminders)
            if (next != null) session = alertSession(next)
            profile.live.set(session)
            if (session == null || !endsForTooFar(profile, session, now)) return Turn(session, reminders, plan)
            end(context, profile)
            session = profile.live.current()
        }
    }

    /** The alert whose countdown is up, when the rider has set it again with other minutes. */
    private fun resetAlert(
        session: LiveSession?,
        reminders: List<ArmedReminder>,
    ): ArmedReminder? {
        val up = session?.alertUp ?: return null
        return reminders.firstOrNull { it.key == up }?.takeIf {
            it.accessMinutes != session.accessMinutes || it.marginMinutes != session.marginMinutes
        }
    }

    /** [plan] for the countdown there is. Nothing starts by itself in Woodstock. */
    private fun planOf(
        reminders: List<ArmedReminder>,
        now: Instant,
        session: LiveSession?,
        snapshot: TimetableSnapshot,
    ): Plan = if (alertsStart()) plan(reminders, now, session, busyUntil(session, snapshot, now)) else Plan(null, null)

    private fun soonest(
        a: Instant?,
        b: Instant?,
    ): Instant? = listOfNotNull(a, b).minOrNull()

    /** The flag is fresh for this countdown's terminal and way, and it isn't a trip the rider started. */
    private fun endsForTooFar(
        profile: Profile,
        session: LiveSession,
        now: Instant,
    ): Boolean =
        !session.onTrip &&
            session.dismissAt == null &&
            tooFarFromFlag(profile.trips.tooFarFlag.value, session.fromId, TravelMode.of(session.mode), now) != null

    /** `Show on Lock Screen`: the countdown for [start], with no alert needed. Replaces any countdown but a trip. */
    suspend fun showOnLockScreen(
        context: Context,
        profile: Profile,
        start: LiveStart,
        clock: ClockFormat,
        wallTime: (Instant) -> Instant,
    ): Boolean {
        val old = profile.live.current()
        // Notifications not allowed (after the ask): nothing could be posted, so nothing changes (as on iOS,
        // where the action isn't offered without Live Activities); a countdown already running stays.
        if (!AndroidNotificationGate(context).notificationsAllowed() || old?.onTrip == true) return false
        val reminders = profile.reminderStore.current().reminders
        old?.let { cancel(context, it.notificationId) }
        val session = linkSession(start)
        profile.live.set(session)
        val now = profile.now()
        val plan = planOf(reminders, now, session, profile.timetable.snapshot.value)
        show(context, profile, session, reminders, plan.nextStart, clock, wallTime)
        return true
    }

    /** The countdown's sailing chain starts at [sailingId] (the sheet's `Remove from Lock Screen`). */
    suspend fun shows(
        profile: Profile,
        sailingId: String,
    ): Boolean =
        profile.live
            .current()
            ?.takeIf { it.dismissAt == null }
            ?.picked == sailingId

    /**
     * `Remove from Lock Screen`, or the rider swiping away the countdown with
     * [notificationId] (null for whichever is up). A swipe that arrives after
     * another countdown took the place ends nothing.
     */
    suspend fun end(
        context: Context,
        profile: Profile,
        notificationId: Int? = null,
    ) {
        val session = profile.live.current() ?: return
        if (session.onTrip || (notificationId != null && notificationId != session.notificationId)) return
        cancel(context, session.notificationId)
        // Ended until its boat has gone, so the alert that started it doesn't start it again.
        val until = session.follow.boats[session.follow.sailingId]?.departure ?: profile.now().toEpochMilli()
        profile.live.set(session.copy(dismissAt = maxOf(until, profile.now().toEpochMilli())))
        markEnded(profile, session)
    }

    /**
     * The countdown of [session]'s boat has ended: an alert for that boat doesn't bring it back, also once another
     * boat's countdown has come and gone, unless the rider sets the alert again.
     */
    suspend fun markEnded(
        profile: Profile,
        session: LiveSession,
    ) {
        val boats = setOf(session.picked, session.follow.sailingId)

        fun its(r: ArmedReminder) = !r.countdownEnded && (r.key == session.reminderKey || r.sailingId in boats)
        profile.reminderStore.update { st ->
            val any = st.reminders.any(::its)
            if (any) st.copy(reminders = st.reminders.map { if (its(it)) it.copy(countdownEnded = true) else it }) else st
        }
    }

    /**
     * The rider removed the alert with [key] (for [sailingId]): that boat's
     * countdown goes with it, whichever started it; a trip goes on (as iOS,
     * where the alert and Show on Lock Screen share one activity).
     */
    suspend fun reminderRemoved(
        context: Context,
        profile: Profile,
        key: String,
        sailingId: String?,
    ) {
        val session = profile.live.current() ?: return
        if (session.onTrip) return
        val sameBoat = sailingId != null && (session.picked == sailingId || session.follow.sailingId == sailingId)
        if ((session.source == LiveSource.Alert && session.reminderKey == key) || sameBoat) {
            cancel(context, session.notificationId)
            profile.live.set(null)
        }
    }

    /** Settings → Reset, or leaving the demo. */
    fun cancelAll(context: Context) {
        removeOthers(context, keep = null)
        listOf("live", "demo").forEach { context.getSystemService(AlarmManager::class.java).cancel(lookIntent(context, it)) }
    }

    private fun removeOthers(
        context: Context,
        keep: Int?,
    ) {
        val nm = context.getSystemService(NotificationManager::class.java)
        removeCountdowns(nm, nm.activeNotifications.toList(), keep)
    }

    /**
     * Cancels the countdowns in [active] except [keep]. [active] can lag behind
     * what was just posted: NotificationManager queues a post, so a leave alert
     * that has just replaced a countdown can still be listed as that countdown.
     * Only the countdown's own (tag, id) is ever cancelled, so the alert and the
     * cancellation notice, which share the id but not the tag, are never touched.
     */
    internal fun removeCountdowns(
        nm: NotificationManager,
        active: List<StatusBarNotification>,
        keep: Int?,
    ) {
        active
            .filter { it.tag == TAG && it.id != keep }
            .forEach { nm.cancel(TAG, it.id) }
    }

    /** The horn alert or a cancellation notice is about to take this reminder's place: every countdown goes first. */
    fun removeFor(
        context: Context,
        r: ArmedReminder,
    ) {
        val nm = context.getSystemService(NotificationManager::class.java)
        nm.cancel(TAG, r.notificationId)
        removeCountdowns(nm, nm.activeNotifications.toList(), keep = null)
    }

    private fun cancel(
        context: Context,
        id: Int,
    ) = context.getSystemService(NotificationManager::class.java).cancel(TAG, id)

    /** A session's state once its reminder has sounded or gone, or its final content has been dismissed. */
    @Suppress("ReturnCount") // Dismissed, carried on, or gone.
    private fun settle(
        session: LiveSession,
        reminders: List<ArmedReminder>,
        now: Instant,
    ): LiveSession? {
        if (session.dismissAt != null) return session.takeIf { now.toEpochMilli() < it.dismissAt!! }
        if (session.source != LiveSource.Alert || session.onTrip) return session
        val r = reminders.firstOrNull { it.key == session.reminderKey }
        if (session.sounded) {
            // A renamed trip's reminder has a new key and its old notification id: the countdown is still its own.
            val renamed = if (r == null) reminders.firstOrNull { it.sounded && it.notificationId == session.notificationId } else null
            return renamed?.let { session.copy(reminderKey = it.key) } ?: session
        }
        return when {
            // The horn has sounded (or is due): the countdown carries on without the alert.
            r != null && (r.sounded || r.fireAt <= now.toEpochMilli()) -> session.copy(sounded = true)

            r != null -> session

            // Gone before it sounded: removed, or cancelled (its notice took the countdown's place).
            else -> null
        }
    }

    private fun alertsStart(): Boolean = Variant.current == Variant.WhenBoat

    /** A countdown that an armed alert starts: its minutes, and its notification id (the horn takes its place). */
    fun alertSession(r: ArmedReminder): LiveSession =
        LiveSession(
            source = LiveSource.Alert,
            reminderKey = r.key,
            notificationId = r.notificationId,
            fromId = r.fromId,
            toId = r.toId,
            accessMinutes = r.accessMinutes,
            marginMinutes = r.marginMinutes,
            follow = StoredFollow(r.sailingId, r.sailingId),
            fromPlace = r.fromPlace,
        )

    /** `Show on Lock Screen`'s countdown, with the sheet's (or Woodstock's dock) minutes. */
    fun linkSession(start: LiveStart): LiveSession =
        LiveSession(
            source = LiveSource.Link,
            notificationId = linkId(start.fromId, start.sailingId),
            fromId = start.fromId,
            toId = start.toId,
            accessMinutes = start.accessMinutes,
            marginMinutes = start.marginMinutes,
            mode = start.mode.wire,
            follow = StoredFollow(start.sailingId, start.sailingId),
            fromPlace = start.fromPlace,
        )

    /** On my way: the countdown's notification goes; the trip posts its own. */
    fun cancelCountdown(
        context: Context,
        id: Int,
    ) = cancel(context, id)

    /** A countdown with no alert: its own id, unless an alert is armed for its boat (then the alert's, so the horn takes its place). */
    private fun linkId(
        fromId: String,
        sailingId: String,
    ): Int = "live|$fromId|$sailingId".hashCode()

    @Suppress("LongParameterList", "ReturnCount") // The session and what it reads; one return per engine status.
    private suspend fun show(
        context: Context,
        profile: Profile,
        session0: LiveSession,
        reminders: List<ArmedReminder>,
        /** When the next alert's countdown takes this one's place: a look then, whatever this one posts. */
        nextStart: Instant?,
        clock: ClockFormat,
        wallTime: (Instant) -> Instant,
    ) {
        val now = profile.now()
        val s = profile.settingsNow()
        val mode = TravelMode.of(session0.mode) ?: TravelMode.Walk
        val settings = settings(session0.accessMinutes, session0.marginMinutes, mode, s, clock, currentEngineLanguage(context))
        val result = evaluate(session0, session0.liveFollow(), profile.timetable.snapshot.value, reminders, now, settings)
        // The alert for the boat it follows now, if any, owns the id: the horn then takes the countdown's place.
        val id = reminders.firstOrNull { it.sailingId == result.follow.sailingId }?.notificationId ?: session0.notificationId
        var session = session0.with(result.follow).copy(notificationId = id)
        if (id != session0.notificationId) cancel(context, session0.notificationId)
        val content = result.content
        val nm = context.getSystemService(NotificationManager::class.java)
        when {
            result.status == LiveStatus.Keep || (content == null && result.status == LiveStatus.Show) -> {
                // No board, or one that doesn't verify the date: the last post stays (missing data is not a
                // cancellation), but never past its own truth: from its `staleAt` the fallback replaces it, as iOS
                // switches at its staleDate. After a process death the fallback isn't known: the countdown goes until
                // a verified board brings it back (never a rosier face).
                val kept = staleSwitch(context, profile, session, now, wallTime)
                profile.live.set(kept)
                lookForNext(context, profile, nextStart, kept.staleAt, wallTime)
                return
            }

            content == null -> {
                cancel(context, id)
                profile.live.set(null)
                schedule(context, profile, nextStart, exact = false, wallTime)
                return
            }

            result.status == LiveStatus.End -> {
                val dismissAt = content.face.dismissAt ?: now
                session = session.copy(dismissAt = dismissAt.toEpochMilli())
                profile.live.set(session)
                markEnded(profile, session)
                // At or after `dismissAt` (a late look) it ends at once; before, the final words stay until then.
                if (now < dismissAt) post(context, profile, session, content, final = true, now, wallTime) else cancel(context, id)
                schedule(context, profile, soonest(dismissAt, nextStart), exact = false, wallTime)
                return
            }
        }
        profile.live.set(session)
        // The horn (or a notice) holds this boat's place: the countdown comes back when it's dismissed or the app opens.
        val taken = nm.activeNotifications.any { it.tag == null && it.id == id }
        if (taken || !AndroidNotificationGate(context).notificationsAllowed()) {
            removeOthers(context, keep = null)
            lookForNext(context, profile, nextStart, staleAt = null, wallTime)
            return
        }
        removeOthers(context, keep = id)
        val post = post(context, profile, session, content, final = false, now, wallTime)
        profile.live.set(session.copy(staleAt = keepFallback(id, LiveNotification.staleSwitch(content, post))))
        schedule(context, profile, soonest(post.alarmAt, nextStart), post.exact, wallTime)
    }

    /** The fallback each posted countdown switches to at its `staleAt`, by notification id (process memory). */
    private val fallbacks = ConcurrentHashMap<Int, Pair<Instant, LiveFace>>()

    /** Remembers what the post under [id] switches to, and returns its instant (epoch millis) for the session. */
    private fun keepFallback(
        id: Int,
        switch: Pair<Instant, LiveFace>?,
    ): Long? {
        if (switch == null) fallbacks.remove(id) else fallbacks[id] = switch
        return switch?.first?.toEpochMilli()
    }

    /** A look that keeps the last post: at or after its `staleAt`, its fallback (or, unknown, nothing) replaces it. */
    @Suppress("LongParameterList")
    private fun staleSwitch(
        context: Context,
        profile: Profile,
        session: LiveSession,
        now: Instant,
        wallTime: (Instant) -> Instant,
    ): LiveSession {
        val at = session.staleAt?.let(Instant::ofEpochMilli)
        if (at == null || now < at) return session
        val known = fallbacks.remove(session.notificationId)?.takeIf { it.first == at }
        if (known == null) {
            cancel(context, session.notificationId)
        } else {
            val face = known.second
            post(
                context,
                profile,
                session,
                LiveContent(face, fallback = null, alert = null, stopLocation = false),
                final = false,
                now,
                wallTime,
            )
        }
        return session.copy(staleAt = null)
    }

    @Suppress("LongParameterList")
    private fun post(
        context: Context,
        profile: Profile,
        session: LiveSession,
        content: LiveContent,
        final: Boolean,
        now: Instant,
        wallTime: (Instant) -> Instant,
    ): LivePost {
        // The demo's pinned clock never moves, so what it posts stays true; it schedules no look at all.
        val post = LiveNotification.decide(content, canScheduleExact(context) || profile.clockFrozen, final)
        val parts = LiveNotification.parts(post.face, now, final)
        val actions =
            listOfNotNull(
                onMyWay(context, profile, session).takeIf { Variant.onMyWay && post.face.onMyWay && !final && !session.fromPlace },
            )
        Channels.ensure(context)
        val n =
            LiveNotification.build(
                context = context,
                channel = Channels.COUNTDOWN,
                parts = parts,
                now = now,
                wallTime = wallTime,
                contentIntent = openSailing(context, session.notificationId, post.face.sailingId),
                deleteIntent = dismissIntent(context, profile.kind.key, session.notificationId),
                actions = actions,
            )
        try {
            NotificationManagerCompat.from(context).notify(TAG, session.notificationId, n)
        } catch (_: SecurityException) {
            // Notifications withdrawn after the check; the alert itself reports that.
        }
        return post
    }

    private fun canScheduleExact(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S || context.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()

    /** `On my way`: an explicit, immutable intent to the app's own non-exported alias, never a URL. */
    fun onMyWay(
        context: Context,
        profile: Profile,
        session: LiveSession,
    ): NotificationCompat.Action =
        NotificationCompat.Action
            .Builder(
                R.drawable.ic_stat_whenboat,
                context.getString(R.string.on_my_way),
                onMyWayIntent(context, profile.kind.key, session.notificationId, session.reminderKey),
            ).build()

    /** [reminderKey]: the horn alert's own action names its reminder; the countdown's names none. */
    fun onMyWayIntent(
        context: Context,
        profile: String,
        requestCode: Int,
        reminderKey: String?,
    ): PendingIntent =
        PendingIntent.getActivity(
            context,
            requestCode,
            Intent()
                .setComponent(ComponentName(context, ON_MY_WAY))
                .putExtra(ReminderReceiver.EXTRA_PROFILE, profile)
                .apply { reminderKey?.let { putExtra(EXTRA_REMINDER, it) } }
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    fun openSailing(
        context: Context,
        requestCode: Int,
        sailingId: String,
    ): PendingIntent =
        PendingIntent.getActivity(
            context,
            requestCode,
            Intent(Intent.ACTION_VIEW, DeepLink.sailingLink(sailingId), context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    private fun dismissIntent(
        context: Context,
        profile: String,
        id: Int,
    ): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            id,
            Intent(context, ReminderReceiver::class.java)
                .setAction(ReminderReceiver.ACTION_LIVE_DISMISSED)
                .setData("whenboat-live-dismissed://$profile/$id".toUri())
                .putExtra(ReminderReceiver.EXTRA_PROFILE, profile),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    private fun lookIntent(
        context: Context,
        profile: String,
    ): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            2,
            Intent(context, ReminderReceiver::class.java)
                .setAction(ReminderReceiver.ACTION_LIVE_UPDATE)
                .setData("whenboat-live://$profile".toUri())
                .putExtra(ReminderReceiver.EXTRA_PROFILE, profile),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

    /**
     * A look for the next alert's countdown, or before it where the post that stays up stops being true ([staleAt],
     * epoch millis). With no alert waiting, the look already set is left as it is.
     */
    private fun lookForNext(
        context: Context,
        profile: Profile,
        nextStart: Instant?,
        staleAt: Long?,
        wallTime: (Instant) -> Instant,
    ) {
        val stale = staleAt?.let(Instant::ofEpochMilli)
        if (nextStart != null) schedule(context, profile, soonest(stale, nextStart), exact = stale != null, wallTime)
    }

    /**
     * The next look. Exact when the posted face stops being true at [at] (its
     * `staleAt`): then waking and allowed while idle, so `Leave now` for a boat
     * the rider can no longer reach is never left up in Doze or on Always On
     * (Android has no OS stale switch). Otherwise non-waking and inexact. The
     * demo's pinned clock never moves, so it has none.
     */
    private fun schedule(
        context: Context,
        profile: Profile,
        at: Instant?,
        exact: Boolean,
        wallTime: (Instant) -> Instant,
    ) {
        val am = context.getSystemService(AlarmManager::class.java)
        val pi = lookIntent(context, profile.kind.key)
        if (at == null || profile.clockFrozen) {
            am.cancel(pi)
            return
        }
        val wall = wallTime(at).toEpochMilli()
        try {
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, wall, pi) else am.set(AlarmManager.RTC, wall, pi)
        } catch (_: SecurityException) {
            am.set(AlarmManager.RTC, wall, pi)
        }
    }
}
