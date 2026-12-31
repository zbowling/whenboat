import XCTest

/// Helpers for the UI tests of both apps (WoodstockUITests compiles this file). A test class adopts the
/// protocol to get them: a class that keeps its own version of one would clash with an extension of XCTestCase.
@MainActor
protocol UITestSupport: XCTestCase {}

extension UITestSupport {
    /// `TEST_RUNNER_WB_SHOT_SUFFIX` (e.g. `-dark`) names a second run's screenshots.
    func attach(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name + (ProcessInfo.processInfo.environment["WB_SHOT_SUFFIX"] ?? "")
        shot.lifetime = .keepAlways
        add(shot)
    }

    func element(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    @discardableResult
    func expect(_ app: XCUIApplication, _ text: String, timeout: TimeInterval = 10) -> XCUIElement {
        let el = element(app, text)
        if !el.waitForExistence(timeout: timeout) {
            attach(app, "missing")
            let tree = XCTAttachment(string: app.debugDescription)
            tree.lifetime = .keepAlways
            add(tree)
            XCTFail("missing: \(text)")
        }
        return el
    }

    /// The answer panel: one element whose label starts with `text`.
    func answer(_ app: XCUIApplication, _ text: String) -> XCUIElement {
        let el = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", text)).firstMatch
        if !el.waitForExistence(timeout: 10) {
            attach(app, "missing")
            XCTFail("missing: \(text)")
        }
        return el
    }

    /// Scrolls the Settings form until `el` can be tapped.
    @discardableResult
    func scrollTo(_ app: XCUIApplication, _ el: XCUIElement) -> XCUIElement {
        for _ in 0..<10 where !(el.exists && el.isHittable) { app.swipeUp() }
        XCTAssertTrue(el.exists && el.isHittable, "scrolled to \(el)")
        return el
    }

    /// The largest text sizes put what is under the answer below the first screenful.
    func scroll(_ app: XCUIApplication, to element: XCUIElement) {
        for _ in 0..<12 where !element.isHittable { app.swipeUp(velocity: .slow) }
    }
}

/// The directions tests of both apps (docs/design/directions.md).
@MainActor
protocol DirectionsTestSupport: UITestSupport {
    static var demoLocation: String { get }

    func launch(_ extra: [String]) -> XCUIApplication
}

extension DirectionsTestSupport {
    func directions(_ app: XCUIApplication) -> XCUIElement {
        let b = app.buttons["directions"]
        if !b.waitForExistence(timeout: 10) {
            add(XCTAttachment(string: app.debugDescription))
            XCTFail("no directions button")
        }
        return b
    }

    func choice(_ app: XCUIApplication, _ name: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@ AND identifier != 'directions'", name)).firstMatch
    }

    /// `count` links opened so far, the last beginning `prefix` (`DirectionsOpenedMarker`).
    func opened(_ app: XCUIApplication, _ count: Int, _ prefix: String) {
        let marker = app.descendants(matching: .any)["directions-opened"]
        let want = "\(count): \(prefix)"
        let done = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label BEGINSWITH %@", want), object: marker)
        if XCTWaiter.wait(for: [done], timeout: 5) != .completed { XCTFail("opened \(marker.label), not \(want)") }
    }

    /// The button after FROM, the sheet, on the You line, and the Settings row.
    func directionsScreenshots() throws {
        guard let lang = ProcessInfo.processInfo.environment["WB_SHOT_LANG"] else { throw XCTSkip("screenshots only") }
        let words = [
            "-AppleLanguages", "(\(lang))", "-AppleLocale", lang == "en" ? "en_US" : lang.replacingOccurrences(of: "-", with: "_"),
        ]
        var app = launch(["-WBMapApps", "googleMaps"] + words)
        let button = inView(app, directions(app))
        attach(app, "after-from")
        button.tap()
        sleep(1)
        attach(app, "sheet")
        app.terminate()
        app = launch(["-WBFixedLocation", Self.demoLocation, "-WBMapApps", "googleMaps"] + words)
        _ = inView(app, directions(app))
        attach(app, "you-line")
        app.terminate()
        app = launch(["-WBMapApps", "googleMaps", "-WBOpen", "settings"] + words)
        let row = app.descendants(matching: .any)["timing-directions"]
        XCTAssertTrue(app.descendants(matching: .any)["timing-buffer"].waitForExistence(timeout: 10))
        for _ in 0..<12 where !(row.exists && row.isHittable) { app.swipeUp() }
        attach(app, "settings")
    }

    /// At accessibility sizes the route follows the panel: scrolled up until the button is in the upper part of the screen.
    private func inView(_ app: XCUIApplication, _ button: XCUIElement) -> XCUIElement {
        for _ in 0..<4 where button.frame.maxY > app.frame.height * 0.7 { app.swipeUp() }
        return button
    }
}
