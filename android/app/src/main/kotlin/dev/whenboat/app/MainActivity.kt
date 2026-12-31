package dev.whenboat.app

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import dev.whenboat.app.age.AgeCheckPrompt
import dev.whenboat.app.data.DemoConfig
import dev.whenboat.app.data.DemoLocation
import dev.whenboat.app.data.Fetch
import dev.whenboat.app.data.RegionContent
import dev.whenboat.app.data.demoBoats
import dev.whenboat.app.data.demoBusy
import dev.whenboat.app.data.fetchVessels
import dev.whenboat.app.here.LocationAccess
import dev.whenboat.app.live.TripChecks
import dev.whenboat.app.locale.AppLanguage
import dev.whenboat.app.locale.AppLocales
import dev.whenboat.app.panel.PanelScene
import dev.whenboat.app.panel.TimetableWindow
import dev.whenboat.app.panel.sideWindows
import dev.whenboat.app.reminders.LiveUpdate
import dev.whenboat.app.reminders.ReminderReceiver
import dev.whenboat.app.review.ReviewPrompt
import dev.whenboat.app.shortcuts.Shortcuts
import dev.whenboat.app.trips.nearTerminals
import dev.whenboat.app.trips.setupTerminals
import dev.whenboat.app.ui.AdvisoryActions
import dev.whenboat.app.ui.AdvisoryListSheet
import dev.whenboat.app.ui.AdvisoryUi
import dev.whenboat.app.ui.AppViewModel
import dev.whenboat.app.ui.ArmedList
import dev.whenboat.app.ui.BrowseRoute
import dev.whenboat.app.ui.ClipsPage
import dev.whenboat.app.ui.CommuteEditor
import dev.whenboat.app.ui.EndsActions
import dev.whenboat.app.ui.EndsSheet
import dev.whenboat.app.ui.EndsSheetActions
import dev.whenboat.app.ui.EndsSheetHost
import dev.whenboat.app.ui.EndsSheetUi
import dev.whenboat.app.ui.Label
import dev.whenboat.app.ui.LiveBoatsScreen
import dev.whenboat.app.ui.LiveSheetActions
import dev.whenboat.app.ui.LocalMoves
import dev.whenboat.app.ui.LocalTimetableBeside
import dev.whenboat.app.ui.LocationReason
import dev.whenboat.app.ui.LocationSheet
import dev.whenboat.app.ui.LocationSheetActions
import dev.whenboat.app.ui.MainActions
import dev.whenboat.app.ui.MainTabBar
import dev.whenboat.app.ui.NewsSheet
import dev.whenboat.app.ui.PinDialog
import dev.whenboat.app.ui.PinMap
import dev.whenboat.app.ui.PinUi
import dev.whenboat.app.ui.ReminderDelivery
import dev.whenboat.app.ui.ReminderSheet
import dev.whenboat.app.ui.Screen
import dev.whenboat.app.ui.ScreenMoves
import dev.whenboat.app.ui.SettingsActions
import dev.whenboat.app.ui.SetupActions
import dev.whenboat.app.ui.SetupUi
import dev.whenboat.app.ui.SharingScreen
import dev.whenboat.app.ui.SheetView
import dev.whenboat.app.ui.SplashPlayer
import dev.whenboat.app.ui.StyleLoader
import dev.whenboat.app.ui.TAB_LIVE
import dev.whenboat.app.ui.TAB_NEXT
import dev.whenboat.app.ui.TAB_SETTINGS
import dev.whenboat.app.ui.TerminalChoice
import dev.whenboat.app.ui.TimetableScreen
import dev.whenboat.app.ui.TimetableUiState
import dev.whenboat.app.ui.TrackMotion
import dev.whenboat.app.ui.TripMemoryScreen
import dev.whenboat.app.ui.TripSettingsUi
import dev.whenboat.app.ui.TripSetupScreen
import dev.whenboat.app.ui.TwoColumns
import dev.whenboat.app.ui.UiInputs
import dev.whenboat.app.ui.WelcomeInputs
import dev.whenboat.app.ui.WelcomeScreens
import dev.whenboat.app.ui.YourFerriesSection
import dev.whenboat.app.ui.YourFerriesUi
import dev.whenboat.app.ui.arrives
import dev.whenboat.app.ui.bay.MapLight
import dev.whenboat.app.ui.findBoat
import dev.whenboat.app.ui.openDirections
import dev.whenboat.app.ui.pickRow
import dev.whenboat.app.ui.rememberAnimationsDisabled
import dev.whenboat.app.ui.rememberChromeWords
import dev.whenboat.app.ui.rememberEngineLanguage
import dev.whenboat.app.ui.rememberOnline
import dev.whenboat.app.ui.rememberPowerSaveMode
import dev.whenboat.app.ui.rememberRouteAlerts
import dev.whenboat.app.ui.rememberRouteBell
import dev.whenboat.app.ui.rememberWelcome
import dev.whenboat.app.ui.rememberYourFerries
import dev.whenboat.app.ui.reminderDelivery
import dev.whenboat.app.ui.sheetZoneNote
import dev.whenboat.app.ui.theme.WB
import dev.whenboat.app.ui.theme.WhenBoatTheme
import dev.whenboat.app.ui.timetableUiState
import dev.whenboat.app.ui.tripRows
import dev.whenboat.app.variant.VariantMainScreen
import dev.whenboat.app.variant.VariantSettingsScreen
import dev.whenboat.app.variant.variantLiveBoats
import dev.whenboat.app.variant.variantStopLabel
import dev.whenboat.app.variant.variantTimetable
import dev.whenboat.core.engine.Directions
import dev.whenboat.core.engine.GettingThere
import dev.whenboat.core.engine.PlaceLeg
import dev.whenboat.core.engine.Plan
import dev.whenboat.core.engine.SharedFeature
import dev.whenboat.core.engine.SharingAction
import dev.whenboat.core.engine.SharingAsk
import dev.whenboat.core.engine.alternativeLabel
import dev.whenboat.core.engine.catchable
import dev.whenboat.core.engine.parseInstant
import dev.whenboat.core.engine.welcomeText
import java.time.Instant
import java.time.ZoneId
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import dev.whenboat.core.engine.parseInstant as instant

class MainActivity : ComponentActivity() {
    private val vm: AppViewModel by viewModels()

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(AppLocales.wrap(newBase))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleIntent(intent, savedInstanceState == null)
        setContent {
            // Horizon OS: the Layout SDK's scene, so the timetable can open as its own window (panel/).
            PanelScene { WhenBoatTheme { Root(vm) } }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIntent(intent, true)
    }

    override fun onStop() {
        super.onStop()
        // Rotation recreates the activity; only a real trip to the background ends browsing.
        if (!isChangingConfigurations) vm.onBackground()
    }

    private fun handleIntent(
        intent: Intent,
        fresh: Boolean,
    ) {
        if (!fresh) return
        if (intent.getBooleanExtra(TripChecks.EXTRA_ANSWERS_CHECK, false)) graph.tripChecks.dismiss()
        // On my way from a notification action: only this non-exported alias, which no other app can
        // name, starts a trip. A link (ACTION_VIEW) only ever navigates.
        if (intent.component?.className == LiveUpdate.ON_MY_WAY) {
            vm.sharing.opened(ordinary = false)
            vm.welcome.opened(ordinary = false)
            vm.onMyWay(intent.getStringExtra(ReminderReceiver.EXTRA_PROFILE), intent.getStringExtra(LiveUpdate.EXTRA_REMINDER))
            return
        }
        lifecycleScope.launch {
            applyDemoExtras(intent)
            // A deep link, a shortcut, the tile, or the assistant's OPEN_APP_FEATURE `feature` extra.
            val link = Shortcuts.linkFor(this@MainActivity, intent)
            val ordinary = link == null && intent.hasCategory(Intent.CATEGORY_LAUNCHER)
            vm.sharing.opened(ordinary)
            vm.welcome.opened(ordinary)
            link?.let(vm::handleLink)
        }
    }

    /**
     * Debug builds only: `--ez whenboat.demo true --es whenboat.fixedNow 2026-12-07T16:48:00-08:00`, or
     * `--es whenboat.startNow <instant>` for a clock that starts there and runs.
     */
    private suspend fun applyDemoExtras(intent: Intent) {
        if (!BuildConfig.DEMO_ALLOWED || !intent.hasExtra(DemoConfig.EXTRA_DEMO)) return
        // Accept both `--ez whenboat.demo true` and `--es whenboat.demo true`.
        val on =
            intent.getStringExtra(DemoConfig.EXTRA_DEMO)?.toBooleanStrictOrNull()
                ?: intent.getBooleanExtra(DemoConfig.EXTRA_DEMO, false)
        if (!on) {
            graph.setDemo(null)
            graph.boats.show(emptyList())
            return
        }
        val start = intent.getStringExtra(DemoConfig.EXTRA_START_NOW)?.let { runCatching { parseInstant(it) }.getOrNull() }
        val fixed =
            start
                ?: intent.getStringExtra(DemoConfig.EXTRA_FIXED_NOW)?.let { runCatching { parseInstant(it) }.getOrNull() }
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
        graph.setDemo(DemoConfig(fixed, start != null, cancel))
        val boats = intent.getBooleanExtra(DemoConfig.EXTRA_BOATS, false) && Variant.current.likelyBoats
        graph.boats.show(if (boats) demoBoats(graph.current.timetable.snapshot.value, fixed) else emptyList())
        val busy = intent.getBooleanExtra(DemoConfig.EXTRA_BUSY, false) && Variant.current.howFull
        graph.demoBusy.value = if (busy) demoBusy(graph.current.timetable.snapshot.value, fixed) else null
        // `--es whenboat.demo.location 37795500,-122410000,10`: the injected fix (`Demo location`); absent, the default spot.
        graph.setDemoLocation(DemoLocation.parse(intent.getStringExtra(DemoConfig.EXTRA_LOCATION)))
    }
}

/** The most of the screen's height the sheet after an update takes. */
private const val NEWS_SHARE = 0.55f

@Composable
private fun Root(vm: AppViewModel) {
    val context = LocalContext.current
    val stack by vm.nav.stack.collectAsStateWithLifecycle()
    val returnedFrom by vm.nav.returnedFrom.collectAsStateWithLifecycle()
    val main by vm.main.collectAsStateWithLifecycle()
    val settings by vm.settings.collectAsStateWithLifecycle()
    val snapshot by vm.snapshot.collectAsStateWithLifecycle()
    val reminders by vm.reminders.collectAsStateWithLifecycle()
    val panelAsked by vm.panelAsked.collectAsStateWithLifecycle()
    val sheet by vm.sheets.state.collectAsStateWithLifecycle()
    val onTrip by vm.sheets.onTrip.collectAsStateWithLifecycle()
    val trip by vm.sheets.trip.collectAsStateWithLifecycle()
    val tripFerry by vm.sheets.tripFerry.collectAsStateWithLifecycle()
    val liveAsk by vm.sheets.liveAsk.collectAsStateWithLifecycle()
    val editing by vm.editing.collectAsStateWithLifecycle()
    val profile by vm.profile.collectAsStateWithLifecycle()
    val syncing by vm.syncing.collectAsStateWithLifecycle()
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    // Remove animations, watched: motion switches immediately and the track stays still.
    val reduceMotion by rememberAnimationsDisabled()
    val powerSave by rememberPowerSaveMode()
    // This activity's first track draws on (a cold launch); back from Settings or a rotation it doesn't.
    val trackEntered = rememberSaveable { mutableStateOf(false) }
    // The splash a tapped boat or buoy makes (motion spec §17.1), loaded off the main thread.
    val splash = remember(context) { SplashPlayer(context.applicationContext, context.graph.splashGate) }
    DisposableEffect(splash) { onDispose { splash.release() } }
    LaunchedEffect(splash) { withContext(Dispatchers.IO) { splash.prepare() } }
    val splashSound = rememberUpdatedState(settings.reminderSound)
    val clockTick by vm.clockTick.collectAsStateWithLifecycle()
    val advisories by vm.advisories.state.collectAsStateWithLifecycle()
    val routePicker by vm.routePicker.collectAsStateWithLifecycle()
    // "Notices for this route": the list behind the banner of the screen on top.
    val advisoryList by vm.advisoryList.collectAsStateWithLifecycle()
    val uriHandler = LocalUriHandler.current
    val advisoryActions =
        AdvisoryActions(
            onOpenList = { vm.showAdvisoryList(true) },
            onDismiss = vm.advisories::dismiss,
            // `Details` opens the advisory's https link in the browser; no browser, no harm.
            onOpenUrl = { url -> runCatching { uriHandler.openUri(url) } },
        )
    var shownAdvisory: AdvisoryUi? = null

    LaunchedEffect(lifecycle, profile) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { vm.whileVisible() }
    }
    BackHandler(enabled = stack.size > 1) { vm.nav.pop() }

    val notificationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { vm.sheets.arm() }
    // `Show on Lock Screen` and `On my way` post a notification too: the same ask first, then the action only when
    // allowed. After Don't allow the sheet offers neither (`liveOffer`), so the tap never silently does nothing.
    var afterAsk by remember { mutableStateOf<(() -> Unit)?>(null) }
    val liveNotificationPermission =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            vm.sheets.liveAskAnswered(granted)
            if (granted) afterAsk?.invoke()
            afterAsk = null
        }
    val withNotifications = { action: () -> Unit ->
        val needs =
            Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        if (needs) {
            afterAsk = action
            liveNotificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            action()
        }
    }
    val requestAndArm = {
        val needs =
            Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        if (needs) notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS) else vm.sheets.arm()
    }
    val clock = vm.let { (context.applicationContext as WhenBoatApplication).graph.clockFormat(settings) }
    val exact by vm.here.exact.collectAsStateWithLifecycle()
    val exactAsk by vm.here.exactAsk.collectAsStateWithLifecycle()
    val location by vm.here.location.collectAsStateWithLifecycle()
    val driver by vm.driver.collectAsStateWithLifecycle()
    val region by produceState<RegionContent?>(null) { value = context.graph.region() }
    val boats by context.graph.boats.sailings
        .collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    // `Estimate from my location` is the only thing that asks for location: coarse and fine together,
    // never background. Turning it on without a grant asks; the switch stays on whatever the answer,
    // and Settings then says what's off, with `Open Settings`.
    var locationAnswers by remember { mutableIntStateOf(0) }
    val locationPermission =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
            vm.here.refreshAccess()
            locationAnswers++
        }
    // The location sheet, and its `Set a custom time` on the way back to the `Getting there` row.
    var locationSheet by rememberSaveable { mutableStateOf<LocationReason?>(null) }
    var customTimeAsked by remember { mutableStateOf(false) }
    // Where the rider leaves from, and when they need to be there (docs/design/arrive-by.md).
    var endsSheet by rememberSaveable { mutableStateOf<EndsSheet?>(null) }
    val ends by vm.ends.inputs.collectAsStateWithLifecycle()
    val loadStyle: StyleLoader = { dark ->
        val r = context.graph.api.get("/v1/basemap/style-${if (dark) "dark" else "light"}.json")
        (r as? Fetch.Ok)?.body?.replace("{api}", BuildConfig.API_BASE.trimEnd('/'))
    }
    // The commute model (ui/TripController.kt): the ask, its fallbacks, the pick and the memory.
    val setup by vm.trips.setup.collectAsStateWithLifecycle()
    val tripsInputs by vm.trips.inputs.collectAsStateWithLifecycle()
    val tripMemory by vm.trips.memory.collectAsStateWithLifecycle()
    val announcement by vm.trips.announcement.collectAsStateWithLifecycle()
    val nearIds by vm.trips.near.collectAsStateWithLifecycle()
    val tripChoice by vm.trips.choice.collectAsStateWithLifecycle()
    val rootView = androidx.compose.ui.platform.LocalView.current
    val sharingAsk by vm.sharing.ask.collectAsStateWithLifecycle()
    LaunchedEffect(sharingAsk) { if (sharingAsk != SharingAsk.None) vm.welcome.asked() }
    val welcome =
        rememberWelcome(
            vm.welcome,
            WelcomeInputs(
                profile,
                snapshot,
                main?.route,
                settings.pins,
                tripsInputs.memory,
                clock,
                located = tripsInputs.locationOn && vm.trips.closestTerminal() == main?.route?.from?.id,
                setUp = setup == SetupUi.None && main?.hasData == true,
                onTrip = trip != null,
                asked = sharingAsk != SharingAsk.None,
            ),
        )
    // `Now showing … to …, near you.`: once per visit, for TalkBack. It waits while anything covers the main
    // screen (a sheet, the picker, the notices, another screen, setup), then is dropped if it's no longer true.
    val covered =
        sheet != null || endsSheet != null || routePicker || advisoryList || stack.lastOrNull() != Screen.Main ||
            setup != SetupUi.None || welcome.step != null || welcome.news != null
    LaunchedEffect(announcement, covered) {
        val said = announcement ?: return@LaunchedEffect
        if (covered) return@LaunchedEffect
        val shown = vm.trips.choice.value
        if (shown?.from == said.from && shown.to == said.to) rootView.announceForAccessibility(said.text)
        vm.trips.announced()
    }
    // The first-run ask's `Use my location`: the system prompt, then the rider's wish is on whatever the answer.
    val askPermission =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
            vm.here.refreshAccess()
            vm.trips.answerAsk(true)
        }
    val setupActions =
        SetupActions(
            onUseLocation = {
                if (vm.here.refreshAccess() == LocationAccess.Precise) {
                    vm.trips.answerAsk(true)
                } else {
                    askPermission.launch(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION))
                }
            },
            onStopFinding = vm.trips::stopFinding,
            onTerminal = vm.trips::pickTerminal,
            onOpenSettings = {
                context.startActivity(
                    android.content.Intent(
                        android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        android.net.Uri.parse("package:${context.packageName}"),
                    ),
                )
            },
        )
    val onLocation: (Boolean) -> Unit = { on ->
        vm.here.setLocation(on)
        val access = vm.here.refreshAccess()
        if (on && (access == LocationAccess.Denied || access == LocationAccess.Approximate)) {
            locationPermission.launch(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION))
        }
    }

    // The full timetable for a pair: its own screen, and the column beside the answer in a wide panel.
    val timetableFor: @Composable (from: String, to: String, date: String?) -> TimetableUiState = { from, to, date ->
        // Rows change state as leave-by times and departures pass: recompute then, on return and on clock changes.
        var rowTick by remember { mutableIntStateOf(0) }
        val now = remember(profile, snapshot, clockTick, rowTick) { profile.now() }
        val day = date ?: snapshot.today(now)
        val inputs =
            UiInputs(
                snapshot.marked(advisories),
                settings,
                reminders.armed,
                now,
                java.time.ZoneId
                    .systemDefault()
                    .id,
                clock,
                silencedSounds = vm.gate.silencedSounds(),
                backgroundRestricted = vm.gate.backgroundRestricted(),
                advisories = advisories,
                driver = driver,
                trips = tripsInputs,
                words = rememberChromeWords(),
                lang = rememberEngineLanguage(),
                boats = boats,
                busy = busy,
                connections = region?.pack?.connections(snapshot.region).orEmpty(),
            )
        // The main screen's plan and location for its own pair, so a row reads as it does there.
        val state = variantTimetable(timetableUiState(inputs, from, to, day, main), from, to, snapshot)
        // The rows' next change (a leave-by or a departure passing) recomputes them.
        LaunchedEffect(state.nextChange, profile) {
            val next = state.nextChange ?: return@LaunchedEffect
            if (!profile.appWaits) return@LaunchedEffect
            delay(
                java.time.Duration
                    .between(profile.now(), next)
                    .toMillis()
                    .coerceAtLeast(1),
            )
            rowTick++
        }
        state
    }

    val ageGroup by context.graph.age.group
        .collectAsStateWithLifecycle()
    val sharingOffered = context.graph.sharingAvailable && ageGroup.allowsSharing && profile.kind == ProfileKind.Live
    // `What it can do`, over Settings.
    var clips by rememberSaveable { mutableStateOf(false) }
    val settingsTab: @Composable () -> Unit = {
        VariantSettingsScreen(
            settings = settings,
            snapshot = snapshot,
            now = remember(profile, clockTick, snapshot) { profile.now() },
            clock = clock,
            demoOn = profile.kind == ProfileKind.Demo,
            syncing = syncing,
            actions =
                SettingsActions(
                    onEditCommute = vm::openEditor,
                    onMakeDefault = { id -> vm.editor.update { it.copy(defaultCommuteId = id) } },
                    update = vm.editor::update,
                    onSyncNow = vm::syncNow,
                    onReset = {
                        // Below Android 13 nothing remakes the screen when Reset undoes a language pick: do it here.
                        val remake =
                            Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU &&
                                AppLocales.chosen(context) != AppLanguage.System
                        vm.editor.resetAll {
                            // The Live boats map opens on the whole bay again.
                            vm.liveView.value = null
                            vm.liveBay?.forget()
                            // The ask comes back over the answer.
                            vm.selectTab(TAB_NEXT)
                            if (remake) (context as? Activity)?.recreate()
                        }
                    },
                    onDemo = vm.editor::setDemo,
                    onLocation = onLocation,
                    onRefreshLocation = { vm.here.refreshAccess() },
                    onExact = vm.here::chooseExact,
                    onTrips = { vm.nav.push(Screen.TripMemory) },
                    bay3d = vm.liveBay != null,
                    onSharing = vm.sharing::choose.takeIf { sharingOffered },
                    armed = ArmedList(reminders.armed, clock, vm.sheets::remove),
                    onClips = { clips = true }.takeIf { welcome.offer.clips },
                    routeAlerts = rememberRouteAlerts(profile, snapshot, main?.route),
                ),
            returnedFrom = returnedFrom,
            onFocusReturned = vm.nav::focusReturned,
            location =
                if (settings.tripModel) {
                    location.copy(
                        exact = exact,
                        unset = tripsInputs.locationOff,
                        trips =
                            TripSettingsUi(
                                effect = main?.paceEffect,
                                // One `Time to …` row, for the terminal on screen; Woodstock times each of its two docks.
                                terminals =
                                    listOfNotNull(
                                        main?.route?.from,
                                        main?.route?.to.takeIf { Variant.current == Variant.Woodstock },
                                    ).map { TerminalChoice(it.id, variantStopLabel(it.ref())) },
                            ),
                    )
                } else {
                    location
                },
        )
    }

    val welcomeStep = welcome.step
    if (welcomeStep != null && stack.last() == Screen.Main) {
        CompositionLocalProvider(LocalMoves provides !reduceMotion) {
            Box(Modifier.arrives(Unit, comesIn = true)) {
                WelcomeScreens(welcomeStep, welcome.offer.steps, welcome.ferries, welcome.actions) { top ->
                    val choose = { action: SharingAction ->
                        vm.sharing.choose(action)
                        welcome.actions.onSkip()
                    }
                    SharingScreen(onChoose = choose, onLeave = welcome.actions.onBack, top = top)
                }
            }
        }
        return
    }
    if (clips) {
        BackHandler { clips = false }
        CompositionLocalProvider(LocalMoves provides !reduceMotion) {
            Box(Modifier.arrives(Unit, comesIn = true)) { ClipsPage { clips = false } }
        }
        return
    }

    if (sharingAsk == SharingAsk.Full && stack.last() == Screen.Main) {
        DisposableEffect(vm) {
            vm.sharing.onScreen = true
            onDispose { vm.sharing.onScreen = false }
        }
        CompositionLocalProvider(LocalMoves provides !reduceMotion) {
            Box(Modifier.arrives(Unit, comesIn = true)) { SharingScreen(onChoose = vm.sharing::choose, onLeave = vm.sharing::left) }
        }
        return
    }

    // Settings keeps its place while a page it opened is up, and starts at the top on the next visit to the tab.
    val settingsPlace = rememberSaveableStateHolder()
    CompositionLocalProvider(LocalMoves provides !reduceMotion) {
        ScreenMoves(stack) { screen ->
            when (screen) {
                Screen.Main -> {
                    // The tabs: the answer (Next boat), where the boats are now (Live boats) and Settings.
                    val mainTab by vm.mainTab.collectAsStateWithLifecycle()
                    BackHandler(enabled = mainTab != TAB_NEXT) { vm.selectTab(TAB_NEXT) }
                    LaunchedEffect(settings.mapLight) { vm.liveBay?.light = MapLight.of(settings.mapLight) }
                    LaunchedEffect(mainTab) { if (mainTab != TAB_SETTINGS) settingsPlace.removeState(TAB_SETTINGS) }
                    val asking = settings.tripModel && setup != SetupUi.None
                    // The sheet after an update waits under a picker or a sheet the rider opened.
                    val newsWaits = sheet != null || endsSheet != null || routePicker || advisoryList
                    val liveView by vm.liveView.collectAsStateWithLifecycle()
                    val soughtBoat by vm.soughtBoat.collectAsStateWithLifecycle()
                    val sharedLink by vm.sharedLink.collectAsStateWithLifecycle()
                    val profileKind =
                        vm.profile
                            .collectAsStateWithLifecycle()
                            .value.kind
                    Scaffold(
                        containerColor = WB.colors.bg,
                        // No tabs while the first-run ask is up: it is answered before anything else.
                        bottomBar = {
                            if (!asking) {
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    welcome.news?.takeIf { mainTab == TAB_NEXT && !newsWaits }?.let { rows ->
                                        DisposableEffect(vm) {
                                            vm.welcome.newsOnScreen = true
                                            onDispose { vm.welcome.newsOnScreen = false }
                                        }
                                        val tallest = LocalConfiguration.current.screenHeightDp.dp * NEWS_SHARE
                                        NewsSheet(rows, welcome.ferries.alerts, welcome.actions, tallest, Modifier.arrives(Unit, comesIn = true))
                                    }
                                    MainTabBar(selected = mainTab, onSelect = vm::selectTab)
                                }
                            }
                        },
                    ) { pad ->
                        // The tab that opens fades in; the map has its own surface and is simply there.
                        val shows = if (mainTab == TAB_LIVE) null else mainTab to asking
                        Box(Modifier.padding(pad).consumeWindowInsets(pad).arrives(shows)) {
                            // A profile change starts the screen over; demo mode never asks the API.
                            if (mainTab == TAB_LIVE) {
                                key(profileKind) {
                                    LiveBoatsScreen(
                                        load = {
                                            if (profileKind ==
                                                ProfileKind.Live
                                            ) {
                                                fetchVessels(context.graph.api, BuildConfig.REGION)
                                            } else {
                                                null
                                            }
                                        },
                                        loadStyle = loadStyle,
                                        timeZone = snapshot.timeZone,
                                        clock = clock,
                                        now = {
                                            vm.profile.value
                                                .now()
                                                .toEpochMilli()
                                        },
                                        view = liveView,
                                        onView = { vm.liveView.value = it },
                                        sought = soughtBoat,
                                        onSought = { vm.soughtBoat.value = it },
                                        link = sharedLink,
                                        // Woodstock: the shuttle and its two docks only.
                                        only = variantLiveBoats,
                                        // Demo mode asks for no positions, so it has no 3D map to show.
                                        bay = vm.liveBay.takeIf { profileKind == ProfileKind.Live },
                                        reduceMotion = reduceMotion,
                                        glide = settings.waveMotion && !powerSave,
                                        recent = vm::recentPlace,
                                        locate =
                                            vm::placeOnMap.takeIf {
                                                settings.useLocation && location.access == LocationAccess.Precise
                                            },
                                    )
                                }
                            } else if (mainTab == TAB_SETTINGS && !asking) {
                                settingsPlace.SaveableStateProvider(TAB_SETTINGS) { settingsTab() }
                            } else {
                                // The track's ambient (motion spec §7): Wave motion on, not Battery Saver, and nothing
                                // over the main screen. The foot adds its own lifecycle, visibility and answer-validity checks.
                                val motion =
                                    TrackMotion(
                                        ambient =
                                            settings.waveMotion && !powerSave && sheet == null && endsSheet == null &&
                                                !routePicker && !advisoryList,
                                        now = { vm.profile.value.now() },
                                        entered = trackEntered,
                                        splash = { splash.play(splashSound.value) },
                                    )
                                // The commute model's ask, `Finding your terminal…` or the terminal list stands in front of the answer.
                                val tripSetup = setup.takeIf { settings.tripModel && it != SetupUi.None }
                                if (tripSetup != null) {
                                    TripSetupScreen(
                                        tripSetup,
                                        remember(snapshot) { snapshot.setupTerminals(::variantStopLabel) },
                                        setupActions,
                                        count = welcome.offer.steps.size + 1,
                                    )
                                } else {
                                    // A wide Horizon OS panel puts the full timetable beside the answer (TwoColumns.kt).
                                    val route = main?.takeIf { it.hasData }?.route
                                    val beside: (@Composable () -> Unit)? =
                                        route?.let { r ->
                                            {
                                                TimetableScreen(
                                                    state = timetableFor(r.from.id, r.to.id, null),
                                                    onBack = null,
                                                    onRow = { id -> vm.onRow(r.from.id, r.to.id, id) },
                                                    // The next boat: a tap on a row never moves the list.
                                                    centerOn = main?.nextAnswer?.primary?.sailingId,
                                                )
                                            }
                                        }
                                    // Where Horizon OS places spatial windows, the timetable is its own window on the panel's
                                    // end side; until it is placed (or with no slot), a wide panel shows it as a second column.
                                    val side = sideWindows()
                                    val placed = side && beside != null && TimetableWindow(beside)
                                    CompositionLocalProvider(LocalTimetableBeside provides placed) {
                                        TwoColumns(beside.takeUnless { placed }) {
                                            val start =
                                                remember(main, profile, clockTick, settings, snapshot, reminders, onTrip, liveAsk) {
                                                    vm.sheets.answerStart(main)
                                                }
                                            // WhenBoat's MainScreen, or Woodstock's (the flavor's VariantUi.kt).
                                            VariantMainScreen(
                                                state = main,
                                                settings = settings,
                                                snapshot = snapshot,
                                                syncing = syncing,
                                                reduceMotion = reduceMotion,
                                                advisoryActions = advisoryActions,
                                                actions =
                                                    MainActions(
                                                        onFlip = vm::flipDirection,
                                                        onMyWay =
                                                            start?.let { tapped ->
                                                                {
                                                                    if (main?.locationOff == true) {
                                                                        locationSheet = LocationReason.OnMyWay
                                                                    } else {
                                                                        withNotifications {
                                                                            vm.sheets.startAnswerTrip(vm.main.value, tapped) {
                                                                                Toast
                                                                                    .makeText(
                                                                                        context,
                                                                                        R.string.try_again,
                                                                                        Toast.LENGTH_SHORT,
                                                                                    ).show()
                                                                            }
                                                                        }
                                                                    }
                                                                }
                                                            },
                                                        onMyWayNeedsLocation = main?.locationOff == true,
                                                        onTurnOnLocation = { locationSheet = LocationReason.Distance },
                                                        customTimeAsked = customTimeAsked,
                                                        onCustomTimeAsked = { customTimeAsked = false },
                                                        onStopTrip = trip?.let { id -> { vm.sheets.stopTrip(id) } },
                                                        // Past the leave time the answer moves on; the rider is still on the way.
                                                        tripFerry = tripFerry.takeIf { onTrip != main?.answer?.primary?.sailingId },
                                                        onRoute = { vm.showRoutePicker(true) },
                                                        onAnswer = {
                                                            val m = main ?: return@MainActions
                                                            val p = m.answer?.primary ?: return@MainActions
                                                            vm.sheets.open(
                                                                m.route!!.from.id,
                                                                m.route.to.id,
                                                                p.sailing.serviceDate,
                                                                p.sailingId,
                                                            )
                                                            Shortcuts.reportUsed(context, Shortcuts.REMIND_NEXT)
                                                        },
                                                        onRow = { id ->
                                                            val m = main ?: return@MainActions
                                                            vm.onRow(m.route!!.from.id, m.route.to.id, id)
                                                        },
                                                        panelAsked = panelAsked,
                                                        onPanelInView = vm::panelInView,
                                                        onBackToNext = { vm.showBoat(null) },
                                                        onBoat = vm::findBoat,
                                                        onTimetable = vm::openTimetable,
                                                        onSetup = { vm.openEditor(null) },
                                                        onBackToCommute = { vm.setBrowse(null) },
                                                        onRetry = vm::syncNow,
                                                        onNoticeAlternative = vm::openSailing,
                                                        onDismissNotice = vm.sheets::dismissNotice,
                                                        onDirection = { vm.setBrowse(it) },
                                                        // The `Getting there` row: FROM is the route on screen's.
                                                        onGettingThere = vm::chooseGettingThere,
                                                        onTypedTime = vm::typeTimeToFrom,
                                                        onShowOnLockScreen = { withNotifications(vm::showNextOnLockScreen) },
                                                        // Google Maps, else any maps app's pin, else the browser;
                                                        // nothing stored, nothing sent to WhenBoat.
                                                        onDirections = {
                                                            vm.used(SharedFeature.Directions)
                                                            openDirections(context, it)
                                                        },
                                                        bell = rememberRouteBell(profile, snapshot, main?.route),
                                                        onExact = vm.here::chooseExact.takeIf { exactAsk },
                                                        ends =
                                                            EndsActions(
                                                                onLeavingFrom = { endsSheet = EndsSheet.LeavingFrom },
                                                                onArriveBy = { endsSheet = EndsSheet.ArriveBy },
                                                                onLeave = vm.ends::leave,
                                                                onClearTime = vm.ends::clearTime,
                                                            ),
                                                    ),
                                                returnedFrom = returnedFrom,
                                                onFocusReturned = vm.nav::focusReturned,
                                                motion = motion,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                is Screen.Timetable -> {
                    val state = timetableFor(screen.from, screen.to, screen.date)
                    if (screen == stack.last()) shownAdvisory = state.advisory
                    TimetableScreen(
                        state = state,
                        onBack = { vm.nav.pop() },
                        onRow = { id ->
                            vm.onRow(screen.from, screen.to, id)
                            vm.nav.pop()
                        },
                        advisoryActions = advisoryActions,
                    )
                }

                Screen.TripMemory -> {
                    val resources = LocalResources.current
                    val lang = rememberEngineLanguage()
                    // The day `Today` heads: the injected clock's, in the terminals' zone, read again on each clock tick.
                    val today =
                        remember(profile, snapshot, clockTick) {
                            profile.now().atZone(java.time.ZoneId.of(snapshot.timeZone)).toLocalDate()
                        }
                    TripMemoryScreen(
                        rows =
                            remember(tripMemory, snapshot, clock, today, lang) {
                                listOfNotNull(pickRow(tripMemory.pick, snapshot, clock, resources, lang)) +
                                    tripRows(tripMemory.memory, snapshot, clock, resources, today, lang)
                            },
                        onForget = vm.trips::forget,
                        onBack = { vm.nav.pop() },
                    )
                }

                is Screen.EditCommute -> {
                    // As it last was, while it slides away after Save.
                    val last = remember { mutableStateOf(editing) }
                    editing?.let { last.value = it }
                    last.value?.let { draft ->
                        CommuteEditor(
                            draft = draft,
                            snapshot = snapshot,
                            driver = driver,
                            clock = clock,
                            isNew = screen.id == null,
                            isDefault = settings.defaultCommute?.id == draft.id,
                            onChange = { vm.editing.value = it },
                            onSave = { makeDefault -> if (vm.editor.saveCommute(draft, makeDefault)) vm.nav.pop() },
                            onDelete = {
                                vm.editor.deleteCommute(draft.id)
                                vm.nav.pop()
                            },
                            onBack = { vm.nav.pop() },
                            elapsedMillis = context.graph::elapsedMillis,
                        )
                    }
                }
            }
        }
    }

    sheet?.let { st ->
        val lang = rememberEngineLanguage()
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
                    // The engine's one wording for an offered sailing: `Use the 6:05 PM ferry`.
                    .map { it.sailing.id to alternativeLabel(it.scheduled, now, board.timeZone, clock, lang) }
            val existing = reminders.armed.firstOrNull { it.sailingId == st.sailingId }
            // Again on every recompute of the main screen (a tick, a fix): the row's words, live.
            val cannot = remember(main, clockTick, st, settings) { vm.sheets.cannotLine(st) }
            val onLockScreen by vm.sheets.onLockScreen.collectAsStateWithLifecycle()
            val live =
                remember(main, clockTick, st, settings, onLockScreen, onTrip, liveAsk, tripsInputs.locationOff) {
                    // On my way needs location: the main screen says so, and the sheet doesn't offer it.
                    // Nor from too far away, where the boat can't be reached.
                    val far = main?.answer?.tooFar == true && main?.route?.from?.id == st.fromId
                    vm.sheets.liveOffer(st)?.let { if (tripsInputs.locationOff || far) it.copy(onMyWay = false) else it }
                }
            ReminderSheet(
                view =
                    SheetView(
                        st,
                        board,
                        now,
                        clock,
                        existing,
                        alternatives,
                        delivery =
                            existing?.let { reminderDelivery(it, vm.gate.silencedSounds(), vm.gate.backgroundRestricted()) }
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
                onDismiss = { vm.sheets.close() },
                onEdit = vm.sheets::edit,
                onArm = requestAndArm,
                onRemove = vm.sheets::remove,
                onPickAlternative = { id -> vm.sheets.open(st.fromId, st.toId, id.split(":")[1], id) },
                live =
                    LiveSheetActions(
                        onShow = { withNotifications(vm.sheets::showOnLockScreen) },
                        onRemove = vm.sheets::removeFromLockScreen,
                        onMyWay = { withNotifications(vm.sheets::onMyWay) },
                        onStop = { vm.sheets.stopTrip(trip) },
                    ),
            )
        }
    }

    val listed = if (stack.last() == Screen.Main) main?.advisory else shownAdvisory
    if (advisoryList && listed != null) {
        AdvisoryListSheet(listed, advisoryActions, onClose = { vm.showAdvisoryList(false) })
    } else if (advisoryList) {
        // Every notice was dismissed (or they ended): the list closes itself.
        LaunchedEffect(Unit) { vm.showAdvisoryList(false) }
    }

    val needsLocation = locationSheet
    if (needsLocation != null) {
        val activity = context as? android.app.Activity
        // As `Closest to me`: the wish is on, the grant is gone and Android won't ask again.
        val asksAgain =
            remember(locationAnswers, settings.useLocation, location.access) {
                !settings.useLocation ||
                    activity?.shouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION) != false
            }
        LaunchedEffect(tripsInputs.locationOff) { if (!tripsInputs.locationOff) locationSheet = null }
        LocationSheet(
            needsLocation,
            location.access,
            asksAgain,
            Variant.current.accessTo,
            LocationSheetActions(
                onUse = { onLocation(true) },
                onAppSettings = setupActions.onOpenSettings,
                onPhoneSettings = {
                    // The switch too, so the answer follows as soon as the phone's location is back.
                    vm.here.setLocation(true)
                    context.startActivity(android.content.Intent(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS))
                },
                onCustomTime = {
                    locationSheet = null
                    customTimeAsked = true
                },
                onDismiss = { locationSheet = null },
            ),
        )
    }

    LaunchedEffect(main, ageGroup) { main?.let(vm.ends::askFor) }
    val shownEnds = endsSheet
    val under = main?.takeIf { it.ends != null }
    val set = under?.route?.let { ends?.on(it) }
    // A trip with neither end came on screen: a sheet that can't show is closed, not kept for a later trip.
    LaunchedEffect(main?.noEnds) { if (main?.noEnds == true) endsSheet = null }
    if (shownEnds != null && set != null) {
        LaunchedEffect(Unit) { vm.ends.opened() }
        val ui =
            EndsSheetUi(
                under,
                set,
                settings.pace,
                under.usualAfter,
                remember(profile, clockTick) { profile.now() },
                clock,
                java.time.ZoneId
                    .systemDefault()
                    .id,
                canLocate = tripsInputs.canLocate || tripsInputs.locationOn,
                online = rememberOnline(),
            )
        EndsSheetHost(
            shownEnds,
            ui,
            EndsSheetActions(
                onHere = {
                    vm.ends.leaveFromHere()
                    if (tripsInputs.locationOff) {
                        // Where Android won't ask again, or the whole phone's location is off, the sheet has the steps.
                        val asks =
                            !settings.useLocation || location.access == LocationAccess.Precise ||
                                (
                                    location.access != LocationAccess.DeviceOff &&
                                        (context as? Activity)
                                            ?.shouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION) != false
                                )
                        if (asks) {
                            onLocation(true)
                        } else {
                            endsSheet = null
                            locationSheet = LocationReason.Distance
                        }
                    }
                },
                onLeave = vm.ends::leave,
                onWay = vm::chooseGettingThere,
                onOwnTime = vm.ends::leaveInOwnTime,
                onSave = vm.ends::save,
                onRemove = vm.ends::remove,
                onArrive = vm.ends::arrive,
                onDismiss = { endsSheet = null },
            ),
        ) { leg, way, onUse, onBack ->
            val terminal = if (leg == PlaceLeg.To) under.route?.from else under.route?.to
            if (terminal != null) {
                val pin =
                    PinUi(
                        leg,
                        terminal.id,
                        terminal.shortName.ifBlank { terminal.name },
                        Directions.point(driver.directions(terminal.id), GettingThere.Walk.wire),
                        set.tableAt(terminal.id),
                        settings.pace,
                        vm.ends::ask.takeIf { ageGroup.allowsAlerts },
                        way,
                    )
                PinDialog(pin, onUse, onBack) { modifier, at, events -> PinMap(pin, at, events, loadStyle, modifier) }
            }
        }
    }

    if (routePicker) {
        RoutePicker(
            snapshot = snapshot,
            current = main?.route?.let { BrowseRoute(it.from.id, it.to.id) },
            onPick = {
                vm.setBrowse(it)
                vm.showRoutePicker(false)
            },
            onDismiss = { vm.showRoutePicker(false) },
            ferries =
                rememberYourFerries(
                    profile,
                    snapshot,
                    settings.pins,
                    main?.route,
                    onOpen = {
                        vm.openFerry(it)
                        vm.showRoutePicker(false)
                    },
                    onPin = { vm.welcome.pin(listOf(it)) },
                    onUnpin = vm.welcome::unpin,
                ),
            // `Near you`: the engine's nearYou (the closest terminals, quickest first, at most 4), in its order.
            near = remember(snapshot, nearIds) { snapshot.nearTerminals(nearIds) },
            automatic = tripChoice?.source != dev.whenboat.core.engine.TripSource.Pick,
            // The commute model: `Closest to me` is always the way back to automatic. It clears a pick, and with
            // location off (refused, or `Only this time` lapsed) it is the rider's tap that may ask again.
            onClosest =
                {
                    val access = vm.here.refreshAccess()
                    val activity = context as? android.app.Activity
                    // The OS has said no for good (the rider's wish is on, the grant is gone and Android won't ask
                    // again): `Closest to me` opens the app's settings page, as Settings' `Open Settings` does, and
                    // leaves the wish alone. commute-model.md: Don't Allow is never asked again.
                    val refused =
                        settings.useLocation && access == LocationAccess.Denied &&
                            activity?.shouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION) == false
                    when {
                        refused -> setupActions.onOpenSettings()

                        !tripsInputs.locationOn -> onLocation(true)

                        // Location on: a fix now, so the trip follows where the rider is.
                        else -> vm.here.locateNow()
                    }
                    vm.trips.pick(null)
                    vm.showRoutePicker(false)
                }.takeIf { settings.tripModel },
            // As on Apple: the located terminal's name, else `Not found yet`, else `Location is off`.
            closestValue =
                when {
                    !tripsInputs.locationOn -> {
                        stringResource(R.string.trip_closest_off)
                    }

                    else -> {
                        vm.trips.closestTerminal()?.let { id -> snapshot.terminal(id)?.name }
                            ?: stringResource(R.string.trip_closest_not_found)
                    }
                },
        )
    }
    // Once, after the move from commutes: what was kept and what wasn't, in the words Apple and the web board use.
    val carried = settings.carryOver?.takeIf { settings.tripModel && !it.seen && (it.notes.isNotEmpty() || it.dropped.isNotEmpty()) }
    // The answer alone on screen, with nothing wrong, no trip running and no banner: only then may the app ask for a rating.
    val tab by vm.mainTab.collectAsStateWithLifecycle()
    val calm =
        !covered && tab == TAB_NEXT && locationSheet == null && !customTimeAsked && carried == null && trip == null &&
            profile.kind == ProfileKind.Live && main?.let { it.hasData && it.notices.isEmpty() && it.advisory == null } == true
    ReviewPrompt(context.graph.reviews, calm, clockTick)
    if (profile.kind == ProfileKind.Live) AgeCheckPrompt(context.graph.age)
    if (carried != null && setup == SetupUi.None) {
        val gone = carriedOverItems(carried.notes, carried.dropped) { id -> snapshot.terminal(id)?.name ?: id }
        AlertDialog(
            onDismissRequest = vm.trips::noteSeen,
            containerColor = WB.colors.bg,
            titleContentColor = WB.colors.ink,
            title = { Text(stringResource(R.string.trip_note_title)) },
            text = {
                Column {
                    Text(stringResource(R.string.trip_note_body), style = WB.type.body, color = WB.colors.ink)
                    if ("headsUpRetired" in carried.notes) {
                        Text(
                            stringResource(R.string.trip_note_heads_up),
                            Modifier.padding(top = 8.dp),
                            style = WB.type.body,
                            color = WB.colors.ink,
                        )
                    }
                    if (gone.isNotEmpty()) {
                        val words =
                            gone.map { item ->
                                when (item) {
                                    is CarriedItem.Word -> stringResource(item.res)
                                    is CarriedItem.Other -> stringResource(R.string.trip_note_other, item.from, item.to)
                                }
                            }
                        Text(
                            stringResource(R.string.trip_note_dropped, words.joinToString(", ")),
                            Modifier.padding(top = 8.dp),
                            style = WB.type.body,
                            color = WB.colors.ink,
                        )
                    }
                }
            },
            confirmButton = { TextButton(vm.trips::noteSeen) { Text(stringResource(R.string.trip_note_ok), color = WB.colors.blue) } },
        )
    }
}

/** One item of the note's `Not carried over:` list. */
internal sealed interface CarriedItem {
    data class Word(
        @param:androidx.annotation.StringRes val res: Int,
    ) : CarriedItem

    /** Another commute, by its terminals' names. */
    data class Other(
        val from: String,
        val to: String,
    ) : CarriedItem
}

/**
 * What the move from commutes didn't carry over, in the order Apple and the
 * web board list it: commute windows and days and place names (any commute),
 * parking minutes, timed walks, then each other commute by name.
 */
internal fun carriedOverItems(
    notes: List<String>,
    dropped: List<String>,
    name: (String) -> String,
): List<CarriedItem> =
    buildList {
        if ("labels" in notes) {
            add(CarriedItem.Word(R.string.trip_note_windows))
            add(CarriedItem.Word(R.string.trip_note_days))
            add(CarriedItem.Word(R.string.trip_note_labels))
        }
        if ("parking" in notes) add(CarriedItem.Word(R.string.trip_note_parking))
        if ("walkTiming" in notes) add(CarriedItem.Word(R.string.trip_note_walks))
        for (d in dropped) {
            val ends = d.split(" ⇄ ")
            if (ends.size == 2) add(CarriedItem.Other(name(ends[0]), name(ends[1])))
        }
    }

/**
 * Choose FROM (any terminal) then TO (only destinations reachable from it). The current one has its radio filled.
 * On FROM (commute-model.md "The one-tap override"): `Closest to me`, then while location has placed the rider
 * `Near you` ([near]: the engine's `nearYou`, the closest terminals quickest first, at most 4, in its order), then
 * `All terminals` (every one, by name, the near ones included) on both steps. Rows are names only.
 * TalkBack hears "Selected" once on FROM: on `Closest to me` while [automatic] (no pick is live), else on the
 * FROM under `Near you` when it is listed there, else under `All terminals`. The radios stay filled on every row
 * of the current terminal.
 */
@Composable
internal fun RoutePicker(
    snapshot: dev.whenboat.app.data.TimetableSnapshot,
    current: BrowseRoute?,
    onPick: (BrowseRoute) -> Unit,
    onDismiss: () -> Unit,
    onClosest: (() -> Unit)? = null,
    /** Under `Closest to me`: `Location is off` when it is. */
    closestValue: String? = null,
    near: List<dev.whenboat.core.model.Terminal> = emptyList(),
    /** No pick is live: `Closest to me` is the selected row. */
    automatic: Boolean = true,
    /** `Your ferries`, over everything else on FROM; null for Woodstock. */
    ferries: YourFerriesUi? = null,
) {
    var from by rememberSaveable { mutableStateOf<String?>(null) }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = WB.colors.bg,
        titleContentColor = WB.colors.ink,
        title = {
            val lang = rememberEngineLanguage()
            Text(
                when {
                    from != null -> stringResource(R.string.pick_to)
                    ferries != null -> welcomeText(lang, "change")
                    else -> stringResource(R.string.pick_from)
                },
            )
        },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()).selectableGroup()) {
                val options = if (from == null) snapshot.boardingTerminals else snapshot.destinationsFrom(from)
                val pickLabel = stringResource(R.string.pick_terminal)
                val selectedState = stringResource(R.string.state_selected)
                val notSelectedState = stringResource(R.string.state_not_selected)
                val closestSelected = from == null && onClosest != null && automatic
                val nearSelected = from == null && !closestSelected && near.any { it.id == current?.from }
                if (from == null && ferries != null) {
                    YourFerriesSection(ferries)
                    Label(stringResource(R.string.pick_from), Modifier.padding(top = 16.dp, bottom = 4.dp).semantics { heading() })
                }
                if (from == null && onClosest != null) {
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .clickable(role = Role.Button, onClick = onClosest)
                            .semantics(mergeDescendants = true) { if (closestSelected) stateDescription = selectedState }
                            .padding(vertical = 6.dp),
                        verticalArrangement = Arrangement.Center,
                    ) {
                        Text(stringResource(R.string.trip_closest), style = WB.type.body, color = WB.colors.blue)
                        closestValue?.let { Text(it, style = WB.type.zoneNote, color = WB.colors.ink2) }
                    }
                }
                // A tap on the current terminal keeps it, so every row stays an action for TalkBack. Compose
                // drops the click action from a node marked `selected`, so the state is said in words instead.
                // [spoken]: this row's section is the one where the current terminal is said to be selected.
                val row: @Composable (dev.whenboat.core.model.Terminal, Boolean) -> Unit = { t, spoken ->
                    val selected = if (from == null) t.id == current?.from else t.id == current?.to
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .clickable(role = Role.RadioButton, onClickLabel = pickLabel) {
                                val f = from
                                if (f == null) from = t.id else onPick(BrowseRoute(f, t.id))
                            }.semantics { stateDescription = if (selected && spoken) selectedState else notSelectedState },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(
                            selected = selected,
                            onClick = null,
                            colors = RadioButtonDefaults.colors(selectedColor = WB.colors.blue, unselectedColor = WB.colors.ink2),
                        )
                        Text(
                            t.name,
                            Modifier.padding(start = 12.dp, top = 10.dp, bottom = 10.dp),
                            style = WB.type.body,
                            color = WB.colors.ink,
                        )
                    }
                }
                // `Near you` only on FROM while location has placed the rider; `All terminals` always, every one, on both steps.
                val nearShown = from == null && near.isNotEmpty()
                if (nearShown) {
                    Label(stringResource(R.string.trip_near_you), Modifier.padding(top = 12.dp, bottom = 4.dp).semantics { heading() })
                    near.forEach { row(it, nearSelected) }
                }
                Label(
                    stringResource(R.string.trip_all_terminals),
                    Modifier.padding(top = if (nearShown) 16.dp else 12.dp, bottom = 4.dp).semantics { heading() },
                )
                options.forEach { row(it, from != null || (!closestSelected && !nearSelected)) }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onDismiss) { Text(stringResource(R.string.cancel), color = WB.colors.blue) } },
    )
}
