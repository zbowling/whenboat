import Foundation

/// The index of the words and settings that replace the ones built into the
/// apps (docs/domain/content-packs.md; service/fixtures/content/app.json).
/// `AppPack` on Android and service/src/lib/content/app.ts have the same rules.
public struct AppPack: ContentPack {
    static let format = 1

    public var revision: Int
    public var files: [String: PackFile]
    /// Templates by language and key, as in the engine's catalog.
    var text: [String: [String: String]]
    public var settings: FeatureSettings
    /// The rules' script, from the pack's file of that name; nil when it has none.
    var rules: String?

    /// The pack an index describes, or nil when any of it is wrong. Fields it doesn't know are ignored.
    /// Flow: docs/flows/app-content.md#use-the-newest-app-pack
    static func read(_ data: Data) -> Self? {
        guard let index = try? JSONDecoder().decode(Index.self, from: data), index.format == format, index.revision > 0,
            PackFile.valid(index.files ?? [:]), (index.text ?? [:]).values.allSatisfy({ $0.values.allSatisfy { !$0.isEmpty } })
        else { return nil }
        return Self(
            revision: index.revision, files: index.files ?? [:], text: index.text ?? [:],
            settings: FeatureSettings(index.settings ?? [:]))
    }

    private struct Index: Decodable {
        var format: Int
        var revision: Int
        var files: [String: PackFile]?
        var text: [String: [String: String]]?
        var settings: [String: SettingValue]?
    }
}

/// A setting's value in a pack.
enum SettingValue: Decodable, Equatable {
    case flag(Bool)
    case number(Int)
    /// A type or a value this build has no use for.
    case other

    init(from decoder: any Decoder) throws {
        let value = try decoder.singleValueContainer()
        if let flag = try? value.decode(Bool.self) {
            self = .flag(flag)
        } else if let number = try? value.decode(Int.self) {
            self = .number(number)
        } else {
            self = .other
        }
    }
}

/// What a pack can switch off or tune. None of it changes an answer, which the
/// widgets and the watch work out by themselves. The values here are the
/// built-in ones, and the limits are this build's own.
public struct FeatureSettings: Hashable, Sendable {
    /// The 3D map in Live boats; without it the tab has the 2D one.
    public var bay3d = true
    /// The boat likely to run a ferry (docs/flows/likely-boat.md).
    public var likelyBoat = true
    /// The parking line and lots (docs/flows/parking.md).
    public var parking = true
    /// The question after a trip.
    public var tripCheck = true
    /// The ask for a store rating (docs/flows/store-review.md), and how much use comes before it.
    public var rating = true
    public var ratingDays = 5
    public var ratingAlerts = 3

    public init() {}

    /// The built-in settings with a pack's laid over them. An unknown name, a value of another type and a number
    /// outside its limits are left out.
    /// Flow: docs/flows/app-content.md#lay-the-settings-over-the-built-in-ones
    init(_ values: [String: SettingValue]) {
        func flag(_ name: String, _ field: WritableKeyPath<Self, Bool>) {
            if case .flag(let on) = values[name] { self[keyPath: field] = on }
        }
        func number(_ name: String, _ field: WritableKeyPath<Self, Int>, _ limits: ClosedRange<Int>) {
            if case .number(let n) = values[name], limits.contains(n) { self[keyPath: field] = n }
        }
        flag("bay3d", \.bay3d)
        flag("likelyBoat", \.likelyBoat)
        flag("parking", \.parking)
        flag("tripCheck", \.tripCheck)
        flag("rating", \.rating)
        number("ratingDays", \.ratingDays, 1...60)
        number("ratingAlerts", \.ratingAlerts, 1...50)
    }
}

/// The app pack on the device (`ContentStore`).
public struct AppPackStore: Sendable {
    static let index = "app.json"
    private let store: ContentStore<AppPack>

    /// `bundled` gives a file of the app's copy, the index or `rules`; `saved` is the folder downloads are kept in.
    init(bundled: @escaping @Sendable (String) -> Data?, saved: URL) {
        store = ContentStore(
            index: Self.index, address: "app/\(AppPack.format).json", read: AppPack.read,
            bundled: bundled, saved: saved)
    }

    /// The newer of the two copies; nil when there is none.
    /// Flow: docs/flows/app-content.md#use-the-newest-app-pack
    func load() -> AppPack? { store.load(Self.open) }

    /// The copy in the app, for demo mode.
    func loadBundled() -> AppPack? { store.loadBundled(Self.open) }

    /// The pack with its script read.
    private static func open(_ pack: AppPack, _ data: (PackFile) -> Data?) -> AppPack? {
        guard let file = pack.files["rules"] else { return pack }
        guard let script = data(file).flatMap({ String(data: $0, encoding: .utf8) }) else { return nil }
        var pack = pack
        pack.rules = script
        return pack
    }

    /// Downloads the published pack when it is newer than `current`, for the next start. Returns whether it did.
    /// Flow: docs/flows/app-content.md#check-for-a-newer-app-pack
    @discardableResult
    public func update(from base: URL, current: AppPack, fetch: ContentFetch = fetchContent) async -> Bool {
        await store.update(from: base, current: current, fetch: fetch) { Self.open($0, $1) != nil }
    }
}

/// The app pack in use by this process, the app or its widgets, from when it first needs a word until it ends.
/// The watch has no copy and uses the words and settings built into it.
public enum AppContent {
    public static let store = AppPackStore(
        bundled: { name in
            for bundle in [Bundle.main, BundledTimetable.containingApp(of: .main)] {
                let url =
                    name == AppPackStore.index
                    ? bundle?.url(forResource: "app", withExtension: "json") : bundle?.url(forResource: name, withExtension: "js")
                if let url { return try? Data(contentsOf: url) }
            }
            return nil
        },
        saved: folder)
    public static let pack: AppPack? = UserDefaults.standard.bool(forKey: "WBDemo") ? store.loadBundled() : store.load()
    public static let settings = pack?.settings ?? FeatureSettings()
    /// The rules that came as a script; nil when the pack has none.
    public static let rules = pack?.rules.map { RuleScript($0) }

    /// In the App Group, where the widgets read it too.
    private static var folder: URL {
        let group = Bundle.main.object(forInfoDictionaryKey: "WBAppGroup") as? String
        let container = group.flatMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }
        let caches = container?.appendingPathComponent("Library/Caches") ?? URL.cachesDirectory
        return caches.appendingPathComponent("app-pack")
    }
}
