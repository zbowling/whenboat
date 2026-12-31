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
/// Rules: docs/domain/live-activity.md "What each surface shows".
struct LiveButton: View {
    /// The island draws the ✕ on its own, beside the lines: next to
    /// `On my way` it would take the big row's lead's room.
    enum Part { case all, withoutCross, cross }

    @Environment(\.livePalette) private var palette
    let attributes: CatchActivityAttributes
    let state: LiveActivityState
    let face: LiveFace
    var part = Part.all

    var body: some View {
        if face.phase != .ended {
            let start = state.follow.trip == nil && face.onMyWay ? CatchLiveActivity.remindURL(attributes, face) : nil
            HStack(alignment: .center, spacing: 8) {
                if let start, part != .cross { sheetLink(start) }
                #if !WOODSTOCK
                if part == .all || (part == .cross) == (start != nil) {
                    Button(intent: StopTripIntent(key: attributes.key)) { stop(symbol: start != nil) }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Stop")
                }
                #endif
            }
        }
    }

    /// `On my way`: opens the reminder sheet, where the rider starts the trip.
    private func sheetLink(_ url: URL) -> some View {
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
                .crossTapTarget(alone: part == .cross)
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

    /// The ✕ under `On my way` in the island widens its tap area sideways
    /// only: a taller one would cover part of that button.
    @ViewBuilder fileprivate func crossTapTarget(alone: Bool) -> some View {
        if alone {
            frame(minWidth: 44, alignment: .trailing).contentShape(Rectangle())
        } else {
            tapTarget()
        }
    }
}
#endif
