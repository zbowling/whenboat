import SwiftUI
import WhenBoatKit
import WhenBoatUI
import WidgetKit

// What every widget and complication shows, and when it next changes
// (docs/design/surfaces.md). WhenBoat's widget extension (iPhone, iPad and
// Mac), the watch's complications and Woodstock's widget extension compile it.
// Widgets cannot promise minute updates, so they show the stable absolute
// leave-by time ("Leave 5:00"), and the timeline only changes when what it
// shows changes. The one countdown is the watch's: a countdown the rider
// started on the watch runs on the complications as a system timer until its
// boat leaves.

struct LeaveEntry: TimelineEntry {
    var date: Date
    let state: ClockState?
    let message: String?
    /// The home-screen widget's second line under `message`, if any.
    var detail: String?
    /// Reminder keys with a leave alert set (the large widget's bell).
    var armed: Set<String> = []
    /// The watch's countdown, while its boat hasn't left (watch complications only).
    var countdown: WatchCountdown?
    var relevance: TimelineEntryRelevance? {
        // A countdown the rider started is the most relevant thing on the wrist.
        if countdown != nil { return TimelineEntryRelevance(score: 120) }
        guard let answer = state?.answer, let p = answer.primary, [.leave, .leaveNow, .untimed].contains(answer.state) else { return nil }
        let minutes = max(0, p.secondsRemaining / 60)
        return TimelineEntryRelevance(score: Float(max(0, 120 - minutes)))
    }
}

struct LeaveProvider: TimelineProvider {
    let appGroup: String? = Bundle.main.object(forInfoDictionaryKey: "WBAppGroup") as? String
    /// Woodstock's one route (the extension's `WBVariant`); nil in WhenBoat.
    static let fixedPair: FixedPair? = WBVariant.current == .woodstock ? .waterShuttle : nil
    /// The widget's clock provider: the only place it reads the time.
    var clock: WBClock = .system
    /// Rows the large widget lists.
    static let rowCount = 4
    /// Days of the bundled timetable a widget installs (from yesterday) when it
    /// is added before the app was ever opened: what its entries reach.
    static let bundledDays = 10

    /// Precomputed entries plus the first transition past them, where the
    /// timeline reloads (nil when there is no data to compute from).
    struct Plan {
        var entries: [LeaveEntry]
        var resume: Date?
    }

    func placeholder(in context: Context) -> LeaveEntry { Self.demoEntry() }

    func getSnapshot(in context: Context, completion: @escaping (LeaveEntry) -> Void) {
        #if DEBUG
        if screenshotDemo { return completion(Self.demoEntry()) }
        #endif
        completion(context.isPreview ? Self.demoEntry() : entries(now: clock.now(), limit: 1).entries.first ?? Self.demoEntry())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<LeaveEntry>) -> Void) {
        #if DEBUG
        if screenshotDemo { return completion(Timeline(entries: [Self.demoEntry()], policy: .never)) }
        #endif
        let now = clock.now()
        var plan = entries(now: now, limit: 24)
        #if os(watchOS)
        if let c = WatchCountdownStore(suite: appGroup).load() {
            // Too far to walk or bike to the countdown's own terminal (whatever trip the face shows): the usual
            // answer while the flag is fresh, as the watch app ends the countdown when it next runs.
            let settings = SettingsStore(defaults: appGroup.flatMap(UserDefaults.init(suiteName:)) ?? .standard).load()
            let mode = TooFarFlag.way(settings: settings, from: c.reminder.from.id)
            let flag = TripFiles.tooFarFlag(appGroup: appGroup).load()
            plan.entries = Self.counting(plan.entries, c, now: now, tooFarUntil: c.tooFarUntil(flag, mode: mode, now: now))
        }
        #endif
        // Reload at the next real transition, never on a short poll. With no data,
        // wait: the app reloads every timeline after it downloads the timetable.
        let reload = min(
            max(plan.resume ?? now.addingTimeInterval(6 * 3600), now.addingTimeInterval(60)), now.addingTimeInterval(12 * 3600))
        completion(Timeline(entries: plan.entries, policy: .after(reload)))
    }

    /// Precomputes one entry per change of what a widget shows, from local
    /// data (`ClockState.glanceKey`), stepping from one change to the next
    /// (`ClockState.glanceNextChange`).
    /// Flow: docs/flows/glance.md#redraw-when-the-glance-changes
    func entries(now: Date, limit: Int) -> Plan {
        let defaults = appGroup.flatMap(UserDefaults.init(suiteName:)) ?? .standard
        let settings = SettingsStore(defaults: defaults).load()
        let store = SnapshotStore.shared(appGroup: appGroup)
        // Added before the app was ever opened: install the timetable that ships
        // in the app (found from the extension), as the app does on launch.
        if store.isEmpty { BundledTimetable.installIfNeeded(into: store, from: .main, now: now, maxDays: Self.bundledDays) }
        // The trip the app would show (its decision file, outside backups); never the trip memory.
        #if os(watchOS)
        // The watch's own choice, when the rider made one on the wrist, as the watch app shows it.
        let decision = WatchTrip.decision(
            phone: TripFiles.decision(appGroup: appGroup).load(), choice: TripFiles.watchChoice(appGroup: appGroup).load(),
            settings: settings, catalog: store.terminals)
        #else
        let decision = TripFiles.decision(appGroup: appGroup).load()
        #endif
        let armed = Set(ArmedReminder.load(from: defaults).map(\.key))
        // What the app last said about being too far to walk or bike to the terminal (no position; fresh for 10 minutes).
        let flag = TripFiles.tooFarFlag(appGroup: appGroup).load()
        // A widget added before setup was answered, or after Forget my trips: never a pair nobody chose, as on
        // Android (commute-model.md "Cross-platform parity").
        if !store.isEmpty, !TripSurface.known(settings: settings, store: store, decision: decision, now: now, only: Self.fixedPair) {
            return Plan(entries: [LeaveEntry(date: now, state: nil, message: Self.pickMessage, detail: Self.pickDetail)], resume: nil)
        }
        // The words of every entry are made now, in the language of this moment.
        let lang = EngineLanguage.current
        var out: [LeaveEntry] = []
        var t = now
        var lastKey: [String?] = []
        while out.count < limit {
            // Woodstock: only the shuttle, never the catalog's first route when it lacks a dock (`only`).
            guard
                let s = TripSurface.state(
                    settings: settings, store: store, decision: decision, now: t, only: Self.fixedPair, tooFarFlag: flag, lang: lang)
            else {
                if out.isEmpty {
                    // The timetable can't be read (or, in Woodstock, lacks the shuttle).
                    let empty = LeaveEntry(date: now, state: nil, message: Self.emptyMessage, detail: Self.emptyDetail)
                    return Plan(entries: [empty], resume: nil)
                }
                return Plan(entries: out, resume: t)
            }
            let rows = s.rows(limit: Self.rowCount, armed: armed, now: t)
            let key = s.glanceKey(rows)
            if key != lastKey { out.append(LeaveEntry(date: t, state: s, message: nil, armed: armed)); lastKey = key }
            let next = s.glanceNextChange(rows, after: t)
            if next.timeIntervalSince(now) > 18 * 3600 { return Plan(entries: out, resume: next) }
            t = next
        }
        return Plan(entries: out, resume: t)
    }

    /// The entries with the watch's countdown: one more entry at leave-by
    /// (`Leave now`) and at departure (the usual answer again), each carrying
    /// what the entry before it showed; every entry before departure carries
    /// the countdown.
    /// Before `tooFarUntil` (a too-far flag for the countdown's terminal),
    /// no entry carries it; an entry there shows it again.
    static func counting(_ entries: [LeaveEntry], _ c: WatchCountdown, now: Date, tooFarUntil: Date? = nil) -> [LeaveEntry] {
        var out = entries
        let changes = c.changes(after: now) + [tooFarUntil].compactMap { $0 }.filter { $0 > now }
        for d in changes where !out.contains(where: { $0.date == d }) {
            guard var e = entries.last(where: { $0.date <= d }) else { continue }
            e.date = d
            out.append(e)
        }
        return out.sorted { $0.date < $1.date }.map {
            var e = $0
            e.countdown = c.phase(at: e.date) == .ended || tooFarUntil.map { e.date < $0 } == true ? nil : c
            return e
        }
    }

    #if DEBUG
    /// Debug builds only: the app's `-WBWidgetDemo YES` makes the widgets show
    /// the demo timetable at the screenshot instant (labelled "Demo timetable"),
    /// from a temporary directory; real settings and the real cache are untouched.
    private var screenshotDemo: Bool {
        appGroup.flatMap(UserDefaults.init(suiteName:))?.bool(forKey: Self.screenshotDemoKey) ?? false
    }
    #endif

    static let screenshotDemoKey = "WBWidgetDemo"
    /// No timetable on the device: a widget downloads none, so it says who does. The same words as Android's widget.
    static var emptyMessage: String { String(localized: "No timetable yet") }
    static var emptyDetail: String { String(localized: "Open the app to download it") }
    /// No trip known yet: the same words as Android's widget.
    static var pickMessage: String { String(localized: "Pick your terminal") }
    static var pickDetail: String { String(localized: "Tap to choose where you catch the boat") }

    static func demoEntry() -> LeaveEntry {
        let store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("WhenBoatWidgetPreview"))
        if fixedPair != nil {
            // Woodstock: the synthetic water shuttle at the study's Tuesday 5:04 PM.
            let now = DemoData.waterShuttleInstant
            DemoData.install(into: store, now: now, network: .waterShuttle)
            let s = DemoData.waterShuttleSettings(UserSettings())
            return LeaveEntry(
                date: now,
                state: TripSurface.demoState(settings: s, store: store, now: now, only: fixedPair, lang: EngineLanguage.current),
                message: nil)
        }
        DemoData.install(into: store, now: DemoData.screenshotInstant)
        let s = DemoData.tripSettings(UserSettings())
        return LeaveEntry(
            date: DemoData.screenshotInstant,
            state: TripSurface.demoState(
                settings: s, store: store, now: DemoData.screenshotInstant, lang: EngineLanguage.current),
            message: nil)
    }
}
