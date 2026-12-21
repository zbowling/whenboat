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
    /// When the next poll is due; nil while one is running.
    let next: Date?
    /// The app's clock.
    let now: () -> Date
    let time: (Date) -> String
    /// No flash: Reduce Motion, or Wave motion off.
    let still: Bool

    /// Counts the flashes.
    @State private var flashes = 0

    var body: some View {
        Group {
            if doc?.isLive == true {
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
        guard let observed = doc?.observedAt.flatMap(WBTime.parse) else { return Text("Live") }
        let ago = LivePoll.age(of: observed, at: at)
        return ago < 60 ? Text("Live · updated \(ago) s ago") : Text("Live · updated \(time(observed))")
    }

    private func upcoming(_ at: Date) -> some View {
        let left = LivePoll.wait(until: next, at: at)
        return (left.map { Text("Next in \($0) s") } ?? Text("Updating…")).foregroundStyle(WB.ink2)
    }

    private var down: Text {
        if doc == nil, !loaded { return Text(verbatim: "") }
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
