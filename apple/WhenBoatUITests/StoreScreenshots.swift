import CoreLocation
import UIKit
import XCTest

/// The App Store screenshots (docs/release/ship-a-build.md section 7), on the
/// real bundled timetable at a pinned instant, in one language per run. Only
/// `.agents/skills/whenboat-release/scripts/store-screenshots-apple.sh` runs
/// it: it makes a fresh simulator per language (device language set, status
/// bar overridden, location allowed) and passes
///
/// - `WB_STORE=1`, `WB_STORE_APP` (`whenboat` or `woodstock`),
/// - `WB_STORE_LANGUAGE` (`es`), `WB_STORE_LOCALE` (`es_US`), `WB_STORE_CLOCK`
///   (`h12` or `h24`: the language's own clock, from `store-expect.py`),
/// - `WB_STORE_NOW` (the instant every shot shows, an ISO instant),
/// - `WB_STORE_SCENES` (comma-separated scene names, in story order),
/// - `WB_STORE_EXPECT` (JSON from `store-expect.py`: per scene, its `place`
///   checks and its `shot` checks, each a list of alternatives, in the run's
///   language, from the engine catalog),
/// - `WB_STORE_LEAD` (seconds the app's clock runs before it stops at
///   `WB_STORE_NOW`, default 60), `WB_STORE_SLOW` (multiplies the settle
///   waits), `WB_STORE_LOCK_NOW` (`live`: the lock-screen scene on the real
///   clock, waiting up to `WB_STORE_LOCK_WAIT` seconds, default 900, for the
///   Lock Screen to read the store minute; anything else rejects it: the Lock
///   Screen's clock can't be pinned, see `lockScreen`).
///
/// Each scene relaunches the app with `-AppleLanguages (xx)` and the
/// simulated location (`XCUIDevice.location`: CoreLocation, so no `Demo
/// location` marker). The app's clock starts `WB_STORE_LEAD` seconds before
/// `WB_STORE_NOW` and stops there (`-WBStartNow <start> -WBStopAt <now>`,
/// Debug builds): time passes while the app settles on the place (a first
/// fix and a confirming one about 20 s later), then every language shows the
/// same minute. The lock-screen scene alone runs on the real clock.
///
/// Every scene is checked twice: its `place` words on the main screen before
/// it acts (`NEAR YOU`, the journey line, the answer, the footnote; a launch
/// that settled elsewhere goes again, up to twice), and its `shot` words on
/// the surface just before the shot (the sheet's ferry and alert time, the
/// Live Activity's ferry and leave-by, a timetable row). Before the shot the
/// scene's surface is scrolled until nothing is cut at either edge
/// (`settleEdges`: every text and button wholly inside the visible area or
/// wholly outside it, nothing under a sheet's bar, and a list's pinned header,
/// the timetable's `TODAY · TUE DEC 8`, counted as the top edge, so no row
/// sits half under it). A scene that fails a
/// check, can't settle its edges, or has any failed step (a missing button, a
/// tap that didn't land: any XCTest failure while it runs) is attached as
/// `rejected-<scene> <reason>`, and the script puts it in `rejected/`, never
/// in the set. Elements are found by accessibility
/// identifier, never by label, so every language runs the same steps. Dark
/// mode comes from the script (`simctl ui appearance dark`:
/// `XCUIDevice.appearance` doesn't reach the app on iOS 27.2), so `dark` and
/// the Lock Screen run on their own. WoodstockUITests compiles this file too.
///
/// To add a scene: add a case to `Scene`, give it a place and launch
/// arguments in `setup`, drive it in `run`, its words in `store-expect.py`,
/// and add its name to the script's scene list where it belongs in the story.
@MainActor
final class StoreScreenshots: XCTestCase {
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private let env = ProcessInfo.processInfo.environment

    override func setUp() async throws {
        continueAfterFailure = true
        guard env["WB_STORE"] == "1" else { throw XCTSkip("Store screenshot run: store-screenshots-apple.sh sets TEST_RUNNER_WB_STORE=1") }
    }

    /// Places on the real map. A shot never shows coordinates, only the
    /// engine's distance and time to the terminal.
    enum Spot {
        /// Alameda Point, east of Seaplane Lagoon on the Cross-Alameda Trail:
        /// `0.7 mi away · 30 min walk`, 14 by bike, the same for any fix within
        /// 15 m at 3 to 16 m accuracy (store-expect.py). Chosen so the distance
        /// and the walk read together; the old spot, 0.3 mi off, read `20 min
        /// walk` for a 0.4 mi routed path (the band's upper bound, by design).
        /// Android's script uses the same place.
        static let alamedaPoint = CLLocation(latitude: 37.7788, longitude: -122.2863)
        /// A mile north of the Larkspur terminal: a ride to it. Another terminal than
        /// `answer`'s, so the bike leg is that terminal's first look and the journey
        /// line names the ride (`… min bike ride`), not a remembered time.
        static let larkspurRide = CLLocation(latitude: 37.9594, longitude: -122.5101)
        /// Larkspur, west of the Golden Gate Ferry terminal: `0.7 mi away · 30 min walk`.
        static let larkspur = CLLocation(latitude: 37.9443, longitude: -122.5209)
        /// Alameda Landing, near the water shuttle's Alameda dock.
        static let alamedaLanding = CLLocation(latitude: 37.7880, longitude: -122.2885)
        /// Jack London Square, near the shuttle's Oakland dock.
        static let jackLondon = CLLocation(latitude: 37.7950, longitude: -122.2775)
    }

    enum Scene: String {
        /// WhenBoat: the answer from where you are, on foot (`Leave here in 5 min`, the journey line, Walk in the mode row).
        case answer
        /// The journey line by bike, a mile north of Larkspur (`You · 1 mi away · … min bike ride`; out of the
        /// default story, so `store-expect.py` checks only `NEAR YOU`).
        case bike
        /// The mode row on the main screen: the answer's place, Bike tapped in the
        /// row, and the answer, journey line and footnote by bike.
        case modePicker = "mode-picker"
        /// The reminder sheet: boat horn, the alert time, On my way.
        case reminder
        /// The Live Activity on the Lock Screen (`Show on Lock Screen`; iPhone, WhenBoat only).
        case lockScreen = "lock-screen"
        /// The full timetable, on Golden Gate Ferry's Larkspur trip (WhenBoat) or the shuttle (Woodstock).
        case timetable
        /// The main screen again, for the script's dark run (the simulator in dark appearance).
        case dark
        /// Woodstock: Towards Oakland, from Alameda Landing.
        case towardsOakland = "towards-oakland"
        /// Woodstock: Towards Alameda, from Jack London Square.
        case towardsAlameda = "towards-alameda"
    }

    private var woodstock: Bool { env["WB_STORE_APP"] == "woodstock" }

    func testStoreScenes() throws {
        // The edge rules first: a run whose check would pass a row cut under a pinned header shoots nothing.
        XCTAssertNil(StoreEdgeChecks.failure(), StoreEdgeChecks.failure() ?? "")
        let names = (env["WB_STORE_SCENES"] ?? "").split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
        XCTAssertFalse(names.isEmpty, "WB_STORE_SCENES")
        for name in names {
            guard let scene = Scene(rawValue: name) else {
                XCTFail("unknown scene \(name)")
                continue
            }
            XCTContext.runActivity(named: name) { _ in run(scene) }
        }
    }

    // MARK: Scenes

    private struct Setup {
        var location: CLLocation
        var arguments: [String] = []
        /// Runs on the real clock (the Lock Screen, `WB_STORE_LOCK_NOW=live`).
        var liveClock = false
        /// The terminal the answer must leave from before the shot (timetable
        /// data, the same in every language); nil for Woodstock's fixed pair.
        var from: String?
    }

    enum Terminal {
        static let seaplane = "Alameda Seaplane Lagoon Ferry Terminal"
        static let larkspur = "Larkspur Ferry Terminal"
    }

    private func setup(_ scene: Scene) -> Setup {
        let walk = ["-WBGettingThere", "walk"]
        // Woodstock's scenes keep to Towards Oakland, from Alameda Landing.
        let oakland = walk + ["-WBWay", "outbound"]
        switch scene {
        case .answer: return Setup(location: Spot.alamedaPoint, arguments: walk, from: Terminal.seaplane)
        case .bike: return Setup(location: Spot.larkspurRide, arguments: ["-WBGettingThere", "bike"], from: Terminal.larkspur)
        case .modePicker:
            return Setup(location: Spot.alamedaPoint, arguments: walk, from: Terminal.seaplane)
        case .reminder:
            return woodstock
                ? Setup(location: Spot.alamedaLanding, arguments: oakland)
                : Setup(location: Spot.alamedaPoint, arguments: walk, from: Terminal.seaplane)
        case .lockScreen:
            return Setup(
                location: Spot.alamedaPoint, arguments: walk, liveClock: env["WB_STORE_LOCK_NOW"] == "live", from: Terminal.seaplane)
        case .timetable, .dark:
            // The iPad's dark scene stays at Seaplane Lagoon: Larkspur's timetable has no
            // instant that ends between two rows there (ship-a-build.md section 7).
            if !woodstock, scene == .dark, UIDevice.current.userInterfaceIdiom == .pad {
                return Setup(location: Spot.alamedaPoint, arguments: walk, from: Terminal.seaplane)
            }
            return woodstock
                ? Setup(location: Spot.alamedaLanding, arguments: oakland)
                : Setup(location: Spot.larkspur, arguments: walk, from: Terminal.larkspur)
        case .towardsOakland: return Setup(location: Spot.alamedaLanding, arguments: oakland)
        case .towardsAlameda: return Setup(location: Spot.jackLondon, arguments: walk + ["-WBWay", "inbound"])
        }
    }

    private func run(_ scene: Scene) {
        let s = setup(scene)
        if woodstock, woodstockSkips.contains(scene) {
            XCTFail("\(scene.rawValue) isn't a Woodstock scene")
            return
        }
        rejection = nil
        failuresAtStart = testRun?.totalFailureCount ?? 0
        var app = launch(s)
        if scene == .modePicker { tapBike(app) }
        // The place's words before the scene acts (the mode row's after Bike); a
        // launch that settled elsewhere goes again, twice at most.
        let phase = scene == .modePicker ? "shot" : "place"
        var tries = 0
        while let missing = missingWords(app, scene, phase), tries < 2 {
            tries += 1
            dump(app, "\(scene.rawValue)-words-\(tries)", fail: false)
            print("store: \(scene.rawValue) try \(tries): missing \(missing)")
            app = launch(s)
            if scene == .modePicker { tapBike(app) }
        }
        if let missing = missingWords(app, scene, phase) {
            dump(app, "\(scene.rawValue)-missing \(missing)")
            reject("\(phase)-missing-\(missing)")
        }
        switch scene {
        case .reminder:
            waitFor(app, "remind-me", 20).tap()
            waitFor(app, "reminder-set-alert", 20)
            sleep(2)
            settleSheet(app)
            check(app, scene)
            finish(scene)
        case .modePicker:
            settleMain(app)
            check(app, scene)
            finish(scene)
            // The way is remembered per departure terminal: Walk again, so the
            // scenes after this one leave Seaplane Lagoon on foot, as a rider
            // who tried Bike and went back would.
            tapSegment(app, 0)
            sleep(2)
        case .lockScreen:
            waitFor(app, "remind-me", 20).tap()
            lockScreen(app)
        case .timetable:
            // The iPad's timetable is beside the answer: no link, the main screen is the shot.
            let link = app.buttons["full-timetable"]
            if link.waitForExistence(timeout: 3) {
                link.tap()
                waitFor(app, "timetable-list", 20)
                sleep(2)
                // The list's own 28 pt fade at its bottom (`BottomFade`, there's more below).
                // And no row's text within 12 pt of the screen's bottom (9 pt of ink with a line's
                // leading): whole but 4 pt from it, Woodstock's last row read as running off the
                // screen. More can't be had: under the fade's sharp bottom (34 pt above
                // the screen's) a 20 pt line fits only in a 22 pt strip with 12, and none with 20.
                settleEdges(
                    app, root: app.descendants(matching: .any)["timetable-list"], top: navigationBarBottom(app), mayHideUnderTop: true,
                    fade: 28, bottomMargin: Self.bottomMargin)
            } else {
                settleMain(app)
            }
            check(app, scene)
            finish(scene)
        default:
            settleMain(app)
            check(app, scene)
            finish(scene)
        }
    }

    /// Bike, the mode row's second segment (the engine's order in every language).
    private func tapBike(_ app: XCUIApplication) { tapSegment(app, 1) }

    /// The mode row's segment `index` (0 Walk, 1 Bike, 2 Drive, 3 Custom time).
    private func tapSegment(_ app: XCUIApplication, _ index: Int) {
        let segment = app.segmentedControls["getting-there"].buttons.element(boundBy: index)
        if segment.waitForExistence(timeout: 10) { segment.tap() } else { dump(app, "missing-getting-there") }
    }

    /// The scene's `shot` words on `root` (mode-picker checked them as its place).
    private func check(_ root: XCUIElement, _ scene: Scene) {
        guard scene != .modePicker, let missing = missingWords(root, scene, "shot") else { return }
        dump(root, "\(scene.rawValue)-shot-missing \(missing)")
        reject("shot-missing-\(missing)")
    }

    /// The shot, named for the set, or `rejected-<scene> <reason>` when a check
    /// failed: the script keeps those out of the set (`rejected/`, with the reason).
    private func finish(_ scene: Scene) {
        // Any failure while the scene ran (a missing element, a tap that
        // couldn't land) rejects it, named for the first one `dump` recorded.
        if (testRun?.totalFailureCount ?? 0) > failuresAtStart { reject("step-failed") }
        if let rejection {
            attach("rejected-\(scene.rawValue) \(Self.fileSafe(rejection))")
        } else {
            attachWithoutLocationArrow(scene.rawValue)
        }
    }

    /// iOS draws a location arrow beside the status bar's clock while a
    /// `requestLocation()` is open and fades it out after, and keeps the
    /// clock moved left for it a while longer, so some shots of a set had the
    /// arrow, a ghost of it, or the clock off its place, and some didn't.
    /// A request stays open while the simulator's location
    /// stands still (Core Location answers from its cache, older than the
    /// ask, and the app asks again each second until its timeout). So the
    /// shot is the first screenshot with no arrow (`locationArrowShows`, read
    /// from its pixels: the status bar's override can't hide it); until then
    /// the place is nudged by a metre, as `hold` does, for a fresh reading
    /// that closes the request; up to 40 s, and then the last screenshot with a
    /// note in the log. On iPhone only (the iPad's date sits beside its clock).
    private func attachWithoutLocationArrow(_ name: String) {
        guard UIDevice.current.userInterfaceIdiom == .phone else { return attach(name) }
        var shot = XCUIScreen.main.screenshot()
        for i in 0..<20 {
            if !Self.locationArrowShows(shot.image) { break }
            if i == 19 { print("store: the location arrow stayed in the status bar"); break }
            if let place = lastLocation {
                let nudge = i % 2 == 0 ? 0.00001 : -0.00001
                XCUIDevice.shared.location = XCUILocation(
                    location: CLLocation(latitude: place.coordinate.latitude + nudge, longitude: place.coordinate.longitude))
            }
            sleep(2)
            shot = XCUIScreen.main.screenshot()
        }
        let attachment = XCTAttachment(screenshot: shot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// Whether the status bar shows the location arrow, or its fading ghost,
    /// or keeps its place: read in the left ear's pixels (3x, rows 50–125)
    /// against the status bar's own background between the clock and the
    /// Dynamic Island. The clock is the first run of solid ink from the left
    /// (its glyphs' gaps are under 12 px; `4:20` or `16:20`); the arrow is
    /// any ink, however faint, in the 72 px after it, and while iOS keeps the
    /// arrow's place the clock stands left of its own (its middle left of 17.8%
    /// of the width; 239 to 242 px without, 209 to 219 with, on 1290 px).
    static func locationArrowShows(_ image: UIImage) -> Bool {
        guard let cg = image.cgImage, cg.width >= 1000, cg.height >= 200 else { return false }
        let width = cg.width, height = 200
        var px = [UInt8](repeating: 0, count: width * height * 4)
        let drawn: Bool = px.withUnsafeMutableBytes { buf in
            guard
                let ctx = CGContext(
                    data: buf.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            else { return false }
            // The top 200 rows of the screen (CoreGraphics counts up from the bottom).
            ctx.draw(cg, in: CGRect(x: 0, y: height - cg.height, width: cg.width, height: cg.height))
            return true
        }
        guard drawn else { return false }
        let bgAt = (85 * width + width * 420 / 1290) * 4
        let bg = (Int(px[bgAt]), Int(px[bgAt + 1]), Int(px[bgAt + 2]))
        func ink(_ x: Int, _ y: Int) -> Int {
            let i = (y * width + x) * 4
            return abs(Int(px[i]) - bg.0) + abs(Int(px[i + 1]) - bg.1) + abs(Int(px[i + 2]) - bg.2)
        }
        let earEnd = width * 500 / 1290
        // Behind a sheet the bar lies on the dimmed, blurred screen (a grey, neither the light
        // look's white nor the dark one's navy), whose controls read as a faint arrow: there
        // only solid ink counts.
        let dimmed = (300..<740).contains(bg.0 + bg.1 + bg.2)
        var first: Int?
        var last: Int?
        for x in 60..<earEnd where (55..<120).contains(where: { ink(x, $0) > (dimmed ? 300 : 120) }) {
            if let l = last, x - l >= 12 { break }
            if first == nil { first = x }
            last = x
        }
        guard let left = first, let right = last else { return false }
        if Double(left + right) / 2 < Double(width) * 0.178 { return true }
        var faint = 0
        for y in 50..<125 {
            for x in (right + 8)..<min(right + 80, earEnd) where ink(x, y) > (dimmed ? 300 : 24) { faint += 1 }
        }
        return faint > 10
    }

    /// A reason as part of a file name: no slashes, colons or runs of spaces.
    static func fileSafe(_ s: String) -> String {
        let cleaned = s.map { "/:\\\n\t".contains($0) ? "-" : $0 }
        return String(String(cleaned).split(separator: " ").joined(separator: "_").prefix(80))
    }

    // MARK: Edges

    /// The reminder sheet: its last button (On my way, or Show on Lock Screen)
    /// wholly above the home indicator (long translations, `Voy en camino`,
    /// push it below the fold), nothing under the sheet's bar (From shows
    /// whole at the top, never a blurred ghost behind `Close`), and nothing
    /// cut at the bottom edge: the notification footnote is either whole and
    /// clear of the screen's bottom by the timetable's margin, or wholly below
    /// the fold (Woodstock es: its last line, `aplicando.`, ended 3
    /// to 5 pt above the bottom and read as running off the screen). WhenBoat's
    /// iPhone sheet in Chinese has no such position (its footnote needs 51 pt and
    /// From stays whole for 35), so there the footnote alone may be cut.
    private func settleSheet(_ app: XCUIApplication) {
        noteMayBeCut =
            !woodstock && UIDevice.current.userInterfaceIdiom == .phone && ["zh-Hans", "zh-Hant"].contains(env["WB_STORE_LANGUAGE"])
        defer { noteMayBeCut = false }
        let form = app.descendants(matching: .any).matching(
            NSPredicate(
                format: "elementType IN %@", [XCUIElement.ElementType.collectionView.rawValue, XCUIElement.ElementType.table.rawValue])
        ).containing(.any, identifier: "reminder-from").firstMatch
        // The last button that fits with From whole at the top: On my way, else
        // Show on Lock Screen, else Set leave alert (On my way then waits wholly
        // below the fold in the longest languages).
        let buttons = ["reminder-on-my-way", "reminder-show-lock-screen", "reminder-set-alert"].filter { app.buttons[$0].exists }
        // The form's cards (its cells) count by their own frame at the top: a card whose
        // rounded top is under the bar reads as cut even with its text whole below it
        // (Woodstock es: the From card's fill ran up to the bar's divider).
        settleEdges(
            app, root: form, top: navigationBarBottom(app), required: buttons.map { ($0, 20) }, bottomMargin: Self.bottomMargin,
            cards: true)
    }

    /// A main screen: nothing under the status bar and nothing cut at the
    /// screen's bottom edge (a row or `Full timetable` half on screen).
    private func settleMain(_ app: XCUIApplication) {
        settleEdges(app, root: app, top: statusBarBottom(app))
    }

    private func navigationBarBottom(_ app: XCUIApplication) -> CGFloat {
        let bar = app.navigationBars.firstMatch
        return bar.exists ? bar.frame.maxY : statusBarBottom(app)
    }

    /// The status bar's bottom: SpringBoard's (or the app's) bar, else the
    /// top safe area of the store devices (iPhone 59 pt, iPad 24 pt).
    private func statusBarBottom(_ app: XCUIApplication) -> CGFloat {
        for bar in [springboard.statusBars.firstMatch, app.statusBars.firstMatch] where bar.exists && bar.frame.height > 0 {
            return bar.frame.maxY
        }
        return app.frame.width > 600 ? 24 : 59
    }

    /// A text or control on screen, as the edge check sees it.
    struct Piece {
        var key: String
        var frame: CGRect
        /// The row or header it sits in when it's in a list (the scrolling
        /// container's child that holds it), else its own frame. A list's rows
        /// and headers never overlap, except a pinned header over the rows
        /// passing under it.
        var block: CGRect
        /// In a list (`block` is its row or header).
        var listed = false
        /// A card's own frame (a form's cell, its rounded fill): counted at the top
        /// edge only, so a card whose top is under the bar is cut even with its text
        /// whole below it. At the bottom its texts count, as anywhere.
        var card = false
    }

    /// How close (pt) a list's text (a timetable row, a sheet's footnote) may come to the
    /// screen's bottom.
    static let bottomMargin: CGFloat = 12

    /// The texts and controls under `root` (not in a bar), with their frames:
    /// static texts, controls, and an element that speaks its own label with
    /// no text inside it (a combined element; one with texts inside counts by
    /// them, since its frame takes in its padding). A link's frame is
    /// its 44 pt tap target; what shows is the text in its middle, so a
    /// narrow button counts as that band (a full-width button's fill shows
    /// whole), and a list row that is one button counts by its texts. With
    /// `cards`, each cell of a list (a form's card, with its own fill) is a
    /// piece too, by its frame (`Piece.card`).
    private func pieces(_ root: XCUIElement, cards: Bool = false) -> [Piece] {
        guard let snap = try? root.snapshot() else { return [] }
        let kinds: Set<XCUIElement.ElementType> = [.staticText, .button, .link, .stepper, .switch, .segmentedControl, .textField]
        let bars: Set<XCUIElement.ElementType> = [.navigationBar, .statusBar, .toolbar, .tabBar, .keyboard]
        let scrollers: Set<XCUIElement.ElementType> = [.collectionView, .table, .scrollView]
        let width = snap.frame.width
        var out: [Piece] = []
        func hasText(_ e: XCUIElementSnapshot) -> Bool {
            e.children.contains { kinds.contains($0.elementType) || hasText($0) }
        }
        func walk(_ e: XCUIElementSnapshot, block: CGRect?) {
            if bars.contains(e.elementType) { return }
            let labelled = !e.label.isEmpty && [.other, .image].contains(e.elementType) && !hasText(e)
            // A list row that is one button, as tall as its row (the timetable's): the
            // row is its tap target and draws no fill of its own, so it counts by its
            // texts. Counted by its frame, a 48 pt row would straddle any edge inside
            // the list (a pinned header's bottom) unless the rows lined up with it.
            let rowButton =
                e.elementType == .button && block.map { abs($0.height - e.frame.height) < 1 } == true
                && e.frame.width >= (block?.width ?? width) * 0.8 && hasText(e)
            // Not a scroll bar's indicator or a container as tall as the screen.
            let piece = e.frame.width > 1 && e.frame.height > 1 && e.frame.height < snap.frame.height * 0.5
            // A text with texts or links inside counts by them: the footnote's
            // `© OpenStreetMap contributors` is a 42 pt text around a 14 pt link
            // (Woodstock: wholly below the fold, but its frame
            // straddled the bottom and no position was clean).
            let wrapper = e.elementType == .staticText && hasText(e)
            if kinds.contains(e.elementType) || labelled, piece, !rowButton, !wrapper {
                let name = e.identifier.isEmpty ? e.label : e.identifier
                var frame = e.frame
                if e.elementType == .button || e.elementType == .link, frame.width < width * 0.8, frame.height > 30 {
                    frame = frame.insetBy(dx: 0, dy: (frame.height - 26) / 2)
                }
                out.append(Piece(key: "\(e.elementType.rawValue)|\(name)", frame: frame, block: block ?? frame, listed: block != nil))
                // A control's own parts (a stepper's buttons) move with it.
                if e.elementType == .stepper || e.elementType == .segmentedControl { return }
            }
            if cards, e.elementType == .cell, block != nil, e.frame.height > 1, e.frame.width > width * 0.5,
                e.frame.height < snap.frame.height * 0.5
            {
                let name = e.identifier.isEmpty ? (e.label.isEmpty ? "card \(Int(e.frame.minY))" : e.label) : e.identifier
                out.append(Piece(key: "card|\(name)", frame: e.frame, block: e.frame, listed: true, card: true))
            }
            // A list's children are its rows and headers: each piece in one keeps its frame as its block.
            let lists = scrollers.contains(e.elementType)
            e.children.forEach { walk($0, block: lists ? $0.frame : block) }
        }
        walk(snap, block: nil)
        if noteMayBeCut, let last = out.first(where: { $0.key.hasSuffix("|reminder-on-my-way") }) {
            out.removeAll {
                !$0.card && $0.key.hasPrefix("\(XCUIElement.ElementType.staticText.rawValue)|") && $0.frame.minY >= last.frame.maxY
            }
        }
        return out
    }

    /// The text under the sheet's last button isn't checked (`settleSheet`).
    private var noteMayBeCut = false

    /// Scrolls `root`'s content (by slow drags, measured after each) to the
    /// nearest position where every text and control is wholly inside
    /// `top`...screen bottom or wholly outside it: none straddles the top or
    /// the bottom edge. The top is the lower of `top` and the root's own top
    /// (a list ends where it starts), and below a pinned header when the root
    /// has one (`pinnedTop`: the timetable's day header, which stays put while
    /// its rows pass under it, so a row half under it is cut). Unless
    /// `mayHideUnderTop`, nothing may sit under the top at all (a sheet's bar
    /// blurs what's behind it into a ghost; the status bar would draw over
    /// it). `required`: an identifier that must end up wholly visible, at
    /// least that many points above the bottom (the home indicator). The
    /// content starts at its top (offset 0), and of the clean positions the
    /// one nearest it is taken (a drag that coasted past one comes back).
    /// `fade`: the root draws a fade that tall at its bottom (the timetable's),
    /// ending above the home indicator while the rows go on, sharp, under it:
    /// no text may cross the fade's bottom (half faded, half sharp, it reads
    /// as cut; a line in the fade fades whole, as the app means it to).
    /// `bottomMargin`: no text may end within that many points above the
    /// screen's bottom (whole, but so close it reads as running off it).
    /// `cards`: a list's cells count by their own frame at the top
    /// (`Piece.card`). Rejects the scene, naming the first piece cut, when no
    /// such position exists.
    private func settleEdges(
        _ app: XCUIApplication, root: XCUIElement, top: CGFloat, mayHideUnderTop: Bool = false, required: [(String, CGFloat)] = [],
        fade: CGFloat = 0, bottomMargin: CGFloat = 0, cards: Bool = false
    ) {
        guard root.waitForExistence(timeout: 5) else {
            dump(app, "edges-no-root")
            return
        }
        let bottom = app.frame.height
        // The fade sits on the bottom safe area's top (the home indicator's 34 pt on
        // iPhone, 20 on iPad; seen at 873-898 pt on a 932 pt iPhone):
        // rows below it, under the home indicator, show whole.
        let safeBottom = min(root.frame.maxY, bottom - (app.frame.width > 600 ? 20 : 34))
        let band: ClosedRange<CGFloat>? = fade > 0 ? (safeBottom - fade)...safeBottom : nil
        if let band { print("store: edges: fade \(band), root \(root.frame)") }
        let visibleTop = max(top, root.frame.minY)
        var offset: CGFloat = 0
        // After a scroll the list's scroll indicator fades out slowly: a shot
        // taken 2 s after a 5 pt move still had a faint bar down the right edge
        // (en answer). Wait it out before the scene's checks and shot.
        var scrolled = false
        defer { if scrolled { sleep(4) } }
        // UIKit keeps the first points of a drag (touch slop, about 10 pt): learned below.
        var slop: CGFloat = 10
        // Pieces seen to stay put while the content moved: pinned.
        var stayed: Set<String> = []
        var now = pieces(root, cards: cards)
        // Every piece seen so far, where it sits in the content (its frame at offset 0): a
        // list reports only the rows on screen, so each try adds the rows it saw, and the
        // solver plans with all of them, not just the last snapshot's.
        var seen: [String: Piece] = [:]
        var everPinned: Set<String> = []
        // The lowest edge a pinned header has made. A header at its own place in the
        // content isn't pinned yet, but any move up pins it again: planned against the
        // bare top, a move put a row half under it, the next moved back, and the tries
        // ran out (Woodstock's timetable after a drag that coasted).
        var headerEdge = visibleTop
        let attempts = 8
        for attempt in 0..<attempts {
            let (pinnedEdge, pinned) = Self.pinnedTop(now.filter { !$0.card }, top: visibleTop, known: stayed)
            headerEdge = max(headerEdge, pinnedEdge)
            let edge = headerEdge
            let moving = now.filter { !pinned.contains($0.key) }
            everPinned.formUnion(pinned)
            for p in moving {
                var q = p
                q.frame = p.frame.offsetBy(dx: 0, dy: offset)
                q.block = p.block.offsetBy(dx: 0, dy: offset)
                seen["\(p.key)@\(Int(q.frame.minY.rounded()))"] = q
            }
            let known: [Piece] = seen.values.filter { !everPinned.contains($0.key) }.map { p in
                var q = p
                q.frame = p.frame.offsetBy(dx: 0, dy: -offset)
                q.block = p.block.offsetBy(dx: 0, dy: -offset)
                return q
            }
            // `seenTop` below: the first snapshot showed all there is from offset 0 down, the
            // space above a sheet's first card too, so a drag that coasted may come back to it.
            // The first required piece a clean position can show whole (none required: any clean position).
            let options: [(CGRect, CGFloat)?] =
                required.isEmpty
                ? [nil] : required.compactMap { r in moving.first { !$0.card && $0.key.hasSuffix("|\(r.0)") }.map { ($0.frame, r.1) } }
            // A clean position within what this snapshot shows first (`seenBottom`: rows below
            // the last one reported may come in and break it); else one past it, a step that
            // shows more of the list (Woodstock's Spanish timetable, stepped on into
            // new rows each try until its tries ran out).
            func shift(_ seenBottom: CGFloat?) -> CGFloat? {
                options.lazy.compactMap {
                    Self.edgeShift(
                        known.filter { !$0.card }.map(\.frame), top: edge, bottom: bottom, minShift: -offset,
                        mayHideUnderTop: mayHideUnderTop, required: $0, fade: band, bottomMargin: bottomMargin,
                        cards: known.filter(\.card).map(\.frame),
                        seenTop: min(visibleTop - offset, known.map(\.block.minY).min() ?? .infinity), seenBottom: seenBottom)
                }.first
            }
            guard let t = shift(known.map(\.block.maxY).max()) ?? shift(nil)
            else {
                let cut = Self.cutPiece(
                    now, top: visibleTop, bottom: bottom, mayHideUnderTop: mayHideUnderTop, known: stayed, fade: band,
                    bottomMargin: bottomMargin)
                print("store: edges: no clean position (\(cut ?? "?"))")
                dump(app, "edges-cut \(cut ?? "?")", fail: false)
                reject("cut-at-edge-\(cut ?? "?")")
                return
            }
            if abs(t) < 0.5 { return }
            guard attempt < attempts - 1 else { break }
            let (moved, after) = scrollContent(app, by: t + (t > 0 ? slop : -slop), compare: moving, root: root, cards: cards)
            scrolled = true
            offset += moved
            print(
                "store: edges: asked \(t) (+\(slop) slop), moved \(moved), top \(edge)\(pinned.isEmpty ? "" : " under \(pinned.count) pinned")"
            )
            // What stayed put while the rest moved is pinned (a list's header): the next try's top.
            if abs(moved) > 4 {
                let was = Dictionary(now.map { ($0.key, $0.frame.minY) }, uniquingKeysWith: { a, _ in a })
                for p in after where p.block.minY <= visibleTop + 4 {
                    if let y = was[p.key], abs(y - p.frame.minY) < 0.5 { stayed.insert(p.key) }
                }
            }
            now = after
            // Learn the slop from the shortfall (a drag that moved nothing lost it all).
            if abs(moved) < abs(t) - 0.5 { slop = min(40, slop + (abs(t) - abs(moved))) }
            if abs(moved) > abs(t) + 0.5 { slop = max(0, slop - (abs(moved) - abs(t))) }
        }
        if let cut = Self.cutPiece(
            pieces(root, cards: cards), top: visibleTop, bottom: bottom, mayHideUnderTop: mayHideUnderTop, known: stayed, fade: band,
            bottomMargin: bottomMargin)
        {
            dump(app, "edges-cut \(cut)", fail: false)
            reject("cut-at-edge-\(cut)")
        }
    }

    /// The top edge under a list's pinned header, and the pinned pieces. A
    /// pinned header (the timetable's `TODAY · TUE DEC 8`) sits at the list's
    /// top while its rows pass under it, so a row half under it is cut there:
    /// the edge is the header's bottom, not the list's top. A piece is pinned
    /// when it was seen to stay put while the content moved (`known`), or when
    /// it's in a list, its block (row or header) is at `top` (within 8 pt, or pushed up past
    /// it by the next one), and another list piece's block overlaps it by more
    /// than a line's leading (a list's rows and headers never overlap, except
    /// a pinned header over a row passing under it; of two such blocks the one
    /// nearer `top` is the header, the shorter when they're level, so a row
    /// half under it or hanging above the list's top never is). Pieces outside a list (a button
    /// and its own text) never count. `top` when nothing is pinned.
    static func pinnedTop(_ pieces: [Piece], top: CGFloat, known: Set<String> = []) -> (top: CGFloat, pinned: Set<String>) {
        var headers: [CGRect] = pieces.filter { known.contains($0.key) }.map(\.block)
        for a in pieces where a.listed && a.block.minY <= top + 8 && a.block.maxY > top + inkless {
            let over = pieces.contains { b in
                guard b.listed, b.block != a.block else { return false }
                let overlap = min(a.block.maxY, b.block.maxY) - max(a.block.minY, b.block.minY)
                guard overlap > inkless, a.block.intersects(b.block) else { return false }
                // The header is the one nearer the list's top (the shorter when they're level).
                let da = abs(a.block.minY - top), db = abs(b.block.minY - top)
                return da < db - 0.5 || (abs(da - db) <= 0.5 && a.block.height < b.block.height)
            }
            if over { headers.append(a.block) }
        }
        guard !headers.isEmpty else { return (top, []) }
        let pinned = Set(pieces.filter { p in headers.contains { $0 == p.block } }.map(\.key))
        return (max(top, headers.map(\.maxY).max() ?? top), pinned)
    }

    /// The shift `t` (content moves up by `t`; negative moves it down, never
    /// past `minShift`, the top of the content) after which no frame
    /// straddles `top` or `bottom` (and, unless `mayHideUnderTop`, none is
    /// under `top` while still on screen), none crosses the bottom of `fade`, and
    /// `required` is wholly visible: of those, the one leaving the content
    /// nearest its top (from the top, the smallest move; past a clean
    /// position, back to it); nil when there is none. `bottomMargin`: no frame
    /// ends within that many points above `bottom` while still on screen.
    /// `cards`: frames held to the top edge only (`Piece.card`).
    static func edgeShift(
        _ frames: [CGRect], top: CGFloat, bottom: CGFloat, minShift: CGFloat, mayHideUnderTop: Bool, required: (CGRect, CGFloat)?,
        fade: ClosedRange<CGFloat>? = nil, bottomMargin: CGFloat = 0, cards: [CGRect] = [], seenTop: CGFloat? = nil,
        seenBottom: CGFloat? = nil
    ) -> CGFloat? {
        // Each frame forbids an open interval of shifts, and how much of the frame's top and
        // bottom may pass the edge with nothing showing (a line's leading, `inkless`; under a
        // list's top edge, a pinned header, only `inklessBelow`: a descender sits there; a
        // card's top none, `cardInkless`: it's fill, its rounded corner starts there).
        var forbidden: [(lo: CGFloat, hi: CGFloat, above: CGFloat, below: CGFloat)] = []
        for f in frames {
            forbidden.append((f.minY - bottom, f.maxY - bottom + bottomMargin, inkless, inkless))
            forbidden.append(
                mayHideUnderTop ? (f.minY - top, f.maxY - top, inkless, inklessBelow) : (f.minY - top, f.maxY, inkless, inkless))
            if let fade { forbidden.append((f.minY - fade.upperBound, f.maxY - fade.upperBound, inkless, inkless)) }
        }
        for f in cards {
            forbidden.append(
                mayHideUnderTop ? (f.minY - top, f.maxY - top, cardInkless, inkless) : (f.minY - top, f.maxY, cardInkless, inkless))
        }
        // Never past what this snapshot shows (`seenTop`: the top of the first row or piece
        // it reports): moved down, content above it (a list reports only the cells on
        // screen) would come in under the top, so a shift back toward the content's top
        // stops where that unseen content would still be hidden under the top (Woodstock's
        // timetable: a shift back predicted clean met the row above, and the
        // solver went back and forth until its tries ran out).
        var lo = max(minShift, min(0, (seenTop ?? -.infinity) - top))
        // Never past the end of what's there (the content can't scroll further).
        var hi = max(0, (frames.map(\.maxY).max() ?? bottom) - bottom + 40)
        // And, given `seenBottom` (the last row reported), never so far that a row below it comes in.
        if let seenBottom { hi = min(hi, max(0, seenBottom - bottom)) }
        if let req = required {
            lo = max(lo, req.0.maxY - (bottom - req.1))
            hi = min(hi, req.0.minY - top)
        }
        guard lo <= hi else { return nil }
        // A text's frame takes in its line's leading: 3 pt of it past an edge shows no ink.
        let ok: (CGFloat) -> Bool = { t in t >= lo && t <= hi && !forbidden.contains { t > $0.lo + $0.above && t < $0.hi - $0.below } }
        var candidates: [CGFloat] = [0, lo]
        // Each interval's ends, and its ends inside the leading allowance: a gap narrower
        // than a point between two intervals (Woodstock's Spanish sheet: its footnote whole
        // and its first card whole only at 37 to 38 pt) is found too.
        for (a, b, above, below) in forbidden { candidates += [a, b, a - 1, b + 1, a + above, b - below] }
        return candidates.filter(ok).min { abs($0 - minShift) < abs($1 - minShift) }
    }

    /// How far (pt) a frame may cross an edge with nothing showing: a line's leading.
    static let inkless: CGFloat = 3

    /// How far a text's bottom may hang below a pinned header with nothing showing: none,
    /// a descender reaches its frame's bottom (Woodstock's Spanish timetable:
    /// the `p` of `podrías` peeked out under `HOY · MAR 8 DIC` with 3 pt allowed, and a
    /// sliver of it with 1).
    static let inklessBelow: CGFloat = 0

    /// How far a card's top (a form's cell, its fill) may pass under the top edge: none.
    /// It has no leading, so any of it under the bar hides fill and the start of its
    /// rounded corner (Woodstock's Spanish reminder: the From card's top met
    /// the bar's divider with the text's 3 pt allowed).
    static let cardInkless: CGFloat = 0

    /// The first piece cut at an edge now, or nil: one that straddles the
    /// bottom, or the top (below a pinned header, `pinnedTop`), or unless
    /// `mayHideUnderTop` sits under the top while still on screen, or crosses
    /// the bottom of `fade`, or ends within `bottomMargin` above the bottom. A
    /// card (`Piece.card`) only at the top.
    static func cutPiece(
        _ now: [Piece], top visibleTop: CGFloat, bottom: CGFloat, mayHideUnderTop: Bool, known: Set<String> = [],
        fade: ClosedRange<CGFloat>? = nil, bottomMargin: CGFloat = 0
    ) -> String? {
        let (top, pinned) = pinnedTop(now.filter { !$0.card }, top: visibleTop, known: known)
        for p in now where !pinned.contains(p.key) {
            let f = p.frame
            if p.card {
                let under =
                    mayHideUnderTop
                    ? (f.minY < top - cardInkless && f.maxY > top + inkless) : (f.minY < top - cardInkless && f.maxY > inkless)
                if under { return String(String(p.key.split(separator: "|").last ?? "").prefix(40)) }
                continue
            }
            let atBottom = f.minY < bottom - inkless && f.maxY > bottom - bottomMargin + inkless
            let atTop =
                mayHideUnderTop ? (f.minY < top - inkless && f.maxY > top + inklessBelow) : (f.minY < top - inkless && f.maxY > inkless)
            let faded = fade.map { f.minY < $0.upperBound - inkless && f.maxY > $0.upperBound + inkless } ?? false
            if atBottom || atTop || faded { return String(String(p.key.split(separator: "|").last ?? "").prefix(40)) }
        }
        return nil
    }

    /// Drags the content up by `points` (down when negative), slowly so it
    /// doesn't coast, and returns how far it really moved (the median shift
    /// of the pieces in `before` seen again: pass the ones that move) and the
    /// pieces after.
    private func scrollContent(
        _ app: XCUIApplication, by points: CGFloat, compare before: [Piece], root: XCUIElement, cards: Bool = false
    ) -> (moved: CGFloat, after: [Piece]) {
        let height = app.frame.height
        let startY = points > 0 ? 0.75 : 0.35
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: startY))
        let distance = min(abs(points), height * 0.3)
        let end = start.withOffset(CGVector(dx: 0, dy: points > 0 ? -distance : distance))
        start.press(forDuration: 0.3, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.6)
        sleep(1)
        let now = pieces(root, cards: cards)
        let after = Dictionary(now.map { ($0.key, $0.frame.minY) }, uniquingKeysWith: { a, _ in a })
        let shifts = before.compactMap { p in after[p.key].map { p.frame.minY - $0 } }.sorted()
        return (shifts.isEmpty ? 0 : shifts[shifts.count / 2], now)
    }

    private var woodstockSkips: Set<Scene> { [.lockScreen, .bike, .modePicker] }

    /// The scene's words for one phase (`WB_STORE_EXPECT`: `place` on the main
    /// screen before the scene acts, `shot` on the surface just before the shot),
    /// each check passing when one of its alternatives is in some element's label
    /// (the spoken forms where an element speaks its own words: FROM the caption
    /// and the journey line, the panel the answer, the footnote its own; the
    /// visible ones on the sheet and the Lock Screen), waiting up to 10 s; the
    /// first check missing, or nil.
    private func missingWords(_ root: XCUIElement, _ scene: Scene, _ phase: String) -> String? {
        for alternatives in expected[scene.rawValue]?[phase] ?? [] {
            let any = NSCompoundPredicate(orPredicateWithSubpredicates: alternatives.map { NSPredicate(format: "label CONTAINS %@", $0) })
            if !root.descendants(matching: .any).matching(any).firstMatch.waitForExistence(timeout: 10) {
                return alternatives.first ?? "?"
            }
        }
        return nil
    }

    /// Scene → phase → checks → alternatives.
    private lazy var expected: [String: [String: [[String]]]] = {
        guard let json = env["WB_STORE_EXPECT"]?.data(using: .utf8),
            let words = try? JSONDecoder().decode([String: [String: [[String]]]].self, from: json)
        else { return [:] }
        return words
    }()

    /// Why the scene's shot can't go in the set (its first missing check), or nil.
    private var rejection: String?

    /// XCTest's failure count when the scene started (`finish` compares).
    private var failuresAtStart = 0

    private func reject(_ reason: String) {
        if rejection == nil { rejection = reason }
    }

    /// The place the previous scene left the simulator at.
    private var lastLocation: CLLocation?

    /// Launches with the run's language, clock and the scene's place, past the
    /// first-run ask, and waits until the answer is for that place.
    private func launch(_ s: Setup) -> XCUIApplication {
        let moved = lastLocation.map { $0.distance(from: s.location) > 50 } ?? true
        lastLocation = s.location
        let now = env["WB_STORE_NOW"] ?? "2026-12-08T16:20:00-08:00"
        // The journey line names the way (`25 min walk`) only for a time this
        // device learned on an earlier day (`pastDate`); a look from today alone
        // reads `25 min to the terminal`. So the first visit to each terminal and
        // way happens the day before, as a regular rider's would have.
        let key = "\(s.from ?? "-")|\(s.arguments.joined(separator: " "))"
        if s.from != nil, !learned.contains(key), let yesterday = Self.dayBefore(now) {
            // A fresh install's first visit is its setup: one more visit learns the time.
            for _ in 0..<(learned.isEmpty ? 2 : 1) {
                let app = open(s, clock: ["-WBStartNow", yesterday])
                hold(s.location, seconds: 8)
                // Leave as a rider does (to the Home Screen), so the visit is saved.
                XCUIDevice.shared.press(.home)
                sleep(3)
                app.terminate()
            }
            learned.insert(key)
        }
        // The clock runs from `lead` seconds before `now` and stops at `now`
        // (`-WBStartNow`, `-WBStopAt`, Debug): a pinned clock (`-WBFixedNow`) can't
        // space the confirming fix 20 s after the first, so the app would never
        // settle on the terminal you're at, and a clock that keeps running shows
        // another minute in each language. `live`: the real clock (the Lock Screen
        // whose own clock ignores the status-bar override).
        let lead = Double(env["WB_STORE_LEAD"].flatMap(Int.init) ?? 60) * Double(slow)
        let start = Self.shifted(now, by: -lead) ?? now
        let clock = s.liveClock ? [] : ["-WBStartNow", start, "-WBStopAt", now]
        let launched = Date()
        let app = open(s, clock: clock)
        // Then the journey line, and on a new place the estimate settling.
        hold(s.location, seconds: Int(moved ? 12 : 4) * slow)
        // The shot waits for the app's clock to reach `now` and stop.
        if !s.liveClock {
            let left = lead + 2 - Date().timeIntervalSince(launched)
            if left > 0 { hold(s.location, seconds: Int(left.rounded(.up))) }
        }
        return app
    }

    /// Terminal and launch arguments visited the day before (`launch`).
    private var learned: Set<String> = []

    /// `2026-12-08T16:20:00-08:00` → `2026-12-07T16:20:00-08:00`.
    static func dayBefore(_ instant: String) -> String? { shifted(instant, by: -86_400) }

    /// `instant` moved by `seconds`, written in its own offset.
    static func shifted(_ instant: String, by seconds: TimeInterval) -> String? {
        let f = ISO8601DateFormatter()
        guard let date = f.date(from: instant), instant.count >= 25 else { return nil }
        let offset = String(instant.suffix(6))
        let sign = offset.hasPrefix("-") ? -1 : 1
        let parts = offset.dropFirst().split(separator: ":").compactMap { Int($0) }
        guard parts.count == 2, let zone = TimeZone(secondsFromGMT: sign * (parts[0] * 3600 + parts[1] * 60)) else { return nil }
        f.timeZone = zone
        return f.string(from: date.addingTimeInterval(seconds))
    }

    /// Launches with the run's language and `clock` at the scene's place, past the
    /// first-run ask, until the answer leaves from the scene's terminal.
    private func open(_ s: Setup, clock: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.terminate()
        XCUIDevice.shared.location = XCUILocation(location: s.location)
        let language = env["WB_STORE_LANGUAGE"] ?? "en"
        let locale = env["WB_STORE_LOCALE"] ?? "en_US"
        // The clock is the language's own, as the status bar's (24-hour in zh-Hans and vi:
        // store-expect.py's `clock`, `WB_STORE_CLOCK`), set explicitly.
        let hours = env["WB_STORE_CLOCK"] ?? "h12"
        app.launchArguments =
            ["-AppleLanguages", "(\(language))", "-AppleLocale", locale, "-WBClock", hours] + clock + s.arguments
        app.launch()
        // A fresh install asks first: `Use my location` (the script allowed location already).
        let ask = app.buttons["setup-use-location"]
        if ask.waitForExistence(timeout: 6) {
            ask.tap()
            allowSystemAlert(preferring: 1, timeout: 1)
        }
        // The main screen (`Finding your terminal…` has neither). The app takes only a fix
        // newer than its ask, and the simulator reports a place once, so `hold` keeps
        // moving it by a metre or two. `Couldn't find you just now` (the terminal list)
        // tries again at the next launch.
        let main = app.descendants(matching: .any)
            .matching(NSPredicate(format: "identifier IN %@", ["route-from", "direction"]))
            .firstMatch
        let fallback = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'setup-terminal-'")).firstMatch
        var tries = 0
        held = 0
        while !main.exists {
            hold(s.location, seconds: 4)
            if fallback.exists {
                guard tries < 2 else {
                    dump(app, "no-main")
                    break
                }
                tries += 1
                app.terminate()
                app.launch()
            } else if held > 150 {
                dump(app, "no-main")
                break
            }
        }
        // The answer leaves from the terminal you're at: a launch can first show
        // the trip back towards it until the confirming fix (`nearHold`) lands.
        if let from = s.from {
            let fromButton = app.buttons["route-from"]
            held = 0
            while !(fromButton.exists && fromButton.label.contains(from)), held < 120 { hold(s.location, seconds: 2) }
            if !(fromButton.exists && fromButton.label.contains(from)) { dump(app, "not-from-\(from)") }
        }
        return app
    }

    /// Seconds spent in `hold` while waiting for the main screen.
    private var held = 0

    /// Keeps the simulator's location at `place`, nudged a metre or two every 2 s, for `seconds`.
    private func hold(_ place: CLLocation, seconds: Int) {
        var i = 0
        repeat {
            let nudge = i % 2 == 0 ? 0.00001 : -0.00001
            XCUIDevice.shared.location = XCUILocation(
                location: CLLocation(latitude: place.coordinate.latitude + nudge, longitude: place.coordinate.longitude))
            sleep(2)
            i += 2
            held += 2
        } while i < seconds
    }

    private var slow: Int { env["WB_STORE_SLOW"].flatMap(Int.init) ?? 1 }

    /// Sets a leave alert from the sheet, then shows the Live Activity on the Lock Screen.
    private func lockScreen(_ app: XCUIApplication) {
        // `Show on Lock Screen` alone, never a leave alert: set a few minutes
        // before the shot, it would ring at the shot's own minute, 5 minutes
        // before the leave time.
        waitFor(app, "reminder-show-lock-screen", 20).tap()
        sleep(3)
        XCUIDevice.shared.press(.home)
        sleep(2)
        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        sleep(2)
        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        sleep(3)
        // iOS asks once whether to allow the app's Live Activities on the Lock Screen.
        let allow = springboard.buttons.matching(NSPredicate(format: "label IN %@", Self.allowWords)).firstMatch
        if allow.waitForExistence(timeout: 3) {
            allow.tap()
            sleep(2)
        }
        // The Lock Screen's big clock can't be pinned (simctl's status-bar time
        // reaches it only with the device in English, and then with the weekday
        // of the year 2000: Fri Dec 8 for Tue Dec 8 2026), so this scene runs
        // only on the real clock (`WB_STORE_LOCK_NOW=live`, on the store
        // afternoon): it waits, waking the screen now and then, until the Lock
        // Screen reads the store minute. Anything else goes to rejected/.
        if env["WB_STORE_LOCK_NOW"] == "live", let minute = storeMinute {
            let clock = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", minute)).firstMatch
            let limit = Date().addingTimeInterval(Double(env["WB_STORE_LOCK_WAIT"].flatMap(Int.init) ?? 900))
            while !clock.waitForExistence(timeout: 20), Date() < limit {
                XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
                sleep(2)
                XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
                sleep(2)
            }
            if !clock.exists {
                dump(springboard, "lock-screen-not-\(minute)", fail: false)
                reject("clock-not-\(minute)")
            } else if let date = storeDate {
                // The real clock on the wrong afternoon reads 4:20 too: the Lock
                // Screen's weekday and date must be STORE_NOW's, in its language.
                let day = springboard.descendants(matching: .any).matching(date.predicate).firstMatch
                if !day.waitForExistence(timeout: 5) {
                    dump(springboard, "lock-screen-not-\(date.name)", fail: false)
                    reject("date-not-\(date.name)")
                }
            }
        } else {
            reject("pinned-clock")
        }
        check(springboard, .lockScreen)
        finish(.lockScreen)
        // Unlock for the next scene.
        XCUIDevice.shared.press(.home)
        sleep(2)
        XCUIDevice.shared.press(.home)
        sleep(2)
    }

    /// STORE_NOW's weekday and date as the Lock Screen may write them in the
    /// run's language (`Tuesday, December 8`, `martes, 8 de diciembre`,
    /// `12月8日 星期二`): a label with one of the weekday's forms (full or
    /// short) and one of the date's (month spelled out or short).
    private var storeDate: (predicate: NSPredicate, name: String)? {
        guard let now = env["WB_STORE_NOW"], let date = ISO8601DateFormatter().date(from: now), now.count >= 25 else { return nil }
        let offset = String(now.suffix(6))
        let sign = offset.hasPrefix("-") ? -1 : 1
        let parts = offset.dropFirst().split(separator: ":").compactMap { Int($0) }
        guard parts.count == 2, let zone = TimeZone(secondsFromGMT: sign * (parts[0] * 3600 + parts[1] * 60)) else { return nil }
        let locale = Locale(identifier: env["WB_STORE_LOCALE"] ?? "en_US")
        func format(_ template: String, fixed: Bool = false) -> String {
            let f = DateFormatter()
            f.locale = locale
            f.timeZone = zone
            if fixed { f.dateFormat = template } else { f.setLocalizedDateFormatFromTemplate(template) }
            return f.string(from: date)
        }
        let weekdays = Set([
            format("EEEE", fixed: true), format("EEE", fixed: true), format("cccc", fixed: true), format("ccc", fixed: true),
        ])
        let dates = Set([format("MMMMd"), format("MMMd")])
        let anyDay = NSCompoundPredicate(orPredicateWithSubpredicates: weekdays.map { NSPredicate(format: "label CONTAINS[c] %@", $0) })
        let anyDate = NSCompoundPredicate(orPredicateWithSubpredicates: dates.map { NSPredicate(format: "label CONTAINS[c] %@", $0) })
        return (NSCompoundPredicate(andPredicateWithSubpredicates: [anyDay, anyDate]), Self.fileSafe(format("EEEMMMd")))
    }

    /// The store instant's wall-clock time as the Lock Screen draws it (`4:20`, `16:20` on a 24-hour clock).
    private var storeMinute: String? {
        guard let now = env["WB_STORE_NOW"], now.count >= 16 else { return nil }
        let parts = now.dropFirst(11).prefix(5).split(separator: ":")
        guard parts.count == 2, let hour = Int(parts[0]) else { return nil }
        return "\(env["WB_STORE_CLOCK"] == "h24" ? hour : (hour + 11) % 12 + 1):\(parts[1])"
    }

    /// `Allow` in the languages the store sets use (SpringBoard follows the device language).
    static let allowWords = ["Allow", "Permitir", "允許", "允许", "Payagan", "Cho phép"]

    /// Answers a SpringBoard alert if one is up: the button at `index` (location:
    /// 1 is While Using the App; notifications: 1 is Allow).
    private func allowSystemAlert(preferring index: Int, timeout: TimeInterval = 5) {
        let alert = springboard.alerts.firstMatch
        guard alert.waitForExistence(timeout: timeout) else { return }
        let buttons = alert.buttons.allElementsBoundByIndex
        let named = buttons.first { Self.allowWords.contains($0.label) || $0.label.hasPrefix("Allow While") }
        (named ?? (buttons.count > index ? buttons[index] : buttons.last))?.tap()
        sleep(1)
    }

    // MARK: Helpers

    @discardableResult
    private func waitFor(_ app: XCUIApplication, _ id: String, _ timeout: TimeInterval) -> XCUIElement {
        let el = app.descendants(matching: .any).matching(identifier: id).firstMatch
        if !el.waitForExistence(timeout: timeout) { dump(app, "missing-\(id)") }
        return el
    }

    /// Attaches the screen and the element tree; with `fail`, a failed step:
    /// the test fails and the scene is rejected, named for it.
    private func dump(_ app: XCUIElement, _ name: String, fail: Bool = true) {
        attach("debug-\(Self.fileSafe(name))")
        let tree = XCTAttachment(string: app.debugDescription)
        tree.name = "debug-\(Self.fileSafe(name))-tree"
        tree.lifetime = .keepAlways
        add(tree)
        if fail {
            reject("step-\(name)")
            XCTFail(name)
        }
    }

    private func attach(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}

/// The edge rules on recorded cases, no app needed: `StoreScreenshots` runs
/// `failure()` before its scenes, so a run whose check would miss a cut
/// shoots nothing. The first case is a timetable on an iPhone 16 Plus (points)
/// whose `9:25 departed · arrives 10:00` row sits half under the pinned
/// `TODAY · TUE DEC 8`: a check from the status bar's bottom would pass it.
@MainActor
final class StoreEdgeChecks: XCTestCase {
    typealias Piece = StoreScreenshots.Piece

    /// The list's top (under `Larkspur → San Francisco`) and the screen's bottom.
    static let listTop: CGFloat = 147
    static let bottom: CGFloat = 932

    /// The day header at the list's top, the departed row half under it, then
    /// a row every 54 pt, on past the screen's bottom.
    static func timetable(rowShift: CGFloat = 0) -> [Piece] {
        let header = CGRect(x: 0, y: listTop, width: 430, height: 30)
        var out = [
            Piece(key: "48|TODAY · TUE DEC 8", frame: CGRect(x: 24, y: 158, width: 120, height: 14), block: header, listed: true)
        ]
        for i in 0..<16 {
            let top = 150 + CGFloat(i) * 54 - rowShift
            let row = CGRect(x: 0, y: top, width: 430, height: 54)
            let (time, words) = i == 0 ? ("9:25", "departed · arrives 10:00") : ("row \(i)", "leave · arrives \(i)")
            out.append(Piece(key: "48|\(time)", frame: CGRect(x: 24, y: top + 18, width: 44, height: 22), block: row, listed: true))
            out.append(Piece(key: "48|\(words)", frame: CGRect(x: 88, y: top + 18, width: 200, height: 22), block: row, listed: true))
        }
        return out
    }

    /// Why the rules fail a case, or nil when they hold.
    static func failure() -> String? {
        let cut = StoreScreenshots.cutPiece(timetable(), top: listTop, bottom: bottom, mayHideUnderTop: true)
        guard cut == "9:25" else { return "a row half under the pinned day header isn't cut (\(cut ?? "nothing"))" }
        let (edge, pinned) = StoreScreenshots.pinnedTop(timetable(), top: listTop)
        guard edge == listTop + 30, pinned == ["48|TODAY · TUE DEC 8"] else { return "the pinned header isn't the top edge (\(edge))" }
        // The solver's shift (the header stays put, the rows move) leaves nothing cut.
        let moving = timetable().filter { !pinned.contains($0.key) }
        guard
            let t = StoreScreenshots.edgeShift(
                moving.map(\.frame), top: edge, bottom: bottom, minShift: 0, mayHideUnderTop: true, required: nil)
        else { return "no clean position for the timetable" }
        if let left = StoreScreenshots.cutPiece(timetable(rowShift: t), top: listTop, bottom: bottom, mayHideUnderTop: true) {
            return "after a shift of \(t) pt, \(left) is still cut"
        }
        // A row mostly under the header, hanging above the list's top: the header is still the one pinned.
        if StoreScreenshots.pinnedTop(timetable(rowShift: 20), top: listTop).pinned != ["48|TODAY · TUE DEC 8"] {
            return "a row hanging above the list's top counts as the header"
        }
        // A row's text 1 pt below the pinned header, the rest under it: its descenders show (cut).
        let hanging = timetable(rowShift: 150 + 18 + 22 - (listTop + 30) - 1)
        guard StoreScreenshots.cutPiece(hanging, top: listTop, bottom: bottom, mayHideUnderTop: true) != nil else {
            return "a row's text hanging 1 pt below the pinned header isn't cut"
        }
        // Rows clear of the header (none under it): nothing pinned, nothing cut.
        let clear = timetable(rowShift: -27)
        if StoreScreenshots.pinnedTop(clear, top: listTop).pinned.count > 0 { return "a header with no row under it counts as pinned" }
        if let c = StoreScreenshots.cutPiece(clear, top: listTop, bottom: bottom, mayHideUnderTop: true) {
            return "a clear list is cut at \(c)"
        }
        // Outside a list, a button over its own text is never a header.
        let button = [
            Piece(
                key: "9|Full timetable", frame: CGRect(x: 0, y: 59, width: 200, height: 44),
                block: CGRect(x: 0, y: 59, width: 200, height: 44)),
            Piece(
                key: "48|Full timetable", frame: CGRect(x: 10, y: 70, width: 120, height: 22),
                block: CGRect(x: 10, y: 70, width: 120, height: 22)),
        ]
        if !StoreScreenshots.pinnedTop(button, top: 59).pinned.isEmpty { return "a button over its own text counts as a pinned header" }
        // The list's bottom fade (Woodstock's timetable: a two-line note half faded, half
        // sharp): a row across its bottom is cut, and the solver finds a position with none across it.
        let fade: CGFloat = 870
        let band = fade...(fade + 28)
        let faded = timetable(rowShift: -10)
        guard StoreScreenshots.cutPiece(faded, top: listTop, bottom: bottom, mayHideUnderTop: true, fade: band) != nil else {
            return "a row across the bottom of the list's fade isn't cut"
        }
        let (fadedEdge, fadedPinned) = StoreScreenshots.pinnedTop(faded, top: listTop)
        guard
            let u = StoreScreenshots.edgeShift(
                faded.filter { !fadedPinned.contains($0.key) }.map(\.frame), top: fadedEdge, bottom: bottom, minShift: -100,
                mayHideUnderTop: true, required: nil, fade: band)
        else { return "no position with no row across the bottom of the list's fade" }
        if let left = StoreScreenshots.cutPiece(
            timetable(rowShift: -10 + u), top: listTop, bottom: bottom, mayHideUnderTop: true, fade: band)
        {
            return "after a shift of \(u) pt, \(left) is still cut or across the fade's bottom"
        }
        // A row whole but 4 pt from the screen's bottom (Woodstock's timetable:
        // `10:26 leave 9:53` read as running off the screen): cut within the margin, and the
        // solver finds a position with no text that close.
        let margin = StoreScreenshots.bottomMargin
        let low = timetable(rowShift: 18)
        if StoreScreenshots.cutPiece(low, top: listTop, bottom: bottom, mayHideUnderTop: true) != nil {
            return "a whole row clear of every edge is cut"
        }
        guard let lowCut = StoreScreenshots.cutPiece(low, top: listTop, bottom: bottom, mayHideUnderTop: true, bottomMargin: margin),
            lowCut.contains("14")
        else { return "a row 4 pt from the screen's bottom isn't cut within the \(margin) pt margin" }
        let (lowEdge, lowPinned) = StoreScreenshots.pinnedTop(low, top: listTop)
        guard
            let v = StoreScreenshots.edgeShift(
                low.filter { !lowPinned.contains($0.key) }.map(\.frame), top: lowEdge, bottom: bottom, minShift: -100,
                mayHideUnderTop: true, required: nil, bottomMargin: margin)
        else { return "no position with no row within \(margin) pt of the screen's bottom" }
        if let left = StoreScreenshots.cutPiece(
            timetable(rowShift: 18 + v), top: listTop, bottom: bottom, mayHideUnderTop: true, bottomMargin: margin)
        {
            return "after a shift of \(v) pt, \(left) is still within the bottom margin or cut"
        }
        // A sheet's first card (a form's cell, its fill) with its top under the bar and its
        // text whole below it (Woodstock es reminder): cut; and the solver shows
        // the card whole (the content starts 40 pt above, at its top).
        let bar: CGFloat = 110
        func sheet(_ shift: CGFloat) -> [Piece] {
            let card = CGRect(x: 20, y: 100 - shift, width: 390, height: 190)
            return [
                Piece(key: "card|reminder-from", frame: card, block: card, listed: true, card: true),
                Piece(key: "48|From", frame: CGRect(x: 40, y: 120 - shift, width: 60, height: 22), block: card, listed: true),
                Piece(key: "48|To", frame: CGRect(x: 40, y: 200 - shift, width: 60, height: 22), block: card, listed: true),
            ]
        }
        guard StoreScreenshots.cutPiece(sheet(0), top: bar, bottom: bottom, mayHideUnderTop: false) == "reminder-from" else {
            return "a card whose top is under the sheet's bar, its text whole, isn't cut"
        }
        if let c = StoreScreenshots.cutPiece(sheet(0).filter { !$0.card }, top: bar, bottom: bottom, mayHideUnderTop: false) {
            return "the card's texts alone are cut (\(c)): the case doesn't test the card"
        }
        // 2 pt of the card's top under the bar (within a text's leading allowance): still cut.
        guard StoreScreenshots.cutPiece(sheet(-8), top: bar, bottom: bottom, mayHideUnderTop: false) == "reminder-from" else {
            return "a card 2 pt under the sheet's bar isn't cut (a card's fill has no leading)"
        }
        let now = sheet(0)
        guard
            let w = StoreScreenshots.edgeShift(
                now.filter { !$0.card }.map(\.frame), top: bar, bottom: bottom, minShift: -40, mayHideUnderTop: false, required: nil,
                cards: now.filter(\.card).map(\.frame))
        else { return "no position with the sheet's first card whole" }
        if let left = StoreScreenshots.cutPiece(sheet(w), top: bar, bottom: bottom, mayHideUnderTop: false) {
            return "after a shift of \(w) pt, \(left) is still under the sheet's bar"
        }
        if 100 - w < bar {
            return "after a shift of \(w) pt, the card's top is \(bar - (100 - w)) pt under the sheet's bar"
        }
        // A sheet's footnote whole but 4 pt from the screen's bottom: cut within the margin.
        let note = Piece(key: "48|aplicando.", frame: CGRect(x: 40, y: bottom - 26, width: 300, height: 22), block: .zero, listed: true)
        guard
            StoreScreenshots.cutPiece([note], top: bar, bottom: bottom, mayHideUnderTop: false, bottomMargin: StoreScreenshots.bottomMargin)
                != nil
        else { return "a sheet's footnote 4 pt from the screen's bottom isn't cut within the margin" }
        return nil
    }

    func testTheEdgeRulesHold() {
        XCTAssertNil(Self.failure(), Self.failure() ?? "")
    }
}
