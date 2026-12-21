import SwiftUI
import WhenBoatKit
import WhenBoatUI
import WidgetKit

// Widget pieces shared by WhenBoat's widgets and complications and
// Woodstock's widgets (docs/design/surfaces.md, docs/design/woodstock.md).

/// The medium and large widgets' left column: a fixed width for the time, so
/// full names fit beside it.
enum WidgetColumns {
    static let leave: CGFloat = 120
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

    /// `destination` replaces the TO terminal's short name (Woodstock's dock label).
    init(_ s: ClockState, destination: String? = nil) {
        title = s.absoluteTitle
        headline = s.answer.text.headline
        let leaving = s.answer.state == .leave || s.answer.state == .leaveNow
        leaveTime = leaving ? s.answer.primary.map { WBTime.clock($0.leaveBy, s.board.timeZone, s.style) } : nil
        ferry = s.ferry
        self.destination = destination ?? s.to.shortName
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
    /// The line under the ferry: `to Alameda Seaplane`, or Woodstock's `Towards Oakland`.
    var caption: String?
    /// Marks the time for the accented rendering mode (Woodstock).
    var accentable = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let time = glance.leaveTime {
                Text("Leave").font(.helvetica(15, .medium, relativeTo: .subheadline)).foregroundStyle(WB.ink2)
                Text(time, innerTracking: -1.8)
                    .font(.helvetica(fixed: 52, .bold).monospacedDigit())
                    .foregroundStyle(WB.number)
                    .widgetAccentable(accentable)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                    .padding(.vertical, -5)
                if let ferry = glance.ferry {
                    Text(ferry).font(.helvetica(15, .medium, relativeTo: .subheadline).monospacedDigit()).foregroundStyle(WB.ink)
                }
            } else {
                Text(glance.title)
                    .font(.helvetica(fixed: 22, .bold))
                    .foregroundStyle(WB.ink)
                    .lineLimit(3)
                    .minimumScaleFactor(0.7)
            }
            Text(caption ?? String(localized: "to \(glance.destination)"))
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
                    Text(r.statusText)
                        .font(.helvetica(fixed: 15, r.selected && r.status == nil ? .medium : .regular).monospacedDigit())
                        .foregroundStyle(r.selected && r.status == nil ? WB.ink : WB.ink2)
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    if r.armed {
                        Image(systemName: "bell.fill").font(.system(size: 12)).foregroundStyle(WB.accent)
                    }
                }
                .frame(height: r.day == nil ? 34 : 40)
                .overlay(alignment: .bottom) { Rectangle().fill(WB.rule).frame(height: 1) }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(r.armed ? String(localized: "\(r.spoken), leave alert set") : r.spoken)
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

    private var third: String? { state.answer.glanceThird }

    var body: some View {
        // Too large for every line: the third goes first, then the ferry. Demo
        // data keeps its marker on every step (it is always visible).
        ViewThatFits(in: .vertical) {
            if glance.synthetic {
                lines(ferry: true, third: Self.demo)
                lines(ferry: false, third: Self.demo)
                boatTitle("\(glance.title) · Demo", minimumScale: 0.6)
            } else {
                lines(ferry: true, third: third)
                lines(ferry: true, third: nil)
                title
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    static var demo: String { String(localized: "Demo timetable") }

    /// The boat, then `Leave 5:00`: the boat says what the time is for.
    private var title: some View {
        boatTitle(glance.title, minimumScale: 0.8).widgetAccentable()
    }

    /// The boat beside `text` when `text` fits there at full size; otherwise
    /// the boat goes and `text` shrinks to `minimumScale`, so a longer
    /// headline or translation never loses words to the boat.
    private func boatTitle(_ text: String, minimumScale: CGFloat) -> some View {
        let line = Text(text).font(.helvetica(17, .bold, relativeTo: .headline).monospacedDigit()).lineLimit(1)
        return ViewThatFits(in: .horizontal) {
            HStack(alignment: .center, spacing: 5) {
                AccessoryBoat(width: 22)
                line
            }
            line.minimumScaleFactor(minimumScale)
        }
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

/// The WhenBoat mark in one color for the Lock Screen and watch-face
/// accessories, so `Leave 5:00` reads as the time to leave for the boat.
/// It takes the system's tint, like the text beside it.
struct AccessoryBoat: View {
    let width: CGFloat

    var body: some View {
        MarkShape().fill(style: FillStyle(eoFill: true))
            .frame(width: width, height: width / 2)
            .accessibilityHidden(true)
    }
}

/// Lock Screen inline: the boat, then `Leave 5:00 · 5:20 ferry`, with
/// `· Demo` for demo data. An inline accessory draws only a symbol and text,
/// so the boat is the `ferry.fill` symbol here.
struct InlineLeave: View {
    let glance: WidgetGlance

    var body: some View {
        // Demo data always carries a visible marker, even here.
        let parts = [glance.title, glance.ferry, glance.synthetic ? String(localized: "Demo") : nil]
        Label {
            Text(parts.compactMap { $0 }.joined(separator: " · "))
        } icon: {
            Image(systemName: "ferry.fill")
        }
    }
}

/// Lock Screen and watch-face circular: the boat over `LEAVE` over `5:00`,
/// `DEMO` under it for demo data. Where all of it doesn't fit, the boat goes
/// first; the time and the Demo marker always stay.
struct CircularLeave: View {
    let glance: WidgetGlance

    var body: some View {
        ViewThatFits(in: .vertical) {
            stack(boat: true)
            stack(boat: false)
        }
        .widgetAccentable()
    }

    private func stack(boat: Bool) -> some View {
        VStack(spacing: 0) {
            if boat { AccessoryBoat(width: 16).padding(.bottom, -1) }
            Text("LEAVE").font(.helvetica(fixed: 9, .bold)).tracking(0.5)
            // Under the boat the time sits higher and narrower, so `12:40`
            // stays inside the circle on a 40 mm face.
            Text(glance.leaveTime ?? "—")
                .font(.helvetica(fixed: 17, .bold).monospacedDigit())
                .minimumScaleFactor(0.6)
                .lineLimit(1)
                .padding(.top, boat ? -3 : 0)
                .padding(.horizontal, boat ? 5 : 0)
            if glance.synthetic { Text("DEMO").font(.helvetica(fixed: 8, .bold)).tracking(0.5) }
        }
    }
}

#if os(iOS)
extension View {
    /// The words under a Live Activity's big row (`LiveBody`): the line that `carries` them is one
    /// element saying the engine's sentence `spoken`; any other is hidden.
    @ViewBuilder
    func liveWords(_ spoken: String, carries: Bool) -> some View {
        if carries {
            self.accessibilityElement(children: .ignore).accessibilityLabel(spoken)
        } else {
            self.accessibilityHidden(true)
        }
    }
}

/// The system timer to an instant on the device clock, in the number's type.
struct LiveTimerText: View {
    @Environment(\.livePalette) private var palette
    let target: Date
    let size: CGFloat

    /// Room for `00:00`, or `0:00:00` with `hours`. A widget's timer is horizontally flexible: without a width it
    /// takes half its row and cuts off the lead beside it.
    static func width(size: CGFloat, hours: Bool) -> CGFloat { size * (hours ? 3.5 : 2.65) }

    var body: some View {
        // The interval starts a day before its end: the timer shows the time
        // left to `target` (an activity lives 8 hours at most) and stops at 0:00.
        // A system timer can't be attributed (`Text(_:innerTracking:)`): its
        // -0.02 em stays within the digit's own side bearing (`Text.leaveTimer`,
        // rendered by `TrackedTextTests`).
        let start = target.addingTimeInterval(-86_400)
        Text.leaveTimer(start...max(start, target), size: size)
            .foregroundStyle(palette.number)
            .multilineTextAlignment(.leading)
            .lineLimit(1)
    }
}

/// `Arrives 5:45` in the expanded island's trailing region.
struct LiveIslandArrival: View {
    let arrival: LiveArrival
    @Environment(\.livePalette) private var palette

    var body: some View {
        Text(arrival.line.text)
            .font(.helvetica(15, .bold, relativeTo: .subheadline).monospacedDigit())
            .foregroundStyle(palette.ink)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            .padding(.trailing, 6)
            .padding(.top, 4)
            .accessibilityLabel(arrival.line.spoken)
    }
}

extension LiveFace {
    /// Demo data: every presentation marks it (the engine's flag; an older build's face by its English tag).
    var isDemo: Bool { demo ?? tags.contains { $0.text.hasPrefix("Demo") } }

    /// Whether the timer to `target` started at an hour or more; true when the compact timer counts to something else.
    func countsHours(to target: Date) -> Bool {
        guard let timer = compact?.timer, timer.target == target else { return true }
        return timer.target.timeIntervalSince(timer.start) >= 3600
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
#endif
