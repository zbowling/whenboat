import SwiftUI
import WhenBoatKit

/// The Live Activity's compact glyph (docs/domain/live-activity.md,
/// `compact.glyph`): it says what the number beside it counts to, so the
/// meaning never changes without a visible sign. `mark` (leave-by) is the
/// WhenBoat mark; `buoy` (be-there-by) is the track's lamp buoy; `dock`
/// (departure) is the track's plank pier. Drawn from the track's own shapes
/// (`TrackDrawing`), never image assets: the `make assets` glyphs the spec
/// names are not made yet. Hidden from assistive tech: the timer's lead says it.
public struct LiveGlyphView: View {
    let glyph: LiveGlyph
    let tint: Color?
    @Environment(\.livePalette) private var palette

    /// Drawn in the presentation's `LivePalette`: `tint` (default `ink`) for the boat, buoy or pier, the
    /// palette's `sea` for the mark's dash.
    public init(_ glyph: LiveGlyph, tint: Color? = nil) {
        self.glyph = glyph
        self.tint = tint
    }

    public var body: some View {
        let tint = tint ?? palette.ink
        Group {
            switch glyph {
            case .mark: WhenBoatMark(boat: tint, dash: palette.sea, edge: palette.boatEdge)
            case .buoy: LiveBuoy(tint: tint)
            case .dock: LiveDock(tint: tint)
            }
        }
        .accessibilityHidden(true)
    }
}

/// The lamp buoy, upright, filling its frame's height.
struct LiveBuoy: View {
    let tint: Color

    var body: some View {
        Canvas { gc, size in
            // The buoy's shapes span y −15.8…2.4 and x −5.5…5.5 around its waterline.
            let scale = size.height / 18.2
            gc.translateBy(x: size.width / 2, y: 15.8 * scale)
            gc.scaleBy(x: scale, y: scale)
            gc.fill(TrackDrawing.buoy, with: .color(tint))
        }
        .aspectRatio(11 / 18.2, contentMode: .fit)
    }
}

/// The plank pier: a deck on three pilings.
struct LiveDock: View {
    let tint: Color

    var body: some View {
        Canvas { gc, size in
            let w = size.width, h = size.height
            let line = max(1.5, h * 0.14)
            var deck = Path()
            deck.move(to: CGPoint(x: line / 2, y: h * 0.38))
            deck.addLine(to: CGPoint(x: w - line / 2, y: h * 0.38))
            var piles = Path()
            for x in [0.16, 0.5, 0.84] {
                piles.move(to: CGPoint(x: w * x, y: h * 0.38))
                piles.addLine(to: CGPoint(x: w * x, y: h))
            }
            var bollard = Path()
            bollard.move(to: CGPoint(x: w * 0.16, y: h * 0.12))
            bollard.addLine(to: CGPoint(x: w * 0.16, y: h * 0.38))
            gc.stroke(deck, with: .color(tint), style: StrokeStyle(lineWidth: line, lineCap: .round))
            gc.stroke(piles, with: .color(tint), style: StrokeStyle(lineWidth: line * 0.8, lineCap: .butt))
            gc.stroke(bollard, with: .color(tint), style: StrokeStyle(lineWidth: line, lineCap: .round))
        }
        .aspectRatio(1.6, contentMode: .fit)
    }
}
