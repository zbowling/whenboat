import CoreLocation
import XCTest

/// The App Store screenshots (docs/release/ship-a-build.md section 7), on the
/// real bundled timetable at a pinned instant, in one language per run. Only
/// `.agents/skills/whenboat-release/scripts/store-screenshots-apple.sh` runs
/// it: it makes a fresh simulator per language (device language set, status
/// bar overridden, location allowed) and passes
///
/// - `WB_STORE=1`, `WB_STORE_APP` (`whenboat` or `woodstock`),
/// - `WB_STORE_LANGUAGE` (`es`), `WB_STORE_LOCALE` (`es_US`),
/// - `WB_STORE_NOW` (the instant every shot shows, an ISO instant),
/// - `WB_STORE_SCENES` (comma-separated scene names, in story order),
/// - `WB_STORE_EXPECT` (JSON: per scene, the words that must be on screen
///   before the shot, in the run's language, from the engine catalog:
///   `store-expect.py`),
/// - `WB_STORE_LEAD` (seconds the app's clock runs before it stops at
///   `WB_STORE_NOW`, default 60), `WB_STORE_SLOW` (multiplies the settle
///   waits) and `WB_STORE_LOCK_NOW` (`live`: the lock-screen scene on the
///   real clock; else at `WB_STORE_NOW` like the rest).
///
/// Each scene relaunches the app with `-AppleLanguages (xx)` and the
/// simulated location (`XCUIDevice.location`: CoreLocation, so no `Demo
/// location` marker). The app's clock starts `WB_STORE_LEAD` seconds before
/// `WB_STORE_NOW` and stops there (`-WBStartNow`, `-WBStopAt`): time passes
/// while the app settles on the place (a first fix and a confirming one
/// about 20 s later), then every language shows the same minute. Before the
/// shot the scene checks its words (the journey line, `NEAR YOU`, the
/// footnote, the answer) and launches again, up to twice, when they differ.
/// Elements are found by accessibility identifier, never by label, so every
/// language runs the same steps. Dark mode comes from the script (`simctl ui
/// appearance dark`: `XCUIDevice.appearance` doesn't reach the app on iOS
/// 27.2), so `dark` and the Lock Screen run on their own. WoodstockUITests
/// compiles this file too.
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
        /// Alameda Point, a walk from Seaplane Lagoon: 20 min on foot (a whole
        /// cell of the travel table, so a metre's nudge never changes it), 11 by
        /// bike. Android's script uses the same place.
        static let alamedaPoint = CLLocation(latitude: 37.7778, longitude: -122.2935)
        /// A mile north of the Larkspur terminal: a ride to it. Another terminal than
        /// `answer`'s, so the bike leg is that terminal's first look and the journey
        /// line names the ride (`13 min bike ride`), not a remembered time.
        static let larkspurRide = CLLocation(latitude: 37.9594, longitude: -122.5101)
        /// Larkspur, a walk from the Golden Gate Ferry terminal.
        static let larkspur = CLLocation(latitude: 37.9470, longitude: -122.5110)
        /// Alameda Landing, near the water shuttle's Alameda dock.
        static let alamedaLanding = CLLocation(latitude: 37.7880, longitude: -122.2885)
        /// Jack London Square, near the shuttle's Oakland dock.
        static let jackLondon = CLLocation(latitude: 37.7950, longitude: -122.2775)
    }

    enum Scene: String {
        /// WhenBoat: the answer from where you are, on foot (`Leave in 17 min`, the journey line, Walk in the mode row).
        case answer
        /// The journey line by bike, a mile from Larkspur (`You · 1 mi away · 17 min bike ride`).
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
        /// Runs on the real clock unless `WB_STORE_LOCK_NOW=pinned`.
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
        case .lockScreen: return Setup(location: Spot.alamedaPoint, arguments: walk, liveClock: env["WB_STORE_LOCK_NOW"] == "live", from: Terminal.seaplane)
        case .timetable, .dark:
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
        var app = launch(s)
        if scene == .modePicker {
            // Bike, the row's second segment (the engine's order in every language).
            let bike = app.segmentedControls["getting-there"].buttons.element(boundBy: 1)
            if bike.waitForExistence(timeout: 10) { bike.tap() } else { dump(app, "missing-getting-there") }
        }
        // The scene's words before the shot; a launch that settled elsewhere goes again.
        var tries = 0
        while let missing = missingWords(app, scene), tries < 2 {
            tries += 1
            dump(app, "\(scene.rawValue)-words-\(tries)", fail: false)
            print("store: \(scene.rawValue) try \(tries): missing \(missing)")
            app = launch(s)
            if scene == .modePicker { app.segmentedControls["getting-there"].buttons.element(boundBy: 1).tap() }
        }
        if let missing = missingWords(app, scene) { dump(app, "\(scene.rawValue)-missing \(missing)") }
        switch scene {
        case .reminder:
            waitFor(app, "remind-me", 20).tap()
            waitFor(app, "reminder-set-alert", 20)
            sleep(2)
            attach(scene.rawValue)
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
            }
            attach(scene.rawValue)
        default:
            attach(scene.rawValue)
        }
    }

    private var woodstockSkips: Set<Scene> { [.lockScreen, .bike, .modePicker] }

    /// The scene's words (`WB_STORE_EXPECT`), each in some element's label (the
    /// spoken forms: FROM speaks the caption and the journey line, the panel the
    /// answer, the footnote its own), waiting up to 10 s; the first one missing, or nil.
    private func missingWords(_ app: XCUIApplication, _ scene: Scene) -> String? {
        for word in expected[scene.rawValue] ?? [] {
            let el = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", word)).firstMatch
            if !el.waitForExistence(timeout: 10) { return word }
        }
        return nil
    }

    private lazy var expected: [String: [String]] = {
        guard let json = env["WB_STORE_EXPECT"]?.data(using: .utf8),
            let words = try? JSONDecoder().decode([String: [String]].self, from: json)
        else { return [:] }
        return words
    }()

    /// The place the previous scene left the simulator at.
    private var lastLocation: CLLocation?

    /// Launches with the run's language, clock and the scene's place, past the
    /// first-run ask, and waits until the answer is for that place.
    private func launch(_ s: Setup) -> XCUIApplication {
        let moved = lastLocation.map { $0.distance(from: s.location) > 50 } ?? true
        lastLocation = s.location
        let now = env["WB_STORE_NOW"] ?? "2026-12-08T09:28:00-08:00"
        // The journey line names the way (`25 min walk`) only for a time this
        // device learned on an earlier day (`pastDate`); a look from today alone
        // reads `25 min to the terminal`. So the first visit to each terminal and
        // way happens the day before, as a regular rider's would have.
        let key = "\(s.from ?? "-")|\(s.arguments.joined(separator: " "))"
        if s.from != nil, !s.liveClock, !learned.contains(key), let yesterday = Self.dayBefore(now) {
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

    /// `2026-12-08T09:28:00-08:00` → `2026-12-07T09:28:00-08:00`.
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
        app.launchArguments =
            ["-AppleLanguages", "(\(language))", "-AppleLocale", locale, "-WBClock", "h12"] + clock + s.arguments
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
        // `Show on Lock Screen` alone: no leave alert, so no alert banner can
        // land on the shot when the real clock reaches the leave time.
        let show = app.buttons["reminder-show-lock-screen"]
        if show.waitForExistence(timeout: 20) {
            show.tap()
        } else {
            waitFor(app, "reminder-set-alert", 5).tap()
            // Notifications: `Allow` is the alert's second button in every language.
            allowSystemAlert(preferring: 1)
        }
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
        // The Lock Screen's big clock takes the status bar's pinned time only with
        // the device in English (Spanish and Chinese drew the real time, however
        // often woken): wake it again a few times, then fail the scene, so a shot
        // with another time is never taken for the store minute (run it with
        // `WB_STORE_LOCK_NOW=live` at 9:28 instead).
        if env["WB_STORE_LOCK_NOW"] != "live", let minute = storeMinute {
            let clock = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", minute)).firstMatch
            var wakes = 0
            while !clock.waitForExistence(timeout: 3), wakes < 4 {
                wakes += 1
                XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
                sleep(3)
                XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
                sleep(3)
            }
            if !clock.exists { dump(springboard, "lock-screen-not-\(minute)") }
        }
        attach(Scene.lockScreen.rawValue)
        // Unlock for the next scene.
        XCUIDevice.shared.press(.home)
        sleep(2)
        XCUIDevice.shared.press(.home)
        sleep(2)
    }

    /// The store instant's wall-clock time as the Lock Screen draws it (`9:28`).
    private var storeMinute: String? {
        guard let now = env["WB_STORE_NOW"], now.count >= 16 else { return nil }
        let hm = String(now.dropFirst(11).prefix(5))
        return hm.hasPrefix("0") ? String(hm.dropFirst()) : hm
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

    private func dump(_ app: XCUIApplication, _ name: String, fail: Bool = true) {
        attach("debug-\(name)")
        let tree = XCTAttachment(string: app.debugDescription)
        tree.name = "debug-\(name)-tree"
        tree.lifetime = .keepAlways
        add(tree)
        if fail { XCTFail(name) }
    }

    private func attach(_ name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
