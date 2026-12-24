import Foundation

/// `/vessels` `facts`: a boat's own facts. Nil where no source gives one.
public struct BoatFacts: Codable, Sendable, Equatable {
    public var people: Int?
    public var bikes: Int?
    /// The class it was built in (`Hydrus`).
    public var `class`: String?
    /// The year it began service on the Bay.
    public var since: Int?
    /// Its service speed.
    public var knots: Int?
    public var builder: String?
    /// What its name means: the string `boatFact.name.<name>`.
    public var name: String?

    public init(
        people: Int? = nil, bikes: Int? = nil, class: String? = nil, since: Int? = nil, knots: Int? = nil,
        builder: String? = nil, name: String? = nil
    ) {
        self.people = people
        self.bikes = bikes
        self.class = `class`
        self.since = since
        self.knots = knots
        self.builder = builder
        self.name = name
    }
}

extension Labels {
    /// One fact with its label, in the order shown.
    public struct BoatFact: Hashable, Sendable, Identifiable {
        /// `class`, `since`, `carries`, `speed`, `builder` or `name`.
        public var id: String
        public var label: String
        public var value: String
    }

    /// Statute miles in a nautical mile.
    private static let milesPerNauticalMile = 1.15078

    /// A boat's facts in Live boats: its capacity in one line, and every known
    /// fact with a label. A name this build has no words for is left out.
    /// Pinned by service/fixtures/labels `boatFacts`.
    ///
    /// Flow: docs/flows/live-boats.md#say-what-the-boat-is
    public static func boatFacts(_ f: BoatFacts, lang: String = "en") -> (line: String?, rows: [BoatFact]) {
        var capacity: [String: String]?
        if let people = f.people, let bikes = f.bikes { capacity = ["people": String(people), "bikes": String(bikes)] }
        let speed = f.knots.map {
            ["knots": String($0), "mph": String(Int((Double($0) * milesPerNauticalMile).rounded()))]
        }
        let values: [(String, String?)] = [
            ("class", f.class),
            ("since", f.since.map { L10n.tr(lang, "boatFact.since", ["year": String($0)]) }),
            ("carries", capacity.map { L10n.tr(lang, "boatFact.carries", $0) }),
            ("speed", speed.map { L10n.tr(lang, "boatFact.speed", $0) }),
            ("builder", f.builder),
            ("name", f.name.flatMap { try? L10n.lookup(lang, "boatFact.name.\($0)") }),
        ]
        return (
            capacity.map { L10n.tr(lang, "boatFact.line", $0) },
            values.compactMap { id, value in
                value.map { BoatFact(id: id, label: L10n.tr(lang, "boatFact.label.\(id)"), value: $0) }
            }
        )
    }
}
