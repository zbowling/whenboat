package dev.whenboat.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.shortcuts.Shortcuts
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.CommuteEditor
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainScreen
import dev.whenboat.app.ui.ReminderSheet
import dev.whenboat.app.ui.Screen
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SettingsScreen
import dev.whenboat.app.ui.SheetView
import dev.whenboat.app.ui.TimetableScreen
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.theme.animationsDisabled
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.catchable
import dev.whenboat.core.engine.fullTime
import dev.whenboat.core.engine.parseInstant
import kotlinx.coroutines.launch
import java.time.Instant
import dev.whenboat.core.engine.parseInstant as instant

class MainActivity : ComponentActivity() {
    private val vm: AppViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleIntent(intent, savedInstanceState == null)
        setContent {
            WhenBoatTheme { Root(vm) }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIntent(intent, true)
    }

    private fun handleIntent(
        intent: Intent,
        fresh: Boolean,
    ) {
        if (!fresh) return
        lifecycleScope.launch {
            applyDemoExtras(intent)
            // A deep link, a shortcut, the tile, or the assistant's OPEN_APP_FEATURE `feature` extra.
            Shortcuts.linkFor(this@MainActivity, intent)?.let(vm::handleLink)
        }
    }

    /** Debug builds only: `--ez whenboat.demo true --es whenboat.fixedNow 2026-12-07T16:48:00-08:00`. */
    private suspend fun applyDemoExtras(intent: Intent) {
        if (!BuildConfig.DEMO_ALLOWED || !intent.hasExtra(DemoConfig.EXTRA_DEMO)) return
        // Accept both `--ez whenboat.demo true` and `--es whenboat.demo true`.
        val on =
            intent.getStringExtra(DemoConfig.EXTRA_DEMO)?.toBooleanStrictOrNull()
                ?: intent.getBooleanExtra(DemoConfig.EXTRA_DEMO, false)
        if (!on) {
            graph.setDemo(null)
            return
        }
        val fixed =
            intent.getStringExtra(DemoConfig.EXTRA_FIXED_NOW)?.let { runCatching { parseInstant(it) }.getOrNull() }
                ?: DemoConfig.DEFAULT_FIXED_NOW
        val cancel =
            intent
                .getStringExtra(
                    DemoConfig.EXTRA_CANCEL,
                )?.split(',')
                ?.map { it.trim() }
                ?.filter { it.isNotEmpty() }
                ?.toSet()
                .orEmpty()
        graph.setDemo(DemoConfig(fixed, cancel))
    }
}

@Composable
private fun Root(vm: AppViewModel) {
    val context = LocalContext.current
    val stack by vm.nav.stack.collectAsStateWithLifecycle()
    val main by vm.main.collectAsStateWithLifecycle()
    val settings by vm.settings.collectAsStateWithLifecycle()
    val snapshot by vm.snapshot.collectAsStateWithLifecycle()
    val reminders by vm.reminders.collectAsStateWithLifecycle()
    val sheet by vm.sheets.state.collectAsStateWithLifecycle()
    val editing by vm.editing.collectAsStateWithLifecycle()
    val profile by vm.profile.collectAsStateWithLifecycle()
    val syncing by vm.syncing.collectAsStateWithLifecycle()
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val reduceMotion = remember { animationsDisabled(context) }
    var routePicker by remember { mutableStateOf(false) }

    LaunchedEffect(lifecycle, profile) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { vm.whileVisible() }
    }
    BackHandler(enabled = stack.size > 1) { vm.nav.pop() }

    val notificationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { vm.sheets.arm() }
    val requestAndArm = {
        val needs =
            Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        if (needs) notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS) else vm.sheets.arm()
    }
    val clock = vm.let { (context.applicationContext as WhenBoatApplication).graph.clockFormat(settings) }

    when (val screen = stack.last()) {
        Screen.Main -> {
            MainScreen(
                state = main,
                syncing = syncing,
                reduceMotion = reduceMotion,
                actions =
                    MainActions(
                        onSettings = { vm.nav.push(Screen.Settings) },
                        onFlip = vm::flipDirection,
                        onRoute = { routePicker = true },
                        onAnswer = {
                            val m = main ?: return@MainActions
                            val p = m.answer?.primary ?: return@MainActions
                            vm.sheets.open(m.route!!.from.id, m.route.to.id, p.sailing.serviceDate, p.sailingId)
                            Shortcuts.reportUsed(context, Shortcuts.REMIND_NEXT)
                        },
                        onRow = { id ->
                            val m = main ?: return@MainActions
                            val date = id.split(":")[1]
                            vm.sheets.open(m.route!!.from.id, m.route.to.id, date, id)
                        },
                        onTimetable = vm::openTimetable,
                        onSetup = { vm.openEditor(null) },
                        onBackToCommute = { vm.setBrowse(null) },
                        onRetry = vm::syncNow,
                        onNoticeAlternative = vm::openSailing,
                        onDismissNotice = vm.sheets::dismissNotice,
                    ),
            )
        }

        is Screen.Timetable -> {
            val now = profile.now()
            val date = screen.date ?: snapshot.today(now)
            val inputs =
                UiInputs(
                    snapshot,
                    settings,
                    reminders.reminders,
                    now,
                    java.time.ZoneId
                        .systemDefault()
                        .id,
                    clock,
                )
            val state = timetableUiState(inputs, screen.from, screen.to, date)
            TimetableScreen(
                state = state,
                onBack = { vm.nav.pop() },
                onRow = { day, id -> vm.sheets.open(screen.from, screen.to, day, id) },
            )
        }

        Screen.Settings -> {
            SettingsScreen(
                settings = settings,
                snapshot = snapshot,
                demoOn = profile.kind == ProfileKind.Demo,
                syncing = syncing,
                actions =
                    SettingsActions(
                        onBack = { vm.nav.pop() },
                        onEditCommute = vm::openEditor,
                        onMakeDefault = { id -> vm.editor.update { it.copy(defaultCommuteId = id) } },
                        update = vm.editor::update,
                        onSyncNow = vm::syncNow,
                        onReset = { vm.editor.resetAll {} },
                        onDemo = vm.editor::setDemo,
                    ),
            )
        }

        is Screen.EditCommute -> {
            editing?.let { draft ->
                CommuteEditor(
                    draft = draft,
                    snapshot = snapshot,
                    isNew = screen.id == null,
                    isDefault = settings.defaultCommute?.id == draft.id,
                    onChange = { vm.editing.value = it },
                    onSave = { makeDefault -> if (vm.editor.saveCommute(draft, makeDefault)) vm.nav.pop() },
                    onDelete = {
                        vm.editor.deleteCommute(draft.id)
                        vm.nav.pop()
                    },
                    onBack = { vm.nav.pop() },
                )
            }
        }
    }

    sheet?.let { st ->
        val now = profile.now()
        val board = snapshot.dayBoard(st.fromId, st.toId, st.date, now)
        if (board == null) {
            vm.sheets.close()
        } else {
            val alternatives =
                catchable(board, now, Plan(st.accessMinutes, st.marginMinutes))
                    .filter {
                        it.sailing.id != st.sailingId &&
                            it.scheduled >
                            (
                                board.sailings
                                    .firstOrNull { s ->
                                        s.id == st.sailingId
                                    }?.let { s -> instant(s.scheduledDeparture) } ?: Instant.MIN
                            )
                    }.take(2)
                    .map {
                        it.sailing.id to
                            "${fullTime(it.scheduled, board.timeZone, clock)} ferry · leave ${fullTime(it.leaveBy, board.timeZone, clock)}"
                    }
            ReminderSheet(
                view = SheetView(st, board, now, clock, reminders.reminders.firstOrNull { it.sailingId == st.sailingId }, alternatives),
                onDismiss = { vm.sheets.close() },
                onEdit = vm.sheets::edit,
                onArm = requestAndArm,
                onRemove = vm.sheets::remove,
                onPickAlternative = { id -> vm.sheets.open(st.fromId, st.toId, id.split(":")[1], id) },
            )
        }
    }

    if (routePicker) {
        RoutePicker(
            snapshot = snapshot,
            current = main?.route?.let { BrowseRoute(it.from.id, it.to.id) },
            onPick = {
                vm.setBrowse(it)
                routePicker = false
            },
            onDismiss = { routePicker = false },
        )
    }
}

/** Choose FROM (any terminal) then TO (only destinations reachable from it). */
@Composable
private fun RoutePicker(
    snapshot: dev.whenboat.app.data.TimetableSnapshot,
    current: BrowseRoute?,
    onPick: (BrowseRoute) -> Unit,
    onDismiss: () -> Unit,
) {
    var from by remember { mutableStateOf<String?>(null) }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = WB.colors.bg,
        titleContentColor = WB.colors.ink,
        title = { Text(stringResource(if (from == null) R.string.pick_from else R.string.pick_to)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                val options =
                    if (from == null) {
                        snapshot.terminals.filter { it.destinations.isNotEmpty() }
                    } else {
                        snapshot
                            .terminal(from)
                            ?.destinations
                            .orEmpty()
                            .mapNotNull { snapshot.terminal(it) }
                    }
                options.forEach { t ->
                    val selected = if (from == null) t.id == current?.from else t.id == current?.to
                    Text(
                        t.name,
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .selectable(selected = selected, role = Role.RadioButton) {
                                val f = from
                                if (f == null) from = t.id else onPick(BrowseRoute(f, t.id))
                            }.padding(vertical = 12.dp),
                        style = WB.type.body,
                        color = if (selected) WB.colors.blue else WB.colors.ink,
                    )
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onDismiss) { Text(stringResource(R.string.cancel), color = WB.colors.blue) } },
    )
}
