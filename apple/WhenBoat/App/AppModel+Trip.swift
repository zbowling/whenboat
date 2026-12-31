import Foundation
import SwiftUI
import WhenBoatKit

#if canImport(UIKit)
import UIKit
#endif

// The commute model in the app (docs/domain/commute-model.md): which trip is
// on screen (`chooseTrip`, a pick always wins), the first-run ask and its
// fallback, the trip memory and the decision the widgets and the watch
// follow. The memory, the pick and whether setup was shown live in the device
// file (`TripFiles.device`), never in the backed-up settings; the decision in
// its own file outside backups. Nothing here is sent anywhere but the
// decision, to the rider's own watch.
extension AppModel {
    /// What setup is showing over the main screen, if anything.
    enum SetupStage: Hashable {
        case none
        /// `Where are you leaving from?` with `Use my location`.
        case ask
        /// `Finding your terminal…`
        case finding
        /// `Where do you catch the boat?` with an optional line above the list.
        case fallback(FallbackLine?)
    }

    /// The one line above the fallback list (spec copy, commute-model.md "What each answer does").
    enum FallbackLine: Hashable {
        case approximate, noFix, far
    }

    // MARK: Launch

    /// Once per launch, before the first answer: the migration's seeded
    /// entries go to the device file, and setup decides whether to ask.
    func startTrips() {
        tripDevice = deviceStore.load() ?? TripDevice()
        if let pending = settings.pendingTripMigration {
            // Seeds only an empty memory: a blob an older build saved and this one migrated again never doubles them.
            // With no timetable yet (no time zone to date them in) the entries stay pending for the next launch, so
            // the way back from the old commute is never lost (as on Android).
            var seeded = !tripDevice.trips.isEmpty || pending.entries.isEmpty
            if !seeded, let zone = store.manifest?.timeZone {
                tripDevice.trips = TripMemory.seeded(pending.entries, now: config.clock.now(), timeZone: zone)
                seeded = true
            }
            if pending.setupShown, tripDevice.setup.askedAt == nil { tripDevice.setup.askedAt = config.clock.now() }
            // Once: what was kept and what wasn't, in the words Android and the web board use.
            let catalog = store.terminals
            migrationNote = TripSetup.Note.make(pending, woodstock: config.fixedPair != nil) { id in
                catalog?.terminals.first { $0.id == (catalog?.resolved(id) ?? id) }?.name ?? id
            }
            saveDevice()
            settings.pendingTripMigration =
                seeded ? nil : TripSetup.Pending(entries: pending.entries, setupShown: false, notes: [], dropped: pending.dropped)
        }
        if settings.pendingGettingThereMigration {
            // A stored `Walk or drive` (schema 6): Drive where the memory shows a drive, once (`drove` ones are set).
            var s = settings
            s.terminals = TripSetup.gettingThereMigration(gettingThere: "auto", terminals: s.terminals, memory: tripDevice.trips).terminals
            s.pendingGettingThereMigration = false
            settings = s
        }
        #if DEBUG
        // `-WBSetup ask|fallback`: the first run again, in demo mode too (screenshots and UI tests).
        // `-WBSetup done`: a rider who answered it already, for this launch only (nothing is saved).
        if let setup = UserDefaults.standard.string(forKey: "WBSetup") {
            tripDevice.setup.askedAt = setup == "done" ? tripDevice.setup.askedAt ?? config.clock.now() : nil
        }
        #endif
        // Closed before its first trip was remembered: the first run goes on, so the trip comes from where the
        // rider is, not the region's default pair.
        // Flow: docs/flows/trip.md#take-up-an-unfinished-first-run
        if tripDevice.setup.askedAt == nil { setupStage = firstStage() } else if !config.demo, setupState.find { setupStage = .finding }
    }

    #if DEBUG
    /// `-WBWay outbound|inbound` (a companion app): the direction as the
    /// rider's own tap on the switch, so trips an earlier run left in the
    /// memory can't choose another (UI tests on a simulator's real data).
    func applyDebugWay() {
        guard let pair = config.fixedPair,
            let way = UserDefaults.standard.string(forKey: "WBWay").flatMap(FixedPair.Way.init(rawValue:))
        else { return }
        let route = pair.route(way)
        pickTrip(TripPair(from: route.from, to: route.to))
    }
    #endif

    /// The first screen of a device that hasn't answered the ask.
    private func firstStage() -> SetupStage {
        #if DEBUG
        // `-WBSetup ask|fallback`: the first run in demo mode, for screenshots and UI tests.
        switch UserDefaults.standard.string(forKey: "WBSetup") {
        case "ask"?: return .ask
        case "fallback"?: return .fallback(nil)
        default: break
        }
        #endif
        if config.demo {
            // Demo mode has its trip already and never raises a prompt.
            tripDevice.setup.askedAt = config.clock.now()
            saveDevice()
            return .none
        }
        guard location.available else {
            // The Mac has no location in v1: the fallback with no ask, and none for a rider who has a trip already.
            if settings.seed != nil || config.fixedPair != nil {
                tripDevice.setup.askedAt = config.clock.now()
                saveDevice()
                return .none
            }
            return .fallback(nil)
        }
        return .ask
    }

    func saveDevice(erases: Bool = false) { deviceStore.save(tripDevice, erases: erases) }  // `TripFileStore.save`

    /// After Reset: the first run again (demo mode keeps its trip and never asks).
    func resetStage() -> SetupStage { firstStage() }

    // MARK: Which trip

    /// The wish AND the OS grant for precise location (trip/cases.json
    /// `setup`'s `granted`): what `Use my location` shows and what the usual
    /// time reads. An approximate grant gives no terminal and no estimate, so
    /// it reads off, with `Precise Location is off` under it (as on Android).
    var locationOn: Bool { setupState.locationOn }

    private var setupState: TripChooser.Setup {
        TripChooser.setupState(
            useLocation: settings.useLocation, askedAt: tripDevice.setup.askedAt,
            granted: location.available && location.permission == .granted(precise: true),
            known: tripDevice.knowsTrip(seed: settings.seed))
    }

    /// The catalog and each pair's days, rebuilt when the timetable or the day changes.
    func tripScene() -> TripScene? {
        let key = TripScene.key(store: store, now: now)
        if let cached = sceneCache, cached.key == key { return cached.scene }
        guard let key, let scene = TripScene.make(store: store, now: now, only: config.fixedPair) else { return nil }
        sceneCache = (key, scene)
        return scene
    }

    private func chooserInput(_ scene: TripScene, located: Located?, fix: TripChooser.Fix? = nil) -> TripChooser.Input {
        TripChooser.Input(
            catalog: scene.catalog, boards: scene.boards, timeZone: scene.timeZone, now: now, trip: nil, pick: tripDevice.pick,
            located: located, memory: tripDevice.trips, seed: settings.seed, lang: lang, fix: fix)
    }

    /// The pair shown before anything is known: the saved browse pair (Woodstock: Towards Oakland).
    private var fallbackPair: TripPair {
        if let pair = config.fixedPair {
            let r = pair.route(pair.way(in: settings))
            return TripPair(from: r.from, to: r.to)
        }
        return TripPair(from: settings.browseRoute.from, to: settings.browseRoute.to)
    }

    /// The main screen's state. Order on each recompute (and so on each fix):
    /// `nearHold`'s terminal → the visit's trip (`TripVisit`: `settlePick`
    /// and `chooseTrip`, run again only on a show, a located terminal, a
    /// pick, the memory, the seed or new data, never on a clock tick) → the
    /// board → the estimate to FROM and its hold → the answer.
    func tripState() -> ClockState? {
        location.setEnabled(settings.useLocation && tripDevice.setup.askedAt != nil)
        guard let scene = tripScene() else { return nil }
        let on = locationOn
        let outcome = tripVisit.choose(
            chooserInput(scene, located: tripLocated, fix: on ? location.tripFix : nil),
            data: TripScene.dataKey(store: store),
            locationOn: on,
            visible: !visibleSurfaces.isEmpty)
        // The stored pick, settled and renewed: a lapsed one is erased, where the rider was is filled in once known.
        if outcome.pick != tripDevice.pick {
            tripDevice.pick = outcome.pick
            saveDevice()
        }
        let choice = outcome.choice
        let shownTransient = scene.shownInstead(of: choice.pair, moment: transientRoute, sheet: presentedSheet?.sailingId)
        let pair = shownTransient ?? choice.pair ?? fallbackPair
        let usual = settings.usualTime(
            terminal: pair.from, memory: tripDevice.trips, locationOn: on, catalog: store.terminals, now: now, timeZone: scene.timeZone)
        // The first fix ends the first frame; until then (at most a second) the trip shows without its caption.
        if location.located != nil { tripScreen.firstFrame = false }
        let caption = shownTransient == nil && !(tripScreen.firstFrame && on) ? choice.shownCaption : .none
        updateHint(choice, shown: shownTransient == nil)
        // No `nextChange`: the trip on screen never turns with the clock while it shows.
        guard
            var state = ClockState.make(
                settings: settings, store: store, now: now,
                leg: TripLeg(at: now, from: pair.from, to: pair.to, minutes: usual.minutes, mode: usual.mode, pastDate: usual.pastDate),
                usual: usual,
                caption: caption, accessTo: config.fixedPair == nil ? .terminal : .dock,
                untimed: Pace.untimed(canLocate: locationOff, locationOn: on, source: usual.source), lang: lang)
                ?? TripSurface.fallback(
                    settings: settings, store: store, now: now, deviceTimeZone: TimeZone.current.identifier, only: config.fixedPair,
                    lang: lang)
        else { return nil }
        state.choice = shownTransient == nil ? choice : nil
        // A pair whose boats leave from other gates than the travel table holds has no estimate.
        var applies = true
        if let a = store.terminal(state.from.id), let b = store.terminal(state.to.id) {
            applies = BoardBuilder.locationApplies(.init(a), .init(b))
        }
        var found: TripHere?
        if on, applies {
            found = location.tripHere(
                from: state.from.id, to: state.to.id, usualMinutes: usual.minutes, settings: settings,
                near: Engine.near(board: state.board, now: now, plan: state.plan), now: now, startsHere: ends.startsHere(state.from.id))
        }
        tripHere = found
        railSlowest = on && applies ? slowestForRail(state, usualMinutes: usual.minutes) : nil
        if let words = outcome.announcement, let shown = choice.pair { tripScreen.heldAnnouncement = (words, shown) }
        announceHeld(showing: choice.pair)
        // A pair nobody chose (the default before any trip is known) is never a look (`recordLook`).
        watchLook(state)
        let located = state.tripLocated(found, now: now)
        syncTooFarFlag(located, locationOn: on, now: now)
        return located
    }

    /// One polite announcement when location changed the trip within a
    /// visit (`TripVisit`); never for a rider's own pick, a new visit or a
    /// clock rule. It waits while a sheet or setup covers the main screen,
    /// then is dropped if the trip it names is no longer the one on screen
    /// (as on Android and the web board).
    private func announceHeld(showing pair: TripPair?) {
        guard let held = tripScreen.heldAnnouncement, presentedSheet == nil, setupStage == .none else { return }
        tripScreen.heldAnnouncement = nil
        guard transientRoute == nil, pair == held.pair else { return }
        #if canImport(UIKit)
        // Polite: it waits for speech in progress, and focus stays where it was.
        var text = AttributedString(held.words)
        text.accessibilitySpeechAnnouncementPriority = .default
        AccessibilityNotification.Announcement(text).post()
        #endif
        lastAnnouncement = held.words
    }

    /// A surface came into view: a new visit (`TripVisit`), and its first frame.
    func showVisit() {
        tripVisit.show()
        startFirstFrame()
    }

    /// The visit's first frame (commute-model.md "When fixes are taken"):
    /// with location on and nothing located, the trip is drawn at once
    /// without its caption, which shows at the first fix or after
    /// `TripFirstFrame.milliseconds`, whichever comes first.
    private func startFirstFrame() {
        tripScreen.firstFrameTimer?.cancel()
        tripScreen.firstFrame = locationOn && location.located == nil
        guard tripScreen.firstFrame else { return }
        tripScreen.firstFrameTimer = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(TripFirstFrame.milliseconds))
            guard !Task.isCancelled, let self, self.tripScreen.firstFrame else { return }
            self.tripScreen.firstFrame = false
            self.recompute()
        }
    }

    /// `Not your trip? Tap to change.` (WhenBoat only: Woodstock's switch has
    /// no stops to tap): counted once per visit that shows it, while the main
    /// screen is on screen, and kept to that visit's end.
    private func updateHint(_ choice: TripChoice, shown: Bool) {
        let counted = tripScreen.hintVisit == tripVisit.number
        let shows =
            shown && config.fixedPair == nil && setupStage == .none
            && tripDevice.hint.shows(choice, memory: tripDevice.trips, counted: counted)
        if shows, !counted, mainVisible {
            tripScreen.hintVisit = tripVisit.number
            tripDevice.hint.visits += 1
            saveDevice()
        }
        if shows != tripHintShows { tripHintShows = shows }
    }

    // MARK: Looks and memory

    /// A look is recorded when the main screen has shown one trip for 10
    /// seconds, or at once when the rider acts on it.
    private func watchLook(_ state: ClockState) {
        let pair = TripPair(from: state.from.id, to: state.to.id)
        guard pair != watchedPair else { return }
        watchedPair = pair
        lookTimer?.cancel()
        guard mainVisible, transientRoute == nil, setupStage == .none else {
            watchedPair = nil
            return
        }
        lookTimer = Task { [weak self] in
            try? await Task.sleep(for: .seconds(TripLookDelay.seconds))
            guard !Task.isCancelled else { return }
            self?.recordLook()
        }
    }

    /// The main view came or went: a look needs the screen.
    func tripVisible(_ visible: Bool) {
        mainVisible = visible
        if !visible {
            lookTimer?.cancel()
            watchedPair = nil
            visitSlot = nil
        } else {
            recompute()
        }
    }

    /// Records the trip on screen as looked at (never a transient pair, and
    /// never while setup covers the screen), then rebuilds the decision.
    func recordLook(picked: TripLook? = nil) {
        // Never the default pair shown before any trip is known: nobody chose it (as on Android and the web board).
        guard let state, state.choice?.pair != nil, let zone = store.manifest?.timeZone, transientRoute == nil, setupStage == .none
        else { return }
        let located = locationOn ? location.located : nil
        var look =
            picked
            ?? TripLook(
                near: located?.terminal ?? located?.candidates.first, from: state.from.id, to: state.to.id, picked: false,
                guessed: state.choice?.guessed ?? false)
        guard look.from == state.from.id, look.to == state.to.id else { return }
        look.boatAt = state.answer.primary?.departure
        look.est = tripHere?.est
        if look.picked { look.replaces = visitSlot }
        tripDevice.trips = TripMemory.record(tripDevice.trips, look: look, now: config.clock.now(), timeZone: zone)
        if !look.picked { visitSlot = TripLook.Slot(near: look.near, from: look.from, to: look.to) }
        saveDevice()
        writeDecision()
        // The usual time may have learned from this look.
        recompute()
    }

    /// The rider acted on the trip (an alert, the timetable): the look counts at once.
    func actedOnTrip() {
        lookTimer?.cancel()
        recordLook()
    }

    /// An alert set for the trip on screen, or `On my way`, is a look that
    /// counts as a pick: in the memory only (it never becomes the stored pick).
    func alertSetForTrip(_ shown: ClockState) {
        guard let state, transientRoute == nil, state.from.id == shown.from.id, state.to.id == shown.to.id else { return }
        lookTimer?.cancel()
        let located = locationOn ? location.located : nil
        recordLook(
            picked: TripLook(
                near: located?.terminal ?? located?.candidates.first, from: state.from.id, to: state.to.id, picked: true, guessed: false))
    }

    /// `Forget my trips`: the memory, the pick, the decision and the too-far flag, on the watch too.
    func forgetTrips() {
        tripDevice.trips = TripMemory.forgotten
        location.exact.forget()
        tripDevice.pick = nil
        saveDevice(erases: true)
        visitSlot = nil
        decisionStore.remove()
        resetTooFarFlag()
        writeDecision()
        recompute()
    }

    // MARK: Picks

    /// A flip, a pick in the sheet or Woodstock's switch: it wins at once,
    /// shows no caption and is remembered. `nil` is `Closest to me`: back
    /// to automatic.
    func pickTrip(_ pair: TripPair?) {
        transientRoute = nil
        guard let scene = tripScene() else { return }
        let located = locationOn ? location.located : nil
        let picked = TripChooser.pick(chooserInput(scene, located: located), choice: pair)
        tripDevice.pick = picked.pick
        // The rider has used the picker: the hint has done its job and never returns.
        tripDevice.hint.done = true
        endArriveTime(unless: pair)
        saveDevice()
        watchedPair = pair
        lookTimer?.cancel()
        recompute()
        if let look = picked.look {
            recordLook(picked: look)
        } else {
            writeDecision()
        }
    }

    /// `Closest to me` in the picker: back to automatic, and a tap may ask
    /// for location again (a lapsed Allow Once). After Don't Allow the OS
    /// never asks again, so the tap opens the app's page in the Settings app,
    /// as Settings' `Open Settings` does, and the stored wish stays as it was.
    func closestToMe() {
        pickTrip(nil)
        // With location on, a fix now (as the setup button and the switch take one), so the trip follows
        // where the rider is, not a terminal carried from earlier.
        if locationOn {
            location.refresh()
            return
        }
        #if os(iOS)
        guard location.available else { return }
        if location.refused {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
        } else {
            setUseLocation(true)
        }
        #endif
    }

    /// A pick another process left (the widget's flip, Switch Direction): made in the app, where the memory lives.
    func takePendingPick() {
        let file = TripFiles.pendingPick(appGroup: config.appGroup, demo: config.demo)
        guard let pending = file.load() else { return }
        file.remove()
        pickTrip(pending)
    }

    // MARK: The decision

    /// Rebuilds what the widgets, the intents and the watch follow:
    /// `chooseTrip` with no located terminal now and at each next change,
    /// with the usual time to each FROM (never a live estimate).
    func writeDecision() {
        guard let scene = tripScene() else { return }
        let settings = settings
        let memory = tripDevice.trips
        let on = locationOn
        let catalog = store.terminals
        let now = config.clock.now()
        let zone = scene.timeZone
        let decision = TripChooser.decision(
            .init(
                scene: scene, now: now, pick: tripDevice.pick, memory: memory, seed: settings.seed, locationOff: locationOff,
                neverTimed: on ? location.neverTimed(settings: settings, memory: memory, catalog: catalog) : [],
                usual: { settings.usualTime(terminal: $0, memory: memory, locationOn: on, catalog: catalog, now: $1, timeZone: zone) }))
        guard
            decision.timeline != lastDecision?.timeline || decision.locationOff != lastDecision?.locationOff
                || decision.neverTimed != lastDecision?.neverTimed || !decisionStore.exists
        else { return }
        lastDecision = decision
        decisionStore.save(decision)
        reloadWidgets()
        #if os(iOS) && !WOODSTOCK
        // The decision, never the memory, to the rider's own watch. Demo mode never reaches it.
        if !config.demo { WatchBridge.shared.push(decision: decision) }
        #endif
    }

    // MARK: Setup

    /// `Pick a terminal myself` (Woodstock: `I'll pick`): never a prompt, and
    /// a restored wish is turned off so the switch and the stored wish agree.
    func setupPickMyself() {
        tripDevice.setup.askedAt = config.clock.now()
        saveDevice()
        if settings.useLocation { settings.useLocation = false }
        setupStage = settings.seed == nil && config.fixedPair == nil ? .fallback(nil) : .none
        recompute()
    }

    /// While `Finding your terminal…` shows: the main screen once a terminal
    /// is found or a first fix names one, else the fallback with its one line (none for a refusal).
    func resolveFinding() {
        // A fix that lands while the first run's `Couldn't find you just now` list shows still moves to the main screen.
        if case .fallback(.noFix?) = setupStage, [.found, .likely].contains(location.findOutcome) { return finishFinding(nil) }
        guard setupStage == .finding else { return }
        switch location.findOutcome {
        case .pending: return
        case .found, .likely: finishFinding(nil)
        case .denied:
            // Don't Allow: the list with no comment. The wish stays, so Settings shows `Location is off for
            // WhenBoat` with `Open Settings`, and a grant given later in the Settings app works (as on Android).
            finishFinding(nil, found: false)
        case .approximate: finishFinding(.approximate)
        case .noFix: finishFinding(.noFix)
        case .far: finishFinding(.far)
        }
    }

    func finishFinding(_ line: FallbackLine?, found: Bool? = nil) {
        let located = found ?? (line == nil)
        if located { firstRunLocated = location.likely }
        // A rider who has a trip already (a restore, a migrated commute) and a companion app need no list.
        setupStage = located || tripDevice.knowsTrip(seed: settings.seed) || config.fixedPair != nil ? .none : .fallback(line)
        recompute()
    }

    /// One tap in the fallback list: the terminal, with its likely destination filled in.
    func setupChoose(terminal: String) {
        guard let scene = tripScene(),
            let to = TripChooser.defaultDestination(
                catalog: scene.catalog, boards: scene.boards, terminal: terminal, now: now, timeZone: scene.timeZone)
        else { return }
        if tripDevice.setup.askedAt == nil {
            tripDevice.setup.askedAt = config.clock.now()
            saveDevice()
        }
        let pair = TripPair(from: terminal, to: to)
        // Chosen instead of waiting for location: the rider's own pick, so a fix that lands later doesn't turn it.
        let own = setupStage == .fallback(nil) && locationOn
        settings.seed = pair
        setupStage = .none
        if own { pickTrip(pair) }
        recompute()
        writeDecision()
    }

    // MARK: Settings

    /// `Use my location`: turning it on is a rider tap, so it may raise the
    /// OS prompt (When In Use); off keeps the memory.
    func setUseLocation(_ on: Bool) {
        if tripDevice.setup.askedAt == nil {
            tripDevice.setup.askedAt = config.clock.now()
            saveDevice()
        }
        settings.useLocation = on
        location.setEnabled(on)
        if !on { location.exact.forget() }
        if on {
            Task {
                await location.turnedOn()
                if mainVisible { location.show() }
            }
        }
        recompute()
    }

    /// The way the mode row shows: `Custom time` at a FROM the rider
    /// reaches their own way (the engine treats it as `other` whatever the
    /// setting says, and the journey line says so), else the way of getting to
    /// FROM (its own choice, else the default).
    var shownGettingThere: GettingThere {
        state.map { shownGettingThere(from: $0.from.id) } ?? GettingThere(setting: settings.gettingThere)
    }

    /// Settings' `Getting there`: the trip's FROM's way, named by `From {terminal}` (`gettingThereFromName`).
    var settingsGettingThere: GettingThere {
        state.map { settings.gettingThere(from: $0.from.id) } ?? GettingThere(setting: settings.gettingThere)
    }
    var gettingThereFromName: String? { state?.from.name }

    /// Settings' write: the trip's FROM's own way (with no trip on screen, the
    /// default). "My own way" stays for `Use WhenBoat's estimate` to clear.
    func answerGettingThere(_ way: GettingThere) {
        var s = settings
        s.setGettingThere(way, from: state?.from.id, clearsOwnTime: false)
        settings = s
    }

    /// A tap in the mode row: Settings' write for the trip's FROM, and at a
    /// FROM the rider reaches their own way any way but `Custom time`
    /// also clears it (Settings' `Use WhenBoat's estimate`): asking for an
    /// estimate here means one.
    func chooseGettingThere(_ way: GettingThere) {
        guard let from = state?.from.id else { return }
        var s = settings
        s.setGettingThere(way, from: from)
        settings = s  // One write: one recompute, as after Settings.
    }

    /// `Time to the terminal`: the rider's own minutes for one terminal.
    func setTypedMinutes(_ minutes: Int, terminal: String) {
        var time = settings.terminals[terminal] ?? TerminalTime()
        time.typedMinutes = minutes
        settings.terminals[terminal] = time
    }

    /// The trips the memory holds, newest first, for `Trips WhenBoat remembers`.
    var rememberedTrips: [TripEntry] { tripDevice.trips.reversed() }
}

enum TripLookDelay {
    /// A trip that flashed by and was corrected teaches nothing.
    static let seconds = 10
}

/// What the main screen keeps across one visit besides `TripVisit`.
struct TripScreen {
    /// The visit the hint was counted on: it stays to that visit's end.
    var hintVisit: Int?
    /// The visit's first frame: the caption waits for the first fix, at most `TripFirstFrame.milliseconds`.
    var firstFrame = false
    var firstFrameTimer: Task<Void, Never>?
    /// `Now showing … to …`, held while a sheet or setup covers the main screen, and the trip it names.
    var heldAnnouncement: (words: String, pair: TripPair)?
    /// The too-far flag's file and the copy last read, saved or cleared (`AppModel+TooFar.swift`).
    var flagFile: TripFileStore<TooFarFlag>?
    var savedFlag: TooFarFlag?
}

enum TripFirstFrame {
    /// The first frame's wait for the first fix before the caption shows (tuning).
    static let milliseconds = 1_000
}
