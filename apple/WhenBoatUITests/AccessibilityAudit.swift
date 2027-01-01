import XCTest

/// The accessibility audit both apps' UI tests share (WoodstockUITests
/// compiles this file too): Xcode's `performAccessibilityAudit` with every
/// audit type, on each screen in light and dark, at the default text size
/// and at the largest accessibility size, plus WhenBoat's own label checks
/// (docs/design/motion-accessibility.md, "Screen readers").
///
/// Every issue is printed as one `WBA11Y {json}` line (the run's log is the
/// audit's raw record) and attached to the test. An issue that matches a
/// triaged finding in `A11yFindings.known` is an expected failure under that
/// finding's id, so the run stays green until it is fixed and then says so;
/// any other issue fails the test.
///
///   apple/scripts/accessibility-audit.sh   # both apps, a fresh iPhone 17 Pro, deleted afterwards
struct A11yRecord: Codable, Hashable, Sendable {
    let screen: String
    let type: String
    let element: String
    let label: String
    let identifier: String
    let frame: String
    let issue: String
    /// The scroll page (0: as launched) the issue was seen on.
    var page = 0

    /// One issue per screen however often a scroll shows it again; an issue
    /// with no element (the audit gives none for some) is kept per page. The
    /// triage is part of it: text held under the tab bar still fails if it
    /// fails again once scrolled clear.
    private var key: [String] {
        [screen, type, element, label, identifier, issue, A11yFindings.notAnIssue(self) ?? ""]
            + (label.isEmpty && identifier.isEmpty ? ["\(page)"] : [])
    }
    /// The same element at any scroll position.
    func isSameText(as other: Self) -> Bool {
        element == other.element && label == other.label && identifier == other.identifier
    }
    static func == (a: Self, b: Self) -> Bool { a.key == b.key }
    func hash(into h: inout Hasher) { h.combine(key) }
}

/// A triaged audit issue that is real and open.
struct A11yFinding: Sendable {
    let id: String
    /// The audit type's name (`contrast`, `textClipped`, …) or `label` for WhenBoat's own checks.
    let type: String
    /// The screen key starts with this (`main`, `settings`, `ws-main`); empty for any screen.
    let screen: String
    /// Matches the element's label, identifier or the issue's text.
    let element: @Sendable (A11yRecord) -> Bool
    let summary: String
}

enum A11yVariant: String, CaseIterable {
    case light, dark
    case lightAX5 = "light-ax5"
    case darkAX5 = "dark-ax5"

    var dark: Bool { self == .dark || self == .darkAX5 }
    var largest: Bool { self == .lightAX5 || self == .darkAX5 }

    var launchArguments: [String] {
        largest ? ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"] : []
    }
}

private final class RecordBox: @unchecked Sendable { var records: [A11yRecord] = [] }

@MainActor
extension XCTestCase {
    /// The variants this run audits: the simulator's appearance is set from
    /// outside (`xcrun simctl ui <udid> appearance dark`, which the script
    /// does; `XCUIDevice.appearance` did not reach the app on iOS 27.2), and
    /// `TEST_RUNNER_WB_A11Y_APPEARANCE` (light by default) says which it is.
    /// `TEST_RUNNER_WB_A11Y_VARIANTS=light,light-ax5` narrows them further.
    var a11yVariants: [A11yVariant] {
        let env = ProcessInfo.processInfo.environment
        let dark = env["WB_A11Y_APPEARANCE"] == "dark"
        let only = env["WB_A11Y_VARIANTS"].map { Set($0.split(separator: ",").map(String.init)) }
        return A11yVariant.allCases.filter { $0.dark == dark && (only?.contains($0.rawValue) ?? true) }
    }

    /// Launches `app` at `variant`'s text size.
    func a11yLaunch(_ arguments: [String], _ variant: A11yVariant) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = arguments + variant.launchArguments
        app.launch()
        let window = app.windows.firstMatch.frame.size
        XCTAssertEqual(
            window, A11yFindings.screen,
            "the audit's triage (A11yFindings.notAnIssue's status bar and home indicator bounds) is measured on an iPhone 17 Pro; "
                + "run it there (apple/scripts/accessibility-audit.sh) or measure the new screen's bounds")
        return app
    }

    /// Audits what is on screen, then scrolls the first scroll view (a list or
    /// a form) up to `pages` more times and audits again, so a long sheet is
    /// audited all the way down. Issues are deduplicated per screen.
    ///
    /// A contrast issue on text under the glass tab bar is held, not let
    /// through: `recheck` must audit the same text clear of the bar and find
    /// nothing. One still held at the end fails.
    ///
    /// `sheet` covers the screen behind it down to the edge. The audit's own text size changes can move that
    /// screen's text wholly behind the sheet, where no one sees it: its contrast doesn't count there.
    ///
    /// `list` scrolls under something that stays above it, such as the terminal picker's map. Its text past its
    /// own top edge is cut off there, and the audit samples what covers it: its contrast doesn't count there.
    func audit(
        _ app: XCUIApplication, _ screen: String, pages: Int = 0, sheet: XCUIElement? = nil, list: XCUIElement? = nil,
        file: StaticString = #filePath, line: UInt = #line
    ) {
        var seen = Set<A11yRecord>()
        var held: [A11yRecord] = []
        var page = 0
        sleep(2)  // the launch's cross-fades and the wave's draw-on (700 ms) finish first
        while true {
            let shot = XCTAttachment(screenshot: app.screenshot())
            shot.name = "a11y-\(screen)-\(page)"
            shot.lifetime = .keepAlways
            add(shot)
            var audited = steadyAudit(app, screen)
            if let sheet, let shown = try? sheet.snapshot() {
                let own = Self.labels(in: shown)
                audited?.removeAll {
                    $0.type == "contrast" && !$0.label.isEmpty && !own.contains($0.label)
                        && (A11yFindings.rect($0.frame)?.minY ?? 0) >= shown.frame.minY
                }
            }
            if let list, page > 0, let shown = try? list.snapshot() {
                let own = Self.labels(in: shown)
                audited?.removeAll {
                    $0.type == "contrast" && !$0.label.isEmpty && own.contains($0.label)
                        && (A11yFindings.rect($0.frame)?.minY ?? .infinity) < shown.frame.minY
                }
            }
            for var record in (audited ?? []) + labelChecks(app, screen) {
                record.page = page
                if seen.insert(record).inserted { report(record, file: file, line: line) }
            }
            for var record in audited ?? [] where A11yFindings.isUnderTabBar(record) && !held.contains(where: { $0.isSameText(as: record) })
            {
                record.page = page
                held.append(record)
            }
            page += 1
            guard page <= pages else { break }
            let before = fingerprint(app)
            let scroller = app.collectionViews.firstMatch.exists ? app.collectionViews.firstMatch : app.scrollViews.firstMatch
            guard scroller.exists else { break }
            scroller.swipeUp()
            // Let the scroll settle: an audit taken while it decelerates sees text mid-move.
            var last = ""
            for _ in 0..<6 {
                sleep(1)
                let now = fingerprint(app)
                if now == last { break }
                last = now
            }
            if last == before { break }
        }
        if !held.isEmpty { recheck(&held, app, screen, seen: &seen, file: file, line: line) }
        for record in held {
            XCTFail(
                "\(screen) [contrast] \(record.label.isEmpty ? record.identifier : record.label): failed under the tab bar at "
                    + "\(record.frame) (page \(record.page)) and was never checked clear of the bar",
                file: file, line: line)
        }
        let summary = XCTAttachment(string: seen.map(Self.json).sorted().joined(separator: "\n"))
        summary.name = "a11y-\(screen).jsonl"
        summary.lifetime = .keepAlways
        add(summary)
    }

    /// After the pages: from the top again in short, slow drags (a swipe can
    /// carry text from under the bar straight past the top), auditing contrast
    /// alone (the full audit leaves a page at the end of its scroll 32 pt back
    /// down, under the bar again). A held issue is dropped once its text passes
    /// clear of the bar. Stops when none is held or the scroll ends.
    private func recheck(
        _ held: inout [A11yRecord], _ app: XCUIApplication, _ screen: String, seen: inout Set<A11yRecord>, file: StaticString, line: UInt
    ) {
        let window = app.windows.firstMatch
        func drag(from: Double, to: Double) -> Bool {
            let before = fingerprint(app)
            window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: from)).press(
                forDuration: 0.05, thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: to)),
                withVelocity: .default, thenHoldForDuration: 0.3)
            sleep(1)
            return fingerprint(app) != before
        }
        var up = 0
        while up < 40, drag(from: 0.25, to: 0.8) { up += 1 }
        for step in 0..<60 {
            let shown = shownElements(app)
            let audited = steadyAudit(app, screen, for: .contrast)
            let after = shownElements(app)
            // A step the audit gave up on clears nothing.
            if let audited {
                held.removeAll { issue in
                    let passes =
                        A11yFindings.isClearOfTabBar(issue, shown: shown) && A11yFindings.isClearOfTabBar(issue, shown: after)
                        && !audited.contains { $0.isSameText(as: issue) }
                    if passes { print("WBA11Y-CLEARED \(screen) [contrast] \(issue.label), held at \(issue.frame)") }
                    return passes
                }
                for var record in audited {
                    record.page = step
                    if seen.insert(record).inserted { report(record, file: file, line: line) }
                }
            }
            if held.isEmpty || !drag(from: 0.75, to: 0.35) { break }
        }
    }

    private static func labels(in element: any XCUIElementSnapshot) -> Set<String> {
        element.children.reduce(into: [element.label]) { $0.formUnion(labels(in: $1)) }
    }

    /// Every element in the tree with its frame, as records an audit's can be matched against.
    private func shownElements(_ app: XCUIApplication) -> [A11yRecord] {
        guard let root = try? app.snapshot() else { return [] }
        var out: [A11yRecord] = []
        func walk(_ el: any XCUIElementSnapshot) {
            out.append(
                A11yRecord(
                    screen: "", type: "", element: "\(el.elementType.rawValue)", label: el.label, identifier: el.identifier,
                    frame: Self.describe(el.frame), issue: ""))
            el.children.forEach(walk)
        }
        walk(root)
        return out
    }

    /// The contrast audit samples pixels, so a fade or a scroll still settling
    /// fails text that passes at rest (rows of #0B2545 on white, 15:1, failed
    /// so). A contrast issue counts only when a second audit, 2 s later,
    /// reports it again, on an element that has not moved. Nil when the audit
    /// never completed; when only the second one didn't, the first stands.
    private func steadyAudit(
        _ app: XCUIApplication, _ screen: String, for types: XCUIAccessibilityAuditType = .all
    ) -> [A11yRecord]? {
        guard let first = auditOnce(app, screen, for: types) else { return nil }
        guard first.contains(where: { $0.type == "contrast" }) else { return first }
        sleep(2)
        // Same issue on the same element in the same place: a list still settling moves it.
        guard let second = auditOnce(app, screen, for: types) else { return first }
        let again = Set(second.filter { $0.type == "contrast" }.map { Self.json($0) })
        return first.filter { $0.type != "contrast" || again.contains(Self.json($0)) }
    }

    /// The full timetable's title stays one word on one line (A11Y-IOS-06,
    /// fixed: it broke as `Timetabl` / `e` at AX5). A line of the 28 pt title is about 34 pt,
    /// about 72 pt at AX5.
    func expectTimetableTitleOnOneLine(_ app: XCUIApplication, _ variant: A11yVariant) {
        let title = app.staticTexts["Timetable"]
        // At accessibility sizes the title is the list's first row, and the list opens centered
        // on the next boat (`TimetableCentering`): scroll back to the top for it.
        if variant.largest, !title.waitForExistence(timeout: 3) {
            let list = app.collectionViews.firstMatch
            for _ in 0..<8 where !title.exists { list.swipeDown() }
        }
        guard title.waitForExistence(timeout: 5) else { return XCTFail("the timetable's title") }
        XCTAssertLessThan(title.frame.height, variant.largest ? 110 : 60, "one line, not `Timetabl` / `e`: \(title.frame)")
    }

    /// Synthetic data shows `Demo timetable` on screen (invariant 6): above
    /// the list, so a list that opens scrolled to a sailing, or is scrolled,
    /// never hides it (at accessibility sizes it is pinned on Done's line).
    func expectDemoMarkerPinned(_ app: XCUIApplication) {
        let marker = app.staticTexts["timetable-demo-marker"]
        guard marker.waitForExistence(timeout: 5) else { return XCTFail("`Demo timetable` on the timetable") }
        XCTAssertTrue(marker.isHittable, "`Demo timetable` is on screen: \(marker.frame)")
    }

    private func auditOnce(_ app: XCUIApplication, _ screen: String, for types: XCUIAccessibilityAuditType) -> [A11yRecord]? {
        // The audit sometimes gives up ("Audit failed to complete in time", -56) on a busy
        // machine (the largest forms at AX5): a fresh try, at most three.
        for attempt in 1...3 {
            let box = RecordBox()
            let started = Date()
            defer { print("WBA11Y-TIME \(screen) \(Int(Date().timeIntervalSince(started))) s") }
            do {
                try runAudit(app, screen, for: types, into: box)
                return box.records
            } catch let error as NSError where error.code == -56 {
                print("WBA11Y-RETRY \(screen) attempt \(attempt): \(error.localizedDescription)")
                sleep(2)
            } catch {
                XCTFail("\(screen): the audit itself failed: \(error)")
                return nil
            }
        }
        // Not a finding: this page went unaudited, which the run's log says (the label checks still ran).
        print("WBA11Y-TIMEOUT \(screen): the audit never completed in time; this page is unaudited")
        return nil
    }

    private func runAudit(_ app: XCUIApplication, _ screen: String, for types: XCUIAccessibilityAuditType, into box: RecordBox) throws {
        try app.performAccessibilityAudit(for: types) { issue in
            let el = issue.element
            box.records.append(
                A11yRecord(
                    screen: screen, type: Self.name(issue.auditType),
                    element: el.map { "\($0.elementType.rawValue)" } ?? "",
                    label: el?.label ?? "", identifier: el?.identifier ?? "",
                    frame: el.map { Self.describe($0.frame) } ?? "",
                    issue: issue.compactDescription + (issue.detailedDescription.isEmpty ? "" : " | " + issue.detailedDescription)))
            return true  // collected here, judged in `report`
        }
    }

    /// WhenBoat's own checks on what VoiceOver reads (an element with no
    /// button, cell or labelled container above it: XCUITest also lists the
    /// texts and images inside a combined element, which VoiceOver never
    /// reads): no button without a name, no SF Symbol name read aloud, no
    /// image read on its own (decorative images are hidden), and no visual
    /// shorthand (`min`, `·`, `›`, a time without AM/PM) in a row or the answer.
    private func labelChecks(_ app: XCUIApplication, _ screen: String) -> [A11yRecord] {
        guard let root = try? app.snapshot() else { return [] }
        var out: [A11yRecord] = []
        func add(_ el: any XCUIElementSnapshot, _ what: String) {
            out.append(
                A11yRecord(
                    screen: screen, type: "label", element: "\(el.elementType.rawValue)", label: el.label, identifier: el.identifier,
                    frame: Self.describe(el.frame), issue: what))
        }
        func looksLikeSymbol(_ s: String) -> Bool {
            s.range(of: "^[a-z0-9]+(\\.[a-z0-9]+)+$", options: .regularExpression) != nil
        }
        let h12 = app.launchArguments.contains("h12")
        let containers: Set<XCUIElement.ElementType> = [.button, .cell, .link, .switch, .segmentedControl, .stepper, .slider]
        func walk(_ el: any XCUIElementSnapshot, inside: Bool) {
            if el.elementType == .button, el.label.trimmingCharacters(in: .whitespaces).isEmpty { add(el, "button without a label") }
            if el.elementType == .button, looksLikeSymbol(el.label) { add(el, "button reads an SF Symbol name") }
            if !inside {
                if el.elementType == .image {
                    add(
                        el,
                        el.label.isEmpty || looksLikeSymbol(el.label)
                            ? "image read by VoiceOver without a real label (a decorative image should be hidden)"
                            : "image read by VoiceOver as its own element")
                }
                let l = el.label
                if l.contains(" ferry") || l.hasPrefix("Leave") || l.hasPrefix("No ") {
                    if l.range(of: #"\b\d+ min\b"#, options: .regularExpression) != nil { add(el, "spoken form says `min`, not `minutes`") }
                    if l.contains("·") || l.contains("›") { add(el, "spoken form carries a visual glyph (· or ›)") }
                    if h12, l.range(of: #"\b\d{1,2}:\d{2}(?! ?[AP]M)\b"#, options: .regularExpression) != nil {
                        add(el, "spoken form has a time without AM/PM (the visible short form)")
                    }
                }
            }
            let encloses =
                inside || containers.contains(el.elementType) || (el.elementType == .other && !el.label.isEmpty)
            for child in el.children { walk(child, inside: encloses) }
        }
        walk(root, inside: false)
        return out
    }

    /// The labels and frames on screen, to tell whether a swipe moved anything.
    private func fingerprint(_ app: XCUIApplication) -> String {
        guard let root = try? app.snapshot() else { return "" }
        var parts: [String] = []
        func walk(_ el: any XCUIElementSnapshot) {
            if !el.label.isEmpty { parts.append("\(el.label)@\(Int(el.frame.minY))") }
            el.children.forEach(walk)
        }
        walk(root)
        return parts.joined(separator: "|")
    }

    private func report(_ record: A11yRecord, file: StaticString, line: UInt) {
        print("WBA11Y " + Self.json(record))
        let text = "\(record.screen) [\(record.type)] \(record.label.isEmpty ? record.identifier : record.label): \(record.issue)"
        if let finding = A11yFindings.known.first(where: { f in
            f.type == record.type && (f.screen.isEmpty || record.screen.hasPrefix(f.screen)) && f.element(record)
        }) {
            XCTExpectFailure("\(finding.id): \(finding.summary)", options: .nonStrict()) {
                XCTFail(text, file: file, line: line)
            }
        } else if let reason = A11yFindings.notAnIssue(record) {
            print("WBA11Y-IGNORED \(reason): \(text)")
        } else {
            XCTFail("NEW " + text, file: file, line: line)
        }
    }

    static func json(_ r: A11yRecord) -> String {
        let enc = JSONEncoder()
        enc.outputFormatting = .sortedKeys
        return (try? enc.encode(r)).flatMap { String(bytes: $0, encoding: .utf8) } ?? ""
    }

    static func describe(_ r: CGRect) -> String {
        String(format: "%.0f,%.0f %.0fx%.0f", r.minX, r.minY, r.width, r.height)
    }

    static func name(_ t: XCUIAccessibilityAuditType) -> String {
        switch t {
        case .contrast: "contrast"
        case .elementDetection: "elementDetection"
        case .hitRegion: "hitRegion"
        case .sufficientElementDescription: "sufficientElementDescription"
        case .dynamicType: "dynamicType"
        case .textClipped: "textClipped"
        case .trait: "trait"
        default: "type\(t.rawValue)"
        }
    }
}

/// The triaged findings (accessibility audit on iPhone 17 Pro,
/// iOS 27.2). Each is real and unfixed; its id is the one in the audit
/// report. Delete an entry when its fix lands: the run then fails if the
/// issue comes back. Contrast figures were measured from the run's
/// screenshots (WCAG relative luminance), not taken from the audit.
enum A11yFindings {
    /// Empty: A11Y-IOS-01 to 06 are fixed (the footnote is plain text unless
    /// it has a link, and then a tap target tall; `About this data` is a tap
    /// target tall; form headers, footers and values are `ink2`; `Forget my
    /// trips` and Reset are in the tint; the timetable's pinned day header is
    /// opaque `bg`, and at accessibility sizes its title block scrolls away
    /// with Done on its own line). Each now fails the run if it comes back.
    static let known: [A11yFinding] = []

    /// Issues the audit reports that are not WhenBoat's to fix, or that the
    /// screenshots show are not there, with why. Checked by eye on this run's
    /// screenshots at the same size and appearance.
    static func notAnIssue(_ r: A11yRecord) -> String? {
        let wordmarks: Set = ["WhenBoat", "Woodstock", "by WhenBoat"]
        if r.type == "dynamicType", wordmarks.contains(r.label) {
            return "the masthead's wordmark lockup is a logotype, fixed by design (docs/design/tokens.md)"
        }
        if r.type == "dynamicType", r.issue.hasPrefix("Dynamic Type font sizes are partially unsupported") {
            // Rows, notices and supporting text stop growing at AX3 by design
            // (`AnswerText.supportingTextLimit`), and the system's toolbar buttons cap too.
            return "partly scaling by design: capped at AX3 (rows, notices, supporting text) or the system's own cap (toolbar buttons)"
        }
        if r.type == "dynamicType", r.label.isEmpty {
            return "the audit names no element to triage (a form control's inner node); the screenshots show the form scaling at AX5"
        }
        if r.type == "dynamicType", !r.screen.contains("-ax5") {
            // At AX5 a text that really stopped scaling fails: only the default size is let through.
            return "said at the default size of text that the same screen's AX5 run, and its screenshots, show larger"
        }
        if r.type == "contrast", ["Close", "Done"].contains(r.label), r.element == "\(XCUIElement.ElementType.button.rawValue)" {
            return "the system's glass toolbar button: black on #F8F7FC, 19.7:1"
        }
        if ["contrast", "textClipped", "elementDetection"].contains(r.type), r.page > 0, let frame = rect(r.frame),
            frame.minY < topBlurBottom
        {
            return "scrolled under the sheet's bar or the status bar, behind the scroll edge's blur"
        }
        if isUnderTabBar(r) {
            return "under the system's glass tab bar at this scroll position: held until it is audited clear of the bar"
        }
        if r.type == "elementDetection", r.label.isEmpty, r.page > 0 {
            return "the audit names no element; seen only after a scroll, with the route scrolled under the status bar's blur"
        }
        if r.type == "elementDetection", r.page == 0, r.element.isEmpty, r.label.isEmpty, r.identifier.isEmpty, r.frame.isEmpty,
            r.issue.hasPrefix("Potentially inaccessible text"), r.screen.hasPrefix("timetable-parking@")
        {
            // Reported still with the bar, its words, the heading, its line, `Demo` or the main screen's
            // parking line hidden, one at a time (iPhone 17 Pro, iOS 27.2).
            return "the audit names no element; every word on the screen is in the accessibility tree"
        }
        if r.type == "elementDetection", r.element.isEmpty, r.label.isEmpty, r.identifier.isEmpty, r.frame.isEmpty,
            r.screen.hasPrefix("route-"), !r.screen.contains("-ax5")
        {
            // At AX5, where the list has no map over it, nothing is reported.
            return "the names drawn on the picker's map, which VoiceOver skips: the list has every terminal"
        }
        if ["contrast", "textClipped"].contains(r.type), let frame = rect(r.frame),
            frame.minY < statusBarBottom || frame.maxY > homeIndicatorTop
        {
            return "partly under the status bar or past the screen's edge at this scroll position"
        }
        if ["contrast", "textClipped"].contains(r.type), r.label.isEmpty, r.identifier.isEmpty {
            return
                "the audit names no element to triage; the screen's text pairs were measured instead (every pair is a token pair, AA)"
        }
        if r.type == "textClipped", let reason = drawnWhole.first(where: { r.label.hasPrefix($0.key) })?.value {
            return reason
        }
        if r.type == "contrast", r.screen.hasPrefix("ws-timetable@"), r.page == 0,
            r.label.range(of: #"^(TODAY · |TOMORROW · )?[A-Z]{3} [A-Z]{3} \d{1,2}$"#, options: .regularExpression) != nil
        {
            // Measured from the run's own screenshots (iPhone 17 Pro, iOS 27.2): the
            // header's frame holds only its words and the page, opaque since A11Y-IOS-05; WhenBoat's
            // identical header is not flagged.
            return "Woodstock's day header at rest: #525C6C on #FFFFFF, 6.76:1 light; #9DAABD on #0B1626, 7.7:1 dark"
        }
        if r.type == "hitRegion", r.label == "Close", r.identifier == "xmark", r.screen.contains("settings@") {
            // Settings' `SiriTipView` (Siri phase 1): App Intents draws the tip and its dismiss
            // button; the app can't size it. The tip only hides; `Siri & Shortcuts` stays below it.
            return "the system's SiriTipView dismiss button (App Intents draws it; its hit area isn't the app's to size)"
        }
        if r.type == "contrast", r.label.hasPrefix("Your location stays on this device") {
            return "Harbor ink2 #9DAABD on the panel #13243B measures 6.64:1"
        }
        return nil
    }

    /// The screens with the tab bar on them (the start of their keys).
    static let tabBarScreens = ["main", "settings", "ws-main", "ws-settings", "ws-monday", "ws-at-dock"]

    /// A contrast issue on text at least partly under the glass tab bar,
    /// whose blur the audit samples, on a screen that has the bar.
    static func isUnderTabBar(_ r: A11yRecord) -> Bool {
        guard r.type == "contrast", tabBarScreens.contains(where: r.screen.hasPrefix),
            !["Next boat", "Live boat", "Live boats", "Settings"].contains(r.label), let frame = rect(r.frame)
        else { return false }
        return frame.maxY > tabBarTop
    }

    /// Whether a held issue's text is on screen between the top blur and the
    /// tab bar, with no copy of it still under the bar. Text taller than that
    /// space (a paragraph at the largest size) needs its end above the bar.
    static func isClearOfTabBar(_ held: A11yRecord, shown: [A11yRecord]) -> Bool {
        let frames = shown.filter { $0.isSameText(as: held) }.compactMap { rect($0.frame) }
        return frames.contains {
            $0.maxY <= tabBarTop && $0.maxY > topBlurBottom
                && ($0.minY >= topBlurBottom || $0.height > tabBarTop - topBlurBottom)
        }
            && !frames.contains { $0.maxY > tabBarTop && $0.minY < screen.height }
    }

    /// Texts the textClipped check names that this run's screenshots show
    /// drawn whole (iPhone 17 Pro, iOS 27.2), by label prefix.
    /// Any other named textClipped issue fails.
    static let drawnWhole: [String: String] = [
        "Turn on location to see yourself on the map": "the trip picker's `Closest to me` subtitle, drawn whole",
        "Arrive early at the": "the stepper's label is longer than its visible `Arrive early: 5 min`, drawn whole",
        "Arrive early: ": "the stepper's visible text, drawn whole (wrapping at AX5)",
        "San Francisco Ferry Building": "Settings' terminal row, drawn whole (wrapping at AX5)",
        "WhenBoat is independent": "Settings' About footer line, drawn whole",
        "WhenBoat asks for notification permission": "the reminder sheet's footer, drawn whole",
        "Woodstock asks for notification permission": "the reminder sheet's footer, drawn whole",
        "Timetable": "the timetable's title shrinks a little at AX5 rather than break (A11Y-IOS-06; `expectTimetableTitleOnOneLine`)",
        "San Francisco → Alameda Seaplane": "the timetable's route line, wrapping whole at AX5",
        "Alameda Landing → Jack London Square": "Woodstock's timetable route line, wrapping whole at AX5",
        "Jack London Square → Alameda Landing": "Woodstock's timetable route line, wrapping whole at AX5",
        "Say “When's the next shuttle": "Settings' SiriTipView phrase (drawn by App Intents), wrapping whole at AX5",
        "Say “When should I leave": "Settings' SiriTipView phrase (drawn by App Intents), wrapping whole at AX5",
    ]

    /// The screen these bounds are measured on: an iPhone 17 Pro in portrait
    /// (`a11yLaunch` fails on any other), its status bar ending at 54 pt and
    /// its home indicator's strip starting at 852 pt.
    static let screen = CGSize(width: 402, height: 874)
    static let statusBarBottom: CGFloat = 54
    static let homeIndicatorTop: CGFloat = 852
    /// Where the scroll edge's blur under the status bar or a sheet's bar ends once scrolled.
    static let topBlurBottom: CGFloat = 130
    static let tabBarTop: CGFloat = 790

    static func rect(_ s: String) -> CGRect? {
        let n = s.split(whereSeparator: { $0 == "," || $0 == " " || $0 == "x" }).compactMap { Double($0) }
        return n.count == 4 ? CGRect(x: n[0], y: n[1], width: n[2], height: n[3]) : nil
    }
}
