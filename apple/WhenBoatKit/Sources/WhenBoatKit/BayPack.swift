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

    static let format = 2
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
    /// The light at each height of the sun, lowest first (`BayLight`).
    public var light: [BayLight.Step] = []
    /// The paints that shine after dark.
    public var glow: [Glow] = []
    /// The kinds of lamp, and where each model has them: x, y and z of each in turn.
    var lamps: [String: Lamp] = [:]
    var lit: [String: [String: [Double]]] = [:]
    /// The scanned city, and the parts its blocks cut the land into. Without it the land's file is one glTF model.
    public var city: BayCity?

    public struct Glow: Decodable, Sendable, Equatable {
        var paint: String
        public var kind: Int
        /// Linear red, green and blue.
        public var color: SIMD3<Double> { BayLight.color(paint) ?? .zero }
    }

    struct Lamp: Decodable, Sendable, Equatable {
        var color: String
        var size: Double
        var power: Double
    }

    /// A model's lamps, eight numbers each: its place, its color as shown, its power and its size, in the model's own metres.
    public func lights(of model: String) -> [Float] {
        // The land's and the bridge's are in thousandths of the table's metres.
        let by = model == land || model.hasPrefix(BayCity.bridge) ? 0.001 : 1
        return (lit[model] ?? [:]).sorted { $0.key < $1.key }.flatMap { kind, at -> [Float] in
            guard let lamp = lamps[kind], let c = BayLight.shown(lamp.color) else { return [] }
            return stride(from: 0, to: at.count, by: 3).flatMap { i in
                [at[i] * by, at[i + 1] * by, at[i + 2] * by, c.x, c.y, c.z, lamp.power, lamp.size * by].map(Float.init)
            }
        }
    }

    /// The pack an index describes, or nil when any of it is wrong. Fields it doesn't know are ignored.
    /// Flow: docs/flows/live-boats.md#use-the-newest-3d-models
    public static func read(_ data: Data) -> Self? {
        guard let index = try? JSONDecoder().decode(Index.self, from: data), index.format == format else { return nil }
        let pack = Self(
            revision: index.revision, land: index.land, files: index.files, layers: index.layers ?? [:], boats: index.boats ?? [:],
            hulls: index.hulls ?? [:], docks: index.docks ?? [], headings: index.headings ?? [:], places: index.places ?? [],
            light: index.light ?? [], glow: index.glow ?? [], lamps: index.lamps ?? [:], lit: index.lit ?? [:], city: index.city)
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
        var light: [BayLight.Step]?
        var glow: [Glow]?
        var lamps: [String: Lamp]?
        var lit: [String: [String: [Double]]]?
        var city: BayCity?
    }

    private var valid: Bool {
        revision > 0 && PackFile.valid(files)
            && [land, Self.fallback, Self.ring].allSatisfy { files[$0] != nil }
            && land != Self.fallback && land != Self.ring
            && boats.values.allSatisfy { !$0.isEmpty && $0 != land && $0 != Self.ring }
            && hulls.values.allSatisfy { $0.metres > 0 && $0.beam > 0 }
            && docks.allSatisfy(\.valid)
            && places.allSatisfy { !$0.id.isEmpty && !$0.name.isEmpty && Self.onEarth($0.lat, $0.lon) }
            && light.allSatisfy(\.valid) && zip(light, light.dropFirst()).allSatisfy { $0.sun < $1.sun }
            && glow.allSatisfy { BayLight.color($0.paint) != nil }
            && lamps.values.allSatisfy { BayLight.color($0.color) != nil && $0.size > 0 }
            && lit.values.allSatisfy { $0.values.allSatisfy { $0.count.isMultiple(of: 3) } }
            && city?.valid(files) != false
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
