import Foundation
import Testing

@testable import WhenBoatKit

// The directions button's shared part (docs/design/directions.md, "Tests to
// add with the screens"): the point from the shipped table, the installed
// apps through a fake probe, a tap (one app opens, more ask, a pick saves,
// Cancel doesn't), the Settings row's apps, the stored choice, and source
// checks that no glance surface has the button and only WhenBoat and
// Woodstock declare the query schemes. Nothing here opens an app: `open`
// is a fake that records the link.

@Suite("Directions: the flow")
@MainActor
struct DirectionsFlowTests {
    /// A flow over a fake device: `apps` installed, `saved` the stored choice.
    @MainActor final class Device {
        var apps: InstalledMapApps
        var saved: String?
        var probes = 0
        var opened: [DirectionsLink] = []

        init(_ apps: InstalledMapApps = .appleMapsOnly, saved: String? = nil) {
            self.apps = apps
            self.saved = saved
        }

        func flow(asks: Bool = true) -> DirectionsFlow {
            DirectionsFlow(
                asks: asks,
                probe: { [self] in
                    probes += 1
                    return apps
                },
                saved: { [self] in saved }, save: { [self] in saved = $0.rawValue },
                open: { [self] in opened.append($0) })
        }
    }

    static let ferryBuilding = DirectionsTarget(
        terminal: "San Francisco Ferry Building", gettingThere: "walk", point: DirectionsPoint(latE6: 37_794_760, lonE6: -122_392_200))

    static func target(_ way: String) -> DirectionsTarget {
        var t = ferryBuilding
        t.gettingThere = way
        return t
    }

    @Test func onlyAppleMapsOpensItAndSavesNothing() {
        let d = Device()
        let flow = d.flow()
        flow.tap(Self.ferryBuilding)
        #expect(flow.asking == nil)
        #expect(d.saved == nil)
        #expect(d.opened.map(\.app) == [.appleMaps])
        #expect(d.opened.first?.mode == .walking)
        #expect(d.opened.first?.name == "San Francisco Ferry Building")
        #expect(d.opened.first?.url == nil)
    }

    @Test func anotherAppAsksAndThePickIsSavedThenOpened() {
        let d = Device(InstalledMapApps(googleMaps: true))
        let flow = d.flow()
        flow.tap(Self.target("bike"))
        #expect(flow.asking == [.appleMaps, .googleMaps])
        #expect(d.opened.isEmpty)
        flow.pick(.googleMaps)
        #expect(flow.asking == nil)
        #expect(d.saved == "googleMaps")
        #expect(
            d.opened.map(\.url) == ["https://www.google.com/maps/dir/?api=1&destination=37.794760%2C-122.392200&travelmode=bicycling"])
        // The next tap opens the saved app without asking.
        flow.tap(Self.target("bike"))
        #expect(flow.asking == nil)
        #expect(d.opened.count == 2)
    }

    @Test func cancelSavesAndOpensNothing() {
        let d = Device(InstalledMapApps(googleMaps: true))
        let flow = d.flow()
        flow.tap(Self.ferryBuilding)
        flow.dismiss()
        #expect(flow.asking == nil)
        #expect(d.saved == nil)
        #expect(d.opened.isEmpty)
        // A pick after Cancel (a stale sheet) does nothing either.
        flow.pick(.googleMaps)
        #expect(d.saved == nil && d.opened.isEmpty)
    }

    @Test func wazeOnlyForADrive() {
        let d = Device(InstalledMapApps(waze: true))
        let flow = d.flow()
        // Walking: Waze isn't a choice, so Apple Maps opens at once.
        flow.tap(Self.ferryBuilding)
        #expect(d.opened.map(\.app) == [.appleMaps])
        flow.tap(Self.target("drive"))
        #expect(flow.asking == [.appleMaps, .waze])
        flow.pick(.waze)
        #expect(d.saved == "waze")
        #expect(d.opened.last?.url == "https://waze.com/ul?ll=37.794760%2C-122.392200&navigate=yes")
        // Saved Waze, another way: Apple Maps (no Google Maps), nothing asked or saved.
        flow.tap(Self.target("other"))
        #expect(flow.asking == nil && d.saved == "waze")
        #expect(d.opened.last?.app == .appleMaps && d.opened.last?.mode == .transit)
    }

    @Test func aLeftoverAutoWalks() {
        let d = Device(InstalledMapApps(googleMaps: true, waze: true), saved: "googleMaps")
        let flow = d.flow()
        flow.tap(Self.target("auto"))
        #expect(d.opened.last?.url?.hasSuffix("travelmode=walking") == true)
        #expect(flow.choicesFor(Self.target("auto")) == [.appleMaps, .googleMaps])
    }

    @Test func aSavedAppThatWentAwayAsksAgain() {
        let d = Device(InstalledMapApps(googleMaps: true, waze: true), saved: "waze")
        let flow = d.flow()
        d.apps = InstalledMapApps(googleMaps: true)
        // Each tap reads the apps again.
        flow.tap(Self.target("drive"))
        #expect(flow.asking == [.appleMaps, .googleMaps])
        // A value another build wrote is nothing saved.
        let other = Device(InstalledMapApps(googleMaps: true), saved: "mapquest")
        let f2 = other.flow()
        f2.tap(Self.ferryBuilding)
        #expect(f2.asking == [.appleMaps, .googleMaps])
    }

    @Test func theMacOpensAppleMapsWithoutAsking() {
        let d = Device(InstalledMapApps(googleMaps: true, waze: true), saved: "googleMaps")
        let flow = d.flow(asks: false)
        flow.tap(Self.target("drive"))
        #expect(flow.asking == nil)
        #expect(d.opened.map(\.app) == [.appleMaps] && d.opened.first?.mode == .driving)
        #expect(d.probes == 0)
        #expect(flow.settingsChoices == nil)
        #expect(flow.words(Self.ferryBuilding, lang: "en").hint == "Opens Apple Maps")
    }

    @Test func theWordsFollowWhatATapDoes() {
        let d = Device(InstalledMapApps(googleMaps: true))
        let flow = d.flow()
        #expect(flow.words(Self.ferryBuilding, lang: "en") == ("Directions to San Francisco Ferry Building", "Choose a map app"))
        d.saved = "googleMaps"
        #expect(flow.words(Self.ferryBuilding, lang: "en").hint == "Opens Google Maps")
        #expect(flow.words(Self.ferryBuilding, lang: "es").hint == "Abre Google Maps")
        let alone = Device().flow()
        #expect(alone.words(Self.ferryBuilding, lang: "zh-Hant").hint == "開啟 Apple 地圖")
    }

    @Test func settingsRowOnlyWithAnotherApp() {
        let d = Device()
        let flow = d.flow()
        #expect(flow.settingsChoices == nil)
        d.apps = InstalledMapApps(googleMaps: true, waze: true)
        // Read when Settings appears, not cached from launch.
        flow.refresh()
        #expect(flow.settingsChoices == [.appleMaps, .googleMaps, .waze])
    }

    /// The table's points are read once, off the main thread; none (no table) is an empty map, never read again.
    @Test func thePointsAreReadOnce() async throws {
        final class Reads: @unchecked Sendable {
            let lock = NSLock()
            var count = 0
            var onMain = false
        }
        let reads = Reads()
        let flow = Device().flow()
        #expect(flow.layers == nil)
        let read: @Sendable () -> [String: DirectionsLayers] = {
            reads.lock.withLock {
                reads.count += 1
                reads.onMain = reads.onMain || Thread.isMainThread
            }
            return [:]
        }
        flow.loadLayers(read)
        flow.loadLayers(read)
        for _ in 0..<200 where flow.layers == nil { try await Task.sleep(for: .milliseconds(5)) }
        #expect(flow.layers == [:])
        flow.loadLayers(read)
        try await Task.sleep(for: .milliseconds(20))
        #expect(reads.lock.withLock { reads.count } == 1)
        #expect(!reads.lock.withLock { reads.onMain })
    }

    @Test func theProbeAsksForEachScheme() {
        var asked: [String] = []
        let apps = InstalledMapApps.probe {
            asked.append($0.absoluteString)
            return $0.scheme == "waze"
        }
        #expect(asked == ["comgooglemaps://", "waze://"])
        #expect(apps == InstalledMapApps(googleMaps: false, waze: true))
        #expect(InstalledMapApps.querySchemes == ["comgooglemaps", "waze"])
    }

    @Test func debugMapAppsParse() {
        #expect(InstalledMapApps.parse("none") == .appleMapsOnly)
        #expect(InstalledMapApps.parse("googleMaps") == InstalledMapApps(googleMaps: true))
        #expect(InstalledMapApps.parse("googleMaps,waze") == InstalledMapApps(googleMaps: true, waze: true))
        #expect(InstalledMapApps.parse("") == nil)
        #expect(InstalledMapApps.parse("mapquest") == nil)
    }
}

extension DirectionsFlow {
    /// The sheet's apps a tap on `target` would ask with (nil: it opens one).
    func choicesFor(_ target: DirectionsTarget) -> [DirectionsApp]? {
        if case .ask(let apps) = Directions.tap(
            saved: nil, gettingThere: target.gettingThere, googleMaps: installed.googleMaps, waze: installed.waze)
        {
            return apps
        }
        return nil
    }
}

@Suite("Directions: the point and the stored choice")
struct DirectionsTargetTests {
    static func shipped() throws -> TravelTable {
        let dir = HereSourceChecks.apple.appendingPathComponent("WhenBoat/Resources/Travel")
        return try #require(
            TravelTable.load(
                deflate: dir.appendingPathComponent("sfbay-travel.deflate"), sidecar: dir.appendingPathComponent("sfbay-travel.json")))
    }

    @Test func theShippedTableGivesEachWayItsPoint() throws {
        let layers = Directions.layers(try Self.shipped())
        func point(_ id: String, _ way: String) -> DirectionsPoint? {
            DirectionsTarget(terminalId: id, name: id, gettingThere: way, layers: layers)?.point
        }
        // The Ferry Building's own entry (Bay Ferry's gates), never Golden Gate Ferry's `@` one.
        #expect(point("sf-ferry-building", "walk") == DirectionsPoint(latE6: 37_794_760, lonE6: -122_392_200))
        #expect(point("sf-ferry-building", "drive") == DirectionsPoint(latE6: 37_794_535, lonE6: -122_392_109))
        #expect(point("sf-ferry-building", "auto") == point("sf-ferry-building", "walk"))
        // Woodstock's docks are in it too.
        #expect(point("jack-london-water-shuttle", "walk") != nil && point("alameda-bohol-circle", "bike") != nil)
        // Treasure Island and Tiburon's 21 Main Street are in it since tt-261205-d59d4878.
        #expect(point("treasure-island", "walk") != nil && point("tiburon-21-main", "walk") != nil)
        // A terminal the table lacks gets no button.
        #expect(point("not-a-terminal", "walk") == nil)
        #expect(DirectionsTarget(terminalId: "oakland", name: "Oakland", gettingThere: "walk", layers: nil) == nil)
    }

    @Test func demoModeHasPointsForEveryDemoTerminal() throws {
        for network in [DemoData.Network.bay, .waterShuttle] {
            let table = try #require(DemoTravel.table(network))
            let layers = Directions.layers(table)
            for t in DemoData.catalog(network) where DemoTravel.points[t.id] != nil {
                #expect(DirectionsTarget(terminalId: t.id, name: t.name, gettingThere: "walk", layers: layers) != nil, "\(t.id)")
            }
        }
    }

    @Test func theChoiceIsStoredOnlyWhenSaved() throws {
        var s = UserSettings()
        #expect(s.directionsApp == nil)
        let none = String(data: SettingsCodec.encode(s), encoding: .utf8) ?? ""
        #expect(!none.contains("directionsApp"))
        s.directionsApp = "googleMaps"
        let back = try JSONDecoder.wb.decode(UserSettings.self, from: SettingsCodec.encode(s))
        #expect(back.directionsApp == "googleMaps")
        // An older blob (no key) reads as ask next time; a value of the wrong type too.
        let old = try JSONDecoder.wb.decode(UserSettings.self, from: Data(#"{"schemaVersion":4}"#.utf8))
        #expect(old.directionsApp == nil)
        let odd = try JSONDecoder.wb.decode(UserSettings.self, from: Data(#"{"schemaVersion":4,"directionsApp":3}"#.utf8))
        #expect(odd.directionsApp == nil)
    }
}

@Suite("Directions: source checks")
struct DirectionsSourceChecks {
    typealias Src = HereSourceChecks

    /// The main screen only: no widget, complication, Live Activity, watch,
    /// intent, control or Mac menu-bar file mentions directions.
    @Test func noGlanceSurfaceHasTheButton() throws {
        let dirs = [
            "Shared", "WhenBoatWidgets", "WhenBoatWatch", "WhenBoatWatchWidgets", "WoodstockWidgets", "WhenBoat/Intents",
            "Woodstock/Intents", "WhenBoat/Mac",
        ]
        var checked = 0
        for dir in dirs {
            for f in Src.swiftFiles(under: dir) {
                let text = Src.code(try Src.read(f))
                for w in ["Directions", "directions", "MKMapItem", "openInMaps"] { #expect(!text.contains(w), "\(f): \(w)") }
                checked += 1
            }
        }
        #expect(checked >= 15)
        // The menu-bar popover (`showsJourney` false) passes none.
        let screen = Src.code(try Src.read("WhenBoat/Views/ClockScreen.swift"))
        #expect(screen.contains("directions: showsJourney ? model.directionsControl(s) : nil"))
    }

    /// One place asks the system which map apps there are, and one opens them;
    /// neither passes the rider's position (no origin in any link).
    @Test func oneProbeOneOpenerNoPosition() throws {
        var probing: [String] = []
        for dir in ["WhenBoat", "Woodstock", "Shared"] {
            for f in Src.swiftFiles(under: dir) where Src.code(try Src.read(f)).contains("canOpenURL") { probing.append(f) }
        }
        #expect(probing == ["WhenBoat/Services/DirectionsOpener.swift"])
        for f in ["WhenBoat/Services/DirectionsOpener.swift", "WhenBoat/App/AppModel+Directions.swift"] {
            let text = Src.code(try Src.read(f))
            for w in ["location.", "tripHere", "HereFix", "journey", "saddr", "origin", "print(", "Logger", "URLSession"] {
                #expect(!text.contains(w), "\(f): \(w)")
            }
        }
    }

    /// `LSApplicationQueriesSchemes` in WhenBoat's and Woodstock's Info.plist
    /// only, exactly the schemes the probe asks about.
    @Test func querySchemesOnlyInTheTwoApps() throws {
        func plist(_ rel: String) throws -> [String: Any] {
            let data = try Data(contentsOf: Src.apple.appendingPathComponent(rel))
            return try #require(try PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any])
        }
        for app in ["WhenBoat/Resources/Info.plist", "Woodstock/Resources/Info.plist"] {
            #expect(try plist(app)["LSApplicationQueriesSchemes"] as? [String] == InstalledMapApps.querySchemes, "\(app)")
        }
        for other in [
            "WhenBoatWidgets/Info.plist", "WhenBoatWatch/Info.plist", "WhenBoatWatchWidgets/Info.plist", "WoodstockWidgets/Info.plist",
        ] {
            #expect(try plist(other)["LSApplicationQueriesSchemes"] == nil, "\(other)")
        }
        // Woodstock compiles the flow and the opener.
        let spec = try Src.read("project.yml")
        #expect(spec.contains("- path: WhenBoat/App/AppModel+Directions.swift"))
        #expect(spec.contains("- path: WhenBoat/Services/DirectionsOpener.swift"))
    }
}
