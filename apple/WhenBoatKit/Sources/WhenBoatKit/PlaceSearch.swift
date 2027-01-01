import Foundation

// Asks the service what the text in the address field could mean
// (docs/domain/address-search.md). A question holds the text and nothing about
// the rider, and nothing typed is kept: only the place they use is.

/// An address, a street or a place the text could mean.
public struct FoundPlace: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "FoundPlace"
    /// `near`: the closest number on that street. `street`: a point on it.
    public enum Kind: String, Sendable { case address, near, street, place }

    public var kind: Kind
    public var name: String
    /// The city; may be empty.
    public var detail: String
    public var latE6: Int
    public var lonE6: Int

    public init(kind: Kind, name: String, detail: String, latE6: Int, lonE6: Int) {
        self.kind = kind; self.name = name; self.detail = detail; self.latE6 = latE6; self.lonE6 = lonE6
    }

    /// The pin is near what they typed, not on it.
    public var rough: Bool { kind == .near || kind == .street }

    /// What the place is called until the rider names it: as many whole words as fit.
    /// The nearest number is another address, so it gives none.
    public var placeName: String {
        let longest = SavedPlace.nameLength
        guard kind != .near else { return "" }
        guard name.count > longest else { return name }
        let cut = name.prefix(longest + 1)
        return cut.lastIndex(of: " ").map { String(cut[..<$0]) } ?? String(name.prefix(longest))
    }
}

/// What the service said.
public enum SearchReply: Hashable, Sendable {
    case found([FoundPlace], attribution: String)
    /// It has no address search here.
    case noSearch
    /// Not now.
    case down
}

public enum PlaceSearch {
    /// Shorter texts aren't asked about.
    public static let shortest = 3
    public static let longest = 120
    /// The typing has to pause this long.
    public static let pause = Duration.milliseconds(200)

    private struct Question: Encodable { var text: String }

    private struct Answer: Decodable {
        struct Result: Decodable {
            var kind: String
            var name: String
            var detail: String?
            var lat: Double
            var lon: Double

            var place: FoundPlace? {
                guard let kind = FoundPlace.Kind(rawValue: kind), !name.isEmpty, abs(lat) <= 90, abs(lon) <= 180 else { return nil }
                return FoundPlace(
                    kind: kind, name: name, detail: detail ?? "", latE6: Int((lat * 1_000_000).rounded()),
                    lonE6: Int((lon * 1_000_000).rounded()))
            }
        }
        var results: [Result]
        var attribution: String?
    }

    /// The text is in the body, never in the address.
    static func request(base: URL, region: String, _ text: String) -> URLRequest {
        let url = base.appendingPathComponent("v1/regions/\(region)/search")
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        req.httpMethod = "POST"
        req.httpShouldHandleCookies = false
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        // Counted as the service counts, by code point.
        req.httpBody = try? JSONEncoder().encode(Question(text: String(text.unicodeScalars.prefix(longest))))
        return req
    }

    /// Leaves out a result it can't read.
    static func reply(status: Int, _ data: Data) -> SearchReply {
        switch status {
        case 200:
            guard let answer = try? JSONDecoder().decode(Answer.self, from: data) else { return .down }
            return .found(answer.results.compactMap(\.place), attribution: answer.attribution ?? "")
        case 404: return .noSearch
        default: return .down
        }
    }

    /// Flow: docs/flows/arrive-by.md#find-an-address
    public static func ask(base: URL, region: String, _ text: String, session: URLSession = .shared) async -> SearchReply {
        guard let (data, response) = try? await session.data(for: request(base: base, region: region, text)),
            let http = response as? HTTPURLResponse
        else { return .down }
        return reply(status: http.statusCode, data)
    }
}
