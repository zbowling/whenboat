import SwiftUI
import WhenBoatKit
import WhenBoatUI
import WidgetKit

// Shared by the widget extension (iPhone, iPad and Mac) and the watchOS
// complication extension. Widgets cannot promise minute updates, so they show
// the stable absolute leave-by time ("Leave 5:00"), and the timeline only
// changes when what it shows changes (docs/design/surfaces.md).

struct LeaveEntry: TimelineEntry {
    let date: Date
    let state: ClockState?
    let message: String?
    /// Reminder keys with a leave alert set (the large widget's bell).
    var armed: Set<String> = []
    var relevance: TimelineEntryRelevance? {
        guard let p = state?.answer.primary, state?.answer.state == .leave || state?.answer.state == .leaveNow else { return nil }
        let minutes = max(0, p.secondsRemaining / 60)
        return TimelineEntryRelevance(score: Float(max(0, 120 - minutes)))
    }
}

struct LeaveProvider: TimelineProvider {
    let appGroup: String? = Bundle.main.object(forInfoDictionaryKey: "WBAppGroup") as? String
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
        let plan = entries(now: now, limit: 24)
        // Reload at the next real transition, never on a short poll. With no data,
        // wait: the app reloads every timeline after it downloads the timetable.
        let reload = min(
            max(plan.resume ?? now.addingTimeInterval(6 * 3600), now.addingTimeInterval(60)), now.addingTimeInterval(12 * 3600))
        completion(Timeline(entries: plan.entries, policy: .after(reload)))
    }

    /// Precomputes one entry per change of what a widget shows, from local
    /// data: the answer's sailing or state passing, terminal-local midnight
    /// ("today" moves and "No more boats today" becomes the first morning
    /// boat), the commute's direction change, and a listed row's boat leaving.
    func entries(now: Date, limit: Int) -> Plan {
        let defaults = appGroup.flatMap(UserDefaults.init(suiteName:)) ?? .standard
        let settings = SettingsStore(defaults: defaults).load()
        let store = SnapshotStore.shared(appGroup: appGroup)
        // Added before the app was ever opened: install the timetable that ships
        // in the app (found from the extension), as the app does on launch.
        if store.isEmpty { BundledTimetable.installIfNeeded(into: store, from: .main, now: now, maxDays: Self.bundledDays) }
        let armed = Set(ArmedReminder.load(from: defaults).map(\.key))
        var out: [LeaveEntry] = []
        var t = now
        var lastKey: String?
        while out.count < limit {
            guard let s = ClockState.make(settings: settings, store: store, now: t) else {
                if out.isEmpty {
                    // Only when the bundled timetable can't be read: the app's own empty state.
                    return Plan(entries: [LeaveEntry(date: now, state: nil, message: Self.emptyMessage)], resume: nil)
                }
                return Plan(entries: out, resume: t)
            }
            let rows = s.rows(limit: Self.rowCount, armed: armed, now: t)
            let key =
                "\(s.answer.primary?.sailing.id ?? "-")|\(s.answer.state.rawValue)|\(s.route.from)|"
                + rows.map { "\($0.id)\($0.status ?? "")\($0.day ?? "")" }.joined(separator: ",")
            if key != lastKey { out.append(LeaveEntry(date: t, state: s, message: nil, armed: armed)); lastKey = key }
            var next = WBTime.nextMidnight(after: t, s.board.timeZone)
            if let p = s.answer.primary, p.leaveBy.addingTimeInterval(1) < next { next = p.leaveBy.addingTimeInterval(1) }
            if let d = s.direction?.nextAutoChange, d < next { next = d }
            for r in rows {
                let gone = Engine.evaluate(r.sailing, now: t, plan: s.plan).retainUntil
                if gone > t, gone < next { next = gone }
            }
            if next <= t { next = t.addingTimeInterval(60) }
            if next.timeIntervalSince(now) > 18 * 3600 { return Plan(entries: out, resume: next) }
            t = next
        }
        return Plan(entries: out, resume: t)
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
    /// The app's empty state, word for word (no app name in the widget).
    static let emptyMessage = "Getting the timetable…"

    static func demoEntry() -> LeaveEntry {
        let store = SnapshotStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent("WhenBoatWidgetPreview"))
        DemoData.install(into: store, now: DemoData.screenshotInstant)
        var s = UserSettings()
        s.commutes = [DemoData.commute]
        s.defaultCommuteId = DemoData.commute.id
        return LeaveEntry(
            date: DemoData.screenshotInstant, state: ClockState.make(settings: s, store: store, now: DemoData.screenshotInstant),
            message: nil)
    }
}

struct LeaveWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: LeaveEntry

    var body: some View {
        content
            .widgetURL(url)
            .containerBackground(for: .widget) { isHomeScreen ? WB.panel : Color.clear }
    }

    /// Home Screen, iPad, Mac desktop and Notification Center sizes sit on
    /// `panel`; Lock Screen and watch-face accessories take the system's.
    private var isHomeScreen: Bool {
        #if os(iOS)
        family == .systemSmall || family == .systemMedium || family == .systemLarge
        #elseif os(macOS)
        true
        #else
        false
        #endif
    }

    private var url: URL? {
        guard let s = entry.state else { return URL(string: "whenboat://commute") }
        return URL(string: s.direction == nil ? "whenboat://board?from=\(s.from.id)&to=\(s.to.id)" : "whenboat://commute")
    }

    @ViewBuilder private var content: some View {
        if let s = entry.state {
            let glance = WidgetGlance(s)
            switch family {
            #if !os(watchOS)
            case .systemSmall:
                LeaveBlock(glance: glance)
                    .padding(.horizontal, 16)
                    .padding(.top, 14)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .overlay(alignment: .bottom) { WaveFoot(height: 22) }
            case .systemMedium:
                MediumLayout(state: s, glance: glance)
                    .padding(.horizontal, 16)
                    .padding(.top, 14)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .overlay(alignment: .bottom) { WaveFoot(height: 22) }
            case .systemLarge:
                VStack(alignment: .leading, spacing: 0) {
                    MediumLayout(state: s, glance: glance)
                    WidgetRows(rows: s.rows(limit: LeaveProvider.rowCount, armed: entry.armed, now: entry.date)).padding(.top, 14)
                }
                .padding(.horizontal, 16)
                .padding(.top, 14)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .overlay(alignment: .bottom) { WaveFoot(height: 24) }
            #endif
            #if !os(macOS)
            case .accessoryInline:
                // Demo data always carries a visible marker, even here.
                Text([glance.title, glance.ferry, glance.synthetic ? "Demo" : nil].compactMap { $0 }.joined(separator: " · "))
            case .accessoryCircular:
                VStack(spacing: 0) {
                    Text("LEAVE").font(.helvetica(fixed: 9, .bold)).tracking(0.5)
                    Text(glance.leaveTime ?? "—")
                        .font(.helvetica(fixed: 17, .bold).monospacedDigit())
                        .minimumScaleFactor(0.6)
                        .lineLimit(1)
                    if glance.synthetic { Text("DEMO").font(.helvetica(fixed: 8, .bold)).tracking(0.5) }
                }
                .widgetAccentable()
            #endif
            #if os(watchOS)
            case .accessoryCorner:
                Text(glance.leaveTime ?? "—")
                    .font(.helvetica(fixed: 17, .bold).monospacedDigit())
                    .widgetLabel { Text(glance.synthetic ? "Demo · Leave by" : "Leave by") }
            #endif
            default:
                #if os(macOS)
                LeaveBlock(glance: glance).padding(16)
                #else
                // accessoryRectangular (Lock Screen and watch face)
                LockScreenRectangular(glance: glance, state: s)
                #endif
            }
        } else {
            Text(entry.message ?? LeaveProvider.emptyMessage)
                .font(.helvetica(13, relativeTo: .footnote))
                .foregroundStyle(isHomeScreen ? WB.ink2 : .secondary)
                .padding(isHomeScreen ? 16 : 0)
        }
    }
}

/// What every widget shows: the stable `Leave 5:00` cut for layout, the ferry
/// and the destination. Widgets can't promise minute updates, so no countdown.
/// The title and ferry are the engine's glance strings (`Answer.absoluteTitle`,
/// `Answer.ferry`, pinned by service/fixtures/glance).
struct WidgetGlance {
    /// `Leave 5:00`, or the engine's headline in every other state.
    let title: String
    /// `5:00` when there is a sailing to leave for (the title's time, for layout).
    let leaveTime: String?
    /// `5:20 ferry` in leave states only: a time with no day label never
    /// describes another day's boat.
    let ferry: String?
    let destination: String
    let synthetic: Bool
    let headline: String

    init(_ s: ClockState) {
        title = s.absoluteTitle
        headline = s.answer.text.headline
        let leaving = s.answer.state == .leave || s.answer.state == .leaveNow
        leaveTime = leaving ? s.answer.primary.map { WBTime.clock($0.leaveBy, s.board.timeZone, s.style) } : nil
        ferry = s.ferry
        destination = s.to.shortName
        synthetic = s.synthetic
    }
}

/// `Leave` / `5:00` / `5:20 ferry` / `to Alameda Seaplane`: the small widget,
/// and the medium and large widgets' left column (docs/design/surfaces.md).
/// There the Demo marker moves to the right column, so the left column ends
/// well clear of the wave.
struct LeaveBlock: View {
    let glance: WidgetGlance
    var showsDemo = true

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let time = glance.leaveTime {
                Text("Leave").font(.helvetica(15, .medium, relativeTo: .subheadline)).foregroundStyle(WB.ink2)
                Text(time)
                    .font(.helvetica(fixed: 52, .bold).monospacedDigit())
                    .tracking(-1.8)
                    .foregroundStyle(WB.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                    .padding(.vertical, -5)
                if let ferry = glance.ferry {
                    Text(ferry).font(.helvetica(15, .medium, relativeTo: .subheadline).monospacedDigit()).foregroundStyle(WB.ink)
                }
            } else {
                Text(glance.headline)
                    .font(.helvetica(fixed: 22, .bold))
                    .foregroundStyle(WB.ink)
                    .lineLimit(3)
                    .minimumScaleFactor(0.7)
            }
            Text("to \(glance.destination)")
                .font(.helvetica(13, relativeTo: .footnote))
                .foregroundStyle(WB.ink2)
                .lineLimit(2)
                .padding(.top, 1)
            if glance.synthetic && showsDemo { DemoMarker() }
        }
    }
}

/// `Demo timetable`: synthetic data is always marked (invariant 6).
struct DemoMarker: View {
    var body: some View {
        Text("Demo timetable").font(.helvetica(11, relativeTo: .caption2)).foregroundStyle(WB.ink2)
    }
}

#if !os(watchOS)
/// The medium widget (and the large widget's top): the leave block on the
/// left; on the right the route in miniature with the ↕︎ flip button (an App
/// Intent, so it works without opening the app), then the next option and,
/// for demo data, the Demo marker.
struct MediumLayout: View {
    let state: ClockState
    let glance: WidgetGlance
    static let leaveColumn: CGFloat = 120

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            // A fixed column for the time, so full terminal names fit beside the flip.
            LeaveBlock(glance: glance, showsDemo: false).frame(width: Self.leaveColumn, alignment: .leading)
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top, spacing: 4) {
                    MiniRoute(from: state.from.shortName, to: state.to.shortName)
                    Spacer(minLength: 0)
                    WidgetFlipButton(from: state.from.shortName, to: state.to.shortName)
                }
                if let line = state.answer.text.zoneNote ?? state.answer.text.next {
                    Text(line)
                        .font(.helvetica(13, relativeTo: .footnote).monospacedDigit())
                        .foregroundStyle(WB.ink2)
                        .lineLimit(2)
                        .padding(.top, 8)
                }
                if glance.synthetic { DemoMarker().padding(.top, 4) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 4)
        }
    }
}

/// The flip in a widget: blue arrows in a 36 pt circle of the page color (the
/// app's flip button, inverted onto the panel). It flips until the next
/// window end, as in the app; the timeline reloads right after.
struct WidgetFlipButton: View {
    let from: String
    let to: String

    var body: some View {
        Button(intent: SwitchDirectionIntent()) {
            Image(systemName: "arrow.up.arrow.down")
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(WB.blue)
                .frame(width: 36, height: 36)
                .background(Circle().fill(WB.bg))
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Switch direction")
        .accessibilityHint("Shows \(to) to \(from)")
    }
}

/// The large widget's next four sailings: departure, `leave 5:00` (or the
/// status word), the bell when a leave alert is set, `rule` hairlines.
struct WidgetRows: View {
    let rows: [SailingRowData]

    var body: some View {
        VStack(spacing: 0) {
            ForEach(rows) { r in
                HStack(alignment: .firstTextBaseline, spacing: 0) {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(r.departure)
                            .font(.helvetica(fixed: 15, .bold).monospacedDigit())
                            .foregroundStyle(r.status == nil ? WB.ink : WB.ink2)
                            .strikethrough(r.sailing.status == .cancelled || r.sailing.status == .skipped)
                        // Another day's boat says which (`Labels.rowDay`).
                        if let day = r.day {
                            Text(day).font(.helvetica(fixed: 11).monospacedDigit()).foregroundStyle(WB.ink2).lineLimit(1)
                                .minimumScaleFactor(0.8)
                        }
                    }
                    .frame(width: 56, alignment: .leading)
                    Text(r.status ?? "leave \(r.leaveBy)")
                        .font(.helvetica(fixed: 15, r.selected && r.status == nil ? .medium : .regular).monospacedDigit())
                        .foregroundStyle(r.selected && r.status == nil ? WB.ink : WB.ink2)
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    if r.armed {
                        Image(systemName: "bell.fill").font(.system(size: 12)).foregroundStyle(WB.blue)
                    }
                }
                .frame(height: r.day == nil ? 34 : 40)
                .overlay(alignment: .bottom) { Rectangle().fill(WB.rule).frame(height: 1) }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(r.spoken + (r.armed ? ", leave alert set" : ""))
            }
        }
    }
}
#endif

/// Lock Screen and watch-face rectangular: `Leave 5:00`, `5:20 ferry ·
/// Alameda Seaplane`, `Next option: leave 5:45`, each on one line. When the
/// text is too large for three lines, the third goes before anything clips.
struct LockScreenRectangular: View {
    let glance: WidgetGlance
    let state: ClockState

    private var third: String? { state.answer.text.zoneNote ?? state.answer.text.next }

    var body: some View {
        // Too large for every line: the third goes first, then the ferry. Demo
        // data keeps its marker on every step (it is always visible).
        ViewThatFits(in: .vertical) {
            if glance.synthetic {
                lines(ferry: true, third: Self.demo)
                lines(ferry: false, third: Self.demo)
                Text("\(glance.title) · Demo").font(.helvetica(17, .bold, relativeTo: .headline).monospacedDigit()).lineLimit(1)
                    .minimumScaleFactor(0.6)
            } else {
                lines(ferry: true, third: third)
                lines(ferry: true, third: nil)
                title
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    static let demo = "Demo timetable"

    private var title: some View {
        Text(glance.title).font(.helvetica(17, .bold, relativeTo: .headline).monospacedDigit()).lineLimit(1)
            .minimumScaleFactor(0.8)
            .widgetAccentable()
    }

    private func lines(ferry showsFerry: Bool, third: String?) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            title
            if showsFerry, let ferry = glance.ferry {
                ViewThatFits(in: .horizontal) {
                    Text("\(ferry) · \(glance.destination)").lineLimit(1)
                    Text(ferry).lineLimit(1)
                }
                .font(.helvetica(14, relativeTo: .footnote).monospacedDigit())
            }
            if let third {
                Text(third).font(.helvetica(14, relativeTo: .footnote).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.85)
            }
        }
    }
}

struct WhenBoatLeaveWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "WhenBoatLeave", provider: LeaveProvider()) { entry in
            LeaveWidgetView(entry: entry)
        }
        .configurationDisplayName("Leave for the ferry")
        #if !os(watchOS)
        .contentMarginsDisabled()
        #endif
        .description("When to leave for your usual ferry, from the timetable on this device.")
        .supportedFamilies(Self.families)
    }

    /// The large widget is for iPad and the Mac (docs/design/surfaces.md).
    @MainActor static var families: [WidgetFamily] {
        #if os(watchOS)
        [.accessoryRectangular, .accessoryInline, .accessoryCircular, .accessoryCorner]
        #elseif os(macOS)
        // Desktop and Notification Center.
        [.systemSmall, .systemMedium, .systemLarge]
        #else
        [.systemSmall, .systemMedium] + (UIDevice.current.userInterfaceIdiom == .pad ? [.systemLarge] : [])
            + [.accessoryRectangular, .accessoryInline, .accessoryCircular]
        #endif
    }
}

@main
struct WhenBoatWidgetBundle: WidgetBundle {
    var body: some Widget {
        WhenBoatLeaveWidget()
        #if os(iOS)
        CatchLiveActivity()
        RemindNextBoatControl()
        #endif
    }
}

#if !os(watchOS)
#Preview("Small", as: .systemSmall) { WhenBoatLeaveWidget() } timeline: { LeaveProvider.demoEntry() }
#Preview("Medium", as: .systemMedium) { WhenBoatLeaveWidget() } timeline: { LeaveProvider.demoEntry() }
#Preview("Large", as: .systemLarge) { WhenBoatLeaveWidget() } timeline: { LeaveProvider.demoEntry() }
#endif
#if !os(macOS)
#Preview("Lock Screen", as: .accessoryRectangular) { WhenBoatLeaveWidget() } timeline: { LeaveProvider.demoEntry() }
#endif
