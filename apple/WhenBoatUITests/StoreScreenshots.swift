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
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    let env = ProcessInfo.processInfo.environment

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

    var woodstock: Bool { env["WB_STORE_APP"] == "woodstock" }

    func testStoreScenes() throws {
        // The edge rules first: a run whose check would pass a row cut under a pinned header shoots nothing.
        XCTAssertNil(StoreEdgeChecks.failure(), StoreEdgeChecks.failure() ?? "")
        let names = (env["WB_STORE_SCENES"] ?? "").split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
        XCTAssertFalse(names.isEmpty, "WB_STORE_SCENES")
        guard env["WB_STORE_NOW"] != nil else { return XCTFail("WB_STORE_NOW") }
        for name in names {
            guard let scene = Scene(rawValue: name) else {
                XCTFail("unknown scene \(name)")
                continue
            }
            XCTContext.runActivity(named: name) { _ in run(scene) }
        }
    }

    // MARK: Scenes

    struct Setup {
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

    /// The text under the sheet's last button isn't checked (`settleSheet`).
    var noteMayBeCut = false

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

    func reject(_ reason: String) {
        if rejection == nil { rejection = reason }
    }

    /// The place the previous scene left the simulator at.
    var lastLocation: CLLocation?

    /// Terminal and launch arguments visited the day before (`launch`).
    var learned: Set<String> = []

    /// Seconds spent in `hold` while waiting for the main screen.
    var held = 0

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
    func allowSystemAlert(preferring index: Int, timeout: TimeInterval = 5) {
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
    func dump(_ app: XCUIElement, _ name: String, fail: Bool = true) {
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
