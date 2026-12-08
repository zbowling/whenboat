import CryptoKit
import Foundation

// Where the apps get the travel table (docs/domain/travel-time.md, "Where it
// ships"): the real one bundled in the iPhone and iPad apps
// (`WhenBoat/Resources/Travel/`, copied there by `npm run travel -- ship`),
// or demo mode's synthetic one. Loaded lazily, only when the switch is on,
// and kept in memory. Without a table the estimate is off (`noTable`, which
// near departure says `no estimate from here`), never an error.

extension TravelTable {
    /// The sidecar's checks: the `.deflate`'s SHA-256 and size.
    struct Sidecar: Decodable {
        struct File: Decodable {
            var sha256: String
            var bytes: Int
        }
        struct Files: Decodable { var deflate: File }
        var apiVersion: Int
        var region: String
        var version: String
        var files: Files
    }

    /// The table shipped in `bundle` (`{region}-travel.deflate` beside its
    /// sidecar `{region}-travel.json`), or nil: none bundled yet, a sidecar
    /// whose checksum or size doesn't match, an unknown format, another
    /// region, or a synthetic table (production never ships one).
    public static func bundled(in bundle: Bundle, region: String = "sfbay") -> Self? {
        guard let deflate = bundle.url(forResource: "\(region)-travel", withExtension: "deflate"),
            let sidecar = bundle.url(forResource: "\(region)-travel", withExtension: "json")
        else { return nil }
        return load(deflate: deflate, sidecar: sidecar, region: region)
    }

    /// `bundled`'s checks on any two files (a Debug acceptance run may point
    /// at a freshly built table).
    public static func load(deflate: URL, sidecar: URL, region: String = "sfbay") -> Self? {
        guard let data = try? Data(contentsOf: deflate), let side = try? Data(contentsOf: sidecar),
            let s = try? JSONDecoder().decode(Sidecar.self, from: side),
            s.region == region, s.apiVersion == supportedApiVersion,
            s.files.deflate.bytes == data.count,
            s.files.deflate.sha256 == SHA256.hash(data: data).map({ String(format: "%02x", $0) }).joined(),
            let table = decode(deflated: data),
            table.region == region, table.version == s.version, !table.synthetic
        else { return nil }
        return table
    }
}

/// Demo mode's travel table and location: a synthetic, smooth field around
/// each demo terminal (no water, no barriers; `synthetic: true`, so every
/// band it gives says `Demo travel times`), and a made-up demo position
/// (`Demo location`). Never mixed with real data, never shipped as a file.
public enum DemoTravel {
    /// Made-up access points for the demo terminals, in microdegrees. Only
    /// the demo's synthetic table uses them.
    static let points: [String: [Int]] = [
        "sf-ferry-building": [37_795_500, -122_393_700],
        "alameda-seaplane": [37_776_400, -122_295_900],
        "main-street-alameda": [37_790_200, -122_294_800],
        "oakland": [37_794_900, -122_279_300],
        "harbor-bay": [37_735_900, -122_257_600],
        "alameda-bohol-circle": [37_791_500, -122_288_900],
        "jack-london-water-shuttle": [37_794_400, -122_277_000],
    ]

    /// About 1.7 km from the demo San Francisco terminal: farther than the
    /// demo commute's 15 minutes' walk, so the screenshot instant shows
    /// `Leave here by`.
    public static let bayLocation = InjectedLocationProvider.Spec.at(latE6: 37_780_000, lonE6: -122_396_000, accuracyMeters: 10)
    /// About 1 km south of the demo Alameda dock: farther than Woodstock's
    /// demo 8 minutes.
    public static let waterShuttleLocation = InjectedLocationProvider.Spec.at(
        latE6: 37_782_000, lonE6: -122_288_900, accuracyMeters: 10)

    public static func location(_ network: DemoData.Network) -> InjectedLocationProvider.Spec {
        network == .bay ? bayLocation : waterShuttleLocation
    }

    static let e6PerKm = [8994, 11381]

    /// The synthetic table for `network`'s terminals.
    public static func table(_ network: DemoData.Network) -> TravelTable? {
        var terminals: [String: Any] = [:]
        for t in DemoData.catalog(network) {
            guard let p = points[t.id] else { continue }
            terminals[t.id] = terminal(p)
        }
        let doc: [String: Any] = [
            "apiVersion": TravelTable.supportedApiVersion, "region": "sfbay", "version": "tt-demo-1", "synthetic": true,
            "license": ["name": "ODbL-1.0", "url": "https://opendatacommons.org/licenses/odbl/1-0/"],
            "attribution": TravelConstants.attributionText, "attributionUrl": TravelConstants.attributionUrl,
            "notice": "Synthetic demo travel times, not real data.", "terminals": terminals,
        ]
        return (try? JSONSerialization.data(withJSONObject: doc)).flatMap(TravelTable.decode(json:))
    }

    /// One terminal: walk 64 × 64 cells of about 125 m, drive 80 × 80 of about
    /// 500 m, bike 64 × 64 of about 250 m, centred on the point. Walk: `lo`
    /// the straight line less half a cell's diagonal, `hi` a quarter longer
    /// plus a full diagonal (units of 50 m). Drive: about 40 km/h at 0.7 for
    /// the reach, about 20 km/h with the straight line a third longer for `hi`
    /// (minutes). Bike, the pipeline's cell rule on a made-up ride
    /// (travel-time.md "Format (bike)"): `lo` 25 km/h on the straight line
    /// less a minute, `hi` about 16 km/h with the straight line 30 % longer,
    /// times the hill factor 1.5, plus 150 s (minutes), and one minute to
    /// wheel the bike aboard.
    static func terminal(_ p: [Int]) -> [String: Any] {
        func layer(step: [Int], size: Int, value: (Double) -> (lo: Int, hi: Int)) -> [String: Any] {
            let origin = [p[0] - size / 2 * step[0], p[1] - size / 2 * step[1]]
            var lo = [UInt8](), hi = [UInt8]()
            for row in 0..<size {
                for col in 0..<size {
                    let lat = Double(origin[0]) + (Double(row) + 0.5) * Double(step[0])
                    let lon = Double(origin[1]) + (Double(col) + 0.5) * Double(step[1])
                    let dy = (lat - Double(p[0])) / Double(e6PerKm[0]) * 1000
                    let dx = (lon - Double(p[1])) / Double(e6PerKm[1]) * 1000
                    let v = value((dx * dx + dy * dy).squareRoot())
                    let ok = v.hi <= 253
                    lo.append(ok ? UInt8(v.lo) : TravelLayer.noEstimate)
                    hi.append(ok ? UInt8(v.hi) : TravelLayer.noEstimate)
                }
            }
            return [
                "pointsE6": [p], "originE6": origin, "stepE6": step, "rows": size, "cols": size, "unit": step == walkStep ? 50 : 1,
                "lo": Data(lo).base64EncodedString(), "hi": Data(hi).base64EncodedString(),
            ]
        }
        let walk = layer(step: walkStep, size: 64) { d in
            (Int((max(0, d - 90) / 50).rounded(.down)), Int(((d * 1.25 + 180) / 50).rounded(.up)))
        }
        let drive = layer(step: [4497, 5691], size: 80) { d in
            let km = d / 1000
            return (max(0, Int((km * 1.05).rounded(.down)) - 1), Int((km * 4).rounded(.up)) + 1)
        }
        let bike = layer(step: bikeStep, size: 64) { d in
            let ride = d * 1.3 / (16_000.0 / 60)
            return (max(0, Int((d / (25_000.0 / 60)).rounded(.down)) - 1), Int((1.5 * ride + 2.5).rounded(.up)))
        }
        return [
            "e6PerKm": e6PerKm, "dropOffMinutes": 2, "parkAndWalkMinutes": 8, "approachDelayMinutes": 0, "crossingDelayMinutes": 0,
            "bikeBoardingMinutes": 1, "walk": walk, "drive": drive, "bike": bike,
        ]
    }

    static let walkStep = [1125, 1423]
    static let bikeStep = [2249, 2845]
}
