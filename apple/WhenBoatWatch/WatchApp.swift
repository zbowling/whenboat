import SwiftUI
import UserNotifications
import WatchConnectivity
import WatchKit
import WhenBoatKit
import WhenBoatUI
import WidgetKit

/// The watch app's clock (docs/surfaces.md "Apple Watch app"): the answer for
/// the trip the phone would show, readable at a glance. Settings and the
/// decision (never the trip memory) arrive from the phone; the watch downloads
/// its own timetable. The rider can swap the trip or pick another on the wrist:
/// that choice stays on the watch (`WatchTrip`) until the phone sends a new trip.
@main
struct WhenBoatWatchApp: App {
    @State private var model = WatchModel()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            WatchClockView().environment(model)
                // One trigger per activation, launch included (`initial`): a
                // launch task as well would refresh and start polling twice.
                .onChange(of: phase, initial: true) { _, p in
                    if p == .active { Task { await model.becameActive() } } else { model.stopPolling() }
                }
                // A tap on a complication: `whenboat://countdown` starts the watch's countdown.
                .onOpenURL { url in
                    if url.host == "countdown" { model.startCountdown() }
                }
        }
        // System-scheduled refresh, a few times a day: data and complications.
        .backgroundTask(.appRefresh(WatchModel.refreshIdentifier)) { [model] in await model.backgroundRefresh() }
    }
}

@MainActor
@Observable
final class WatchModel: NSObject, WCSessionDelegate, UNUserNotificationCenterDelegate {
    static let refreshIdentifier = "refresh"
    /// Days of timetable the watch keeps (from yesterday).
    static let windowDays = 7

    let appGroup = Bundle.main.object(forInfoDictionaryKey: "WBAppGroup") as? String
    let demo = UserDefaults.standard.bool(forKey: "WBDemo")
    let clock: WBClock
    /// `-WBFixedNow`: screenshots and tests pin the clock, so nothing ticks.
    let pinned: Bool
    let store: SnapshotStore
    let settingsStore: SettingsStore
    /// The decision the phone last sent: a file outside backups, which the complications read too.
    let decisionStore: TripFileStore<TripDecision>
    /// What the phone last said about being too far to walk or bike to the terminal (no position; fresh for 10 minutes).
    let flagStore: TripFileStore<TooFarFlag>
    /// The watch's own choice, beside the decision (the complications read it), never sent anywhere.
    /// Nil in demo mode, which keeps its choice in memory only.
    let choiceStore: TripFileStore<WatchChoice>?
    /// A trip swapped or picked on the watch: it holds until the phone sends a new trip.
    private(set) var choice: WatchChoice?
    /// Nil in demo mode, which never reaches the network.
    let sync: SyncEngine?
    /// The watch's countdown, beside the decision (the complications read it).
    let countdownStore: WatchCountdownStore
    /// The countdown the rider started, while its boat hasn't left.
    private(set) var countdown: WatchCountdown?
    /// Notifications are off: the countdown runs on the face with no alert.
    private(set) var alertsOff = false
    private(set) var state: ClockState?
    /// There is a timetable but no trip: neither the phone nor the rider's wrist has chosen one.
    private(set) var needsTrip = false
    private var tick: Task<Void, Never>?
    private var polls: [Task<Void, Never>] = []
    /// The operator's suspended boats as the complications last drew them.
    private var suspensions: [JSONValue]
    /// The activation in progress: another that arrives meanwhile joins it.
    private var activation: Task<Void, Never>?
    /// Whether the app is on screen: polling never starts otherwise (the
    /// wrist can drop while a refresh is still in flight).
    private var active = false

    override init() {
        let fixed = UserDefaults.standard.string(forKey: "WBFixedNow").flatMap(WBTime.parse)
        clock = fixed.map(WBClock.fixed) ?? .system
        pinned = fixed != nil
        // Demo mode never touches the watch's real cache or settings.
        store = SnapshotStore.shared(appGroup: appGroup, demo: demo)
        settingsStore =
            demo
            ? SettingsStore(defaults: UserDefaults(suiteName: "whenboat.demo") ?? .standard)
            : SettingsStore.shared(appGroup: appGroup)
        settingsStore.upgrade()
        decisionStore = TripFiles.decision(appGroup: appGroup, demo: demo)
        flagStore = TripFiles.tooFarFlag(appGroup: appGroup, demo: demo)
        choiceStore = demo ? nil : TripFiles.watchChoice(appGroup: appGroup)
        choice = choiceStore?.load()
        // Demo mode keeps its countdown in its own suite, which the complications never read.
        countdownStore = WatchCountdownStore(suite: demo ? "whenboat.demo" : appGroup)
        countdown = countdownStore.load()
        // `!`: the address comes from the build's own Info.plist.
        // swiftlint:disable:next parsed_unwrap
        let base = URL(string: Bundle.main.object(forInfoDictionaryKey: "WBAPIBase") as? String ?? "https://api.whenboat.com")!
        sync = demo ? nil : SyncEngine(config: .init(baseURL: base, windowDays: Self.windowDays), store: store)
        suspensions = store.cachedSuspensions
        super.init()
        if !demo {
            // The timetable that ships with the app, so the watch answers before
            // its first download (a week ahead is plenty on the wrist).
            BundledTimetable.installIfNeeded(into: store, from: .main, now: clock.now(), maxDays: Self.windowDays + 1)
        }
        if demo {
            DemoData.install(into: store, now: clock.now())
            settingsStore.save(DemoData.tripSettings(settingsStore.load()))
        } else if WCSession.isSupported() {
            WCSession.default.delegate = self
            WCSession.default.activate()
        }
        if !demo { UNUserNotificationCenter.current().delegate = self }
        recompute()
    }

    /// Recomputes, then wakes once at the next instant anything shown can change.
    func recompute() {
        store.invalidate()
        let now = clock.now()
        let settings = settingsStore.load()
        let phone = phoneDecision(settings, now: now)
        // The phone's own trip reached the watch's choice: follow the phone again.
        if WatchTrip.ended(choice, phone: phone, now: now) {
            choice = nil
            choiceStore?.remove()
            if !demo { WidgetCenter.shared.reloadAllTimelines() }
        }
        state = WatchTrip.state(
            settings: settings, store: store, phone: phone, choice: choice, now: now, tooFarFlag: demo ? nil : flagStore.load(),
            lang: EngineLanguage.current)
        needsTrip = state == nil && !store.isEmpty
        reconcileCountdown(settings: settings, now: now)
        tick?.cancel()
        guard !pinned else { return }
        var wake = state?.nextRefresh(now: now) ?? now.addingTimeInterval(3600)
        if let change = countdown?.changes(after: now).first, change < wake { wake = change }
        let delay = max(0.05, wake.timeIntervalSince(now))
        tick = Task { [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            guard !Task.isCancelled else { return }
            self?.recompute()
        }
    }

    /// The trip the phone sent (in demo mode, the one the demo phone would send).
    private func phoneDecision(_ settings: UserSettings, now: Date) -> TripDecision? {
        demo ? TripSurface.demoDecision(settings: settings, store: store, now: now) : decisionStore.load()
    }

    // MARK: The countdown

    /// A tap on a complication or `Start countdown`: the answer's boat, counted
    /// down on the face, with an alert at leave-by. A countdown already
    /// running for that boat stays as it is; another boat's gives way.
    func startCountdown() {
        recompute()
        guard let s = state else { return }
        if let c = countdown, c.reminder.sailingId == s.answer.primary?.sailing.id { return }
        let now = clock.now()
        guard case .counting(let c, _) = WatchCountdown.start(s, now: now) else { return }
        WKInterfaceDevice.current().play(.start)
        setCountdown(c, now: now)
        guard !demo else { return }
        Task {
            // The warning shows when notifications are off or the OS refused the request.
            let allowed = await WatchCountdownAlert.allowed()
            alertsOff = !allowed
            if allowed { alertsOff = !(await WatchCountdownAlert.schedule(countdown, now: clock.now(), clock: clock)) }
        }
    }

    /// `Stop countdown`.
    func stopCountdown() {
        WKInterfaceDevice.current().play(.stop)
        setCountdown(nil, now: clock.now())
    }

    /// The engine's words for the countdown on screen (`Boat horn set for 4:57 PM`).
    var countdownWords: WatchCountdown.Words? {
        countdown.map { $0.words(style: settingsStore.load().clockStyle, lang: EngineLanguage.current) }
    }

    /// New data or the clock: leave-by only moves earlier, and the countdown
    /// ends when its boat leaves, is cancelled or is gone (`WatchCountdown.reconciled`).
    private func reconcileCountdown(settings: UserSettings, now: Date) {
        guard let c = countdown else { return }
        // Too far to walk or bike from here to the countdown's own terminal, whatever trip is on screen:
        // there is no leave time to count to.
        let mode = TooFarFlag.way(settings: settings, from: c.reminder.from.id)
        if !demo, c.tooFar(flagStore.load(), mode: mode, now: now) {
            setCountdown(nil, now: now)
            return
        }
        let next = c.reconciled(
            following: store.terminals, now: now, style: settings.clockStyle, lang: EngineLanguage.current
        ) { [store] from, to in
            store.board(from: from, to: to, windowStart: c.reminder.serviceDate, days: 2, now: now, marked: false)
        }
        // A fresh estimate that made the alert due: it sounds now, once.
        let due = c.reminder.fireAt > now && (next.map { $0.reminder.fireAt <= now } ?? false)
        if next != c { setCountdown(next, now: now, due: due) }
    }

    private func setCountdown(_ new: WatchCountdown?, now: Date, due: Bool = false) {
        countdown = new
        countdownStore.save(new)
        guard !demo else { return }
        WidgetCenter.shared.reloadAllTimelines()
        Task {
            let placed = await WatchCountdownAlert.schedule(new, now: now, clock: clock, due: due)
            // A refused replacement says so (and the next activation places it again); success clears that only
            // while notifications are allowed (nothing placed past leave-by is success too). A result for a
            // countdown stopped or replaced since is ignored.
            let off = placed ? !(await WatchCountdownAlert.authorized()) : true
            if let new, countdown == new { alertsOff = off }
        }
    }

    /// The alert arrives with the app on screen: the horn through the speaker, and the banner.
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        guard notification.request.identifier == WatchCountdownAlert.requestId else { return [.banner, .list] }
        // Only for the countdown still running, with its boat not gone (a stop or an end withdraws the request,
        // but one already delivered can still arrive).
        let id = notification.request.content.userInfo[WatchCountdownAlert.countdownKey] as? String
        let live = await MainActor.run { () -> Bool in
            guard let c = countdown else { return false }
            // This countdown's alert (at its current leave-by, or the earlier one left when a move was refused),
            // not one a replaced countdown left behind.
            return id == WatchCountdownAlert.countdownId(c) && clock.now() < c.departure
        }
        guard live else { return [] }
        Task { @MainActor in await WatchCountdownAlert.sound() }
        return [.banner, .list]
    }

    // MARK: The watch's own choice

    /// The trip on screen, reversed (the swap button); nil when the way back isn't served.
    var swapped: WatchChoice? {
        state.flatMap { WatchTrip.swapped(TripPair(from: $0.route.from, to: $0.route.to), catalog: store.terminals, now: clock.now()) }
    }

    func swap() {
        guard let swapped else { return }
        choose(swapped.pair)
    }

    /// A swap or a pick. The phone's own trip clears the choice instead
    /// (`WatchTrip.choosing`): swapping there and back follows the phone again.
    func choose(_ pair: TripPair) {
        let now = clock.now()
        let settings = settingsStore.load()
        let phoneTrip = WatchTrip.phoneTrip(settings: settings, store: store, phone: phoneDecision(settings, now: now), now: now)
        setChoice(WatchTrip.choosing(pair, phoneTrip: phoneTrip, now: now))
    }

    /// `Use iPhone's trip`.
    func usePhoneTrip() { setChoice(nil) }

    /// Whether the screen shows the watch's own choice; false
    /// for a stored choice the timetable no longer serves.
    var showsOwnChoice: Bool { WatchTrip.shows(choice, state: state, catalog: store.terminals) }

    /// `Your trips`: the phone's decision and the seed, and their reverses.
    var usualTrips: [TripPair] {
        let now = clock.now()
        let settings = settingsStore.load()
        return WatchTrip.usualTrips(phone: phoneDecision(settings, now: now), settings: settings, catalog: store.terminals, now: now)
    }

    private func setChoice(_ new: WatchChoice?) {
        choice = new
        if let new { choiceStore?.save(new) } else { choiceStore?.remove() }
        recompute()
        if !demo { WidgetCenter.shared.reloadAllTimelines() }
    }

    /// Wrist raise, relaunch or first launch: a fresh answer, data when stale,
    /// and the realtime overlay (cancellations, estimates) and the operator's
    /// suspended boats while the app is up.
    /// Overlapping calls share one activation: one manifest check, one poll.
    func becameActive() async {
        active = true
        if let activation { return await activation.value }
        let task = Task { await activate() }
        activation = task
        await task.value
        activation = nil
    }

    private func activate() async {
        recompute()
        // Notifications turned off, or back on, while the countdown ran: say so, or place its alert again.
        if countdown != nil, !demo {
            let allowed = await WatchCountdownAlert.authorized()
            alertsOff = !allowed
            // The countdown as it stands after the wait (it may have stopped, ended or moved earlier meanwhile), and
            // only an alert still ahead: past it, the alert has sounded (or a due one is pending and must stay).
            if allowed, let c = countdown, c.reminder.fireAt > clock.now() {
                alertsOff = !(await WatchCountdownAlert.schedule(c, now: clock.now(), clock: clock))
            }
        }
        let stale = store.state.lastSync.map { clock.now().timeIntervalSince($0) > 3 * 3600 } ?? true
        if stale || store.isEmpty, await sync?.held != true { await refresh() }
        startPolling()
        scheduleBackgroundRefresh()
    }

    func refresh() async {
        if let sync {
            await sync.refresh(now: clock.now())
            await sync.refreshAdvisories(now: clock.now())
        }
        redraw()
    }

    /// New data: the answer and the complications again.
    private func redraw() {
        suspensions = store.cachedSuspensions
        recompute()
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// While the app is active: the overlay at the manifest's interval (the
    /// manifest sync above may just have turned realtime on), a failed
    /// timetable sync again, and the operator's alerts every 5 minutes, for the
    /// boats they suspend. The watch shows no notice itself.
    /// Flow: docs/flows/advisories.md#fetch-while-someone-is-looking
    private func startPolling() {
        for poll in polls { poll.cancel() }
        polls = []
        guard let sync, active else { return }
        polls = [
            Task { [weak self] in await sync.pollRealtime { [weak self] in await self?.redraw() } },
            Task { [weak self, clock] in
                await sync.retryFailed(
                    now: { clock.now() },
                    onResult: { [weak self] outcome in
                        // Nothing came: the complications reload a limited number of times a day.
                        if case .failed(_, changed: false) = outcome { return }
                        await self?.redraw()
                        await self?.startPolling()
                    })
            },
            Task { [weak self, clock] in
                await sync.pollAdvisories(now: { clock.now() }, onResult: { [weak self] _ in await self?.alertsChecked() })
            },
        ]
    }

    /// The marks count for 48 hours since the list was last confirmed, so the
    /// answer is worked out each time; the complications only when the boats changed.
    private func alertsChecked() {
        if store.cachedSuspensions == suspensions { recompute() } else { redraw() }
    }

    func stopPolling() {
        active = false
        for poll in polls { poll.cancel() }
        polls = []
    }

    func backgroundRefresh() async {
        await refresh()
        scheduleBackgroundRefresh()
    }

    func scheduleBackgroundRefresh() {
        guard !demo else { return }
        // The userInfo names the SwiftUI `.appRefresh` task that handles it.
        WKApplication.shared().scheduleBackgroundRefresh(
            withPreferredDate: clock.now().addingTimeInterval(4 * 3600), userInfo: Self.refreshIdentifier as NSString
        ) { _ in }
    }

    private func apply(_ data: Data, decision: TripDecision?, flag: TooFarFlag?) {
        // An older phone sends saved commutes: they are read once and never stored here. A message that can't be read
        // leaves the watch's settings as they are.
        if let sent = SettingsCodec.read(data) { settingsStore.save(sent) }
        // The same decision sent again keeps the watch's choice; a new trip from the phone wins.
        let kept = WatchTrip.afterPhone(choice, old: decisionStore.load(), new: decision, now: clock.now())
        if kept != choice {
            choice = kept
            choiceStore?.remove()
        }
        // No decision with the settings means the phone has none (`Forget my trips`, a reset).
        if let decision { decisionStore.save(decision) } else { decisionStore.remove() }
        if let flag { flagStore.save(flag) } else { flagStore.remove() }
        recompute()
        WidgetCenter.shared.reloadAllTimelines()
    }

    nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: (any Error)?)
    {
        guard activationState == .activated else { return }
        // The latest context the phone sent, then ask for the current settings.
        let latest = Self.payload(session.receivedApplicationContext)
        if let latest { Task { @MainActor in self.apply(latest.settings, decision: latest.decision, flag: latest.flag) } }
        guard session.isReachable else { return }
        session.sendMessage(
            [Self.requestKey: "settings"],
            replyHandler: { reply in
                guard let p = Self.payload(reply) else { return }
                Task { @MainActor in self.apply(p.settings, decision: p.decision, flag: p.flag) }
            }, errorHandler: nil)
    }

    nonisolated static let requestKey = "request"

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
        guard let p = Self.payload(context) else { return }
        Task { @MainActor in self.apply(p.settings, decision: p.decision, flag: p.flag) }
    }

    /// The settings, the decision and the too-far flag of one message, as Sendable values.
    nonisolated static func payload(_ context: [String: Any]) -> (settings: Data, decision: TripDecision?, flag: TooFarFlag?)? {
        guard let data = context["settings"] as? Data else { return nil }
        return (
            data, (context["decision"] as? Data).flatMap { try? JSONDecoder.wb.decode(TripDecision.self, from: $0) },
            (context["tooFarFlag"] as? Data).flatMap { try? JSONDecoder.wb.decode(TooFarFlag.self, from: $0) }
        )
    }
}

/// The short route (a button: the trip picker), the answer (44 pt number
/// with its unit), the detail and the next line, then the wave without the
/// boat. The swap sits in the top-leading corner (the system's toolbar slot,
/// across from the time), so the route keeps the full width and the answer
/// stays on the first screen. Always the dark tokens.
struct WatchClockView: View {
    @Environment(WatchModel.self) private var model
    @State private var picking = false

    var body: some View {
        NavigationStack {
            ScrollView {
                if let s = model.state {
                    VStack(alignment: .leading, spacing: 0) {
                        // The text keeps the system's side margins so nothing slides under
                        // the rounded corners; the wave below still runs edge to edge.
                        VStack(alignment: .leading, spacing: 0) {
                            route(s)
                            // Demo data is always marked, on the first screen (not below the scroll).
                            if s.synthetic {
                                Text("Demo timetable").font(.helvetica(12, relativeTo: .caption2)).foregroundStyle(WB.ink2)
                            }
                            AnswerText(answer: s.answer, style: s.style, lang: s.lang, numberSize: 44, compact: true)
                                .padding(.top, 6)
                            CountdownControl(state: s).padding(.top, 8)
                        }
                        .scenePadding(.horizontal)
                        WaveFoot(showsBoat: false, height: 18).padding(.top, 6)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                } else if model.needsTrip {
                    // Never a pair nobody chose: the picker asks for one.
                    Button("Pick your terminal") { picking = true }
                        .font(.helvetica(15, .medium, relativeTo: .body))
                        .scenePadding(.horizontal)
                        .accessibilityIdentifier("watch-pick-terminal")
                } else {
                    Text("Getting the timetable…")
                        .font(.helvetica(15, .medium, relativeTo: .body))
                        .foregroundStyle(WB.ink)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .scenePadding(.horizontal)
                }
            }
            .background(WB.bg.ignoresSafeArea())
            .containerBackground(WB.bg, for: .navigation)
            .toolbar {
                if let s = model.state {
                    ToolbarItem(placement: .topBarLeading) {
                        WatchSwapButton(from: s.from.shortName, to: s.to.shortName, enabled: model.swapped != nil) {
                            WKInterfaceDevice.current().play(.click)
                            model.swap()
                        }
                    }
                }
            }
        }
        .sheet(isPresented: $picking) { WatchTripPicker().environment(model) }
    }

    /// The engine's caption, if any, over `San Francisco → Alameda Seaplane`;
    /// one tap opens the picker.
    private func route(_ s: ClockState) -> some View {
        Button {
            picking = true
        } label: {
            VStack(alignment: .leading, spacing: 1) {
                if let caption = s.caption { Text(caption).wbLabelStyle() }
                Text(verbatim: "\(s.from.shortName) → \(s.to.shortName)")
                    .font(.helvetica(14, .medium, relativeTo: .footnote))
                    .foregroundStyle(WB.ink2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, minHeight: WB.Metric.tapTarget, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            [s.spokenCaption, String(localized: "From \(s.from.shortName) to \(s.to.shortName)")].compactMap { $0 }
                .joined(separator: L10n.tr(s.lang, "punct.sentenceJoin"))
        )
        .accessibilityHint("Choose terminals")
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier("watch-route")
    }
}

/// The swap: the iPhone's flip (↑↓, `Switch direction`, `Shows … to …`) as
/// the watch's corner button. Off, it dims to the secondary ink: a route
/// with no way back.
struct WatchSwapButton: View {
    let from: String
    let to: String
    let enabled: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "arrow.up.arrow.down")
                .font(.system(.body, weight: .semibold))
                .foregroundStyle(enabled ? WB.blue : WB.ink2.opacity(0.5))
        }
        .disabled(!enabled)
        .accessibilityLabel("Switch direction")
        .accessibilityHint("Shows \(to) to \(from)")
        .accessibilityIdentifier("watch-swap")
    }
}

/// The watch's countdown under the answer: `Start countdown` while there is
/// a boat to leave for; once started, the engine's confirmation (`Boat horn
/// set for 4:57 PM`) and `Stop countdown`. The complications count down
/// while it runs (docs/surfaces.md "Watch countdown").
struct CountdownControl: View {
    @Environment(WatchModel.self) private var model
    let state: ClockState

    var body: some View {
        if let w = model.countdownWords {
            VStack(alignment: .leading, spacing: 4) {
                if model.alertsOff {
                    Text("Notifications are off for WhenBoat, so only the countdown shows.")
                        .font(.helvetica(13, relativeTo: .footnote))
                        .foregroundStyle(WB.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                } else {
                    // The engine's confirmation, only while no refusal is known.
                    Text(w.confirmation)
                        .font(.helvetica(13, relativeTo: .footnote).monospacedDigit())
                        .foregroundStyle(WB.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Button("Stop countdown", systemImage: "stop.circle") { model.stopCountdown() }
                    .accessibilityIdentifier("watch-countdown-stop")
            }
        } else if state.answer.state == .leave {
            Button("Start countdown", systemImage: "timer") { model.startCountdown() }
                .accessibilityHint("Counts down on your watch face and alerts you when it's time to leave")
                .accessibilityIdentifier("watch-countdown-start")
        }
    }
}
