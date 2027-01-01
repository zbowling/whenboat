import Foundation

// The bends of the lines on the terminal picker's map, so a ferry's line stays
// on the water (docs/flows/terminal-picker.md). Pinned by picker/cases.json.

extension TerminalPicker {
    /// From a terminal toward the city, as latitude and longitude.
    static let lanes: [String: [[Double]]] = [
        "larkspur": [
            [37.938, -122.47],
            [37.9, -122.43],
            [37.83, -122.405],
        ],
        "vallejo": [
            [38.068, -122.245],
            [38.055, -122.29],
            [37.97, -122.4],
            [37.93, -122.428],
            [37.86, -122.395],
            [37.81, -122.387],
        ],
        "mare-island": [
            [38.085, -122.262],
            [38.068, -122.245],
            [38.055, -122.29],
            [37.97, -122.4],
            [37.93, -122.428],
            [37.86, -122.395],
            [37.81, -122.387],
        ],
        "richmond": [
            [37.895, -122.372],
            [37.84, -122.387],
        ],
        "tiburon": [
            [37.862, -122.455],
            [37.83, -122.42],
        ],
        "angel-island": [
            [37.872, -122.438],
            [37.862, -122.452],
            [37.83, -122.42],
        ],
        "sausalito": [
            [37.85, -122.46],
            [37.82, -122.42],
        ],
        "oakland": [
            [37.795, -122.3],
            [37.797, -122.335],
        ],
        "main-street-alameda": [
            [37.795, -122.3],
            [37.797, -122.335],
        ],
        "alameda-seaplane": [
            [37.77, -122.305],
            [37.768, -122.325],
        ],
        "harbor-bay": [
            [37.735, -122.28],
            [37.755, -122.34],
            [37.785, -122.378],
        ],
    ]
    /// Toward South San Francisco from the East Bay.
    static let southLane: [[Double]] = [[37.795, -122.3], [37.797, -122.335], [37.77, -122.36], [37.69, -122.355]]
    static let south = "south-san-francisco"
    static let city = ["sf-ferry-building", "pier-41", "pier-48"]

    /// The bends between two terminals, each a latitude and a longitude; none when the way is straight.
    /// Flow: docs/flows/terminal-picker.md#draw-the-ferries
    public static func lane(from: String, to: String) -> [[Double]] {
        func bends(_ end: String, _ other: String) -> [[Double]]? {
            if end == south, !city.contains(other) { return southLane }
            return city.contains(end) ? lanes[other] : nil
        }
        return bends(to, from) ?? bends(from, to)?.reversed() ?? []
    }
}
