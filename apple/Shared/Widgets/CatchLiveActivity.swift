#if os(iOS)
import ActivityKit
import AppIntents
import SwiftUI
import WhenBoatKit
import WhenBoatUI
import WidgetKit

/// The Live Activity and Dynamic Island (docs/domain/live-activity.md, "What
/// each surface shows"). Every word is the engine's (`LiveContent.make`);
/// the OS draws only the ticking digits and the bars' fill. Every
/// presentation draws `fallback` once the content is stale
/// (`context.isStale`), so none composes its own stale view. Calm v3: one
/// accent, Helvetica, the sky panel (Woodstock: Harbor night).
struct CatchLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: CatchActivityAttributes.self) { context in
            LiveLockScreenOrWatch(context: context)
                .activityBackgroundTint(WB.panel)
                .activitySystemActionForegroundColor(WB.accent)
                .widgetURL(Self.url(context.attributes, context.state.shown(stale: context.isStale)))
        } dynamicIsland: { context in
            let s = context.state
            let face = s.shown(stale: context.isStale)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    LiveGlyphView(face.compact?.glyph ?? .mark).frame(width: 30, height: 18).padding(.leading, 6).padding(.top, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if let arrival = face.arrival {
                        Text(arrival.line.text)
                            .font(.helvetica(fixed: 15, .bold).monospacedDigit())
                            .foregroundStyle(WB.ink)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                            .padding(.trailing, 6)
                            .padding(.top, 4)
                            .accessibilityLabel(arrival.line.spoken)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    // The route is left out so it fits; the Lock Screen and VoiceOver carry it.
                    LiveBody(attributes: context.attributes, state: s, face: face, bigSize: 34, headlineSize: 28, island: true)
                        .padding(.horizontal, 6)
                }
            } compactLeading: {
                LiveCompactLeading(face: face)
            } compactTrailing: {
                LiveCompactTrailing(state: s, face: face)
            } minimal: {
                LiveMinimal(state: s, face: face)
            }
            .widgetURL(Self.url(context.attributes, face))
            .keylineTint(WB.accent)
        }
        .supplementalActivityFamilies([.small])
    }

    /// Opens that sailing in the timetable, without persisting browsing. It
    /// only navigates: no URL ever starts a trip.
    static func url(_ a: CatchActivityAttributes, _ face: LiveFace) -> URL? {
        link(host: "sailing", a, face)
    }

    /// `On my way` on the activity opens the reminder sheet for the followed
    /// boat, where the rider taps On my way (docs/domain/live-activity.md
    /// "Starting a trip"). It only navigates.
    static func remindURL(_ a: CatchActivityAttributes, _ face: LiveFace) -> URL? {
        link(host: "remind", a, face)
    }

    private static func link(host: String, _ a: CatchActivityAttributes, _ face: LiveFace) -> URL? {
        var c = URLComponents()
        c.scheme = "whenboat"
        c.host = host
        c.path = "/" + face.sailingId
        c.queryItems = [URLQueryItem(name: "from", value: a.fromId), URLQueryItem(name: "to", value: a.toId)]
        return c.url
    }
}

/// The Lock Screen (and the banner on iPhones without the island), or the
/// watch's Smart Stack (`.small`).
struct LiveLockScreenOrWatch: View {
    let context: ActivityViewContext<CatchActivityAttributes>
    @Environment(\.activityFamily) private var family

    var body: some View {
        let face = context.state.shown(stale: context.isStale)
        if family == .small {
            LiveWatch(state: context.state, face: face)
        } else {
            LiveLockScreen(attributes: context.attributes, state: context.state, face: face)
        }
    }
}

/// Rows 1–5 (docs/domain/live-activity.md, "iPhone: Lock Screen"): the route
/// with its tags or button, the big row with the arrival, `lines[0]`,
/// `lines[1]`, then the bar with `Likely boarding` at its dock end.
struct LiveLockScreen: View {
    let attributes: CatchActivityAttributes
    let state: LiveActivityState
    let face: LiveFace

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(attributes.routeLabel ?? face.route.text)
                    .font(.helvetica(14, .medium, relativeTo: .footnote))
                    .foregroundStyle(WB.ink2)
                    .lineLimit(1)
                    .truncationMode(.tail)
                    // The route keeps its room; the tags truncate after `Demo timetable`.
                    .layoutPriority(1)
                    .accessibilityLabel(attributes.routeLabel ?? face.route.spoken)
                Spacer(minLength: 8)
                if face.tags.isEmpty {
                    LiveButton(attributes: attributes, state: state, face: face)
                } else {
                    LiveTags(face: face)
                }
            }
            LiveBody(
                attributes: attributes, state: state, face: face, bigSize: 40, headlineSize: 36, island: false,
                buttonBelow: !face.tags.isEmpty
            )
            .padding(.top, 2)
        }
        .padding(.horizontal, 18)
        .padding(.top, 14)
        .padding(.bottom, 12)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
    }
}

/// The big row, the two lines and the bar: shared by the Lock Screen and the expanded island.
struct LiveBody: View {
    let attributes: CatchActivityAttributes
    let state: LiveActivityState
    let face: LiveFace
    let bigSize: CGFloat
    let headlineSize: CGFloat
    let island: Bool
    var buttonBelow = false

    /// The claim or the `cannot` sentence is bold; so is the `Next:` line under it.
    private var claimShown: Bool { face.claim != .none }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                LiveBigRow(state: state, face: face, size: bigSize, headlineSize: headlineSize)
                Spacer(minLength: 6)
                if island {
                    LiveButton(attributes: attributes, state: state, face: face)
                } else if let arrival = face.arrival {
                    Text(arrival.line.text)
                        .font(.helvetica(fixed: 15, .bold).monospacedDigit())
                        .foregroundStyle(WB.ink)
                        .lineLimit(1)
                        .fixedSize()
                        .accessibilityHidden(true)
                }
            }
            VStack(alignment: .leading, spacing: 2) {
                if let first = face.lines[0] {
                    LiveLineText(state: state, line: first, size: 15, weight: claimShown ? .bold : .medium, color: WB.ink)
                }
                if face.lines.count > 1, let second = face.lines[1] {
                    HStack(alignment: .firstTextBaseline) {
                        LiveLineText(
                            state: state, line: second, size: 14, weight: face.claim == .cannot ? .bold : .regular,
                            color: face.claim == .cannot ? WB.ink : WB.ink2)
                        if buttonBelow {
                            Spacer(minLength: 6)
                            LiveButton(attributes: attributes, state: state, face: face)
                        }
                    }
                }
            }
            .padding(.top, 2)
            // One element for the words under the big row: the engine's sentence, which never says a duration.
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(face.spoken)
            if face.phase != .ended, let progress = face.progress {
                LiveBar(state: state, face: face, progress: progress).padding(.top, 8)
            }
        }
    }
}

/// `Leave in 11:47`, `You have 12:00`, `Departs in 5:00`, or a headline
/// (`Leave now`, `No more boats today`, `Departing now`, `5:20 ferry`).
struct LiveBigRow: View {
    let state: LiveActivityState
    let face: LiveFace
    let size: CGFloat
    let headlineSize: CGFloat

    var body: some View {
        switch face.big {
        case .lead(let lead, let target):
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(lead.text).font(.helvetica(fixed: 17, .medium)).foregroundStyle(WB.lead)
                LiveTimerText(target: state.wall(target), size: size)
            }
            // The lead's words, then the system timer's own reading: always current.
            .accessibilityElement(children: .combine)
        case .headline(let headline):
            Text(headline.text, innerTracking: -0.02 * headlineSize)
                .font(.helvetica(fixed: headlineSize, .bold))
                .foregroundStyle(WB.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
                .accessibilityLabel(headline.spoken)
        }
    }
}

/// The system timer to an instant on the device clock, in the number's type.
struct LiveTimerText: View {
    let target: Date
    let size: CGFloat

    var body: some View {
        // The interval starts a day before its end: the timer shows the time
        // left to `target` (an activity lives 8 hours at most) and stops at 0:00.
        // A system timer can't be attributed (`Text(_:innerTracking:)`): its
        // -0.02 em stays within the digit's own side bearing (`Text.leaveTimer`,
        // rendered by `TrackedTextTests`).
        let start = target.addingTimeInterval(-86_400)
        Text.leaveTimer(start...max(start, target), size: size)
            .foregroundStyle(WB.number)
            .multilineTextAlignment(.leading)
            .lineLimit(1)
    }
}

/// An engine line: its text, and for a timed line its lead before the system
/// timer (`5:20 ferry departs in 16:00`).
struct LiveLineText: View {
    let state: LiveActivityState
    let line: LiveLine
    let size: CGFloat
    let weight: WBType.Weight
    let color: Color

    var body: some View {
        Group {
            if let target = line.timer {
                let end = state.wall(target)
                Text("\(line.text) \(Text(timerInterval: end.addingTimeInterval(-86_400)...end, countsDown: true))")
                    .accessibilityElement(children: .combine)
            } else {
                Text(line.text)
            }
        }
        .font(.helvetica(fixed: size, weight).monospacedDigit())
        .foregroundStyle(color)
        .lineLimit(2)
        .minimumScaleFactor(0.85)
    }
}

/// The tags (`Demo timetable`, `Times in Pacific Time`): the visible demo marker.
struct LiveTags: View {
    let face: LiveFace

    var body: some View {
        Text(face.tags.map(\.text).joined(separator: " · "))
            .font(.helvetica(12, relativeTo: .caption2))
            .foregroundStyle(WB.ink2)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .accessibilityLabel(face.tags.map(\.spoken).joined(separator: ". "))
    }
}

/// `On my way` before a trip (filled in `leaveNow` and after the next-boat
/// switch), `Stop` during a trip with location. UI labels, not engine
/// strings. `On my way` only opens the reminder sheet; `Stop` ends the
/// activity (`StopTripIntent`), which ends location.
struct LiveButton: View {
    let attributes: CatchActivityAttributes
    let state: LiveActivityState
    let face: LiveFace

    var body: some View {
        if state.follow.trip?.located == true, !state.stopLocation, face.phase != .ended {
            #if !WOODSTOCK
            Button(intent: StopTripIntent(key: attributes.key)) {
                Text("Stop").font(.helvetica(fixed: 14, .medium))
            }
            .buttonStyle(.bordered)
            .tint(WB.accent)
            #endif
        } else if face.onMyWay, let url = CatchLiveActivity.remindURL(attributes, face) {
            let prominent = face.phase == .leaveNow || state.follow.rolls.contains { $0.reason == .lastCall }
            Link(destination: url) {
                Text("On my way")
                    .font(.helvetica(fixed: 14, .bold))
                    .foregroundStyle(prominent ? WB.panel : WB.accent)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .background(Capsule().fill(prominent ? WB.accent : Color.clear))
                    .overlay(Capsule().stroke(WB.accent, lineWidth: prominent ? 0 : 1.2))
            }
        }
    }
}

/// The thin track with the dock at its trailing end (docs/domain/live-activity.md
/// "The bar"): the OS fills it between two engine instants; the buoy marks
/// leave-by or be-there-by; the boat waits at the dock (on a trip it is the
/// destination, never a moving thing); Woodstock's next shuttle is a fainter
/// boat behind. Decorative: the words carry everything.
struct LiveBar: View {
    let state: LiveActivityState
    let face: LiveFace
    let progress: LiveProgress
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private static let dockWidth: CGFloat = 26

    var body: some View {
        VStack(alignment: .trailing, spacing: 2) {
            GeometryReader { geo in
                let track = max(1, geo.size.width - Self.dockWidth - 4)
                ZStack(alignment: .leading) {
                    fill.frame(width: track)
                    ForEach(Array(progress.marks.enumerated()), id: \.offset) { _, mark in
                        let x = track * fraction(mark.at)
                        if mark.kind == .next {
                            WhenBoatMark(boat: WB.boat, dash: WB.sea, edge: WB.boatEdge)
                                .frame(width: 22, height: 11).opacity(0.4).offset(x: x - 11, y: -7)
                        } else if track - x >= 24 {
                            // A buoy within 24 pt of the dock is hidden; the words still say it.
                            LiveGlyphView(.buoy).frame(width: 8, height: 14).offset(x: x - 4, y: -8)
                        }
                    }
                    HStack(spacing: 2) {
                        WhenBoatMark(boat: WB.boat, dash: WB.sea, edge: WB.boatEdge).frame(width: 22, height: 11)
                        LiveGlyphView(.dock, tint: WB.ink2).frame(width: Self.dockWidth - 8, height: 11)
                    }
                    .offset(x: track - 18, y: -6)
                }
                .frame(height: geo.size.height)
            }
            .frame(height: 18)
            if let boarding = face.boarding {
                Text(boarding.text)
                    .font(.helvetica(fixed: 12, .medium))
                    .foregroundStyle(WB.ink2)
                    .accessibilityHidden(true)
            }
        }
        .accessibilityHidden(true)
    }

    @ViewBuilder private var fill: some View {
        let start = state.wall(progress.start), end = state.wall(progress.end)
        if reduceMotion {
            // Static at the last update's fraction.
            ProgressView(value: fraction(face.compact?.timer?.start ?? progress.start))
                .progressViewStyle(.linear).tint(WB.accent)
        } else {
            ProgressView(timerInterval: start...max(start, end), countsDown: false) {
                EmptyView()
            } currentValueLabel: {
                EmptyView()
            }
            .progressViewStyle(.linear)
            .tint(WB.accent)
        }
    }

    private func fraction(_ at: Date) -> CGFloat {
        let total = progress.end.timeIntervalSince(progress.start)
        guard total > 0 else { return 1 }
        return CGFloat(min(1, max(0, at.timeIntervalSince(progress.start) / total)))
    }
}

/// Compact leading: the glyph that says what the number counts to; `DEMO` with demo data.
struct LiveCompactLeading: View {
    let face: LiveFace

    var body: some View {
        HStack(spacing: 4) {
            LiveGlyphView(face.compact?.glyph ?? .mark).frame(width: 24, height: 14)
            if face.tags.contains(where: { $0.text.hasPrefix("Demo") }) {
                Text("DEMO").font(.helvetica(fixed: 9, .bold)).foregroundStyle(WB.ink2)
            }
        }
        .padding(.leading, 2)
        .accessibilityHidden(true)
    }
}

/// Compact trailing: the timer to the compact target, or `Now`. On an
/// island limited in width (iOS 27), the minimal treatment instead.
struct LiveCompactTrailing: View {
    let state: LiveActivityState
    let face: LiveFace

    var body: some View {
        if #available(iOS 27.0, *) {
            LimitedWidthSwitch(state: state, face: face)
        } else {
            LiveCompactTimer(state: state, face: face)
        }
    }
}

@available(iOS 27.0, *)
struct LimitedWidthSwitch: View {
    let state: LiveActivityState
    let face: LiveFace
    @Environment(\.isDynamicIslandLimitedInWidth) private var limited

    var body: some View {
        if limited { LiveMinimal(state: state, face: face) } else { LiveCompactTimer(state: state, face: face) }
    }
}

struct LiveCompactTimer: View {
    let state: LiveActivityState
    let face: LiveFace

    var body: some View {
        Group {
            if let text = face.compact?.text {
                Text(text.text).accessibilityLabel(text.spoken)
            } else if let timer = face.compact?.timer {
                let target = state.wall(timer.target)
                let start = min(state.wall(timer.start), target)
                // A timer in a widget is horizontally flexible: a width for m:ss, mm:ss or h:mm:ss, chosen at each update.
                let seconds = timer.target.timeIntervalSince(timer.start)
                Text(timerInterval: start...target, countsDown: true)
                    .multilineTextAlignment(.trailing)
                    .frame(width: seconds >= 3600 ? 58 : seconds >= 600 ? 44 : 34, alignment: .trailing)
                    .accessibilityLabel(LiveSpoken.timer(face, timer, start: start, target: target))
            }
        }
        .font(.helvetica(fixed: 15, .bold).monospacedDigit())
        .foregroundStyle(WB.ink)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
}

/// Minimal: the glyph inside a ring the OS fills toward the compact target
/// (no words); `Now` as text in `leaveNow`; `DEMO` with demo data.
struct LiveMinimal: View {
    let state: LiveActivityState
    let face: LiveFace

    var body: some View {
        Group {
            if let text = face.compact?.text {
                Text(text.text).font(.helvetica(fixed: 12, .bold)).foregroundStyle(WB.ink).accessibilityLabel(text.spoken)
            } else if let timer = face.compact?.timer {
                let target = state.wall(timer.target)
                let start = min(state.wall(timer.start), target)
                ProgressView(timerInterval: start...target, countsDown: false) {
                    EmptyView()
                } currentValueLabel: {
                    LiveGlyphView(face.compact?.glyph ?? .mark).frame(width: 14, height: 10)
                }
                .progressViewStyle(.circular)
                .tint(WB.accent)
                .accessibilityLabel(LiveSpoken.timer(face, timer, start: start, target: target))
            } else {
                LiveGlyphView(face.compact?.glyph ?? .mark).frame(width: 18, height: 12).accessibilityLabel(face.spoken)
            }
        }
    }
}

/// The watch's Smart Stack (`.small`): the glyph, the big row, then `ferry`
/// joined with `short` (`6:05 ferry · Can't walk to the 5:20`), then the tags.
struct LiveWatch: View {
    let state: LiveActivityState
    let face: LiveFace

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 6) {
                LiveGlyphView(face.compact?.glyph ?? .mark).frame(width: 22, height: 13)
                LiveBigRow(state: state, face: face, size: 22, headlineSize: 18)
            }
            Text(([face.ferry.text] + (face.short.map { [$0.text] } ?? [])).joined(separator: " · "))
                .font(.helvetica(fixed: 13, .medium))
                .foregroundStyle(WB.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .accessibilityLabel(face.spoken)
            if !face.tags.isEmpty { LiveTags(face: face) }
        }
        .padding(8)
    }
}

/// What VoiceOver hears for the compact and minimal timer: the big row's
/// lead (`Leave in`, `You have`) and the timer's own reading when both count
/// to the same instant; the timer alone otherwise (a fallback's compact counts
/// to departure under `You have`, and no surface writes its own lead).
enum LiveSpoken {
    static func timer(_ face: LiveFace, _ timer: LiveTimer, start: Date, target: Date) -> Text {
        let digits = Text(timerInterval: start...target, countsDown: true)
        guard case .lead(let lead, let at) = face.big, at == timer.target else { return digits }
        return Text(verbatim: lead.spoken + " ") + digits
    }
}
#endif
