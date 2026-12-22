#if os(iOS)
import AppIntents
import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The Live Activity's buttons (UI labels, not engine strings). Before a
/// trip: `On my way` while the engine offers it (filled in `leaveNow` and
/// after the next-boat switch), then `Stop`, a ✕ beside it and the word when
/// it is alone. On a trip: `Stop`. `On my way` only opens the reminder sheet;
/// `Stop` ends the activity (`StopTripIntent`), and location with it.
struct LiveButton: View {
    @Environment(\.livePalette) private var palette
    let attributes: CatchActivityAttributes
    let state: LiveActivityState
    let face: LiveFace

    var body: some View {
        if face.phase != .ended {
            let start = state.follow.trip == nil && face.onMyWay ? CatchLiveActivity.remindURL(attributes, face) : nil
            HStack(alignment: .center, spacing: 8) {
                if let start { onMyWay(start) }
                #if !WOODSTOCK
                Button(intent: StopTripIntent(key: attributes.key)) { stop(symbol: start != nil) }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Stop")
                #endif
            }
        }
    }

    private func onMyWay(_ url: URL) -> some View {
        let prominent = face.phase == .leaveNow || state.follow.rolls.contains { $0.reason == .lastCall }
        return Link(destination: url) {
            Text("On my way")
                .font(.helvetica(14, .bold, relativeTo: .footnote))
                .lineLimit(1)
                .fixedSize()
                .foregroundStyle(prominent ? palette.onAccent : palette.accent)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(Capsule().fill(prominent ? palette.accent : Color.clear))
                .overlay(Capsule().stroke(palette.accent, lineWidth: prominent ? 0 : 1.2))
                .tapTarget()
        }
    }

    /// An outlined capsule, or a circle for the ✕: it sits on the palette's
    /// ground, never on a system-tinted fill whose contrast nobody measured.
    @ViewBuilder private func stop(symbol: Bool) -> some View {
        if symbol {
            Image(systemName: "xmark")
                .font(.footnote.weight(.bold))
                .foregroundStyle(palette.accent)
                .padding(7)
                .overlay(Circle().stroke(palette.accent, lineWidth: 1.2))
                .tapTarget()
        } else {
            Text("Stop")
                .font(.helvetica(14, .medium, relativeTo: .footnote))
                .lineLimit(1)
                .fixedSize()
                .foregroundStyle(palette.accent)
                .padding(.horizontal, 14)
                .padding(.vertical, 6)
                .overlay(Capsule().stroke(palette.accent, lineWidth: 1.2))
                .tapTarget()
        }
    }
}

extension View {
    /// A 44 pt tall tap area around a smaller capsule, without taking more of
    /// the 160 pt layout (the frame's extra height is padded back out).
    /// Whether a device's Lock Screen honors the larger area is probe P17.
    fileprivate func tapTarget() -> some View {
        frame(minHeight: 44).contentShape(Rectangle()).padding(.vertical, -8)
    }
}
#endif
