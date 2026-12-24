import Foundation

/// Where the Live boats map opens when it knows where the rider is
/// (service/fixtures/live-map/cases.json).
public struct LiveOpening: Sendable, Equatable {
    /// The rider's closest dock, or both of a one-route app's.
    public var docks: [String]
    /// The middle of the docks, never the rider: the 2D map asks for the tiles around it.
    public var lat: Double
    public var lon: Double
    /// Half the width and height of the 2D view.
    public var reachKm: Double

    private static let kmNorth = 111.24
    private static let kmEast = 87.84
    /// The 2D view's sizes, in coarse steps, so its tiles tell only roughly how far from the dock the rider is.
    private static let reaches = [1.0, 2, 4, 8, 16]
    /// How far out in the view the rider may be.
    private static let within = 0.9

    /// The 2D view's height and width, in degrees.
    public var span: (lat: Double, lon: Double) { (2 * reachKm / Self.kmNorth, 2 * reachKm / Self.kmEast) }

    /// The rider and their closest dock, or nil to open as usual.
    /// Flow: docs/flows/live-boats.md#open-on-the-rider-and-their-dock
    public static func of(lat: Double, lon: Double, terminals: [LiveTerminal], bothDocks: Bool = false) -> Self? {
        let away = { (t: LiveTerminal) in hypot((t.lat - lat) * kmNorth, (t.lon - lon) * kmEast) }
        let near = terminals.filter { $0.kind != "yard" }.min { (away($0), $0.id) < (away($1), $1.id) }
        guard let near else { return nil }
        let docks = bothDocks ? terminals : [near]
        let middle = { (xs: [Double]) in ((xs.min() ?? 0) + (xs.max() ?? 0)) / 2 }
        let center = (lat: middle(docks.map(\.lat)), lon: middle(docks.map(\.lon)))
        let out = max(abs(lat - center.lat) * kmNorth, abs(lon - center.lon) * kmEast)
        guard let reach = reaches.dropFirst(bothDocks ? 0 : 1).first(where: { out <= within * $0 }) else { return nil }
        return Self(docks: docks.map(\.id), lat: center.lat, lon: center.lon, reachKm: reach)
    }
}
