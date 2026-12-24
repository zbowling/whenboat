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
    /// A number a boat is known by: `400`, `people`.
    public struct BoatFigure: Hashable, Sendable, Identifiable {
        /// `people`, `bikes` or `knots`.
        public var id: String
        public var value: String
        public var unit: String
    }

    /// A boat's facts in words. Nil, or no figure, for what isn't known.
    public struct BoatFactsLabel: Hashable, Sendable {
        /// The capacity under every boat: `400 people · 50 bikes`.
        public var line: String?
        public var figures: [BoatFigure]
        /// `Hydrus class, in service since 2019`.
        public var about: String?
        /// What its name means.
        public var name: String?

        /// Nothing to say of the picked boat.
        public var isEmpty: Bool { figures.isEmpty && about == nil && name == nil }
    }

    /// A boat's facts in Live boats: its capacity in one line, and the picked
    /// boat's figures, class and year, and what its name means. A name this
    /// build has no words for is left out.
    /// Pinned by service/fixtures/labels `boatFacts`.
    ///
    /// Flow: docs/flows/live-boats.md#say-what-the-boat-is
    public static func boatFacts(_ f: BoatFacts, lang: String = "en") -> BoatFactsLabel {
        var line: String?
        if let people = f.people, let bikes = f.bikes {
            line = L10n.tr(lang, "boatFact.line", ["people": String(people), "bikes": String(bikes)])
        }
        let numbers: [(String, Int?)] = [("people", f.people), ("bikes", f.bikes), ("knots", f.knots)]
        let about: String? =
            switch (f.class, f.since) {
            case (let hull?, let since?):
                L10n.tr(lang, "boatFact.classSince", ["class": hull, "year": String(since)])
            case (let hull?, nil): L10n.tr(lang, "boatFact.class", ["class": hull])
            case (nil, let since?): L10n.tr(lang, "boatFact.since", ["year": String(since)])
            case (nil, nil): nil
            }
        return BoatFactsLabel(
            line: line,
            figures: numbers.compactMap { id, n in
                n.map { BoatFigure(id: id, value: String($0), unit: L10n.tr(lang, "boatFact.unit.\(id)")) }
            },
            about: about,
            name: f.name.flatMap { try? L10n.lookup(lang, "boatFact.name.\($0)") })
    }
}
