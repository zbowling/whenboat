import Foundation
import Testing

@testable import WhenBoatKit

/// The question about a typed address (docs/domain/address-search.md): what it holds, and what is made of the answer.
@Suite("Asking for an address") struct PlaceSearchTests {
    private func sent(_ text: String) throws -> [String: String] {
        let base = try #require(URL(string: "https://api.test"))
        let req = PlaceSearch.request(base: base, region: "sfbay", text)
        #expect(req.httpMethod == "POST")
        #expect(req.url?.absoluteString == "https://api.test/v1/regions/sfbay/search")
        return try JSONDecoder().decode([String: String].self, from: try #require(req.httpBody))
    }

    @Test func sendsTheTextInTheBodyAndNothingElse() throws {
        #expect(try sent("1355 \"mark\"") == ["text": "1355 \"mark\""])
        #expect(try sent(String(repeating: "a", count: 500)) == ["text": String(repeating: "a", count: 120)])
        // The service counts code points: an e and its accent are two.
        #expect(try sent(String(repeating: "e\u{301}", count: 61))["text"]?.unicodeScalars.count == 120)
    }

    @Test func readsWhatItFindsAndLeavesOutWhatItCannot() {
        let body = """
            {"apiVersion":1,"region":"sfbay","attribution":"© them","results":[
            {"kind":"planet","name":"Mars","detail":"","lat":1,"lon":1},
            {"kind":"place","name":"","detail":"","lat":1,"lon":1},
            {"kind":"place","name":"Far","detail":"","lat":1,"lon":900},
            {"kind":"near","name":"40 Grant Avenue","detail":"San Francisco","lat":37.7873,"lon":-122.4048}]}
            """
        let place = FoundPlace(kind: .near, name: "40 Grant Avenue", detail: "San Francisco", latE6: 37_787_300, lonE6: -122_404_800)
        #expect(PlaceSearch.reply(status: 200, Data(body.utf8)) == .found([place], attribution: "© them"))
        #expect(place.rough)
        #expect(!"\(place)".contains("Grant"), "a place never prints itself into a log")
    }

    @Test func namesAPlaceByTheWordsThatFitAndNeverByAnotherNumber() {
        func named(_ name: String, _ kind: FoundPlace.Kind = .address) -> String {
            FoundPlace(kind: kind, name: name, detail: "", latE6: 0, lonE6: 0).placeName
        }
        #expect(named("2263 Santa Clara Avenue") == "2263 Santa Clara Avenue")
        #expect(named("2020 Martin Luther King Jr Way") == "2020 Martin Luther King")
        #expect(named(String(repeating: "a", count: 30)) == String(repeating: "a", count: 24))
        #expect(named("1323 Market Street", .near).isEmpty)
    }

    @Test func tellsNoSearchHereFromNotNow() {
        #expect(PlaceSearch.reply(status: 404, Data()) == .noSearch)
        for status in [400, 429, 503] { #expect(PlaceSearch.reply(status: status, Data()) == .down) }
        #expect(PlaceSearch.reply(status: 200, Data("<html>".utf8)) == .down)
    }
}
