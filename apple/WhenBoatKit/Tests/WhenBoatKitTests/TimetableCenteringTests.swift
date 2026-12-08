import Foundation
import Testing

@testable import WhenBoatKit
@testable import WhenBoatUI

// The full timetable's own scroll area (`TimetableCentering`): which row it
// centers, that a tick or new data never moves it, that it follows the next
// boat until the rider scrolls, that the rider's scroll is kept, and that a
// new trip centers again.
@Suite struct TimetableCenteringTests {
    private let sfAlameda = TimetableCentering.Key(from: "sf", to: "alameda")
    private let alamedaSF = TimetableCentering.Key(from: "alameda", to: "sf")

    @Test func theRowIsTheAnswersBoat() {
        let ids = ["5:20", "6:05", "7:00"]
        // A boat still in port that can't be made sits above the answer's.
        #expect(TimetableCentering.target(ids: ids, selected: "6:05", focused: nil) == "6:05")
        // A tapped alert's sailing wins while the list shows it.
        #expect(TimetableCentering.target(ids: ids, selected: "6:05", focused: "7:00") == "7:00")
        #expect(TimetableCentering.target(ids: ids, selected: "6:05", focused: "gone") == "6:05")
        // No answer (nothing left to leave for today): the first row still to leave.
        #expect(TimetableCentering.target(ids: ids, selected: nil, focused: nil) == "5:20")
        #expect(TimetableCentering.target(ids: [], selected: nil, focused: nil) == nil)
    }

    /// The demo at 5:12 PM: the 5:20 is still in port (`past leave time`) and
    /// leads the list; the answer is the 6:05, and that's the row centered.
    @Test func theDemoCentersTheSixOhFiveNotTheFirstRow() throws {
        let state = try TrackDemo.state("07T17:12:00")
        let now = try #require(WBTime.parse("2026-12-07T17:12:00-08:00"))
        let rows = state.rows(limit: nil, armed: [], now: now)
        #expect(rows.prefix(2).map(\.departure) == ["5:20", "6:05"])
        let target = TimetableCentering.target(
            ids: rows.map(\.sailing.id), selected: rows.first(where: \.selected)?.sailing.id, focused: nil)
        #expect(rows.first { $0.sailing.id == target }?.departure == "6:05")
    }

    @Test func itCentersOnOpenWithoutAGlide() {
        var c = TimetableCentering()
        #expect(c.update(key: sfAlameda, target: "6:05") == .init(id: "6:05", animated: false))
    }

    @Test func aTickOrNewDataWithTheSameBoatNeverMovesIt() {
        var c = TimetableCentering()
        _ = c.update(key: sfAlameda, target: "5:20")
        #expect(c.update(key: sfAlameda, target: "5:20") == nil)
        #expect(c.update(key: sfAlameda, target: "5:20") == nil)
    }

    /// The web board's rule too: untouched, the list follows the next boat.
    @Test func untouchedItGlidesOnWhenTheBoatSails() {
        var c = TimetableCentering()
        _ = c.update(key: sfAlameda, target: "5:20")
        #expect(c.update(key: sfAlameda, target: "6:05") == .init(id: "6:05", animated: true))
        #expect(c.update(key: sfAlameda, target: "6:05") == nil)
        #expect(c.isCentering("6:05"))
    }

    @Test func onceScrolledTheBoatSailingDoesntPullItBack() {
        var c = TimetableCentering()
        _ = c.update(key: sfAlameda, target: "5:20")
        c.riderScrolled()
        #expect(!c.isCentering("5:20"))
        #expect(c.update(key: sfAlameda, target: "6:05") == nil)
    }

    @Test func aNewTripCentersAgainWithAGlide() {
        var c = TimetableCentering()
        _ = c.update(key: sfAlameda, target: "6:05")
        c.riderScrolled()
        #expect(c.update(key: alamedaSF, target: "5:35") == .init(id: "5:35", animated: true))
        // And back: a new key again, even though it was centered before.
        #expect(c.update(key: sfAlameda, target: "6:05") == .init(id: "6:05", animated: true))
    }

    @Test func aTappedAlertCentersItsSailing() {
        var c = TimetableCentering()
        _ = c.update(key: sfAlameda, target: "6:05")
        c.riderScrolled()
        let focused = TimetableCentering.Key(from: "sf", to: "alameda", focused: "7:00")
        #expect(c.update(key: focused, target: "7:00")?.id == "7:00")
    }

    /// Rows not there yet (the timetable still loading): it centers when they
    /// arrive, unless the rider has scrolled meanwhile.
    @Test func itWaitsForRowsButNotPastTheRidersScroll() {
        var waiting = TimetableCentering()
        #expect(waiting.update(key: sfAlameda, target: nil) == nil)
        #expect(waiting.update(key: sfAlameda, target: "6:05") == .init(id: "6:05", animated: false))

        var scrolled = TimetableCentering()
        _ = scrolled.update(key: sfAlameda, target: nil)
        scrolled.riderScrolled()
        #expect(scrolled.update(key: sfAlameda, target: "6:05") == nil)
        // The trip changing still centers.
        #expect(scrolled.update(key: alamedaSF, target: "5:35")?.id == "5:35")
    }
}
