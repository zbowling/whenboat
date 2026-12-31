// The open reminder sheet, worked out again whenever the board, the plan, the
// alerts or a trip change under it (ReminderSheetController holds its state).
// Rules: docs/flows/reminder.md.
package dev.whenboat.app.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.whenboat.app.Profile
import dev.whenboat.app.data.TimetableSnapshot
import dev.whenboat.app.data.boardFrom
import dev.whenboat.app.reminders.AndroidNotificationGate
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.app.variant.variantStopLabel
import dev.whenboat.core.engine.ClockFormat
import dev.whenboat.core.engine.Plan
import java.time.ZoneId

/**
 * [snapshot] is marked with the operator's alerts. [withNotifications] and
 * [onArm] ask for notifications first when they have to.
 */
@Composable
internal fun ReminderSheetHost(
    open: SheetState,
    sheets: ReminderSheetController,
    gate: AndroidNotificationGate,
    profile: Profile,
    snapshot: TimetableSnapshot,
    armed: List<ArmedReminder>,
    main: MainUiState?,
    clockTick: Long,
    settings: AppSettings,
    clock: ClockFormat,
    locationOff: Boolean,
    withNotifications: (() -> Unit) -> Unit,
    onArm: () -> Unit,
) {
    val onTrip by sheets.onTrip.collectAsStateWithLifecycle()
    val trip by sheets.trip.collectAsStateWithLifecycle()
    val liveAsk by sheets.liveAsk.collectAsStateWithLifecycle()
    val lang = rememberEngineLanguage()
    val now = profile.now()
    val board = snapshot.boardFrom(open.fromId, open.toId, open.date, now)
    if (board == null) {
        // The timetable no longer has these boats: the sheet closes itself.
        LaunchedEffect(open) { sheets.close() }
    } else {
        val st = open.following(board)
        LaunchedEffect(st) { sheets.follow(board) }
        val existing = armed.firstOrNull { it.sailingId == st.sailingId }
        // Again on every recompute of the main screen (a tick, a fix): the row's words, live.
        val cannot = remember(main, clockTick, st, settings) { sheets.cannotLine(st) }
        val onLockScreen by sheets.onLockScreen.collectAsStateWithLifecycle()
        val live =
            remember(main, clockTick, st, settings, onLockScreen, onTrip, liveAsk, locationOff) {
                // On my way needs location: the main screen says so, and the sheet doesn't offer it.
                // Nor from too far away, where the boat can't be reached.
                val far = main?.answer?.tooFar == true && main?.route?.from?.id == st.fromId
                sheets.liveOffer(st)?.let { if (locationOff || far) it.copy(onMyWay = false) else it }
            }
        ReminderSheet(
            view =
                SheetView(
                    st,
                    board,
                    now,
                    clock,
                    existing,
                    sheetAlternatives(st, board, now, clock, lang),
                    delivery =
                        existing?.let { reminderDelivery(it, gate.silencedSounds(), gate.backgroundRestricted()) }
                            ?: ReminderDelivery.OnTime,
                    fromLabel = variantStopLabel(board.from),
                    toLabel = variantStopLabel(board.to),
                    cannotLine = cannot,
                    live = live,
                    zoneNote =
                        sheetZoneNote(
                            board,
                            now,
                            Plan(st.accessMinutes, st.marginMinutes),
                            ZoneId.systemDefault().id,
                            clock,
                            lang,
                        ),
                    lang = lang,
                ),
            onDismiss = { sheets.close() },
            onEdit = sheets::edit,
            onArm = onArm,
            onRemove = sheets::remove,
            onPickAlternative = { id -> sheets.open(st.fromId, st.toId, id.split(":")[1], id) },
            live =
                LiveSheetActions(
                    onShow = { withNotifications(sheets::showOnLockScreen) },
                    onRemove = sheets::removeFromLockScreen,
                    onMyWay = { withNotifications(sheets::onMyWay) },
                    onStop = { sheets.stopTrip(trip) },
                ),
        )
    }
}
