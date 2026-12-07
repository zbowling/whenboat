#if os(iOS)
import ActivityKit
import SwiftUI
import WhenBoatKit
import WhenBoatUI
import WidgetKit

/// The Live Activity and Dynamic Island for a sailing being caught
/// (docs/design/surfaces.md). The only thing that moves is the system timer
/// counting down to leave-by. Calm v3: the mark, no app name, one blue accent,
/// the boat on the wave.
struct CatchLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: CatchActivityAttributes.self) { context in
            CatchLockScreen(attributes: context.attributes, state: context.state, mode: .init(context))
                .activityBackgroundTint(WB.panel)
                .activitySystemActionForegroundColor(WB.blue)
                .widgetURL(Self.url(context.attributes))
        } dynamicIsland: { context in
            let s = context.state
            let mode = CatchMode(context)
            return DynamicIsland {
                // Two rows that line up: the route's two lines beside the ferry
                // and its leave-by (same size, same baselines), then the timer
                // with its lead, then the wave.
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 1) {
                        ForEach(Array(RouteLines(context.attributes.route).lines.enumerated()), id: \.offset) { _, line in
                            Text(line).font(.helvetica(fixed: 13, .medium)).foregroundStyle(WB.ink2).lineLimit(1)
                                .minimumScaleFactor(0.8)
                        }
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 1) {
                        Text(s.ferry)
                            .font(.helvetica(fixed: 13, .bold).monospacedDigit())
                            .foregroundStyle(WB.ink)
                            .strikethrough(mode == .cancelled)
                        Text(mode == .counting ? s.leaveByText : (s.message ?? CatchGlance.timeToLeave))
                            .font(.helvetica(fixed: 13, .medium).monospacedDigit())
                            .foregroundStyle(WB.ink2)
                    }
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 0) {
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            if mode == .counting {
                                Text(CatchGlance.countdownLead).font(.helvetica(fixed: 15, .medium)).foregroundStyle(WB.blue)
                                CatchTimer(state: s, size: 36)
                            } else {
                                Text(mode == .cancelled ? (s.message ?? s.ferry) : CatchGlance.timeToLeave)
                                    .font(.helvetica(fixed: 24, .bold))
                                    .foregroundStyle(WB.ink)
                                    .lineLimit(1)
                                    .minimumScaleFactor(0.7)
                                Spacer(minLength: 8)
                            }
                            if context.attributes.synthetic {
                                Text("Demo timetable").font(.helvetica(fixed: 11)).foregroundStyle(WB.ink2).fixedSize()
                            }
                        }
                        .padding(.horizontal, 4)
                        WaveFoot(height: 22).padding(.top, 6)
                    }
                }
            } compactLeading: {
                WhenBoatMark().frame(width: 26, height: 13).padding(.leading, 2)
            } compactTrailing: {
                CompactTrailing(state: s, mode: mode, size: 15)
            } minimal: {
                CompactTrailing(state: s, mode: mode, size: 11)
            }
            .widgetURL(Self.url(context.attributes))
            .keylineTint(WB.blue)
        }
    }

    /// Opens that sailing in the timetable, without persisting browsing.
    static func url(_ a: CatchActivityAttributes) -> URL? {
        var c = URLComponents()
        c.scheme = "whenboat"
        c.host = "sailing"
        c.path = "/" + a.sailingId
        c.queryItems = [URLQueryItem(name: "from", value: a.fromId), URLQueryItem(name: "to", value: a.toId)]
        return c.url
    }
}

/// What the activity shows: the countdown, `Time to leave` once leave-by has
/// passed (the content goes stale exactly then), or the cancellation.
enum CatchMode: Equatable {
    case counting, timeToLeave, cancelled

    init(_ context: ActivityViewContext<CatchActivityAttributes>) {
        switch context.state.phase {
        case .cancelled: self = .cancelled
        case .timeToLeave, .departed: self = .timeToLeave
        case .leave: self = context.isStale ? .timeToLeave : .counting
        }
    }
}

/// `San Francisco →` / `Alameda Seaplane`: the route on two fixed lines.
struct RouteLines {
    let lines: [String]
    init(_ route: String) {
        let parts = route.components(separatedBy: " → ")
        lines = parts.count == 2 ? ["\(parts[0]) →", parts[1]] : [route]
    }
}

/// The system timer to leave-by (`12:34`, `1:12:34`), in the number's type.
struct CatchTimer: View {
    let state: CatchActivityAttributes.ContentState
    let size: CGFloat

    var body: some View {
        // A system timer can't be attributed (`Text(_:innerTracking:)`), and
        // needn't be: it takes the whole width offered, and sized to fit it
        // measures its text untracked, so its frame never cuts the last digit.
        Text(timerInterval: state.timerStart...max(state.timerStart, state.leaveBy), countsDown: true)
            .font(.helvetica(fixed: size, .bold).monospacedDigit())
            // swiftlint:disable:next negative_tracking
            .tracking(-0.02 * size)
            .foregroundStyle(WB.ink)
            .multilineTextAlignment(.leading)
            .lineLimit(1)
    }
}

/// The Dynamic Island's compact trailing and minimal views: the timer, or the
/// departure struck through when cancelled.
struct CompactTrailing: View {
    let state: CatchActivityAttributes.ContentState
    let mode: CatchMode
    let size: CGFloat

    /// The timer reserves its widest text, so it gets an explicit width.
    private var width: CGFloat {
        let hours = state.leaveBy.timeIntervalSince(state.timerStart) >= 3600
        return size * (hours ? 3.6 : 2.6)
    }

    var body: some View {
        Group {
            if mode == .cancelled {
                Text(state.departureTime).strikethrough()
                    .accessibilityLabel(state.message ?? state.ferry)
            } else {
                Text(timerInterval: state.timerStart...max(state.timerStart, state.leaveBy), countsDown: true)
                    .multilineTextAlignment(.trailing)
                    .frame(width: width, alignment: .trailing)
            }
        }
        .font(.helvetica(fixed: size, .bold).monospacedDigit())
        .foregroundStyle(WB.ink)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
}

/// Lock Screen (and the banner on devices without the Dynamic Island): the
/// route, the timer as the big number, `Leave by 5:00 · 5:20 ferry`, and the
/// wave with the boat along the bottom.
struct CatchLockScreen: View {
    let attributes: CatchActivityAttributes
    let state: CatchActivityAttributes.ContentState
    let mode: CatchMode

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .firstTextBaseline) {
                    Text(attributes.route)
                        .font(.helvetica(14, .medium, relativeTo: .footnote))
                        .foregroundStyle(WB.ink2)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                    Spacer(minLength: 8)
                    if attributes.synthetic {
                        Text("Demo timetable").font(.helvetica(12, relativeTo: .caption2)).foregroundStyle(WB.ink2)
                    }
                }
                switch mode {
                case .counting:
                    // `Leave in 11:47`: the lead keeps the timer from reading as the time of day.
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(CatchGlance.countdownLead).font(.helvetica(fixed: 17, .medium)).foregroundStyle(WB.blue)
                        CatchTimer(state: state, size: 44)
                    }
                    .padding(.top, 2)
                    detail
                case .timeToLeave:
                    Text(CatchGlance.timeToLeave, innerTracking: -0.7)
                        .font(.helvetica(fixed: 34, .bold)).foregroundStyle(WB.ink).padding(.top, 4)
                    Text(state.ferry).font(.wbDetail).foregroundStyle(WB.ink).padding(.top, 2)
                case .cancelled:
                    Text(state.message ?? state.ferry, innerTracking: -0.5)
                        .font(.helvetica(fixed: 26, .bold)).foregroundStyle(WB.ink)
                        .lineLimit(2).minimumScaleFactor(0.8)
                        .padding(.top, 6)
                }
            }
            .padding(.horizontal, 20)
            .padding(.top, 14)
            WaveFoot(height: 22).padding(.top, 6)
        }
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .accessibilityElement(children: .combine)
    }

    /// `Leave by 5:00 · 5:20 ferry` with the middle dot in `blue`, as in the panel.
    private var detail: some View {
        Text("\(state.leaveByText) \(Text("·").foregroundStyle(WB.blue)) \(state.ferry)")
            .font(.wbDetail)
            .foregroundStyle(WB.ink)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .padding(.top, 2)
    }
}

#Preview("Lock Screen", as: .content, using: CatchActivityAttributes.preview) {
    CatchLiveActivity()
} contentStates: {
    CatchActivityAttributes.ContentState.preview
}

extension CatchActivityAttributes {
    static var preview: Self {
        .init(
            key: "sfbay|2026-12-07|SEA-sf--1720|sf-ferry-building",
            sailingId: "sfbay:2026-12-07:SEA-sf--1720:sf-ferry-building:alameda-seaplane",
            fromId: "sf-ferry-building", toId: "alameda-seaplane", route: "San Francisco → Alameda Seaplane", accessMinutes: 15,
            marginMinutes: 5, synthetic: true)
    }
}

extension CatchActivityAttributes.ContentState {
    static var preview: Self {
        let start = DemoData.screenshotInstant
        return .init(
            phase: .leave, timerStart: start, leaveBy: start.addingTimeInterval(12 * 60), departure: start.addingTimeInterval(32 * 60),
            leaveByText: "Leave by 5:00", departureTime: "5:20", ferry: "5:20 ferry", message: nil)
    }
}
#endif
