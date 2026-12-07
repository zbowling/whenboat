import XCTest

@testable import WhenBoatKit

/// The terminal pickers' order and selection (`TerminalChoice`), on a catalog
/// shaped like the two-operator one: sorted by id, the Ferry Building going
/// everywhere, and every Golden Gate Ferry terminal going only to it.
final class TerminalChoiceTests: XCTestCase {
    private func terminal(_ id: String, _ name: String, _ destinations: [String]) -> Terminal {
        Terminal(
            id: id, name: name, shortName: name, operator: "x", operators: nil, url: nil, wheelchairBoarding: nil,
            destinations: destinations)
    }

    /// In the catalog's order, by id.
    private var catalog: [Terminal] {
        [
            terminal("alameda-seaplane", "Alameda Seaplane Lagoon Ferry Terminal", ["sf-ferry-building"]),
            terminal("larkspur", "Larkspur Ferry Terminal", ["sf-ferry-building"]),
            terminal("main-street-alameda", "Main Street Alameda Ferry Terminal", ["oakland", "sf-ferry-building"]),
            terminal("oakland", "Oakland Ferry Terminal", ["main-street-alameda", "sf-ferry-building"]),
            terminal("pier-41", "Pier 41 Ferry Terminal", []),
            terminal("sausalito", "Sausalito Ferry Landing", ["sf-ferry-building"]),
            terminal(
                "sf-ferry-building", "San Francisco Ferry Building",
                ["alameda-seaplane", "larkspur", "main-street-alameda", "oakland", "sausalito"]),
        ]
    }

    func testPickersListByNameNotById() {
        XCTAssertEqual(
            TerminalChoice.byName(catalog).map(\.id),
            ["alameda-seaplane", "larkspur", "main-street-alameda", "oakland", "pier-41", "sf-ferry-building", "sausalito"])
        // Code units, never a locale: capitals before lower case.
        let odd = [terminal("a", "angel boats", []), terminal("z", "Zephyr Ferry", [])]
        XCTAssertEqual(TerminalChoice.byName(odd).map(\.name), ["Zephyr Ferry", "angel boats"])
    }

    func testDestinationsAreTheListedOnesByName() {
        XCTAssertEqual(TerminalChoice.destinations(from: "larkspur", in: catalog).map(\.id), ["sf-ferry-building"])
        XCTAssertEqual(
            TerminalChoice.destinations(from: "sf-ferry-building", in: catalog).map(\.id),
            ["alameda-seaplane", "larkspur", "main-street-alameda", "oakland", "sausalito"])
        XCTAssertEqual(TerminalChoice.destinations(from: "pier-41", in: catalog), [])
        XCTAssertEqual(TerminalChoice.destinations(from: "nowhere", in: catalog), [])
        XCTAssertEqual(TerminalChoice.destinations(from: "", in: catalog), [])
    }

    /// The bug this pins: San Francisco → Alameda Seaplane on screen, From
    /// changed to Larkspur. To used to stay `alameda-seaplane` behind a blank
    /// row, and Show departures gave `No boats today` for a pair nobody runs.
    func testChoosingLarkspurSelectsItsOnlyDestination() {
        XCTAssertEqual(TerminalChoice.destination("alameda-seaplane", from: "larkspur", in: catalog), "sf-ferry-building")
        XCTAssertEqual(TerminalChoice.destination("", from: "sausalito", in: catalog), "sf-ferry-building")
    }

    func testADestinationFromStillServesIsKept() {
        XCTAssertEqual(TerminalChoice.destination("oakland", from: "main-street-alameda", in: catalog), "oakland")
        XCTAssertEqual(TerminalChoice.destination("larkspur", from: "sf-ferry-building", in: catalog), "larkspur")
    }

    /// Several destinations and none of them the current one: nothing is
    /// chosen, so the row asks and nothing can be shown or saved.
    func testSeveralDestinationsAndAStaleOneLeavesNothingChosen() {
        XCTAssertEqual(TerminalChoice.destination("alameda-seaplane", from: "oakland", in: catalog), "")
        XCTAssertEqual(TerminalChoice.destination("sf-ferry-building", from: "sf-ferry-building", in: catalog), "")
        XCTAssertEqual(TerminalChoice.destination("oakland", from: "pier-41", in: catalog), "")
    }

    /// A terminal the catalog doesn't hold (a saved one that is gone, or no
    /// catalog yet) changes nothing: the editor keeps what was saved.
    func testAnUnknownFromChangesNothing() {
        XCTAssertEqual(TerminalChoice.destination("oakland", from: "old-pier-9", in: catalog), "oakland")
        XCTAssertEqual(TerminalChoice.destination("oakland", from: "larkspur", in: []), "oakland")
    }
}
