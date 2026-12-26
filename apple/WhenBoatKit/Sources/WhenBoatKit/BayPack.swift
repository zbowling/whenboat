import Foundation

/// The index of the 3D Bay's models and of the tables that match them
/// (docs/domain/content-packs.md; service/fixtures/content/bay.json). The copy
/// in the app and a downloaded one are read the same way. `BayPack` on Android
/// and service/src/lib/content/bay.ts have the same rules.
public struct BayPack: ContentPack, Equatable {
    /// A named dock with no terminal.
    struct Place: Sendable, Equatable, Decodable {
        var id: String
        var name: String
        var lat: Double
        var lon: Double
    }

    /// A boat's length in metres, and its beam's share of that.
    struct Hull: Sendable, Equatable, Decodable {
        var metres: Double
        var beam: Double
    }

    static let format = 1
    /// Draws a boat that has no model of its own.
    static let fallback = "ferry"
    /// The ring around the picked boat.
    public static let ring = "selection"

    public var revision: Int
    /// The file with the land and the layers on it.
    var land: String
    public var files: [String: PackFile]
    /// The zoom each of the land's layers appears at; one not listed is always drawn.
    var layers: [String: Double] = [:]
    /// A boat's name, lowercase and without `mv`, to its model.
    var boats: [String: String] = [:]
    /// Each boat model's real size.
    var hulls: [String: Hull] = [:]
    var docks: [BayBerths.Float] = []
    /// How a boat lies at each terminal, in degrees from north.
    var headings: [String: Double] = [:]
    var places: [Place] = []

    /// The pack an index describes, or nil when any of it is wrong. Fields it doesn't know are ignored.
    /// Flow: docs/flows/live-boats.md#use-the-newest-3d-models
    public static func read(_ data: Data) -> Self? {
        guard let index = try? JSONDecoder().decode(Index.self, from: data), index.format == format else { return nil }
        let pack = Self(
            revision: index.revision, land: index.land, files: index.files, layers: index.layers ?? [:], boats: index.boats ?? [:],
            hulls: index.hulls ?? [:], docks: index.docks ?? [], headings: index.headings ?? [:], places: index.places ?? [])
        return pack.valid ? pack : nil
    }

    private struct Index: Decodable {
        var format: Int
        var revision: Int
        var land: String
        var files: [String: PackFile]
        var layers: [String: Double]?
        var boats: [String: String]?
        var hulls: [String: Hull]?
        var docks: [BayBerths.Float]?
        var headings: [String: Double]?
        var places: [Place]?
    }

    private var valid: Bool {
        revision > 0 && PackFile.valid(files)
            && [land, Self.fallback, Self.ring].allSatisfy { files[$0] != nil }
            && land != Self.fallback && land != Self.ring
            && boats.values.allSatisfy { !$0.isEmpty && $0 != land && $0 != Self.ring }
            && hulls.values.allSatisfy { $0.metres > 0 && $0.beam > 0 }
            && docks.allSatisfy(\.valid)
            && places.allSatisfy { !$0.id.isEmpty && !$0.name.isEmpty && Self.onEarth($0.lat, $0.lon) }
    }

    private static func onEarth(_ lat: Double, _ lon: Double) -> Bool { abs(lat) <= 90 && abs(lon) <= 180 }

    /// The model that draws a boat.
    func model(for name: String) -> String {
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let model = boats[name.hasPrefix("mv ") ? String(name.dropFirst(3)) : name]
        return model.flatMap { files[$0] == nil ? nil : $0 } ?? Self.fallback
    }

    /// How large a boat is drawn, in table millimetres (36 m each).
    func hull(of name: String) -> BayBerths.Hull {
        hulls[model(for: name)].map { BayBerths.Hull(length: $0.metres / 36 * BayBerths.scale, beam: $0.beam) } ?? BayBerths.usual
    }
}
