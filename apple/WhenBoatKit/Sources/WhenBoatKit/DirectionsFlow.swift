import Foundation
import Observation

// The main screen's directions button (docs/design/directions.md), the part
// the apps share: where it goes (`DirectionsTarget`), which map apps the
// device has (`InstalledMapApps`, through one injected probe), and a tap
// (`DirectionsFlow`: open, or ask `Open directions in` and remember the
// pick). The links, modes and words are `Directions`' (pinned by
// service/fixtures/directions/cases.json). Nothing here opens an app: the
// app hands `open` the link (MapKit or a URL), and tests hand it a fake.

extension Directions {
    /// Each terminal's access points from the travel table, by the table's own
    /// keys (a `slug@source` entry is only ever read by that exact id, which no
    /// catalog terminal has). Read once; the table itself can then go.
    public static func layers(_ table: TravelTable) -> [String: DirectionsLayers] {
        table.terminals.mapValues {
            DirectionsLayers(walk: $0.walk.pointsE6, drive: $0.drive.pointsE6, bike: $0.bike?.pointsE6 ?? [])
        }
    }
}

/// The FROM terminal of the trip on screen, as a directions tap needs it.
public struct DirectionsTarget: Hashable, Sendable {
    /// The terminal's full name: the button's label and Apple Maps' item name.
    public var terminal: String
    /// The way of getting to FROM as the mode row shows it (`AppModel.shownGettingThere(from:)`); an unknown id walks.
    public var gettingThere: String
    public var point: DirectionsPoint

    public init(terminal: String, gettingThere: String, point: DirectionsPoint) {
        self.terminal = terminal
        self.gettingThere = gettingThere
        self.point = point
    }

    /// The target for `terminalId`, or nil (no button): no table loaded, or
    /// the table has no entry or no point for that terminal.
    public init?(terminalId: String, name: String, gettingThere: String, layers: [String: DirectionsLayers]?) {
        guard let point = Directions.point(layers?[terminalId], gettingThere: gettingThere) else { return nil }
        self.init(terminal: name, gettingThere: gettingThere, point: point)
    }

    /// What a tap opens in `app`; nil when that app can't route this way (Waze off Drive).
    public func link(_ app: DirectionsApp) -> DirectionsLink? {
        Directions.link(app: app, gettingThere: gettingThere, point: point, name: terminal)
    }
}

/// Which map apps besides Apple Maps the device has. Read through one probe
/// (the app's `canOpenURL`, deprecated in iOS 27 but working: one type, one
/// place to change), at each tap and when Settings appears; never stored.
public struct InstalledMapApps: Hashable, Sendable {
    /// The `LSApplicationQueriesSchemes` WhenBoat and Woodstock declare, for detection only.
    /// Not called by the app: a test checks both Info.plists against it.
    public static let querySchemes = ["comgooglemaps", "waze"]

    public var googleMaps: Bool
    public var waze: Bool

    public init(googleMaps: Bool = false, waze: Bool = false) {
        self.googleMaps = googleMaps
        self.waze = waze
    }

    /// Only Apple Maps (the Mac; a device with neither app).
    public static let appleMapsOnly = Self()

    /// What `canOpen` says about each app's scheme (`comgooglemaps://`, `waze://`).
    public static func probe(_ canOpen: (URL) -> Bool) -> Self {
        func has(_ scheme: String) -> Bool { URL(string: "\(scheme)://").map(canOpen) ?? false }
        return Self(googleMaps: has("comgooglemaps"), waze: has("waze"))
    }

    /// Debug `-WBMapApps`: `none`, or apps joined by commas (`googleMaps,waze`).
    /// Nil for anything else, so a typo never fakes a device.
    public static func parse(_ text: String) -> Self? {
        let words = text.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
        if words == ["none"] { return .appleMapsOnly }
        var out = Self()
        for w in words {
            switch w {
            case "googleMaps": out.googleMaps = true
            case "waze": out.waze = true
            default: return nil
            }
        }
        return words.isEmpty ? nil : out
    }
}

/// A directions tap on iPhone, iPad and the Mac. `asks` is false on the Mac:
/// Apple Maps only, no sheet, nothing saved. On iPhone and iPad a tap opens
/// the one app there is, or the saved one, or asks (`Directions.tap`); a pick
/// is saved, then opened; Cancel saves nothing.
@MainActor
@Observable
public final class DirectionsFlow {
    /// The sheet's apps while `Open directions in` shows; nil otherwise.
    public private(set) var asking: [DirectionsApp]?
    /// The apps as last read (each tap, and `refresh`).
    public private(set) var installed: InstalledMapApps
    /// Each terminal's access points from the travel table, read once
    /// (`loadLayers`); nil until then, empty when there is no table.
    public private(set) var layers: [String: DirectionsLayers]?
    @ObservationIgnored private var loading = false

    @ObservationIgnored private let asks: Bool
    @ObservationIgnored private let probe: () -> InstalledMapApps
    @ObservationIgnored private let saved: () -> String?
    @ObservationIgnored private let save: (DirectionsApp) -> Void
    @ObservationIgnored private let open: (DirectionsLink) -> Void
    /// The target the sheet was asked for.
    @ObservationIgnored private var pending: DirectionsTarget?

    public init(
        asks: Bool, probe: @escaping () -> InstalledMapApps, saved: @escaping () -> String?,
        save: @escaping (DirectionsApp) -> Void, open: @escaping (DirectionsLink) -> Void
    ) {
        self.asks = asks
        self.probe = asks ? probe : { .appleMapsOnly }
        self.saved = saved
        self.save = save
        self.open = open
        self.installed = asks ? probe() : .appleMapsOnly
    }

    /// Reads the points once, off the main thread; `read` returns an empty
    /// map for no table (no button, and no second try this launch).
    public func loadLayers(_ read: @escaping @Sendable () -> [String: DirectionsLayers]) {
        guard layers == nil, !loading else { return }
        loading = true
        Task.detached(priority: .utility) { [weak self] in
            let found = read()
            await self?.keep(found)
        }
    }

    private func keep(_ found: [String: DirectionsLayers]) {
        layers = found
        loading = false
    }

    /// Reads the installed apps again (Settings appears, the app comes back).
    public func refresh() {
        let now = probe()
        if now != installed { installed = now }
    }

    /// What a tap on `target` would do now: open one app, or ask.
    public func what(_ target: DirectionsTarget) -> DirectionsTap {
        guard asks else { return .open(.appleMaps) }
        return Directions.tap(
            saved: saved(), gettingThere: target.gettingThere, googleMaps: installed.googleMaps, waze: installed.waze)
    }

    /// The button's accessibility label and hint (`Opens Google Maps`, or `Choose a map app`).
    public func words(_ target: DirectionsTarget, lang: String) -> (label: String, hint: String) {
        let app: DirectionsApp? =
            switch what(target) {
            case .open(let app): app
            case .ask: nil
            }
        return Directions.words(terminal: target.terminal, app: app, lang: lang)
    }

    /// A tap: the apps are read again, then one opens or the sheet shows.
    public func tap(_ target: DirectionsTarget) {
        refresh()
        switch what(target) {
        case .open(let app):
            openLink(target, app)
        case .ask(let apps):
            pending = target
            asking = apps
        }
    }

    /// The sheet's pick: saved, then opened.
    public func pick(_ app: DirectionsApp) {
        guard let target = pending, asking?.contains(app) == true else { return dismiss() }
        dismiss()
        save(app)
        openLink(target, app)
    }

    /// Cancel, or the sheet went away: nothing saved, nothing opened.
    public func dismiss() {
        pending = nil
        if asking != nil { asking = nil }
    }

    private func openLink(_ target: DirectionsTarget, _ app: DirectionsApp) {
        // Waze routes only a drive; `Directions.tap` never offers it otherwise.
        if let link = target.link(app) ?? target.link(.appleMaps) { open(link) }
    }

    /// Settings → `Directions open in`: the apps after `Ask next time`, or nil to hide the row.
    public var settingsChoices: [DirectionsApp]? {
        asks ? Directions.settingsChoices(googleMaps: installed.googleMaps, waze: installed.waze) : nil
    }
}
