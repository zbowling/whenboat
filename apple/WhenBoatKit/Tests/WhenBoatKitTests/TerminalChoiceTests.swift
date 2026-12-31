import XCTest

@testable import WhenBoatKit

/// The terminal pickers' order and destinations (`TerminalChoice`), on a catalog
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
}
