import Foundation
import Testing

@testable import WhenBoatKit

// Two Swift alignments with the Kotlin and TypeScript engines, and the source
// checks of docs/domain/travel-time.md "In memory only: how it is enforced"
// and "Interactions" (typed-only surfaces).

@Suite("From where you are: engine alignment")
struct HereAlignmentTests {
    static var scenario: [String: Any] { Fixtures.json("scenarios/here-off-segment.json") }

    static func hereSegments(_ reason: TravelOffReason, at now: Date? = nil, held: HereHold? = nil) -> [String?] {
        let sc = scenario
        let board = Fixtures.decode(DepartureBoard.self, sc["board"]!)
        let plan = Fixtures.scenarioPlan(sc)
        var here = Fixtures.here(sc["here"])!
        here.offReason = reason
        here.held = held
        let a = Engine.answer(
            board: board, now: now ?? Fixtures.date(sc["now"])!, plan: plan, here: here, deviceTimeZone: "America/Los_Angeles",
            style: .h12)
        return a.footnote.filter { $0.kind == .here }.map(\.text)
    }

    /// `no estimate from here` only for an attempt that ran and gave nothing
    /// (TypeScript `NO_ESTIMATE_REASONS`, Kotlin `saysNoEstimate`); `denied`,
    /// `approximate` and `notEstimated` say nothing, as with location off.
    @Test func noEstimateOnlyForTheListedReasons() {
        let listed: [TravelOffReason] = [.noFix, .stale, .future, .moving, .rough, .outOfArea, .noNetwork, .noRoute, .barrier, .noTable]
        for r in listed { #expect(Self.hereSegments(r) == ["no estimate from here"], "\(r)") }
        for r in [TravelOffReason.denied, .approximate, .notEstimated] { #expect(Self.hereSegments(r).isEmpty, "\(r)") }
        // Only near departure.
        #expect(Self.hereSegments(.outOfArea, at: WBTime.parse("2026-12-07T14:00:00-08:00")).isEmpty)
    }

    /// `near`, the from-here basis and the reach class take the effective
    /// departure's local date, as Kotlin and TypeScript: a just-after-midnight
    /// boat with a fresh earlier estimate before midnight departs today.
    @Test func departsTodayUsesTheEffectiveDeparture() throws {
        let sc = Fixtures.json("scenarios/here-browse-farther.json")
        var board = Fixtures.decode(DepartureBoard.self, sc["board"]!)
        let plan = Fixtures.scenarioPlan(sc)
        let i = try #require(board.sailings.firstIndex { $0.tripId == "T2010" })
        board.sailings[i].scheduledDeparture = "2026-12-08T00:05:00-08:00"
        board.sailings[i].scheduledArrival = "2026-12-08T00:30:00-08:00"
        board.sailings[i].predictedDeparture = "2026-12-07T23:58:00-08:00"
        board.sailings[i].predictionObservedAt = "2026-12-07T23:25:00-08:00"
        let now = try #require(WBTime.parse("2026-12-07T23:30:00-08:00"))
        let band = TravelBand(loMinutes: 11, hiMinutes: 21, reachMinutes: 6, observedAt: now, confident: true)
        let held = HereHold(
            key: HereHoldKey(terminal: board.from.id, mode: .walk, typedMinutes: plan.accessMinutes), basisMinutes: 21, band: band)
        let here = Here(mode: .walk, status: .band, band: band, held: held)
        #expect(Engine.near(board: board, now: now, plan: plan))
        let a = Engine.answer(board: board, now: now, plan: plan, here: here, deviceTimeZone: "America/Los_Angeles", style: .h12)
        #expect(a.primary?.sailing.tripId == "T2010")
        #expect(a.fromHere)
        #expect(a.text.detail == "Leave here by 11:32 · 12:05 ferry")
    }
}

@Suite("From where you are: source checks")
struct HereSourceChecks {
    /// apple/
    static let apple = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
        .deletingLastPathComponent().deletingLastPathComponent()

    static func read(_ rel: String) throws -> String { try String(contentsOf: apple.appendingPathComponent(rel), encoding: .utf8) }

    static func swiftFiles(under rel: String) -> [String] {
        let root = apple.appendingPathComponent(rel)
        guard let e = FileManager.default.enumerator(at: root, includingPropertiesForKeys: nil) else { return [] }
        return e.compactMap { $0 as? URL }.filter {
            $0.pathExtension == "swift" && !$0.path.contains("/build/") && !$0.path.contains("/.build/")
        }
        .map { String($0.path.dropFirst(apple.path.count + 1)) }.sorted()
    }

    /// Code with each line's `//` comment removed, so the checks read code only.
    static func code(_ text: String) -> String {
        text.split(separator: "\n", omittingEmptySubsequences: false).map { line -> Substring in
            guard let r = line.range(of: "//") else { return line }
            return line[..<r.lowerBound]
        }.joined(separator: "\n")
    }

    /// `CLLocation` never leaves the adapter: CoreLocation is imported in one file.
    @Test func coreLocationOnlyInTheAdapter() throws {
        var importing: [String] = []
        for dir in [
            "WhenBoat", "Shared", "Woodstock", "WoodstockWidgets", "WhenBoatWidgets", "WhenBoatWatch", "WhenBoatWatchWidgets",
            "WhenBoatKit/Sources",
        ] {
            for f in Self.swiftFiles(under: dir) where try Self.code(Self.read(f)).contains("import CoreLocation") { importing.append(f) }
        }
        #expect(importing == ["WhenBoat/Services/CoreLocationProvider.swift"])
        let adapter = try Self.read("WhenBoat/Services/CoreLocationProvider.swift")
        #expect(adapter.contains("#if os(iOS)"), "iPhone and iPad only")
        for forbidden in [
            "requestAlwaysAuthorization", "allowsBackgroundLocationUpdates",
            "startMonitoringSignificantLocationChanges", "requestTemporaryFullAccuracyAuthorization", "Date()",
        ] {
            #expect(!Self.code(adapter).contains(forbidden), "\(forbidden)")
        }
    }

    /// Updates run for one ask only: `fix` starts them, `askAgain` starts them
    /// again after an error, and `finish`, which the answer, the timeout and
    /// `cancel` all go through, stops them.
    @Test func updatesRunOnlyForOneAsk() throws {
        let adapter = Self.code(try Self.read("WhenBoat/Services/CoreLocationProvider.swift"))
        func body(_ signature: String) throws -> Substring {
            let start = try #require(adapter.range(of: signature), "\(signature)")
            let end = try #require(adapter.range(of: "\n    }\n", range: start.upperBound..<adapter.endIndex), "\(signature)")
            return adapter[start.lowerBound..<end.lowerBound]
        }
        let start = "startUpdatingLocation()"
        #expect(adapter.components(separatedBy: start).count - 1 == 2)
        let ask = try body("func fix(accuracy: LocationAccuracy, timeout: Duration, early:")
        #expect(ask.contains(start) && ask.contains("Task.sleep(for: timeout)"))
        #expect(try body("private func askAgain(").contains(start))
        #expect(try body("didUpdateLocations").contains("askOnce(asked)"), "a cached reading may be the only one")
        #expect(try body("private func askOnce(").contains("requestLocation()"))
        #expect(try body("private func finish(").contains("manager.stopUpdatingLocation()"))
        #expect(try body("func cancel()").contains("finish(nil)"))
    }

    /// No persistence or log path in the location code (travel-time.md "In memory only").
    @Test func noPersistenceOrLogsInTheLocationCode() throws {
        let files = [
            "WhenBoatKit/Sources/WhenBoatKit/HereController.swift", "WhenBoatKit/Sources/WhenBoatKit/HereController+Trip.swift",
            "WhenBoatKit/Sources/WhenBoatKit/HereLocation.swift",
            "WhenBoatKit/Sources/WhenBoatKit/Travel.swift", "WhenBoatKit/Sources/WhenBoatKit/TravelBundle.swift",
            "WhenBoat/Services/CoreLocationProvider.swift", "WhenBoat/Views/TimingSettingsSection.swift",
        ]
        let forbidden = [
            "@SceneStorage", "@AppStorage", "NSUserActivity", "UserDefaults", "restorationIdentifier", "FileManager", "write(to",
            "NSKeyedArchiver", "Keychain", "print(", "debugPrint(", "NSLog", "os_log", "Logger", "dump(", "assert", "precondition",
            "fatalError", "URLSession", "WidgetCenter", "ActivityKit", "WCSession",
        ]
        for f in files {
            let text = Self.code(try Self.read(f))
            for word in forbidden { #expect(!text.contains(word), "\(f): \(word)") }
        }
    }

    /// The typed-only surfaces never receive `here`: widgets, complications,
    /// the watch, the Live Activity, the Mac menu bar, App Intents, Siri,
    /// Shortcuts and controls plan from settings with typed minutes.
    @Test func typedOnlySurfacesNeverTakeTheLocationState() throws {
        let dirs = [
            "Shared", "WhenBoatWidgets", "WhenBoatWatch", "WhenBoatWatchWidgets", "WoodstockWidgets", "WhenBoat/Intents",
            "Woodstock/Intents", "WhenBoat/Mac",
        ]
        let words = [
            "located(", "tripLocated(", "tripHere", "HereController", "LocationProvider", "HereFix", "HereHold", "TravelBand",
            "TravelTable", ".location",
        ]
        let here = try NSRegularExpression(pattern: #"\bhere\s*:|\.here\b|\bHere\("#)
        var checked = 0
        for dir in dirs {
            for f in Self.swiftFiles(under: dir) {
                let text = Self.code(try Self.read(f))
                for w in words { #expect(!text.contains(w), "\(f): \(w)") }
                #expect(here.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) == nil, "\(f): here")
                checked += 1
            }
        }
        #expect(checked >= 15)
        // Only the app model hands the main screen's state its `here`.
        var callers: [String] = []
        for dir in ["WhenBoat", "Woodstock", "Shared"] {
            for f in Self.swiftFiles(under: dir) where Self.code(try Self.read(f)).contains("ocated(") { callers.append(f) }
        }
        // The commute model: `tripLocated` in the app model's trip file, nowhere else.
        #expect(callers == ["WhenBoat/App/AppModel+Trip.swift"])
    }

    /// When In Use only, with the spec's purpose strings, in the two iPhone
    /// and iPad apps; no other target asks. Only WhenBoat has the `location`
    /// background mode, for a trip the rider started.
    @Test func purposeStringsAndNoBackgroundLocation() throws {
        func plist(_ rel: String) throws -> [String: Any] {
            try PropertyListSerialization.propertyList(from: Data(contentsOf: Self.apple.appendingPathComponent(rel)), format: nil)
                as! [String: Any]
        }
        let apps = [
            (
                "WhenBoat/Resources/Info.plist",
                "WhenBoat uses your location on this device to find your closest terminal, work out when you need to leave and, after you tap On my way, whether you'll make your boat. Your location stays on this device unless you turn on More exact times."
            ),
            (
                "Woodstock/Resources/Info.plist",
                "Woodstock uses your location on this device to tell which dock you're closer to and when you need to leave. Your location stays on this device unless you turn on More exact times."
            ),
        ]
        for (file, words) in apps {
            let p = try plist(file)
            #expect(p["NSLocationWhenInUseUsageDescription"] as? String == words, "\(file)")
            #expect(p["NSLocationAlwaysAndWhenInUseUsageDescription"] == nil && p["NSLocationAlwaysUsageDescription"] == nil)
            #expect(p["NSLocationDefaultAccuracyReduced"] == nil && p["NSLocationTemporaryUsageDescriptionDictionary"] == nil)
            // docs/domain/live-activity.md: WhenBoat reads location in the
            // background only during a trip the rider starts with On my way; Woodstock never (decision 13b).
            let background = ((p["UIBackgroundModes"] as? [String]) ?? []).contains("location")
            #expect(background == file.hasPrefix("WhenBoat/"), "\(file)")
            // Woodstock's Live Activity is off (decision 13a, docs/design/woodstock.md "Not in v1").
            let activities = p["NSSupportsLiveActivities"] as? Bool == true
            #expect(activities == (file.hasPrefix("WhenBoat/") || LiveFeatures.woodstockCountdown), "\(file)")
        }
        for file in [
            "WhenBoatWidgets/Info.plist", "WhenBoatWatch/Info.plist", "WhenBoatWatchWidgets/Info.plist", "WoodstockWidgets/Info.plist",
        ] {
            let p = try plist(file)
            #expect(!p.keys.contains { $0.hasPrefix("NSLocation") }, "\(file)")
        }
    }

    // MARK: On my way (docs/domain/live-activity.md)

    /// A trip's continuous updates live in the adapter only, WhenBoat only,
    /// and only `LiveTripController` (started by a rider's tap) asks for them.
    @Test func tripLocationOnlyInTheAdapterAndTheController() throws {
        let adapter = Self.code(try Self.read("WhenBoat/Services/CoreLocationProvider.swift"))
        #expect(adapter.contains("CLBackgroundActivitySession()") && adapter.contains("CLLocationUpdate.liveUpdates"))
        let ext = try #require(adapter.range(of: "extension CoreLocationProvider: TripLocationSource"))
        let only = try #require(adapter.range(of: "#if !WOODSTOCK", options: .backwards, range: adapter.startIndex..<ext.lowerBound))
        #expect(adapter[only.upperBound..<ext.lowerBound].trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, "WhenBoat only")
        #expect(adapter.range(of: "CLBackgroundActivitySession()")!.lowerBound > ext.lowerBound)
        var starting: [String] = []
        for dir in ["WhenBoat", "Shared", "Woodstock", "WoodstockWidgets", "WhenBoatWidgets", "WhenBoatWatch", "WhenBoatWatchWidgets"] {
            for f in Self.swiftFiles(under: dir) where Self.code(try Self.read(f)).contains(".startTrip(mode:") { starting.append(f) }
        }
        #expect(starting == ["WhenBoat/App/LiveTripController.swift"])
    }

    /// Opening a URL never starts a trip or location: deep links, `widgetURL`,
    /// `Link` and `onOpenURL` navigate only. No intent, widget or background
    /// path starts one either; `Stop` only ends.
    @Test func noURLOrIntentStartsATrip() throws {
        let support = Self.code(try Self.read("WhenBoat/App/AppModel+Support.swift"))
        let open = try #require(support.range(of: "func open(_ url: URL) {"))
        let body = support[open.upperBound...].prefix { $0 != "\u{0}" }
        let end = body.range(of: "\n    }\n")!.lowerBound
        let handler = String(body[..<end])
        for word in ["onMyWay", "startTrip", "liveTrips", "TripLocationSource"] {
            #expect(!handler.contains(word), "the URL handler: \(word)")
        }
        let surfaces = [
            "Shared", "WhenBoatWidgets", "WhenBoat/Intents", "Woodstock/Intents", "WhenBoat/Mac", "WhenBoatWatch", "WhenBoatWatchWidgets",
            "WoodstockWidgets",
        ]
        for dir in surfaces {
            for f in Self.swiftFiles(under: dir) {
                let text = Self.code(try Self.read(f))
                for word in ["onMyWay(", "startTrip(", "liveTrips", "tripFollow("] where text.contains(word) {
                    // The activity hands a trip's follow state to the controller; it never starts one itself.
                    #expect(f == "Shared/App/LiveActivities.swift" && word == "tripFollow(", "\(f): \(word)")
                }
            }
        }
        let stop = Self.code(try Self.read("Shared/App/LiveTripIntents.swift"))
        #expect(stop.contains("LiveActivities.stop(key: key)"))
        // The leave alert's action reaches the trip through the notification delegate only.
        #expect(support.contains("let action = response.actionIdentifier"))
        #expect(support.contains("if action == LeaveAlertCategory.onMyWay {"))
        // None starts from a saved place: refused where every button's tap lands, by the alert's own trip for the alert's.
        #expect(Self.code(try Self.read("WhenBoat/App/LiveTripController.swift")).contains("guard !starting, !fromPlace else"))
        #expect(Self.code(try Self.read("WhenBoat/App/AppModel+Live.swift")).contains("fromPlace: r.fromPlace == true"))
    }

    /// `On my way`, from the panel and the reminder sheet, is a look that
    /// counts as a pick (commute-model.md "When a look is recorded"), once the trip runs.
    @Test func aStartedTripIsALookThatCountsAsAPick() throws {
        let live = Self.code(try Self.read("WhenBoat/App/AppModel+Live.swift"))
        for name in ["func startPanelTrip(", "func startTrip("] {
            let start = try #require(live.range(of: name), "\(name)")
            let rest = live[start.upperBound...]
            let body = rest[..<(try #require(rest.range(of: "\n    }\n")).lowerBound)]
            #expect(body.contains("let started = await liveTrips.onMyWay("), "\(name)")
            #expect(body.contains("if started { alertSetForTrip("), "\(name)")
        }
    }

    /// Every presentation (Lock Screen, watch, compact, minimal, expanded)
    /// draws the fallback once the content is stale: none reads the content
    /// without that branch.
    @Test func everyPresentationHasAStaleBranch() throws {
        let views = Self.code(
            try Self.read("Shared/Widgets/CatchLiveActivity.swift") + "\n" + Self.read("Shared/Widgets/LiveButton.swift"))
        #expect(views.components(separatedBy: "shown(stale: context.isStale)").count - 1 >= 3)
        #expect(!views.contains("context.state.face"), "the content itself, without the stale branch")
        #expect(views.contains("LiveLockScreenOrWatch(context: context)"))
        #expect(views.contains("let face = s.shown(stale: context.isStale)"))
        #expect(views.contains(".supplementalActivityFamilies([.small])"))
    }

    /// Every presentation that writes a clock time or a timer also carries the
    /// tags (`Demo timetable`, `Times in Pacific Time`): the Lock Screen and
    /// the expanded island draw them, the watch too; compact and minimal show
    /// `DEMO`; VoiceOver hears them with the compact timer (invariant 6).
    /// The tags never truncate, and the Lock Screen's text scales with Dynamic
    /// Type (only the island's compact and minimal keep fixed sizes).
    @Test func everyPresentationMarksDemoAndZone() throws {
        let views = Self.code(
            try Self.read("Shared/Widgets/CatchLiveActivity.swift") + "\n" + Self.read("Shared/Widgets/LiveButton.swift"))
        func body(_ name: String) throws -> Substring {
            let start = try #require(views.range(of: "struct \(name): View"))
            let rest = views[start.upperBound...]
            let end = rest.range(of: "\nstruct ")?.lowerBound ?? rest.endIndex
            return rest[..<end]
        }
        #expect(try body("LiveLockScreen").contains("LiveTags(face: face)"))
        #expect(try body("LiveBody").contains("if island, !face.tags.isEmpty"), "the expanded island")
        #expect(try body("LiveWatch").contains("LiveTags(face: face)"))
        #expect(try body("LiveCompactLeading").contains("face.isDemo"))
        #expect(try body("LiveMinimal").contains("face.isDemo"))
        #expect(try body("LiveCompactTimer").contains("LiveSpoken"))
        #expect(views.contains("static func withTags("))
        let tags = try body("LiveTags")
        #expect(!tags.contains("lineLimit(1)") && !tags.contains("minimumScaleFactor"), "a tag never truncates")
        for name in ["LiveLockScreen", "LiveBody", "LiveBigRow", "LiveLineText", "LiveButton", "LiveBar"] {
            #expect(!(try body(name)).contains("helvetica(fixed: 1"), "\(name): a fixed text size")
        }
    }

    /// The Lock Screen's button beside `lines[1]` (tags on the route row) is
    /// never inside an element VoiceOver ignores: the words are one element
    /// on the line that carries them, and the button is its own. Whether
    /// VoiceOver reaches it on a device's Lock Screen is probe P18
    /// (docs/domain/live-activity.md).
    @Test func theLockScreenButtonIsReachableWithVoiceOver() throws {
        let views = Self.code(
            try Self.read("Shared/Widgets/CatchLiveActivity.swift") + "\n" + Self.read("Shared/Widgets/LiveButton.swift"))
        let start = try #require(views.range(of: "struct LiveBody: View"))
        let rest = views[start.upperBound...]
        let body = rest[..<(rest.range(of: "\nstruct ")?.lowerBound ?? rest.endIndex)]
        #expect(!body.contains("accessibilityElement(children: .ignore)"), "no ignored group around the button's row")
        #expect(body.contains(".liveWords([face.spoken, way.map(LiveSpoken.way)]"))
        #expect(body.contains("if buttonBelow {"))
    }

    /// The trip's location state stays in memory: never logged, stored or put in the activity.
    @Test func noPersistenceOrLogsInTheTripCode() throws {
        let files = [
            "WhenBoat/App/LiveTripController.swift", "WhenBoatKit/Sources/WhenBoatKit/LiveTripRun.swift",
            "WhenBoatKit/Sources/WhenBoatKit/HereController+Live.swift", "WhenBoatKit/Sources/WhenBoatKit/LiveActivityRun.swift",
        ]
        let forbidden = [
            "@SceneStorage", "@AppStorage", "NSUserActivity", "UserDefaults", "FileManager", "write(to", "NSKeyedArchiver", "Keychain",
            "print(", "debugPrint(", "NSLog", "os_log", "Logger", "dump(", "URLSession", "WCSession",
        ]
        for f in files {
            let text = Self.code(try Self.read(f))
            for word in forbidden { #expect(!text.contains(word), "\(f): \(word)") }
        }
        // The activity's content state holds the engine's words and follow state, never a band or the pending "can't".
        let state = Self.code(try Self.read("WhenBoatKit/Sources/WhenBoatKit/LiveActivityRun.swift"))
        let fields = state[state.range(of: "public struct LiveActivityState")!.lowerBound...].prefix(900)
        for word in ["LiveHere", "LiveBand", "LiveMemory", "HereFix", "TravelBand"] { #expect(!fields.contains(word), "\(word)") }
    }
}
