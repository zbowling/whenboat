import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

// The track's drawing (pixels of a rendered frame) and the checks read from
// the sources. The demo helpers (`TrackDemo`, `apply`, `width`, `t0`, `rest`)
// are in TrackMotionTests.swift.

@Suite("Track drawing")
struct TrackDrawingTests {
    /// A pixel's alpha in a render of the frame.
    @MainActor
    static func alpha(_ frame: TrackFrame, at p: CGPoint, scheme: ColorScheme = .light) throws -> Double {
        Double(try color(frame, at: p, scheme: scheme)[3]) / 255
    }

    /// Renders one frame at 2× on a clear background and reads a pixel (premultiplied RGBA).
    @MainActor
    static func color(_ frame: TrackFrame, at p: CGPoint, scheme: ColorScheme = .light) throws -> [UInt8] {
        let r = ImageRenderer(
            content: TrackDrawing(frame: frame, above: 26).frame(width: frame.width, height: 26 + 48).environment(\.colorScheme, scheme))
        r.scale = 2
        let image = try #require(r.cgImage)
        if let dir = ProcessInfo.processInfo.environment["WB_TRACK_RENDERS"] {
            let url = URL(fileURLWithPath: dir).appendingPathComponent("track-\(abs(frame.hashValue)).png")
            if let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) {
                CGImageDestinationAddImage(dest, image, nil)
                CGImageDestinationFinalize(dest)
            }
        }
        var pixel = [UInt8](repeating: 0, count: 4)
        let drawn = pixel.withUnsafeMutableBytes { buffer -> Bool in
            guard
                let ctx = CGContext(
                    data: buffer.baseAddress, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            else { return false }
            // Core Graphics' origin is the bottom left; the point is in the view's top-left points.
            let (w, h) = (Double(image.width), Double(image.height))
            ctx.draw(image, in: CGRect(x: -p.x * 2, y: -(h - p.y * 2), width: w, height: h))
            return true
        }
        #expect(drawn)
        return pixel
    }

    /// The pier's piling shows while the track counts down and is gone in
    /// rest; the buoy is drawn where the frame puts it. (`WB_TRACK_RENDERS=<dir>`
    /// writes the renders for a look.)
    @MainActor
    @Test func thePierAndBuoyAreDrawnOnlyOnTheTrack() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:48:00", at: t0)
        let track = scene.frame(at: t0, ambient: AmbientWave())
        let bow = track.bow
        // A piling at bow + 11, 10 pt into the wave box (under the deck, above the water).
        let piling = CGPoint(x: bow + 11, y: 26 + 10)
        #expect(try Self.alpha(track, at: piling) > 0.5)
        #expect(try Self.alpha(track, at: CGPoint(x: bow + 18.5, y: 26 + 10)) == 0, "open water between two pilings")
        #expect(try Self.alpha(track, at: CGPoint(x: bow + 30, y: 26 + 5)) > 0.5, "the deck")
        #expect(try Self.alpha(track, at: CGPoint(x: width - 1, y: 26 + 5)) > 0.5, "which runs off the trailing edge to land")
        #expect(try Self.alpha(track, at: CGPoint(x: bow + 8, y: 26 + 2.2)) > 0.5, "the bollard at the berth end")
        let buoy = try #require(track.buoys.first)
        #expect(try Self.alpha(track, at: CGPoint(x: buoy.x, y: 26 + buoy.y - 1)) > 0.5, "the buoy's float, on the wave")
        // The lamp ball, 13.8 pt up the buoy's 6° lean.
        let lean = 6 * Double.pi / 180
        #expect(try Self.alpha(track, at: CGPoint(x: buoy.x + 13.8 * sin(lean), y: 26 + buoy.y - 13.8 * cos(lean))) > 0.5, "the lamp")

        var still = TrackScene()
        still.apply(rest, width: width, style: .snap, launch: false, at: t0)
        let resting = still.frame(at: t0, ambient: AmbientWave())
        #expect(try Self.alpha(resting, at: piling) == 0, "no pier in rest")
        #expect(try Self.alpha(resting, at: CGPoint(x: 286, y: 26 + 5)) > 0.5, "the resting boat at the berth")
    }

    /// Whether a point of the view is inside a boat's silhouette (`margin` > 0: or within that of its edge).
    static func covered(_ p: CGPoint, by boat: TrackFrame.Boat, margin: Double = 0) -> Bool {
        // The mark's 40 × 20 box, its top-left at (x − 20, top); the tilt (under 2°) is ignored.
        let q = CGPoint(x: p.x - (boat.x - 20), y: p.y - 26 - boat.top)
        let shape = TrackDrawing.silhouette
        if shape.contains(q) { return true }
        return margin > 0 && shape.strokedPath(StrokeStyle(lineWidth: margin * 2)).contains(q)
    }

    /// Boat and buoy sit side by side, never one on the other (the glyph
    /// board's rule; fixtures `layout`, `TRACK_PASS_GAP`, the same on Android):
    /// a boat past your leave time has hopped the buoy, so in every minute
    /// after the leave-by the buoy is whole, lamp and all.
    @MainActor
    @Test func aBoatPastYourLeaveTimeIsNeverOnTheBuoy() throws {
        // 5:00:00.001 (its first step past), 5:04 (where it used to cover the lamp) and 5:09 (its last step in).
        for stamp in ["07T17:00:00.001", "07T17:04:00", "07T17:09:00"] {
            var scene = TrackScene()
            try apply(&scene, stamp, at: t0)
            let f = scene.frame(at: t0 + 5, ambient: AmbientWave())
            let buoy = try #require(f.buoys.first)
            let past = try #require(f.boats.first { $0.outline == 1 })
            #expect(past.x - buoy.x >= TrackConstants.passGap, "the boat is past the buoy at \(stamp)")
            var alone = f
            alone.boats = []
            for dy in [1.5, -1.0, -5.5, -10.5, -13.8] {
                // Points along the buoy's 6° lean: under the float, the float, the lower tower, the upper tower, the lamp.
                let p = CGPoint(x: buoy.x - dy * sin(6 * Double.pi / 180), y: 26 + buoy.y + dy * cos(6 * Double.pi / 180))
                #expect(try Self.color(alone, at: p)[3] > 128, "the buoy is drawn there (\(dy))")
                #expect(!Self.covered(p, by: past, margin: 1), "the boat is clear of the buoy at \(dy), \(stamp)")
                #expect(try Self.color(f, at: p) == Self.color(alone, at: p), "the buoy is whole at \(dy), \(stamp)")
            }
        }
    }

    /// An outline boat has no speed dash (spec §2.4, fixtures
    /// `motion.OUTLINE_SPEED_DASH`, the same on Android): where the solid
    /// boat's dash is, the outline boat leaves the panel as it is.
    @MainActor
    @Test func anOutlineBoatHasNoSpeedDash() throws {
        var scene = TrackScene()
        // 5:01: the outlined 5:20 is 9 steps out, the solid 6:05 far left of it.
        try apply(&scene, "07T17:01:00", at: t0)
        let f = scene.frame(at: t0, ambient: AmbientWave())
        var none = f
        none.boats = []
        let dash = TrackDrawing.dash.boundingRect
        func dashPoint(_ b: TrackFrame.Boat) -> CGPoint { CGPoint(x: b.x - 20 + dash.midX, y: 26 + b.top + dash.midY) }
        let solid = try #require(f.boats.first { $0.outline == 0 })
        let past = try #require(f.boats.first { $0.outline == 1 })
        #expect(!Self.covered(dashPoint(solid), by: solid, margin: 1), "the dash is beside the hull")
        #expect(try Self.color(f, at: dashPoint(solid)) != Self.color(none, at: dashPoint(solid)), "the solid boat has its dash")
        #expect(try Self.color(f, at: dashPoint(past)) == Self.color(none, at: dashPoint(past)), "the outline has none")
    }

    /// Woodstock's later-sailing mark is a whole small boat (owner feedback
    /// 2026-12-06: a hull alone read as half drawn): the mark's silhouette
    /// at 70 %, on the same waterline as the other boats, with its cabin and
    /// funnel, an outline with nothing filled.
    @MainActor
    @Test func theLaterSailingMarkIsAWholeSmallBoatInOutline() throws {
        let later = TrackDrawing.laterMark.boundingRect
        let full = TrackDrawing.hull.boundingRect.union(TrackDrawing.funnel.boundingRect)
        #expect(abs(later.width - 0.7 * full.width) < 0.01 && abs(later.height - 0.7 * full.height) < 0.01)
        #expect(abs(later.midX - 20) < 1.5, "centered where the boat is")
        // The keel is where the full mark's is, scaled about the waterline (y 19): about 1 pt above it.
        #expect(abs((19 - later.maxY) - 0.7 * (19 - full.maxY)) < 0.01)
        #expect(later.minY < 19 - 0.7 * 15, "the cabin and funnel are there: it isn't a hull alone")

        var scene = TrackScene()
        try apply(&scene, "08T17:04:00", at: t0, style: .snap, shuttle: true)
        let f = scene.frame(at: t0, ambient: AmbientWave())
        let mark = try #require(f.boats.first { $0.later == 1 })
        // The mark's box top is `top`; the small mark's deck line and funnel are stroked, its inside is clear.
        let roof = CGPoint(x: mark.x - 20 + later.midX, y: 26 + mark.top + later.minY)
        #expect(try Self.alpha(f, at: roof, scheme: .dark) > 0.3, "the funnel's top edge")
        let keel = CGPoint(x: mark.x - 20 + later.midX + 2, y: 26 + mark.top + later.maxY)
        #expect(try Self.alpha(f, at: keel, scheme: .dark) > 0.3, "the keel")
    }

    /// The narrowest panels, which no simulator runs (the smallest is
    /// 375 pt): a 320 pt phone's 288 pt panel and the Mac popover's 308 pt,
    /// at the default text size and at AX2 (Caption 1 is 22 / 27.5 pt
    /// there, the label's cap). The buoy keeps 34 pt from the docked boat,
    /// the lane holds two lines when the warning glyph and `Likely boarding`
    /// can't fit (they fit on one at both sizes since the label lost its
    /// time), the label ends at the bow and stays inside the text inset.
    /// `WB_TRACK_RENDERS=<dir>` writes `track-foot-<width>[-ax2].png`.
    @MainActor
    @Test(arguments: [288.0, 308.0])
    func theNarrowestPanelsHoldTheTrackAndTheLabelAtAX2(panel: Double) throws {
        var scene = TrackScene()
        let (track, now) = try TrackDemo.track("07T17:12:00")
        let input = TrackFootInput(track: track, now: now, validUntil: nil, routeKey: "demo", variant: .whenboat)
        scene.apply(input, width: panel, style: .snap, launch: false, at: t0)
        let f = scene.frame(at: t0, ambient: AmbientWave())
        let buoy = try #require(f.buoys.first)
        #expect(f.xDock - buoy.x >= 34 - 0.001, "the buoy is clear of the docked boat")
        #expect(f.boats.contains { abs($0.x - f.xDock) < 0.001 && $0.outline == 1 }, "the 5:20 at the berth")
        let boarding = try #require(track.boarding)
        #expect(boarding.label == TrackLane.widestLabel && boarding.glyph == .warning)
        for (size, line, suffix) in [(12.0, 15.0, ""), (22.0, 27.5, "-ax2")] {
            let foot = TrackFootStill(frame: f, boarding: boarding, size: size, line: line)
            let room = panel - TrackConstants.dockInset + 19 - TrackLane.inset
            let fits = (TrackText.width(TrackLane.widestLabel, size: size) + TrackLane.glyphEms * size) * 1.03 <= room
            #expect(foot.lines == (fits ? 1 : 2))
            #expect(abs(foot.height - (28 + Double(foot.lines) * line + 5)) < 0.001)
            if size == 12 { #expect(foot.lines == 1 && foot.height == 48) }
            // On the 320 pt phone at AX2 the glyph and the words still fit on one line.
            if size == 22, panel == 288 { #expect(foot.lines == 1) }
            let r = ImageRenderer(content: foot.padding(.top, 26).background(WB.panel).environment(\.colorScheme, .light))
            r.scale = 3
            let image = try #require(r.cgImage)
            #expect(image.width == Int(panel * 3) && image.height == Int(((26 + foot.height) * 3).rounded()))
            // Left of the text inset the lane is empty panel: the label never crosses it or truncates into it.
            let bitmap = try #require(Self.rgba(image))
            let lane = Int((26 + 28) * 3)..<image.height
            let panelColor = bitmap[(image.height - 1) * image.width * 4..<(image.height - 1) * image.width * 4 + 4]
            for y in lane where y % 3 == 0 {
                for x in 0..<Int(TrackLane.inset * 3) - 3 {
                    let i = (y * image.width + x) * 4
                    #expect(bitmap[i..<i + 4].elementsEqual(panelColor), "ink left of the inset at \(x), \(y)")
                }
            }
            // And the label is there: some `ink2` in the lane, right of the inset and left of the bow.
            let inked = lane.contains { y in
                (Int(TrackLane.inset * 3)..<Int((f.bow + 1) * 3)).contains { x in
                    !bitmap[(y * image.width + x) * 4..<(y * image.width + x) * 4 + 4].elementsEqual(panelColor)
                }
            }
            #expect(inked)
            if let dir = ProcessInfo.processInfo.environment["WB_TRACK_RENDERS"] {
                let url = URL(fileURLWithPath: dir).appendingPathComponent("track-foot-\(Int(panel))\(suffix).png")
                if let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) {
                    CGImageDestinationAddImage(dest, image, nil)
                    CGImageDestinationFinalize(dest)
                }
            }
        }
    }

    /// The label draws the engine's glyph before its words (owner,
    /// 2026-12-07): the warning triangle, as wide as about one em, and the
    /// lane's `glyphEms` allowance covers it and the space after it at the
    /// default size and at the AX2 cap, so the reserved lane is never short.
    @MainActor
    @Test func theLabelDrawsTheWarningGlyphInsideTheLaneAllowance() throws {
        #expect(TrackBoardingGlyph.warning.symbolName == "exclamationmark.triangle")
        for size in [12.0, 22.0] {
            func width(_ text: Text) throws -> Double {
                let r = ImageRenderer(content: text.font(.helvetica(fixed: size, .medium)).fixedSize())
                r.scale = 1
                return Double(try #require(r.cgImage).width)
            }
            let words = try width(Text(TrackLane.widestLabel))
            let label = try width(Text("\(Image(systemName: TrackBoardingGlyph.warning.symbolName)) \(TrackLane.widestLabel)"))
            #expect(label - words > 0.8 * size, "the glyph is drawn at \(size) pt")
            #expect(label <= TrackText.width(TrackLane.widestLabel, size: size) + TrackLane.glyphEms * size + 1, "at \(size) pt")
        }
    }

    /// An image's pixels, RGBA, top row first.
    static func rgba(_ image: CGImage) -> [UInt8]? {
        var data = [UInt8](repeating: 0, count: image.width * image.height * 4)
        let ok = data.withUnsafeMutableBytes { buffer -> Bool in
            guard
                let ctx = CGContext(
                    data: buffer.baseAddress, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: image.width * 4,
                    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            else { return false }
            ctx.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
            return true
        }
        return ok ? data : nil
    }

    /// Frozen at phase 0 (screenshot tests, Reduce Motion), two renders of
    /// the same frame are the same pixels.
    @MainActor
    @Test func aStillFrameRendersTheSameEveryTime() throws {
        var scene = TrackScene()
        try apply(&scene, "07T17:12:00", at: t0, style: .snap)
        let f = scene.frame(at: t0 + 100, ambient: AmbientWave())
        func png() -> Data? {
            let r = ImageRenderer(content: TrackDrawing(frame: f, above: 26).frame(width: f.width, height: 74))
            r.scale = 2
            return r.nsImage?.tiffRepresentation
        }
        #expect(png() != nil && png() == png())
    }
}

/// Spec §4.6, §8 and §12, read from the sources: only the app's answer panel
/// draws the track and speaks `panelSpoken`; every other surface keeps the
/// static foot and `answer.spoken`; the foot is hidden from assistive tech and
/// never carries progress semantics; motion never reads the system clock directly.
@Suite("Track: source checks")
struct TrackSourceChecks {
    typealias Src = HereSourceChecks

    @Test func onlyTheAppsAnswerPanelDrawsTheTrack() throws {
        let words = ["TrackFoot", "track(now:", "panelSpoken", "TrackFootInput", "trackMotion"]
        var checked = 0
        for dir in [
            "Shared", "WhenBoatWidgets", "WhenBoatWatch", "WhenBoatWatchWidgets", "WoodstockWidgets", "WhenBoat/Intents",
            "Woodstock/Intents", "WhenBoat/Mac",
        ] {
            for f in Src.swiftFiles(under: dir) {
                let text = Src.code(try Src.read(f))
                for w in words { #expect(!text.contains(w), "\(f): \(w)") }
                checked += 1
            }
        }
        #expect(checked >= 15)
        // The menu-bar label and Siri keep the answer's own spoken words.
        #expect(Src.code(try Src.read("WhenBoat/Mac/MenuBar.swift")).contains(".accessibilityLabel(model.state.map(\\.answer.spoken)"))
        // The main screen's model wakes at the track's next change, and its answer panel draws it.
        var makers: [String] = []
        for dir in ["WhenBoat", "Woodstock", "Shared"] {
            for f in Src.swiftFiles(under: dir) where Src.code(try Src.read(f)).contains("track(now:") { makers.append(f) }
        }
        #expect(makers == ["WhenBoat/App/AppModel.swift", "WhenBoat/Views/ClockScreen.swift"])
    }

    /// Spec §10.3: the word `live` must never sit under a moving boat. The
    /// apps' realtime footnote still says `live estimates` (latent: the
    /// service publishes no realtime in v1, and renaming it is owner
    /// question 9). While that word is in the sources of a screen that draws
    /// the track, the release checklist's realtime item must say to rename
    /// it before realtime is switched on.
    @Test func theLiveFootnoteIsRenamedBeforeRealtimeShipsBesideTheTrack() throws {
        let screen = try Src.read("WhenBoat/Views/ClockScreen.swift")
        let drawsTrack = Src.code(screen).contains("TrackFootInput(")
        let saysLive = screen.contains("\"live estimates\"")
        #expect(drawsTrack)
        guard saysLive else { return }
        let checklist = try String(contentsOf: Src.apple.appendingPathComponent("../docs/release/checklist.md"), encoding: .utf8)
        let item = try #require(checklist.range(of: "**511.org realtime.**"))
        let rest = checklist[item.upperBound...]
        let end = rest.range(of: "\n- [")?.lowerBound ?? rest.endIndex
        let text = rest[..<end].replacingOccurrences(of: "\n ", with: "")
        #expect(text.contains("**Before enabling it**, rename the apps' `live estimates` footnote"))
        #expect(text.contains("the word `live` must never sit under a moving boat"))
    }

    @Test func theFootIsDecorativeAndNeverAProgressBar() throws {
        // The foot and its drawing (TrackDrawing.swift was part of TrackFoot.swift until 2026-12-06).
        let foot =
            Src.code(try Src.read("WhenBoatKit/Sources/WhenBoatUI/TrackFoot.swift"))
            + Src.code(try Src.read("WhenBoatKit/Sources/WhenBoatUI/TrackDrawing.swift"))
        #expect(foot.contains(".accessibilityHidden(true)"))
        for word in ["accessibilityValue", "ProgressView", "accessibilityAdjustableAction", "accessibilityElement", "Date()"] {
            #expect(!foot.contains(word), "\(word)")
        }
        let motion = Src.code(try Src.read("WhenBoatKit/Sources/WhenBoatUI/TrackMotion.swift"))
        #expect(!motion.contains("Date()"), "frame times come from FrameClock")
        // No word that suggests tracking, in anything the foot could show.
        for word in ["live", "arriving", "approaching", "on its way", "at the dock", "location"] {
            #expect(!foot.contains("\"\(word)") && !foot.contains("\(word)\""), "\(word)")
        }
    }
}
