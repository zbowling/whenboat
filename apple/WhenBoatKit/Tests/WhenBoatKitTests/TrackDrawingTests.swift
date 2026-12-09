import Foundation
import SwiftUI
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

// The track's drawing (pixels of a rendered frame), renders of the foot at
// the panels no simulator runs, and the checks read from the sources. The
// demo helpers (`TrackDemo`, `apply`, `width`, `t0`, `rest`) are in
// TrackMotionTests.swift; `continuumInput` is in TrackContinuumViewTests.swift.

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
        let piling = CGPoint(x: bow + 11, y: 26 + 10)
        #expect(try Self.alpha(track, at: piling) > 0.5)
        #expect(try Self.alpha(track, at: CGPoint(x: bow + 18.5, y: 26 + 10)) == 0, "open water between two pilings")
        #expect(try Self.alpha(track, at: CGPoint(x: bow + 30, y: 26 + 5)) > 0.5, "the deck")
        #expect(try Self.alpha(track, at: CGPoint(x: bow + 8, y: 26 + 2.2)) > 0.5, "the bollard at the berth end")
        let buoy = try #require(track.buoys.first)
        #expect(try Self.alpha(track, at: CGPoint(x: buoy.x, y: 26 + buoy.y - 1)) > 0.5, "the buoy's float, on the wave")
        let lean = 6 * Double.pi / 180
        #expect(try Self.alpha(track, at: CGPoint(x: buoy.x + 13.8 * sin(lean), y: 26 + buoy.y - 13.8 * cos(lean))) > 0.5, "the lamp")

        var still = TrackScene()
        still.apply(rest, width: width, style: .snap, launch: false, at: t0)
        let resting = still.frame(at: t0, ambient: AmbientWave())
        #expect(try Self.alpha(resting, at: piling) == 0, "no pier in rest")
        #expect(try Self.alpha(resting, at: CGPoint(x: 286, y: 26 + 5)) > 0.5, "the resting boat at the berth")
    }

    /// Whether a point of the view is inside a boat's silhouette.
    static func covered(_ p: CGPoint, by boat: TrackFrame.Boat) -> Bool {
        TrackDrawing.silhouette.contains(CGPoint(x: p.x - (boat.x - 20), y: p.y - 26 - boat.top))
    }

    /// Decision A: a missed boat keeps its own time place, even under the
    /// buoy. Walk at 4:48: the dashed 5:20 sits where the timetable puts it
    /// and the buoy is drawn in front of it, whole, on its halo, with the
    /// dashed hull showing behind it.
    @MainActor
    @Test func theBuoyIsDrawnInFrontOfAMissedBoat() throws {
        var scene = TrackScene()
        scene.apply(try continuumInput("walk-0448"), width: 358, style: .snap, launch: false, at: t0)
        let f = scene.frame(at: t0, ambient: AmbientWave())
        let buoy = try #require(f.buoys.first)
        let missed = try #require(f.boats.first { $0.layer == .pastLeave && $0.weight(.dashed) == 1 })
        #expect(abs(missed.x - buoy.x) < 20, "the hull is under the buoy")
        var alone = f
        alone.boats = []
        for dy in [-1.0, -5.5, -10.5] {
            let p = CGPoint(x: buoy.x - dy * sin(6 * Double.pi / 180), y: 26 + buoy.y + dy * cos(6 * Double.pi / 180))
            #expect(try Self.color(f, at: p) == Self.color(alone, at: p), "the buoy is whole at \(dy)")
        }
        // The dashed hull shows on both sides of the buoy.
        var none = f
        none.boats = []
        none.buoys = []
        func inked(_ x: Double) throws -> Bool {
            try (0..<40).contains { dy in
                let p = CGPoint(x: x, y: 26 + missed.top + Double(dy) / 2)
                return try Self.color(f, at: p) != Self.color(none, at: p) && Self.covered(p, by: missed)
            }
        }
        #expect(try inked(missed.x - 12), "the hull shows beside the buoy, in its own place")
        if let dir = ProcessInfo.processInfo.environment["WB_TRACK_RENDERS"] {
            let r = ImageRenderer(content: TrackDrawing(frame: f, above: 26).frame(width: f.width, height: 74).background(WB.panel))
            r.scale = 3
            if let image = r.cgImage,
                let dest = CGImageDestinationCreateWithURL(
                    URL(fileURLWithPath: dir).appendingPathComponent("track-missed-under-buoy.png") as CFURL, "public.png" as CFString, 1,
                    nil)
            {
                CGImageDestinationAddImage(dest, image, nil)
                CGImageDestinationFinalize(dest)
            }
        }
    }

    /// An outline boat has no speed dash: where the solid boat's dash is, the
    /// outline boat leaves the panel as it is.
    @MainActor
    @Test func anOutlineBoatHasNoSpeedDash() throws {
        var scene = TrackScene()
        scene.apply(try continuumInput("drive-0448"), width: 358, style: .snap, launch: false, at: t0)
        let f = scene.frame(at: t0, ambient: AmbientWave())
        var none = f
        none.boats = []
        let dash = TrackDrawing.dash.boundingRect
        func dashPoint(_ b: TrackFrame.Boat) -> CGPoint { CGPoint(x: b.x - 20 + dash.midX, y: 26 + b.top + dash.midY) }
        let solid = try #require(f.boats.first { $0.weight(.solid) == 1 })
        let later = try #require(f.boats.first { $0.weight(.outline) == 1 })
        #expect(try Self.color(f, at: dashPoint(solid)) != Self.color(none, at: dashPoint(solid)), "the solid boat has its dash")
        #expect(try Self.color(f, at: dashPoint(later)) == Self.color(none, at: dashPoint(later)), "the outline has none")
    }

    /// A crowded boat is a bead in its own time place (the dense route at
    /// 288 pt), and the departed boat glides on under the pier.
    @MainActor
    @Test func beadsAndTheDepartedBoatAreDrawnInTheirPlaces() throws {
        var dense = TrackScene()
        dense.apply(try continuumInput("dense-drive-0448"), width: 288, style: .snap, launch: false, at: t0)
        let d = dense.frame(at: t0, ambient: AmbientWave())
        if let bead = d.boats.first(where: { $0.weight(.bead) == 1 || $0.weight(.ring) == 1 }) {
            var none = d
            none.boats = []
            let p = CGPoint(x: bead.beadX, y: 26 + bead.beadY)
            #expect(try Self.color(d, at: p) != Self.color(none, at: p), "the bead is drawn on the waterline")
        }
        var departed = TrackScene()
        departed.apply(try continuumInput("drive-departed-0436"), width: 358, style: .snap, launch: false, at: t0)
        let f = departed.frame(at: t0, ambient: AmbientWave())
        let gone = try #require(f.boats.first { $0.layer == .departed })
        #expect(gone.x - 20 > f.bow, "its stern is past the berth: it can never sit on the catchable side of a buoy")
        #expect(gone.opacity == 0.55 || gone.opacity == 0.32)
    }

    /// Woodstock's later-sailing mark is a whole small boat: the mark's
    /// silhouette at 70 %, on the same waterline, an outline with nothing filled.
    @MainActor
    @Test func theLaterSailingMarkIsAWholeSmallBoatInOutline() throws {
        let later = TrackDrawing.laterMark.boundingRect
        let full = TrackDrawing.hull.boundingRect.union(TrackDrawing.funnel.boundingRect)
        #expect(abs(later.width - 0.7 * full.width) < 0.01 && abs(later.height - 0.7 * full.height) < 0.01)
        var scene = TrackScene()
        try apply(&scene, "08T17:04:00", at: t0, style: .snap, shuttle: true)
        let f = scene.frame(at: t0, ambient: AmbientWave())
        let mark = try #require(f.boats.first { $0.weight(.later) == 1 })
        let roof = CGPoint(x: mark.x - 20 + later.midX, y: 26 + mark.top + later.minY)
        #expect(try Self.alpha(f, at: roof, scheme: .dark) > 0.3, "the funnel's top edge")
    }

    /// The tie: a hairline from just under the captioned glyph down to the lane, a dot at the glyph end.
    @MainActor
    @Test func theTieHangsFromItsGlyphToTheLane() throws {
        var scene = TrackScene()
        try apply(&scene, "07T16:48:00", at: t0, style: .snap)
        scene.tie(.buoy, at: t0, fade: 0)
        let f = scene.frame(at: t0, ambient: AmbientWave())
        let tie = try #require(f.tie)
        var none = f
        none.tie = nil
        #expect(try Self.color(f, at: CGPoint(x: tie.x, y: 26 + tie.y)) != Self.color(none, at: CGPoint(x: tie.x, y: 26 + tie.y)))
        let low = CGPoint(x: tie.x, y: 26 + TrackLane.labelTop - 4)
        #expect(try Self.color(f, at: low) != Self.color(none, at: low), "down to the lane")
    }

    /// The narrowest panels, which no simulator runs (the smallest is 375
    /// pt): a 320 pt phone's 288 pt panel and the Mac popover's 308 pt, plus
    /// a phone's 358 and an iPad's 448, at the default text size and at AX2,
    /// light and dark, with `Likely boarding` and with a caption: the lane
    /// holds the caption, which stays inside the 16 pt inset and never
    /// truncates. `WB_TRACK_RENDERS=<dir>` writes `track-foot-<width>-<case>.png`.
    @MainActor
    @Test(arguments: [288.0, 308.0, 358.0, 448.0])
    func theFootHoldsItsCaptionAtEveryWidthAndSize(panel: Double) throws {
        var scene = TrackScene()
        let input = try TrackDemo.input("07T17:12:00")
        scene.apply(input, width: panel, style: .snap, launch: false, at: t0)
        let f = scene.frame(at: t0, ambient: AmbientWave())
        let boarding = try #require(input.boarding)
        let primary = try #require(input.rail.marks.first)
        let caption = (mark: primary, x: try #require(scene.place(of: TrackTapTarget(markId: primary.id))))
        scene.tie(TrackTapTarget(markId: primary.id), at: t0, fade: 0)
        let tied = scene.frame(at: t0, ambient: AmbientWave())
        for (size, line, suffix) in [(12.0, 15.0, "default"), (22.0, 27.5, "ax2")] {
            for scheme in [ColorScheme.light, .dark] {
                for shown in [false, true] {
                    var foot = TrackFootStill(frame: shown ? tied : f, boarding: boarding, lane: input.laneCaptions, size: size, line: line)
                    if shown { foot.caption = caption }
                    #expect(
                        abs(foot.height - TrackLane.height(lines: foot.lines, lineHeight: line * 17 / 15)) < 0.001,
                        "\(foot.height) \(foot.lines)")
                    if size == 12, panel >= 358 { #expect(foot.lines == 1, "one line on a phone") }
                    let r = ImageRenderer(content: foot.padding(.top, 26).background(WB.panel).environment(\.colorScheme, scheme))
                    r.scale = 3
                    let image = try #require(r.cgImage)
                    let bitmap = try #require(Self.rgba(image))
                    let panelColor = bitmap[(image.height - 1) * image.width * 4..<(image.height - 1) * image.width * 4 + 4]
                    let lane = Int((26 + 28) * 3)..<image.height
                    // Nothing in the lane left of the caption inset (the label keeps its own 22 pt).
                    for y in lane where y % 3 == 0 {
                        for x in 0..<Int(TrackLane.captionInset * 3) - 3 {
                            let i = (y * image.width + x) * 4
                            #expect(bitmap[i..<i + 4].elementsEqual(panelColor), "ink left of the inset at \(x), \(y)")
                        }
                    }
                    let name = "track-foot-\(Int(panel))-\(suffix)-\(scheme == .dark ? "dark" : "light")-\(shown ? "caption" : "label").png"
                    if let dir = ProcessInfo.processInfo.environment["WB_TRACK_RENDERS"] {
                        let url = URL(fileURLWithPath: dir).appendingPathComponent(name)
                        if let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) {
                            CGImageDestinationAddImage(dest, image, nil)
                            CGImageDestinationFinalize(dest)
                        }
                    }
                }
            }
        }
    }

    /// The label draws the engine's glyph before its words (decision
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
        scene.tie(.buoy, at: t0, fade: 0)
        let f = scene.frame(at: t0 + 100, ambient: AmbientWave())
        func pixels() -> [UInt8]? {
            let r = ImageRenderer(content: TrackDrawing(frame: f, above: 26).frame(width: f.width, height: 74))
            r.scale = 2
            return r.cgImage.flatMap(Self.rgba)
        }
        let a = pixels()
        let b = pixels()
        #expect(a != nil && a == b, "\(zip(a ?? [], b ?? []).filter { $0 != $1 }.count) bytes differ")
    }
}

/// Read from the sources: only the app's answer panel draws the track and
/// speaks `panelSpoken`; every other surface keeps the static foot and
/// `answer.spoken`; the track is a group of the engine's elements and never
/// carries progress semantics; motion never reads the system clock directly.
@Suite("Track: source checks")
struct TrackSourceChecks {
    typealias Src = HereSourceChecks

    @Test func onlyTheAppsAnswerPanelDrawsTheTrack() throws {
        let words = ["TrackFoot", "track(now:", "rail(now:", "panelSpoken", "TrackFootInput", "trackMotion", "trackEcho"]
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
        // The rail is made in the model only (with the mode row's slowest way), and drawn by the panel.
        var rails: [String] = []
        for dir in ["WhenBoat", "Woodstock", "Shared"] {
            for f in Src.swiftFiles(under: dir) where Src.code(try Src.read(f)).contains(".rail(now:") { rails.append(f) }
        }
        #expect(rails == ["WhenBoat/App/AppModel.swift"])
    }

    /// Spec §10.3: the word `live` must never sit under a moving boat. The
    /// apps' realtime footnote still says `live estimates` (latent: the
    /// service publishes no realtime in v1, and renaming it is open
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

    @Test func theTrackIsNeverAProgressBarAndSaysNothingOfTracking() throws {
        let foot =
            Src.code(try Src.read("WhenBoatKit/Sources/WhenBoatUI/TrackFoot.swift"))
            + Src.code(try Src.read("WhenBoatKit/Sources/WhenBoatUI/TrackCaption.swift"))
            + Src.code(try Src.read("WhenBoatKit/Sources/WhenBoatUI/TrackDrawing.swift"))
        // The drawing is hidden; the group and its elements carry the engine's words.
        #expect(foot.contains(".accessibilityHidden(true)") && foot.contains(".accessibilityElement(children: .contain)"))
        for word in ["accessibilityValue", "ProgressView", "accessibilityAdjustableAction", "Date()"] {
            #expect(!foot.contains(word), "\(word)")
        }
        let motion = Src.code(try Src.read("WhenBoatKit/Sources/WhenBoatUI/TrackMotion.swift"))
        #expect(!motion.contains("Date()"), "frame times come from FrameClock")
        // No word of its own: every word the foot shows or speaks is the engine's.
        for word in ["live", "arriving", "approaching", "on its way", "at the dock", "location", "miss it"] {
            #expect(!foot.contains("\"\(word)") && !foot.contains("\(word)\""), "\(word)")
        }
        #expect(!foot.contains("String(localized:"), "no chrome words in the foot")
        // The superseded rail is gone from the views: no piecewise poses, no mirrored linger.
        for old in ["trackLayout", "TrackLinger", "passGap", "leaveGap", "lingerTurn", "rescaled"] {
            #expect(!foot.contains(old), "\(old)")
            #expect(!Src.code(try Src.read("WhenBoatKit/Sources/WhenBoatUI/TrackScene.swift")).contains(old), "\(old)")
        }
    }
}
