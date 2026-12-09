import Foundation
import SwiftUI
import WhenBoatKit

// The track's drawing (the stable rail, docs/design/track-continuum.md §4
// and §5): one `TrackFrame` on a `Canvas`. `TrackFoot` gives it a frame for
// every tick of its timeline.

/// One frame of the track, drawn back to front in `TrackScene.drawOrder`: the
/// wave up to the berth, boats past your leave time and the departed one, the
/// lamp buoy in front of them on its halo, later boats, the boat the number
/// is for, the plank pier (over the departed boat), the wave again from the
/// berth on (over the pilings' feet), and the caption's tie.
struct TrackDrawing: View {
    let frame: TrackFrame
    /// Room above the wave box (its top is this far down the canvas).
    let above: CGFloat
    @Environment(\.colorSchemeContrast) private var contrast

    /// The mark's parts in its 40 × 20 box, parsed once.
    static let box = CGRect(x: 0, y: 0, width: 40, height: 20)
    static let hull = MarkShape(part: .boat).path(in: box)
    static let funnel = MarkShape(part: .funnel).path(in: box)
    static let dash = MarkShape(part: .dash).path(in: box)
    static let edge = MarkOutline().path(in: box)
    /// Woodstock's later-sailing mark (spec §2.4, feedback 2026-12-06:
    /// a hull alone read as a half-drawn boat): the whole mark again at 70 %
    /// (28 × 14 pt) about its waterline, an `ink2` outline with no fill, so
    /// it reads as "the next one coming". Its windows are left out: at this
    /// size they would close up under the stroke.
    static let laterScale = TrackScene.laterScale
    /// Its outline: a little lighter than a full-size outline (1.5), so the small shape stays open.
    static let laterStroke = 1.25
    /// The mark's whole silhouette, windows not cut out: the hull's outer
    /// contour (its first subpath; the windows are the ones after it) and the funnel.
    static let silhouette: Path = {
        let contour = MarkPaths.boat.components(separatedBy: " M").first ?? MarkPaths.boat
        return MarkShape.path(of: [contour, MarkPaths.funnel], in: box)
    }()
    static let laterMark: Path = {
        var p = silhouette
        // (20, 19) is the mark's pivot on its waterline: the small mark sits on the same water.
        let t = CGAffineTransform(translationX: 20, y: 19).scaledBy(x: laterScale, y: laterScale).translatedBy(x: -20, y: -19)
        p = p.applying(t)
        return p
    }()

    var body: some View {
        let frame = frame
        let above = above
        // Under Increase Contrast the wave is drawn at 100 % (`sea` is `blue` in WhenBoat).
        let wave = contrast == .increased ? WB.sea : WB.wave
        Canvas { gc, _ in
            gc.translateBy(x: 0, y: above)
            // The wave is drawn in two parts that meet at the bow (on a whole point, so no seam shows).
            let split = frame.pierOpacity > 0.001 ? frame.bow.rounded() : nil
            // The shared draw order (fixtures `motion.drawOrder`): the buoy in front of a boat
            // past your leave time, which keeps its own time place even under it (decision A).
            for layer in TrackScene.drawOrder {
                switch layer {
                case .wave: Self.drawWave(&gc, frame: frame, color: wave, above: above, to: split)
                case .buoy: for b in frame.buoys where b.opacity > 0.001 { Self.drawBuoy(&gc, b) }
                case .pier: Self.drawPier(&gc, frame: frame)
                case .waveOverPilings:
                    if let split { Self.drawWave(&gc, frame: frame, color: wave, above: above, from: split) }
                    if let tie = frame.tie { Self.drawTie(&gc, tie) }
                default:
                    for b in frame.boats where b.layer == layer && b.opacity > 0.001 { Self.drawGlyph(&gc, b) }
                }
            }
        }
        .flipsForRightToLeftLayoutDirection(true)
    }

    static func wavePath(width: Double, phase: Double) -> Path {
        let sx = width / TrackWave.boxWidth
        func pt(_ u: Double, _ y: Double) -> CGPoint { CGPoint(x: (u + phase) * sx, y: y) }
        var p = Path()
        p.move(to: pt(-200, 22))
        var u = -200.0
        while u < 600 {
            p.addCurve(to: pt(u + 100, 14), control1: pt(u + 40, 22), control2: pt(u + 60, 14))
            p.addCurve(to: pt(u + 200, 22), control1: pt(u + 140, 14), control2: pt(u + 160, 22))
            u += 200
        }
        return p
    }

    /// The wave, whole, or only its part before `to` or from `from` on (the
    /// dock sits between the two parts, so the water runs over the pilings).
    static func drawWave(
        _ gc: inout GraphicsContext, frame: TrackFrame, color: Color, above: CGFloat, from: Double? = nil, to: Double? = nil
    ) {
        guard frame.reveal > 0.001 else { return }
        var g = gc
        // The cold launch's draw-on, left to right.
        let shown = frame.reveal < 1 ? frame.width * frame.reveal : frame.width + 4
        let lo = from ?? -4
        let hi = min(to ?? shown, shown)
        guard hi > lo else { return }
        if from != nil || to != nil || frame.reveal < 1 {
            g.clip(to: Path(CGRect(x: lo, y: -above, width: hi - lo, height: above + 40)))
        }
        g.stroke(
            wavePath(width: frame.width, phase: frame.phase), with: .color(color),
            style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
    }

    // MARK: The leave-by buoy (decision 2026-12-06: Buoy 1, "Lamp buoy")

    /// The lamp buoy's three shapes. (0, 0) is the wave line at the buoy's x and
    /// y grows down: 11 wide, 15.8 above the wave, 2.4 below. The band is a
    /// real 1.8 pt gap between the lower and the upper tower.
    static let buoy: Path = {
        var p = Path()
        // The float and the lower tower: M-5.5 -3.6H-3.6L-2.6 -7.4H2.6L3.6 -3.6H5.5V-1.6Q5.5 2.4 1.5 2.4H-1.5Q-5.5 2.4 -5.5 -1.6Z
        p.move(to: CGPoint(x: -5.5, y: -3.6))
        p.addLine(to: CGPoint(x: -3.6, y: -3.6))
        p.addLine(to: CGPoint(x: -2.6, y: -7.4))
        p.addLine(to: CGPoint(x: 2.6, y: -7.4))
        p.addLine(to: CGPoint(x: 3.6, y: -3.6))
        p.addLine(to: CGPoint(x: 5.5, y: -3.6))
        p.addLine(to: CGPoint(x: 5.5, y: -1.6))
        p.addQuadCurve(to: CGPoint(x: 1.5, y: 2.4), control: CGPoint(x: 5.5, y: 2.4))
        p.addLine(to: CGPoint(x: -1.5, y: 2.4))
        p.addQuadCurve(to: CGPoint(x: -5.5, y: -1.6), control: CGPoint(x: -5.5, y: 2.4))
        p.closeSubpath()
        // The upper tower: M-2.13 -9.2L-1.4 -12H1.4L2.13 -9.2Z
        p.move(to: CGPoint(x: -2.13, y: -9.2))
        p.addLine(to: CGPoint(x: -1.4, y: -12))
        p.addLine(to: CGPoint(x: 1.4, y: -12))
        p.addLine(to: CGPoint(x: 2.13, y: -9.2))
        p.closeSubpath()
        // The lamp ball: a circle, center (0, −13.8), radius 2.
        p.addEllipse(in: CGRect(x: -2, y: -15.8, width: 4, height: 4))
        return p
    }()
    /// The buoy leans this many degrees clockwise about its waterline.
    static let buoyTilt = 6.0

    /// Solid `ink` over a 3 pt `panel` halo (fixtures `BUOY_HALO_POINTS`, a
    /// round-joined stroke under the fill): drawn in front of a missed or
    /// departed boat, whose dashed hull shows on both sides of it.
    static func drawBuoy(_ gc: inout GraphicsContext, _ b: TrackFrame.Buoy) {
        var g = gc
        g.opacity = b.opacity
        g.drawLayer { l in
            l.translateBy(x: b.x, y: b.y)
            l.rotate(by: .degrees(buoyTilt + b.rock))
            l.fill(buoy, with: .color(WB.panel))
            l.stroke(buoy, with: .color(WB.panel), style: StrokeStyle(lineWidth: TrackTiming.buoyHalo, lineJoin: .round))
            l.fill(buoy, with: .color(WB.ink))
        }
    }

    /// The caption's tie (spec §5): a 1 pt `ink2` hairline from just under
    /// its glyph down to the caption lane, a 1.5 pt dot at the glyph end.
    static func drawTie(_ gc: inout GraphicsContext, _ tie: TrackFrame.Tie) {
        var g = gc
        g.opacity = tie.opacity
        let bottom = TrackLane.labelTop - 3
        if bottom > tie.y + 1.5 {
            var line = Path()
            line.move(to: CGPoint(x: tie.x, y: tie.y))
            line.addLine(to: CGPoint(x: tie.x, y: bottom))
            g.stroke(line, with: .color(WB.ink2), style: StrokeStyle(lineWidth: 1, lineCap: .round))
        }
        g.fill(Path(ellipseIn: CGRect(x: tie.x - 1.5, y: tie.y - 1.5, width: 3, height: 3)), with: .color(WB.ink2))
    }

    /// A crowded boat: a bead (an `ink2` dot, r 3) for a later one, a dashed
    /// ring for one past your leave time, on the waterline in its own time place.
    static func drawBead(_ gc: inout GraphicsContext, _ b: TrackFrame.Boat) {
        let dot = Path(ellipseIn: CGRect(x: b.beadX - 3, y: b.beadY - 3, width: 6, height: 6))
        if b.weight(.bead) > 0.001 {
            var g = gc
            g.opacity = b.weight(.bead)
            g.fill(dot, with: .color(WB.ink2))
        }
        if b.weight(.ring) > 0.001 {
            var g = gc
            g.opacity = b.weight(.ring)
            g.fill(dot, with: .color(WB.panel))
            g.stroke(dot, with: .color(WB.ink2), style: StrokeStyle(lineWidth: 1.4, dash: [2, 1.4]))
        }
    }

    /// One sailing's glyph at its looks' weights: the hull shapes about its
    /// center, the bead shapes in their own place.
    static func drawGlyph(_ gc: inout GraphicsContext, _ b: TrackFrame.Boat) {
        var g = gc
        g.opacity = b.opacity
        g.drawLayer { l in
            drawBead(&l, b)
            drawBoat(&l, b)
        }
    }

    /// The hull shapes (the glyph's opacity is already applied).
    static func drawBoat(_ gc: inout GraphicsContext, _ b: TrackFrame.Boat) {
        let g = gc
        g.drawLayer { l in
            l.translateBy(x: b.x - 20, y: b.top)
            l.translateBy(x: 20, y: 19)
            l.rotate(by: .degrees(b.tilt))
            l.translateBy(x: -20, y: -19)
            let solid = b.weight(.solid)
            if solid > 0.001 {
                var s = l
                s.opacity = solid
                s.drawLayer { s in
                    s.fill(hull, with: .color(WB.boat), style: FillStyle(eoFill: true))
                    s.fill(funnel, with: .color(WB.boat))
                    if let edge = WB.boatEdge { s.fill(Self.edge, with: .color(edge)) }
                    s.fill(dash, with: .color(WB.sea))
                }
            }
            for (shape, dashed) in [(GlyphShape.outline, false), (.dashed, true)] where b.weight(shape) > 0.001 {
                var o = l
                o.opacity = b.weight(shape)
                o.drawLayer { o in
                    // `panel` fill, a 1.5 pt `ink2` stroke, no speed dash; dashed (2.5 on, 2 off) for
                    // "not for you any more" and a departed boat. The fill is the whole silhouette,
                    // so nothing behind shows through a window.
                    o.fill(silhouette, with: .color(WB.panel))
                    if dashed {
                        // The silhouette alone, as the study draws it: dashed windows would read as noise.
                        o.stroke(silhouette, with: .color(WB.ink2), style: StrokeStyle(lineWidth: 1.5, lineJoin: .round, dash: [2.5, 2]))
                    } else {
                        let stroke = StrokeStyle(lineWidth: 1.5, lineJoin: .round)
                        o.stroke(hull, with: .color(WB.ink2), style: stroke)
                        o.stroke(funnel, with: .color(WB.ink2), style: stroke)
                    }
                }
            }
            if b.weight(.later) > 0.001 {
                var m = l
                m.opacity = b.weight(.later)
                m.stroke(laterMark, with: .color(WB.ink2), style: StrokeStyle(lineWidth: laterStroke, lineJoin: .round))
            }
        }
    }

    // MARK: The dock (decision 2026-12-06: Dock 1, "Plank pier to shore")

    /// The deck's top: y 5 in the wave box. x is from the docked boat's bow.
    static let deckY = 5.0
    static let pilings = [11.0, 26, 41]

    /// A 3.25 pt deck from `bow + 3` running off the trailing edge to land
    /// (to `bow + 62`, clipped by the panel), one low, fat bollard at the
    /// berth end, and three 2.5 pt pilings from the deck down to 1 pt under
    /// the wave at their x. `ink2`, each stroke over a `panel` halo 1.5 pt
    /// wider. A departing boat fades out before it would pass behind.
    static func drawPier(_ gc: inout GraphicsContext, frame: TrackFrame) {
        guard frame.pierOpacity > 0.001 else { return }
        let bow = frame.bow
        var deck = Path()
        deck.move(to: CGPoint(x: bow + 3, y: deckY))
        deck.addLine(to: CGPoint(x: bow + 62, y: deckY))
        var bollard = Path()
        bollard.move(to: CGPoint(x: bow + 8, y: 2.2))
        bollard.addLine(to: CGPoint(x: bow + 8, y: 3))
        var piles = Path()
        for dx in pilings {
            piles.move(to: CGPoint(x: bow + dx, y: deckY))
            piles.addLine(to: CGPoint(x: bow + dx, y: frame.waveY(bow + dx) + 1))
        }
        // (path, width, round caps): the pilings have butt caps.
        let strokes: [(Path, Double, Bool)] = [(deck, 3.25, true), (bollard, 3.5, true), (piles, 2.5, false)]
        var g = gc
        g.opacity = frame.pierOpacity
        g.drawLayer { l in
            for (color, halo) in [(WB.panel, 1.5), (WB.ink2, 0)] {
                for (path, width, round) in strokes {
                    l.stroke(
                        path, with: .color(color),
                        style: StrokeStyle(lineWidth: width + halo, lineCap: round ? .round : .butt, lineJoin: .round))
                }
            }
        }
    }
}
