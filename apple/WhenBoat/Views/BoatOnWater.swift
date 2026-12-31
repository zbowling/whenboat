import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The boat, large, afloat on a still wave that runs edge to edge, over what is known of it.
/// Rules: docs/design/components.md "Boat on the water".
struct BoatOnWater: View {
    let hull: String
    let facts: Labels.BoatFactsLabel

    var body: some View {
        VStack(spacing: 2) {
            ZStack(alignment: .bottom) {
                Image("fleet_\(hull)").resizable().scaledToFit().frame(width: 150, height: 97.5)
                // In front of the hull, so the boat sits in the water.
                Water().fill(WB.sea.opacity(0.16)).frame(height: 20)
            }
            .frame(maxWidth: .infinity).frame(height: 96)
            .clipped()
            .accessibilityHidden(true)
            if !facts.figures.isEmpty {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 16) {
                        ForEach(facts.figures) { f in
                            if f != facts.figures.first {
                                Rectangle().fill(WB.ink2.opacity(0.35)).frame(width: 1)
                            }
                            figure(f).lineLimit(1)
                        }
                    }
                    .fixedSize()
                    // Large text, or a long language: one figure to a line.
                    VStack(spacing: 0) {
                        ForEach(facts.figures) { figure($0) }
                    }
                }
                .padding(.horizontal, 8).padding(.top, 12).padding(.bottom, 4)
            }
            Group {
                if let about = facts.about { Text(verbatim: about).foregroundStyle(WB.ink) }
                if let name = facts.name { Text(verbatim: name).foregroundStyle(WB.ink2) }
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, WB.Metric.narrowGutter)
        }
        .font(.wbNote)
        .multilineTextAlignment(.center)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("live-boat-facts")
    }

    private func figure(_ f: Labels.BoatFigure) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(verbatim: f.value).font(.wbDetail).fontWeight(.bold).foregroundStyle(WB.ink)
            Text(verbatim: f.unit).foregroundStyle(WB.ink2)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Water with a wave along its top, a crest every 36 pt.
private struct Water: Shape {
    func path(in rect: CGRect) -> Path {
        let half: CGFloat = 18
        let rise: CGFloat = 7
        let level = rect.minY + 4
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: level))
        var x = rect.minX
        var up = true
        while x < rect.maxX {
            path.addQuadCurve(
                to: CGPoint(x: x + half, y: level),
                control: CGPoint(x: x + half / 2, y: up ? level - rise : level + rise))
            x += half
            up.toggle()
        }
        path.addLine(to: CGPoint(x: x, y: rect.maxY))
        path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
        path.closeSubpath()
        return path
    }
}
