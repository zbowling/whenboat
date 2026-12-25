import Foundation

/// The index of the 3D Bay's models and of the tables that match them
/// (docs/domain/content-packs.md; service/fixtures/content/bay.json). The copy
/// in the app and a downloaded one are read the same way. `BayPack` on Android
/// and service/src/lib/content/bay.ts have the same rules.
public struct BayPack: Sendable, Equatable {
    /// One model file, by the hash and size of its bytes.
    struct File: Sendable, Equatable, Decodable {
        var sha256: String
        var bytes: Int
    }

    /// A named dock with no terminal.
    struct Place: Sendable, Equatable, Decodable {
        var id: String
        var name: String
        var lat: Double
        var lon: Double
    }

    static let format = 1
    private static let maxFileBytes = 32 * 1024 * 1024
    /// Draws a boat that has no model of its own.
    static let fallback = "ferry"
    /// The ring around the picked boat.
    static let ring = "selection"

    /// The higher of two replaces the other.
    public var revision: Int
    /// The file with the land and the layers on it.
    var land: String
    var files: [String: File]
    /// The zoom each of the land's layers appears at; one not listed is always drawn.
    var layers: [String: Double] = [:]
    /// A boat's name, lowercase and without `mv`, to its model.
    var boats: [String: String] = [:]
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
            docks: index.docks ?? [], headings: index.headings ?? [:], places: index.places ?? [])
        return pack.valid ? pack : nil
    }

    private struct Index: Decodable {
        var format: Int
        var revision: Int
        var land: String
        var files: [String: File]
        var layers: [String: Double]?
        var boats: [String: String]?
        var docks: [BayBerths.Float]?
        var headings: [String: Double]?
        var places: [Place]?
    }

    private var valid: Bool {
        revision > 0 && files.allSatisfy { Self.valid($0.key, $0.value) }
            && [land, Self.fallback, Self.ring].allSatisfy { files[$0] != nil }
            && land != Self.fallback && land != Self.ring
            && boats.values.allSatisfy { !$0.isEmpty && $0 != land && $0 != Self.ring }
            && docks.allSatisfy {
                !$0.at.isEmpty && Self.onEarth($0.lat, $0.lon) && $0.half > 0 && $0.length > 0
                    && !$0.sides.isEmpty && $0.sides.allSatisfy { $0 == 1 || $0 == -1 }
            }
            && places.allSatisfy { !$0.id.isEmpty && !$0.name.isEmpty && Self.onEarth($0.lat, $0.lon) }
    }

    private static func valid(_ name: String, _ file: File) -> Bool {
        name.wholeMatch(of: /[a-z0-9][a-z0-9-]*/) != nil && file.sha256.wholeMatch(of: /[0-9a-f]{64}/) != nil
            && (1...maxFileBytes).contains(file.bytes)
    }

    private static func onEarth(_ lat: Double, _ lon: Double) -> Bool { abs(lat) <= 90 && abs(lon) <= 180 }

    /// The model that draws a boat.
    func model(for name: String) -> String {
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let model = boats[name.hasPrefix("mv ") ? String(name.dropFirst(3)) : name]
        return model.flatMap { files[$0] == nil ? nil : $0 } ?? Self.fallback
    }

    /// Whether a pack with this revision replaces the current one.
    static func isNewer(_ offered: Int, than current: Int) -> Bool { offered > current }

    /// The files to fetch, by hash: the ones not held.
    func needed(held: Set<String>) -> [String: File] {
        Dictionary(files.values.filter { !held.contains($0.sha256) }.map { ($0.sha256, $0) }, uniquingKeysWith: { a, _ in a })
    }
}
