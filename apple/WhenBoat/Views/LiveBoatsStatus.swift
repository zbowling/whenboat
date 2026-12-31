import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The line under the Live boats title: how old the newest report is and when
/// the next one is asked for, counted every second while live. Its dot and text
/// flash when a newer report lands.
struct LiveBoatsStatus: View {
    let doc: VesselsDoc?
    /// The first poll has finished.
    let loaded: Bool
    /// The rider came back to a report too old to show, and the answer to a newer request hasn't come.
    let late: Bool
    /// When the next poll is due; nil while one is running.
    let next: Date?
    /// The app's clock.
    let now: () -> Date
    let time: (Date) -> String
    /// No flash: Reduce Motion, or Wave motion off.
    let still: Bool
    /// One boat runs the route: the words speak of it alone.
    let one: Bool

    /// Counts the flashes.
    @State private var flashes = 0

    var body: some View {
        Group {
            if late {
                Text("Updating…").foregroundStyle(WB.ink2).accessibilityIdentifier("live-status")
            } else if doc?.isLive == true {
                // Just past each whole second, so an age never repeats or skips.
                TimelineView(.periodic(from: Date(timeIntervalSince1970: 0.05), by: 1)) { _ in
                    let at = now()
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 8) {
                            age(at)
                            Spacer(minLength: 4)
                            upcoming(at)
                        }
                        VStack(alignment: .leading, spacing: 2) {
                            age(at)
                            upcoming(at)
                        }
                    }
                }
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(.updatesFrequently)
                .accessibilityIdentifier("live-status")
            } else {
                down.foregroundStyle(WB.ink2)
            }
        }
        .font(.wbNext.monospacedDigit())
        .onChange(of: doc?.observedAt) { _, report in
            if report != nil, !still { flashes += 1 }
        }
    }

    private func age(_ at: Date) -> some View {
        HStack(spacing: 8) {
            LiveDot(flashes: flashes)
            words(at)
                // Wraps at the largest text sizes.
                .fixedSize(horizontal: false, vertical: true)
                .keyframeAnimator(initialValue: 0.0, trigger: flashes) { text, lit in
                    text.foregroundStyle(WB.ink2.mix(with: WB.accent, by: lit))
                } keyframes: { _ in
                    MoveKeyframe(1)
                    LinearKeyframe(0, duration: 1.8, timingCurve: .easeOut)
                }
        }
        // Turning motion off ends a flash.
        .id(still)
    }

    private func words(_ at: Date) -> Text {
        guard let observed = doc?.newest else { return Text("Live") }
        let ago = LivePoll.age(of: observed, at: at)
        return ago < 60 ? Text("Live · updated \(ago) s ago") : Text("Live · updated \(time(observed))")
    }

    private func upcoming(_ at: Date) -> some View {
        let left = LivePoll.wait(until: next, at: at)
        return (left.map { Text("Next in \($0) s") } ?? Text("Updating…")).foregroundStyle(WB.ink2)
    }

    private var down: Text {
        if doc == nil, !loaded { return Text(verbatim: "") }
        if one { return Text("The boat’s position isn’t available right now.") }
        return doc?.status == "off"
            ? Text("Live boat positions aren’t available for this region.")
            : Text("Live boat positions aren’t available right now.")
    }
}

/// The live dot: two rings spread from it at each flash.
private struct LiveDot: View {
    let flashes: Int

    private struct Ring {
        var scale = 1.0
        var opacity = 0.0
    }

    var body: some View {
        let dot = Circle().fill(WB.accent).frame(width: 8, height: 8)
        dot.background {
            dot.keyframeAnimator(initialValue: Ring(), trigger: flashes) { ring, at in
                ring.scaleEffect(at.scale).opacity(at.opacity)
            } keyframes: { _ in
                KeyframeTrack(\.scale) {
                    MoveKeyframe(1)
                    LinearKeyframe(3, duration: 0.9, timingCurve: .easeOut)
                    MoveKeyframe(1)
                    LinearKeyframe(3, duration: 0.9, timingCurve: .easeOut)
                }
                KeyframeTrack(\.opacity) {
                    MoveKeyframe(0.6)
                    LinearKeyframe(0, duration: 0.9, timingCurve: .easeOut)
                    MoveKeyframe(0.6)
                    LinearKeyframe(0, duration: 0.9, timingCurve: .easeOut)
                }
            }
        }
        .accessibilityHidden(true)
    }
}

extension LiveBoatsView {
    /// The list's width as a sidebar (iPad, Mac).
    static let sidebarWidth: CGFloat = 380
    /// From this width the map keeps enough room beside the list (as on Android and the web).
    nonisolated static let sidebarFrom: CGFloat = 720
    /// Seconds from one answer to the next request.
    static let poll: TimeInterval = 15

    /// The list's shape: a card beside the map, or a sheet rounded at the top.
    static func edge(sidebar: Bool) -> UnevenRoundedRectangle {
        let foot: CGFloat = sidebar ? 16 : 0
        let top: CGFloat = sidebar ? 16 : 20
        return UnevenRoundedRectangle(
            topLeadingRadius: top, bottomLeadingRadius: foot, bottomTrailingRadius: foot, topTrailingRadius: top, style: .continuous)
    }

    /// Whether there is more to browse than the sheet shows. A list always opens it.
    static func overflows(_ g: ScrollGeometry, one: Bool) -> Bool {
        !one || g.contentSize.height + g.contentInsets.top + g.contentInsets.bottom > g.containerSize.height
    }
}

/// The footnote under the boats: what a position is, and that the answer doesn't use it.
struct LiveBoatsNote: View {
    /// One boat runs the route.
    let one: Bool

    var body: some View {
        one
            ? Text("Where the boat last reported. Your answer still comes from the timetable.")
            : Text("Where each boat last reported. Your answer still comes from the timetable.")
    }
}

/// Picks the boat the answer led here (`AppModel.soughtBoat`) in the first
/// live report that lands after the tap. One that isn't there is said to be
/// missing (`MissingBoat`), and never moves the map later. A boat the rider
/// picks themselves ends it.
///
/// Flow: docs/flows/live-boats.md#find-the-boat-from-the-answer
struct FindsSoughtBoat: ViewModifier {
    @Environment(AppModel.self) private var model
    /// The boats of the last report, nil while it isn't live, and when it landed.
    let boats: [Vessel]?
    let landed: Date?
    /// Counts the rider's picks, the boat already picked included.
    let taps: Int
    let find: (Vessel) -> Void

    func body(content: Content) -> some View {
        content
            .onChange(of: landed) { seek() }
            .onChange(of: model.soughtBoat?.since, initial: true) { seek() }
            .onChange(of: taps) { model.soughtBoat = nil }
    }

    private func seek() {
        guard let sought = model.soughtBoat, !sought.missed, let boats, let landed, landed >= sought.since else { return }
        if let i = sought.index(in: boats.map(\.name)) {
            model.soughtBoat = nil
            find(boats[i])
        } else {
            model.soughtBoat?.missed = true
            AccessibilityNotification.Announcement(sought.boat.silent).post()
        }
    }
}

/// `The Argo isn't reporting where it is right now.`: the boat the answer led here isn't in the live report.
struct MissingBoat: View {
    @Environment(AppModel.self) private var model
    /// As `FindsSoughtBoat`.
    let boats: [Vessel]?

    var body: some View {
        if let sought = model.soughtBoat, sought.missed, let boats, sought.index(in: boats.map(\.name)) == nil {
            Text(verbatim: sought.boat.silent)
                .font(.wbNext).foregroundStyle(WB.ink)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("live-missing")
        }
    }
}

extension VesselLine {
    /// The line in the app's language.
    var words: String {
        switch self {
        case .dockedLeaves(let at, let time, let to): String(localized: "At \(at) · leaves \(time) for \(to)")
        case .dockedTo(let at, let to): String(localized: "At \(at) · going to \(to)")
        case .arrived(let at): String(localized: "Arrived at \(at)")
        case .toVia(let to, let next, let time): String(localized: "To \(to) · next \(next), due \(time)")
        case .toDue(let to, let time): String(localized: "To \(to) · due \(time)")
        case .to(let to): String(localized: "To \(to)")
        case .idleAt(let at): String(localized: "Docked at \(at)")
        case .waiting(let at, let time, let to): String(localized: "At \(at) · next sailing from here \(time) to \(to)")
        case .eventAt(let at): String(localized: "At \(at) · special event service")
        case .eventFrom(let dock): String(localized: "From \(dock) · special event service")
        case .idle: String(localized: "Not on a timetable sailing")
        case .atGate(let line, let gate):
            DotSeparatedText.keepingTogether(L10n.afterGate(EngineLanguage.current, line.words, gate))
        }
    }
}
