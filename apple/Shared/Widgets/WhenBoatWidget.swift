import SwiftUI
import WhenBoatKit
import WhenBoatUI
import WidgetKit

// Shared by the iOS widget extension and the watchOS complication extension.
// Widgets cannot promise minute updates, so they show the stable absolute
// leave-by time ("Leave 5:00"), and the timeline only changes when the
// answer's sailing changes.

struct LeaveEntry: TimelineEntry {
    let date: Date
    let state: ClockState?
    let message: String?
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

    /// Precomputed entries plus the first transition past them, where the
    /// timeline reloads (nil when there is no data to compute from).
    struct Plan {
        var entries: [LeaveEntry]
        var resume: Date?
    }

    func placeholder(in context: Context) -> LeaveEntry { Self.demoEntry() }

    func getSnapshot(in context: Context, completion: @escaping (LeaveEntry) -> Void) {
        completion(context.isPreview ? Self.demoEntry() : entries(now: clock.now(), limit: 1).entries.first ?? Self.demoEntry())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<LeaveEntry>) -> Void) {
        let now = clock.now()
        let plan = entries(now: now, limit: 24)
        // Reload at the next real transition, never on a short poll. With no data,
        // wait: the app reloads every timeline after it downloads the timetable.
        let reload = min(
            max(plan.resume ?? now.addingTimeInterval(6 * 3600), now.addingTimeInterval(60)), now.addingTimeInterval(12 * 3600))
        completion(Timeline(entries: plan.entries, policy: .after(reload)))
    }

    /// Precomputes one entry per change of the answer from local data: its
    /// sailing or state passing, terminal-local midnight ("today" moves and
    /// "No more boats today" becomes the first morning boat), and the commute's
    /// direction change.
    func entries(now: Date, limit: Int) -> Plan {
        let settings = SettingsStore.shared(appGroup: appGroup).load()
        let store = SnapshotStore.shared(appGroup: appGroup)
        var out: [LeaveEntry] = []
        var t = now
        var lastKey: String?
        while out.count < limit {
            guard let s = ClockState.make(settings: settings, store: store, now: t) else {
                if out.isEmpty {
                    return Plan(
                        entries: [LeaveEntry(date: now, state: nil, message: "Open WhenBoat to download the timetable")], resume: nil)
                }
                return Plan(entries: out, resume: t)
            }
            let key = "\(s.answer.primary?.sailing.id ?? "-")|\(s.answer.state.rawValue)|\(s.route.from)"
            if key != lastKey { out.append(LeaveEntry(date: t, state: s, message: nil)); lastKey = key }
            var next = WBTime.nextMidnight(after: t, s.board.timeZone)
            if let p = s.answer.primary, p.leaveBy.addingTimeInterval(1) < next { next = p.leaveBy.addingTimeInterval(1) }
            if let d = s.direction?.nextAutoChange, d < next { next = d }
            if next <= t { next = t.addingTimeInterval(60) }
            if next.timeIntervalSince(now) > 18 * 3600 { return Plan(entries: out, resume: next) }
            t = next
        }
        return Plan(entries: out, resume: t)
    }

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

    private var isHomeScreen: Bool {
        #if os(iOS)
        family == .systemSmall || family == .systemMedium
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
            #if os(iOS)
            case .systemSmall:
                LeaveBlock(glance: glance)
                    .padding(.horizontal, 16)
                    .padding(.top, 14)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .overlay(alignment: .bottom) { WaveFoot(height: 22) }
            case .systemMedium:
                HStack(alignment: .top, spacing: 12) {
                    LeaveBlock(glance: glance).frame(maxWidth: .infinity, alignment: .leading)
                    VStack(alignment: .leading, spacing: 0) {
                        MiniRoute(from: s.from.shortName, to: s.to.shortName)
                        if let line = s.answer.text.zoneNote ?? s.answer.text.next {
                            Text(line)
                                .font(.helvetica(13, relativeTo: .footnote).monospacedDigit())
                                .foregroundStyle(WB.ink2)
                                .lineLimit(2)
                                .padding(.top, 8)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 4)
                }
                .padding(.horizontal, 16)
                .padding(.top, 14)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .overlay(alignment: .bottom) { WaveFoot(height: 22) }
            #endif
            case .accessoryInline:
                Text([glance.title, glance.ferry].compactMap { $0 }.joined(separator: " · "))
            case .accessoryCircular:
                VStack(spacing: 0) {
                    Text("LEAVE").font(.helvetica(fixed: 9, .bold)).tracking(0.5)
                    Text(glance.leaveTime ?? "—")
                        .font(.helvetica(fixed: 17, .bold).monospacedDigit())
                        .minimumScaleFactor(0.6)
                        .lineLimit(1)
                }
                .widgetAccentable()
            #if os(watchOS)
            case .accessoryCorner:
                Text(glance.leaveTime ?? "—")
                    .font(.helvetica(fixed: 17, .bold).monospacedDigit())
                    .widgetLabel { Text("Leave by") }
            #endif
            default:  // accessoryRectangular (Lock Screen and watch face)
                LockScreenRectangular(glance: glance, state: s)
            }
        } else {
            Text(entry.message ?? "WhenBoat")
                .font(.helvetica(13, relativeTo: .footnote))
                .foregroundStyle(isHomeScreen ? WB.ink2 : .secondary)
                .padding(isHomeScreen ? 16 : 0)
        }
    }
}

/// What every widget shows: the stable `Leave 5:00` cut for layout, the ferry
/// and the destination. Widgets can't promise minute updates, so no countdown.
struct WidgetGlance {
    /// `Leave 5:00`, or the engine's headline in every other state.
    let title: String
    /// `5:00` when there is a sailing to leave for.
    let leaveTime: String?
    /// `5:20 ferry`.
    let ferry: String?
    let destination: String
    let synthetic: Bool
    let headline: String

    init(_ s: ClockState) {
        title = s.absoluteTitle
        headline = s.answer.text.headline
        let leaving = s.answer.state == .leave || s.answer.state == .leaveNow
        leaveTime = leaving ? s.answer.primary.map { WBTime.clock($0.leaveBy, s.board.timeZone, s.style) } : nil
        ferry = s.answer.primary.map { "\(WBTime.clock($0.departure, s.board.timeZone, s.style)) ferry" }
        destination = s.to.shortName
        synthetic = s.synthetic
    }
}

/// `Leave` / `5:00` / `5:20 ferry` / `to Alameda Seaplane` (small widget and the
/// medium widget's left half).
struct LeaveBlock: View {
    let glance: WidgetGlance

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
            if glance.synthetic {
                Text("Demo timetable").font(.helvetica(11, relativeTo: .caption2)).foregroundStyle(WB.ink2)
            }
        }
    }
}

/// Lock Screen and watch-face rectangular: `Leave 5:00`, `5:20 ferry ·
/// Alameda Seaplane`, `Next option: leave 5:45`, each on one line. When the
/// text is too large for three lines, the third goes before anything clips.
struct LockScreenRectangular: View {
    let glance: WidgetGlance
    let state: ClockState

    private var third: String? {
        if glance.synthetic { return "Demo timetable" }
        return state.answer.text.zoneNote ?? state.answer.text.next
    }

    var body: some View {
        ViewThatFits(in: .vertical) {
            lines(third: third)
            lines(third: nil)
            title
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private var title: some View {
        Text(glance.title).font(.helvetica(17, .bold, relativeTo: .headline).monospacedDigit()).lineLimit(1)
            .minimumScaleFactor(0.8)
            .widgetAccentable()
    }

    private func lines(third: String?) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            title
            if let ferry = glance.ferry {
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
        #if os(iOS)
        .contentMarginsDisabled()
        #endif
        .description("When to leave for your usual ferry, from the timetable on this device.")
        .supportedFamilies(Self.families)
    }

    static var families: [WidgetFamily] {
        #if os(watchOS)
        [.accessoryRectangular, .accessoryInline, .accessoryCircular, .accessoryCorner]
        #else
        [.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline, .accessoryCircular]
        #endif
    }
}

@main
struct WhenBoatWidgetBundle: WidgetBundle {
    var body: some Widget { WhenBoatLeaveWidget() }
}

#if os(iOS)
#Preview("Small", as: .systemSmall) { WhenBoatLeaveWidget() } timeline: { LeaveProvider.demoEntry() }
#Preview("Medium", as: .systemMedium) { WhenBoatLeaveWidget() } timeline: { LeaveProvider.demoEntry() }
#endif
#Preview("Lock Screen", as: .accessoryRectangular) { WhenBoatLeaveWidget() } timeline: { LeaveProvider.demoEntry() }
