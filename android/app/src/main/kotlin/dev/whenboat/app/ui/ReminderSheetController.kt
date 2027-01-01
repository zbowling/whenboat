// The reminder sheet's state and what its buttons do, from setting the alert to the live countdown.
// Rules: docs/flows/reminder.md.
package dev.whenboat.app.ui

import dev.whenboat.app.AppGraph
import dev.whenboat.app.Profile
import dev.whenboat.app.ProfileKind
import dev.whenboat.app.Variant
import dev.whenboat.app.live.LiveFeatures
import dev.whenboat.app.live.liveTripMode
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.reminders.LiveStart
import dev.whenboat.app.reminders.LiveUpdate
import dev.whenboat.app.reminders.ReminderState
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.settings.gettingThereFrom
import dev.whenboat.app.settings.typedTime
import dev.whenboat.core.engine.Here
import dev.whenboat.core.engine.LiveFollow
import dev.whenboat.core.engine.LiveLine
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.PlanLine
import dev.whenboat.core.engine.ReminderRequest
import dev.whenboat.core.engine.TravelMode
import dev.whenboat.core.engine.liveContent
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.sheetAccessMinutes
import dev.whenboat.core.engine.sheetCannotLine
import dev.whenboat.core.engine.tr
import dev.whenboat.core.engine.unlistedSailing
import dev.whenboat.core.model.DepartureBoard
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.time.Duration

/** `Show on Lock Screen` is offered for a boat leaving within this long (as on iOS). */
private const val LOCK_SCREEN_HOURS = 8L
private val LOCK_SCREEN_AHEAD: Duration = Duration.ofHours(LOCK_SCREEN_HOURS)

/** What the sheet offers besides the alert: the countdown on its own, and On my way (or Stop during a trip). */
data class LiveOffer(
    /** The countdown follows this sailing now: `Remove from Lock Screen`. */
    val showing: Boolean,
    /** The engine's `offers.onMyWay` (WhenBoat): the boat departs today within 90 minutes, before `P`. */
    val onMyWay: Boolean,
    /** A trip for this boat runs: the sheet offers only `Stop` (as on iOS). */
    val onTrip: Boolean = false,
)

/**
 * What a trip from the sheet reads location for: the same rule as every other
 * entry point and iOS ([liveTripMode]: walk, bike or drive as set, else a
 * trip without location).
 */
fun liveMode(
    st: SheetState,
    s: AppSettings,
): TravelMode = liveTripMode(s.gettingThereFrom(st.fromId).wire, s.typedTime(st.fromId)?.ownTime == true)

/**
 * Whether the sheet offers `Show on Lock Screen` and `On my way`: notifications
 * are allowed, or the ask the tap makes could still allow them (it can be
 * made, and wasn't answered with Don't allow).
 */
internal fun liveCanPost(
    allowed: Boolean,
    canAsk: Boolean,
    askDenied: Boolean,
): Boolean = allowed || (canAsk && !askDenied)

/** State and actions of the "Remind me to leave" sheet. */
@Suppress("TooManyFunctions") // The sheet's actions: arm, remove, and the live countdown's three.
class ReminderSheetController(
    private val graph: AppGraph,
    private val profile: StateFlow<Profile>,
    private val settings: StateFlow<AppSettings>,
    private val reminders: StateFlow<ReminderState>,
    private val scope: CoroutineScope,
    /** Called after a reminder was armed for (from, to). */
    private val onArmed: suspend (String, String) -> Unit,
    /** Called once On my way runs for (from, to). */
    private val onTripStarted: (String, String) -> Unit = { _, _ -> },
    /** The main screen's in-memory `here` for (from, to), or null: only then can location set the default. */
    private val hereFor: (String, String) -> Here? = { _, _ -> null },
    /** The commute model: the main screen's plan for (from, to) while it shows that pair (its paced basis), else null. */
    private val planOf: (String, String) -> Plan? = { _, _ -> null },
    /** The main screen shows (from, to) from a saved place: On my way follows the rider from where they are. */
    private val leavesFromPlace: (String, String) -> Boolean = { _, _ -> false },
    /** The commute model's memory and decision, for a pair the main screen isn't showing. */
    private val trips: () -> TripsInputs = { TripsInputs() },
    /** Notifications are allowed now (`AndroidNotificationGate.notificationsAllowed`). */
    private val notificationsAllowed: () -> Boolean = { true },
    /** The system can still ask for notifications: API 33+ and not granted (`AndroidNotificationGate.canAsk`). */
    private val canAskNotifications: () -> Boolean = { false },
) {
    private fun plan(
        s: AppSettings,
        fromId: String,
        toId: String,
    ) = planOf(fromId, toId)
        ?: profile.value.let { p -> planFor(s, fromId, p.now(), p.timetable.snapshot.value.timeZone, lineFrom(fromId), trips()) }

    private val sheet = MutableStateFlow<SheetState?>(null)
    val state: StateFlow<SheetState?> = sheet.asStateFlow()

    /**
     * Pre-fills the direction's saved minutes (or an existing reminder's). A
     * cold start from a shortcut or the tile passes the stores' loaded values,
     * since the screen's flows may still hold defaults.
     */
    @Suppress("LongParameterList") // The sheet's sailing, and the stores and location a cold start passes in.
    fun open(
        fromId: String,
        toId: String,
        date: String,
        sailingId: String,
        loadedSettings: AppSettings = settings.value,
        loadedReminders: List<ArmedReminder> = reminders.value.armed,
        here: Here? = hereFor(fromId, toId),
        /** remindTarget picked [sailingId] over the typed one (the tile, `Remind me`): the sheet is never saved. */
        chosenByLocation: Boolean = false,
    ) {
        sheet.value = defaults(fromId, toId, date, sailingId, loadedSettings, loadedReminders, here, chosenByLocation)
        readLockScreen()
    }

    @Suppress("LongParameterList") // Both entry points use the same plan, reminder and location inputs.
    private fun defaults(
        fromId: String,
        toId: String,
        date: String,
        sailingId: String,
        loadedSettings: AppSettings,
        loadedReminders: List<ArmedReminder>,
        here: Here?,
        chosenByLocation: Boolean = false,
    ): SheetState {
        val existing = loadedReminders.firstOrNull { it.sailingId == sailingId }
        val plan = plan(loadedSettings, fromId, toId)
        // The engine's default without location: the armed minutes, else `T` (the boarding line adds none).
        val typed =
            sheetDefault(fromId, toId, date, sailingId, plan, null, existing?.accessMinutes, loadedSettings)?.minutes
                ?: existing?.accessMinutes
                ?: plan.accessMinutes
        val located = here?.let { sheetDefault(fromId, toId, date, sailingId, plan, it, existing?.accessMinutes, loadedSettings) }
        return SheetState(
            fromId = fromId,
            toId = toId,
            date = date,
            sailingId = sailingId,
            accessMinutes = located?.minutes ?: typed,
            marginMinutes = existing?.marginMinutes ?: plan.marginMinutes,
            sound = existing?.sound ?: loadedSettings.reminderSound,
            caption = located?.caption.orEmpty(),
            typedAccessMinutes = typed,
            chosenByLocation = chosenByLocation,
            // The alert's boat keeps its time and its place in the day when the timetable doesn't list it.
            scheduledDeparture = existing?.scheduledDeparture,
        )
    }

    /**
     * The engine's cannot line for [st]'s sailing now (travel-time.md,
     * Reminders: "The sheet shows the cannot line"): the main screen's board
     * and in-memory `here` at the profile's clock, so it follows the row while
     * the sheet stays open (a 5:20 still catchable at 5:05 that can't be
     * reached at 5:12, or one a delay reopens). Null without location.
     */
    fun cannotLine(st: SheetState): String? {
        val p = profile.value
        val now = p.now()
        val s = settings.value
        val here = hereFor(st.fromId, st.toId)
        val board =
            here?.let {
                p.timetable.snapshot.value
                    .mainBoard(st.fromId, st.toId, now)
            }
        return if (here != null && board != null) {
            sheetCannotLine(board, st.sailingId, plan(s, st.fromId, st.toId), here, now, graph.clockFormat(s), graph.engineLanguage())
        } else {
            null
        }
    }

    /** The from-terminal's boarding-line windows for the sheet's plan (the driver defaults, as loaded). */
    private fun lineFrom(fromId: String): PlanLine? {
        val p = profile.value
        return graph.driverDefaults(p).value.line(fromId, p.timetable.snapshot.value.timeZone)
    }

    /**
     * The engine's sheet default (travel-time.md, "The reminder sheet" and
     * "Driver defaults"): the armed minutes, else `T` (the boarding line adds
     * none), so an alert set from the sheet fires at the main screen's
     * leave-by. With location ([here]) never later than without it: raised to
     * the hold only for a sailing today within the horizon while the typed
     * answer is near.
     */
    @Suppress("LongParameterList") // sheetAccessMinutes' inputs.
    private fun sheetDefault(
        fromId: String,
        toId: String,
        date: String,
        sailingId: String,
        plan: Plan,
        here: Here?,
        armed: Int?,
        loadedSettings: AppSettings,
    ): dev.whenboat.core.engine.SheetAccess? {
        val p = profile.value
        val now = p.now()
        val snap = p.timetable.snapshot.value
        val board = snap.mainBoard(fromId, toId, now)
        val sailing = snap.dayBoard(fromId, toId, date, now)?.sailings?.firstOrNull { it.id == sailingId }
        return if (board != null && sailing != null) {
            sheetAccessMinutes(board, sailing, plan, here, armed, now, graph.clockFormat(loadedSettings), graph.engineLanguage())
        } else {
            null
        }
    }

    fun close() {
        sheet.value = null
    }

    /** Keeps the sheet on its boat as [board] lists it ([SheetState.following]). */
    fun follow(board: DepartureBoard) {
        sheet.value = sheet.value?.following(board)
    }

    /** Reopens a sheet saved before the process ended. */
    fun restore(saved: SheetState) {
        sheet.value = saved
    }

    /** A change from the rider. Once they move the travel stepper, the minutes are theirs and the location caption goes. */
    fun edit(transform: (SheetState) -> SheetState) {
        sheet.value =
            sheet.value?.let { old ->
                val next = transform(old)
                val chosen = if (next.accessMinutes != old.accessMinutes) next.copy(caption = emptyList()) else next
                chosen.copy(outcome = null)
            }
    }

    /** Sets the alert. A boat the timetable has just dropped gets the sheet's own words for it ([unlistedSailing]). */
    fun arm() {
        val st = sheet.value ?: return
        sheet.value = st.copy(busy = true)
        scope.launch {
            try {
                val p = profile.value
                val now = p.now()
                val board =
                    p.timetable.snapshot.value
                        .dayBoard(st.fromId, st.toId, st.date, now)
                val request = ReminderRequest(st.sailingId, Plan(st.accessMinutes, st.marginMinutes), st.sound)
                val armed =
                    board?.let { p.reminders.arm(it, request, graph.clockFormat(settings.value), leavesFromPlace(st.fromId, st.toId)) }
                val outcome =
                    if (armed == null || armed is ArmOutcome.Unknown) {
                        // No board: the timetable doesn't list the boat's terminal, so the boat is gone too.
                        val lang = graph.engineLanguage()
                        val words = board?.let { unlistedSailing(it, now, request.plan, st.seen, lang).message }
                        ArmOutcome.Unknown(words ?: tr(lang, "reminder.gone"))
                    } else {
                        armed
                    }
                sheet.value = sheet.value?.copy(outcome = outcome)
                if (outcome is ArmOutcome.Armed) {
                    graph.refreshLiveUpdate()
                    onArmed(st.fromId, st.toId)
                    if (p.kind == ProfileKind.Live && outcome.confirmed) graph.reviews.alertSet(outcome.reminder.leaveBy)
                }
            } finally {
                // Never leave the button disabled, even when a store write fails (a full disk).
                sheet.value = sheet.value?.copy(busy = false)
            }
        }
    }

    fun remove(key: String) {
        scope.launch {
            val sailingId =
                reminders.value.armed
                    .firstOrNull { it.key == key }
                    ?.sailingId
            profile.value.reminders.remove(key)
            // That boat's countdown goes with it (never a trip).
            graph.reminderRemoved(key, sailingId)
            sheet.value = sheet.value?.copy(outcome = null)
        }
    }

    // ── The live countdown and On my way (docs/domain/live-activity.md) ──

    private val lockScreen = MutableStateFlow<String?>(null)
    val onTrip: StateFlow<String?> = graph.onTheWay.sailing

    /** The running trip itself, for [stopTrip]: its boat can change before the tap lands. */
    val trip: StateFlow<Long?> = graph.onTheWay.trip

    /** The trip's boat in the engine's words (`5:20 ferry`). */
    val tripFerry: StateFlow<LiveLine?> = graph.onTheWay.ferry

    private val liveAskDenied = MutableStateFlow(false)

    /** The sheet's notification ask was answered with Don't allow: read with [liveOffer], which then offers neither. */
    val liveAsk: StateFlow<Boolean> = liveAskDenied.asStateFlow()

    /** The answer to the ask `Show on Lock Screen` or `On my way` made (MainActivity). */
    fun liveAskAnswered(granted: Boolean) {
        liveAskDenied.value = !granted
    }

    /** The sailing whose countdown `Show on Lock Screen` (or an alert) put in notifications, read when a sheet opens. */
    val onLockScreen: StateFlow<String?> = lockScreen.asStateFlow()

    /** Reads which sailing the countdown follows (after a sheet opens, or a change elsewhere). */
    fun readLockScreen() {
        scope.launch { lockScreen.value = countdownSailing() }
    }

    private suspend fun countdownSailing(): String? =
        profile.value.live
            .current()
            ?.takeIf { it.dismissAt == null && !it.onTrip }
            ?.picked

    /** What the sheet offers for [st] now: `Show on Lock Screen` (or Remove) and, in WhenBoat, `On my way`. */
    @Suppress("ReturnCount") // No board, no sailing, too far ahead: nothing to offer.
    fun liveOffer(st: SheetState): LiveOffer? {
        // Off while docs/design/woodstock.md lists the live update under "Not in v1", as on iOS.
        if (Variant.current == Variant.Woodstock && !LiveFeatures.WOODSTOCK_COUNTDOWN) return null
        onTrip.value?.let {
            return if (it == st.sailingId) LiveOffer(showing = false, onMyWay = false, onTrip = true) else null
        }
        // Notifications not allowed, and the ask can't change that (answered, or below API 33 where there is none):
        // a countdown or a trip could never be seen, so neither is offered, as iOS offers On my way only with Live
        // Activities on. Before the ask both stay, so the tap still asks.
        if (!liveCanPost(notificationsAllowed(), canAskNotifications(), liveAskDenied.value)) return null
        val p = profile.value
        val now = p.now()
        val s = settings.value
        val board =
            p.timetable.snapshot.value
                .let { LiveUpdate.board(it, st.fromId, st.toId, st.sailingId, now) } ?: return null
        val sailing = board.sailings.firstOrNull { it.id == st.sailingId } ?: return null
        // Like iOS: a boat leaving within 8 hours.
        if (parseInstant(sailing.scheduledDeparture) > now.plus(LOCK_SCREEN_AHEAD)) return null
        val result =
            liveContent(
                board,
                LiveFollow(st.sailingId),
                now,
                LiveUpdate.settings(
                    st.accessMinutes,
                    st.marginMinutes,
                    liveMode(st, s),
                    s,
                    graph.clockFormat(s),
                    graph.engineLanguage(),
                ),
            )
        return LiveOffer(
            showing = onLockScreen.value == st.sailingId,
            onMyWay =
                Variant.onMyWay && !leavesFromPlace(st.fromId, st.toId) && graph.onTheWay.channelEnabled() &&
                    result.content?.face?.onMyWay == true,
        )
    }

    private fun start(st: SheetState): LiveStart =
        LiveStart(
            st.fromId,
            st.toId,
            st.sailingId,
            st.accessMinutes,
            st.marginMinutes,
            liveMode(st, settings.value),
            fromPlace = leavesFromPlace(st.fromId, st.toId),
        )

    /**
     * Resolve the displayed answer as if its sheet had opened, without presenting or editing a sheet.
     * Too far from here there is no trip to start: the countdown would be to a boat the rider can't reach.
     */
    fun answerStart(main: MainUiState?): LiveStart? {
        // On my way follows the rider from where they are, not from a saved place.
        val answer = main?.takeUnless { it.ends?.from is FromEnd.Place }?.answer
        val primary = answer?.takeUnless { it.atTerminal || it.tooFar }?.primary
        val route = main?.route
        if (!Variant.onMyWay || primary == null || route == null) return null
        val from = route.from.id
        val to = route.to.id
        val st =
            defaults(from, to, primary.sailing.serviceDate, primary.sailingId, settings.value, reminders.value.armed, hereFor(from, to))
        return start(st).takeIf { liveOffer(st)?.onMyWay == true }
    }

    /** [startAnswerTrip] is at work (main thread only). */
    private var startingTrip = false

    /** Recheck the exact boat and minutes after the notification ask. Never silently take a replacement. */
    fun startAnswerTrip(
        main: MainUiState?,
        tapped: LiveStart,
        refused: () -> Unit,
    ) {
        // A second tap while the first one's trip is starting, or once it runs: nothing failed.
        if (startingTrip || onTrip.value == tapped.sailingId) return
        val p = profile.value
        if (main?.nextChange?.let { p.now() >= it } == true || answerStart(main) != tapped) {
            refused()
            return
        }
        startingTrip = true
        scope.launch {
            try {
                if (graph.onTheWay.start(p, tapped, fromAnswer = true)) {
                    onTripStarted(tapped.fromId, tapped.toId)
                    lockScreen.value = null
                } else {
                    refused()
                }
            } finally {
                startingTrip = false
            }
        }
    }

    fun showOnLockScreen() {
        val st = sheet.value ?: return
        scope.launch {
            if (graph.showOnLockScreen(start(st))) lockScreen.value = st.sailingId
        }
    }

    fun removeFromLockScreen() {
        scope.launch {
            graph.endLiveUpdate()
            // Another alert's countdown may have taken the place.
            lockScreen.value = countdownSailing()
        }
    }

    /** On my way from the sheet, in the visible app: the trip starts (with location when every condition holds). */
    fun onMyWay() {
        val st = sheet.value ?: return
        scope.launch {
            if (graph.onTheWay.start(profile.value, start(st))) {
                onTripStarted(st.fromId, st.toId)
                lockScreen.value = null
                close()
            }
        }
    }

    /** `Stop` in the sheet during a trip: it ends, location with it. */
    fun stopTrip(expectedTrip: Long? = null) {
        scope.launch {
            graph.onTheWay.stop(expectedTrip)
            lockScreen.value = countdownSailing()
        }
    }

    fun dismissNotice(key: String) {
        scope.launch { profile.value.reminders.dismissNotice(key) }
    }
}
