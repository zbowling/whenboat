import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/boat-share/cases.json: what a rider shares from Live boats
// (docs/flows/share-a-boat.md).

@Suite("Sharing a boat")
struct BoatShareTests {
    nonisolated(unsafe) static let doc = Fixtures.json("boat-share/cases.json")
    static let origins = doc["origins"] as! [String]

    static func cases(_ key: String) -> [[String: Any]] { doc[key] as! [[String: Any]] }
    static func style(_ c: [String: Any]) -> ClockStyle { c["clock"] as? String == "h24" ? .h24 : .h12 }

    @Test func slugs() {
        #expect(!Self.cases("slugs").isEmpty)
        for c in Self.cases("slugs") { #expect(BoatShare.slug(c["name"] as! String) == c["expect"] as? String) }
    }

    @Test(arguments: Fixtures.ids(doc["cards"]))
    func card(_ id: String) throws {
        let c = Fixtures.find(Self.doc["cards"], id)
        let boat = Fixtures.decode(SharedBoat.self, c["boat"]!)
        let kind = try #require(ShareCard.Kind(rawValue: c["kind"] as! String))
        let card = try #require(
            BoatShare.card(
                boat, kind, timeZone: c["timeZone"] as! String, style: Self.style(c), origin: c["origin"] as! String,
                lang: c["lang"] as? String ?? "en"))
        #expect(card == Fixtures.decode(ShareCard.self, c["expect"]!))
        #expect(BoatShare.parse(card.url, origins: Self.origins)?.boat == BoatShare.slug(boat.name))
    }

    @Test func messages() {
        #expect(!Self.cases("messages").isEmpty)
        for c in Self.cases("messages") {
            #expect(BoatShare.message(c["caption"] as! String, url: c["url"] as! String) == c["expect"] as? String)
        }
    }

    @Test func links() {
        #expect(!Self.cases("links").isEmpty)
        for c in Self.cases("links") {
            let url = c["url"] as! String
            let want = (c["expect"] as? [String: Any]).map { Fixtures.decode(BoatLink.self, $0) }
            #expect(BoatShare.parse(url, origins: Self.origins) == want, "\(url)")
        }
    }

    @Test(arguments: Fixtures.ids(doc["trips"]))
    func trip(_ id: String) throws {
        let c = Fixtures.find(Self.doc["trips"], id)
        let got = BoatShare.trip(
            due: c["due"] as! String, place: c["place"] as! String, now: try #require(Fixtures.date(c["now"])),
            timeZone: c["timeZone"] as! String, style: Self.style(c))
        #expect(got == c["expect"] as? String)
    }

    /// An arrival only on the way to a stop still ahead, by a name that is known.
    @Test func whatCanBeShared() throws {
        let json = """
            {"id":"a","name":"Argo","lat":37.8,"lon":-122.3,"state":"underway","observedAt":"2026-12-20T16:29:00-08:00",
            "trip":{"nextStop":"oakland","nextStopScheduled":"2026-12-20T16:45:00-08:00"}}
            """
        var argo = try JSONDecoder().decode(Vessel.self, from: Data(json.utf8))
        let now = try #require(WBTime.parse(argo.observedAt))
        let names = { (id: String) -> String? in id == "oakland" ? "Oakland" : nil }
        let due = SharedBoat.Arrival(id: "oakland", place: "Oakland", due: "2026-12-20T16:45:00-08:00")
        #expect(BoatShare.shareable(argo, name: names, now: now).arrival == due)
        #expect(BoatShare.shareable(argo, name: names, now: now.addingTimeInterval(3600)).arrival == nil)
        #expect(BoatShare.shareable(argo, name: { _ in nil }, now: now).arrival == nil)
        argo.state = "docked"
        argo.at = "oakland"
        let docked = BoatShare.shareable(argo, name: names, now: now)
        #expect(docked.arrival == nil)
        #expect(docked.dock == "Oakland")
        // An event dock isn't one of the terminals.
        argo.at = nil
        argo.event = EventService(dock: "pier-48", name: "Pier 48", docked: true)
        #expect(BoatShare.shareable(argo, name: names, now: now).dock == "Pier 48")
        argo.event?.docked = false
        #expect(BoatShare.shareable(argo, name: names, now: now).dock == nil)
    }
}
