import XCTest

/// The WhenBoat advisory banner (docs/domain/advisories.md): one banner above
/// the answer panel, `1 other notice` opens `Notices for this route`, ✕ dismisses on
/// this device and the next notice takes its place. The answer is unchanged.
@MainActor
final class AdvisoryBannerTests: XCTestCase {
    func testBannerListAndDismissal() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = [
            "-WBDemo", "YES", "-WBDemoFresh", "YES", "-WBFixedNow", "2026-12-07T16:48:00-08:00", "-WBClock", "h12",
            "-WBDemoAdvisory", "YES",
        ]
        app.launch()
        let first = "Demo: Seaplane boats are running every 45 minutes this evening."
        let second = "Demo: Gate E at the Ferry Building is closed. Board at Gate F."
        XCTAssertTrue(label(app, first).waitForExistence(timeout: 8), "the banner")
        XCTAssertTrue(label(app, "Leave here in 12 min").exists, "an advisory never changes the answer")
        XCTAssertFalse(label(app, second).exists, "one banner per view")
        app.buttons["1 other notice"].tap()
        XCTAssertTrue(label(app, "Notices for this route").waitForExistence(timeout: 4), "the list")
        XCTAssertTrue(label(app, second).exists, "every visible notice is listed")
        app.buttons["Done"].tap()
        app.buttons["Dismiss"].firstMatch.tap()
        XCTAssertTrue(label(app, second).waitForExistence(timeout: 4), "dismissing promotes the next notice")
        XCTAssertFalse(label(app, first).exists, "the dismissed notice is gone")
        XCTAssertFalse(app.buttons["1 other notice"].exists, "nothing more to list")
    }

    private func label(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }
}
