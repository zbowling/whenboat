package dev.whenboat.app.ui

import dev.whenboat.app.AppGraph
import dev.whenboat.app.Profile
import dev.whenboat.app.reminders.ArmOutcome
import dev.whenboat.app.reminders.ArmedReminder
import dev.whenboat.app.reminders.ReminderState
import dev.whenboat.app.settings.AppSettings
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.ReminderRequest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** State and actions of the "Remind me to leave" sheet. */
class ReminderSheetController(
    private val graph: AppGraph,
    private val profile: StateFlow<Profile>,
    private val settings: StateFlow<AppSettings>,
    private val reminders: StateFlow<ReminderState>,
    private val scope: CoroutineScope,
    /** Called after a reminder was armed for (from, to). */
    private val onArmed: suspend (String, String) -> Unit,
) {
    private val sheet = MutableStateFlow<SheetState?>(null)
    val state: StateFlow<SheetState?> = sheet.asStateFlow()

    /**
     * Pre-fills the direction's saved minutes (or an existing reminder's). Works
     * without a commute. A cold start from a shortcut or the tile passes the
     * stores' loaded values, since the screen's flows may still hold defaults.
     */
    fun open(
        fromId: String,
        toId: String,
        date: String,
        sailingId: String,
        loadedSettings: AppSettings = settings.value,
        loadedReminders: List<ArmedReminder> = reminders.value.reminders,
    ) {
        val existing = loadedReminders.firstOrNull { it.sailingId == sailingId }
        val (plan, mode) = planFor(loadedSettings, fromId, toId)
        sheet.value =
            SheetState(
                fromId = fromId,
                toId = toId,
                date = date,
                sailingId = sailingId,
                accessMinutes = existing?.accessMinutes ?: plan.accessMinutes,
                marginMinutes = existing?.marginMinutes ?: plan.marginMinutes,
                mode = mode,
                sound = existing?.sound ?: loadedSettings.reminderSound,
            )
    }

    fun close() {
        sheet.value = null
    }

    /** Reopens a sheet saved before the process ended. */
    fun restore(saved: SheetState) {
        sheet.value = saved
    }

    fun edit(transform: (SheetState) -> SheetState) {
        sheet.value = sheet.value?.let { transform(it).copy(outcome = null) }
    }

    fun arm() {
        val st = sheet.value ?: return
        sheet.value = st.copy(busy = true)
        scope.launch {
            try {
                val p = profile.value
                val board =
                    p.timetable.snapshot.value
                        .dayBoard(st.fromId, st.toId, st.date, p.now())
                val request = ReminderRequest(st.sailingId, Plan(st.accessMinutes, st.marginMinutes), st.sound)
                val outcome =
                    board?.let { p.reminders.arm(it, request, graph.clockFormat(settings.value)) }
                        ?: ArmOutcome.Unknown("That sailing is no longer in the timetable")
                sheet.value = sheet.value?.copy(outcome = outcome)
                if (outcome is ArmOutcome.Armed) {
                    graph.reminderArmed(st.sailingId)
                    p.settings.update { it.copy(reminderSound = st.sound) }
                    onArmed(st.fromId, st.toId)
                }
            } finally {
                // Never leave the button disabled, even when a store write fails (a full disk).
                sheet.value = sheet.value?.copy(busy = false)
            }
        }
    }

    fun remove(key: String) {
        scope.launch {
            profile.value.reminders.remove(key)
            // Its countdown goes with it.
            graph.refreshLiveUpdate()
            sheet.value = sheet.value?.copy(outcome = null)
        }
    }

    fun dismissNotice(key: String) {
        scope.launch { profile.value.reminders.dismissNotice(key) }
    }
}
