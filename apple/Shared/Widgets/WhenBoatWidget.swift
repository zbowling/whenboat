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

    func placeholder(in context: Context) -> LeaveEntry { Self.demoEntry() }

    func getSnapshot(in context: Context, completion: @escaping (LeaveEntry) -> Void) {
        completion(context.isPreview ? Self.demoEntry() : entries(now: Date(), limit: 1).first ?? Self.demoEntry())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<LeaveEntry>) -> Void) {
        let list = entries(now: Date(), limit: 24)
        // Reload after the last precomputed transition, or in six hours.
        let reload = list.last.map { max($0.date, Date()).addingTimeInterval(60) } ?? Date().addingTimeInterval(6 * 3600)
        completion(Timeline(entries: list, policy: .after(min(reload, Date().addingTimeInterval(12 * 3600)))))
    }

    /// Precomputes one entry per change of the answer's sailing from local data.
    func entries(now: Date, limit: Int) -> [LeaveEntry] {
        let settings = SettingsStore.shared(appGroup: appGroup).load()
        let store = SnapshotStore.shared(appGroup: appGroup)
        var out: [LeaveEntry] = []
        var t = now
        var lastKey: String?
        while out.count < limit {
            guard let s = ClockState.make(settings: settings, store: store, now: t) else {
                return [LeaveEntry(date: now, state: nil, message: "Open WhenBoat to download the timetable")]
            }
            let key = "\(s.answer.primary?.sailing.id ?? "-")|\(s.answer.state.rawValue)|\(s.route.from)"
            if key != lastKey { out.append(LeaveEntry(date: t, state: s, message: nil)); lastKey = key }
            // Next interesting instant: the current answer's deadline passing, or a direction change.
            var next = s.answer.primary.map { $0.leaveBy.addingTimeInterval(1) } ?? t.addingTimeInterval(3600)
            if let d = s.direction?.nextAutoChange, d < next { next = d }
            if next <= t { next = t.addingTimeInterval(60) }
            if next.timeIntervalSince(now) > 18 * 3600 { break }
            t = next
        }
        return out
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
            .containerBackground(for: .widget) { WB.paper }
    }

    private var url: URL? {
        guard let s = entry.state else { return URL(string: "whenboat://commute") }
        return URL(string: s.direction == nil ? "whenboat://board?from=\(s.from.id)&to=\(s.to.id)" : "whenboat://commute")
    }

    @ViewBuilder private var content: some View {
        if let s = entry.state {
            let title = s.absoluteTitle
            let ferry = s.answer.primary.map { "\(WBTime.clock($0.departure, s.board.timeZone, s.style)) ferry" }
            switch family {
            #if os(iOS)
            case .systemSmall:
                VStack(alignment: .leading, spacing: 4) {
                    WhenBoatMark().frame(width: 30, height: 15)
                    Spacer(minLength: 0)
                    Text(title).font(.system(size: 30, weight: .bold).monospacedDigit()).minimumScaleFactor(0.6).lineLimit(2)
                        .foregroundStyle(WB.ink)
                    if let ferry { Text(ferry).font(.subheadline.weight(.medium).monospacedDigit()).foregroundStyle(WB.ink) }
                    Text("to \(s.to.shortName)").font(.caption).foregroundStyle(WB.ink2).lineLimit(2)
                    if s.synthetic { Text("Demo").font(.caption2.weight(.semibold)).foregroundStyle(WB.accent) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            case .systemMedium:
                HStack(alignment: .top, spacing: 16) {
                    VStack(alignment: .leading, spacing: 4) {
                        WhenBoatMark().frame(width: 30, height: 15)
                        Spacer(minLength: 0)
                        Text(title).font(.system(size: 34, weight: .bold).monospacedDigit()).minimumScaleFactor(0.6).foregroundStyle(WB.ink)
                        if let ferry { Text(ferry).font(.subheadline.weight(.medium).monospacedDigit()).foregroundStyle(WB.ink) }
                    }
                    VStack(alignment: .leading, spacing: 4) {
                        Text("From").wbLabelStyle()
                        Text(s.from.shortName).font(.subheadline.weight(.semibold)).foregroundStyle(WB.ink)
                        Text("To").wbLabelStyle()
                        Text(s.to.shortName).font(.subheadline.weight(.semibold)).foregroundStyle(WB.ink)
                        Spacer(minLength: 0)
                        if let n = s.answer.text.next { Text(n).font(.caption.monospacedDigit()).foregroundStyle(WB.ink2) }
                    }
                }
            #endif
            case .accessoryInline:
                Text([title, ferry].compactMap { $0 }.joined(separator: " · "))
            case .accessoryCircular:
                VStack(spacing: 0) {
                    Text("LEAVE").font(.system(size: 9, weight: .semibold))
                    Text(s.answer.primary.map { WBTime.clock($0.leaveBy, s.board.timeZone, s.style) } ?? "—")
                        .font(.system(size: 17, weight: .bold).monospacedDigit()).minimumScaleFactor(0.6)
                }
            #if os(watchOS)
            case .accessoryCorner:
                Text(s.answer.primary.map { WBTime.clock($0.leaveBy, s.board.timeZone, s.style) } ?? "—")
                    .widgetLabel { Text("Leave by") }
            #endif
            default:  // accessoryRectangular (Lock Screen and watch face)
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.headline.monospacedDigit())
                    if let ferry { Text("\(ferry) · \(s.to.shortName)").font(.caption).lineLimit(1) }
                    if let n = s.answer.text.next { Text(n).font(.caption2.monospacedDigit()).lineLimit(1) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        } else {
            Text(entry.message ?? "WhenBoat").font(.caption).foregroundStyle(WB.ink2)
        }
    }
}

struct WhenBoatLeaveWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "WhenBoatLeave", provider: LeaveProvider()) { entry in
            LeaveWidgetView(entry: entry)
        }
        .configurationDisplayName("Leave for the ferry")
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
