import CoreLocation
import XCTest

extension StoreScreenshots {
    /// Launches with the run's language, clock and the scene's place, past the
    /// first-run ask, and waits until the answer is for that place.
    func launch(_ s: Setup) -> XCUIApplication {
        let moved = lastLocation.map { $0.distance(from: s.location) > 50 } ?? true
        lastLocation = s.location
        let now = env["WB_STORE_NOW"] ?? ""
        // The journey line names the way (`25 min walk`) only for a time this
        // device learned on an earlier day (`pastDate`); a look from today alone
        // reads `25 min to the terminal`. So the first visit to each terminal and
        // way happens the day before, as a regular rider's would have.
        let key = "\(s.from ?? "-")|\(s.arguments.joined(separator: " "))"
        if s.from != nil, !learned.contains(key), let yesterday = Self.dayBefore(now) {
            // A fresh install's first visit is its setup: one more visit learns the time.
            for _ in 0..<(learned.isEmpty ? 2 : 1) {
                let app = open(s, clock: ["-WBStartNow", yesterday])
                hold(s.location, seconds: 8)
                _ = declinesExactTimes(app)
                // Leave as a rider does (to the Home Screen), so the visit is saved.
                XCUIDevice.shared.press(.home)
                sleep(3)
                app.terminate()
            }
            learned.insert(key)
        }
        // The clock runs from `lead` seconds before `now` and stops at `now`
        // (`-WBStartNow`, `-WBStopAt`, Debug): a pinned clock (`-WBFixedNow`) can't
        // space the confirming fix 20 s after the first, so the app would never
        // settle on the terminal you're at, and a clock that keeps running shows
        // another minute in each language. `live`: the real clock (the Lock Screen
        // whose own clock ignores the status-bar override).
        let lead = Double(env["WB_STORE_LEAD"].flatMap(Int.init) ?? 60) * Double(slow)
        let start = Self.shifted(now, by: -lead) ?? now
        let clock = s.liveClock ? [] : ["-WBStartNow", start, "-WBStopAt", now]
        let launched = Date()
        let app = open(s, clock: clock)
        // Then the journey line, and on a new place the estimate settling.
        hold(s.location, seconds: Int(moved ? 12 : 4) * slow)
        // Answered once per install: from the next launch the screen is as it is on any other day.
        if declinesExactTimes(app) { return launch(s) }
        // The shot waits for the app's clock to reach `now` and stop.
        if !s.liveClock {
            let left = lead + 2 - Date().timeIntervalSince(launched)
            if left > 0 { hold(s.location, seconds: Int(left.rounded(.up))) }
        }
        return app
    }

    /// Taps `No thanks` under `Want more exact times?` when it shows, and says whether it did. The
    /// card is a one-time question between the answer and the timetable, never part of a scene.
    private func declinesExactTimes(_ app: XCUIApplication) -> Bool {
        let no = app.buttons["exact-no"]
        guard no.exists else { return false }
        for _ in 0..<4 where !no.isHittable { app.swipeUp(velocity: .slow) }
        no.tap()
        return no.waitForNonExistence(timeout: 5)
    }

    /// `2026-12-08T16:20:00-08:00` → `2026-12-07T16:20:00-08:00`.
    static func dayBefore(_ instant: String) -> String? { shifted(instant, by: -86_400) }

    /// `instant` moved by `seconds`, written in its own offset.
    static func shifted(_ instant: String, by seconds: TimeInterval) -> String? {
        let f = ISO8601DateFormatter()
        guard let date = f.date(from: instant), instant.count >= 25 else { return nil }
        let offset = String(instant.suffix(6))
        let sign = offset.hasPrefix("-") ? -1 : 1
        let parts = offset.dropFirst().split(separator: ":").compactMap { Int($0) }
        guard parts.count == 2, let zone = TimeZone(secondsFromGMT: sign * (parts[0] * 3600 + parts[1] * 60)) else { return nil }
        f.timeZone = zone
        return f.string(from: date.addingTimeInterval(seconds))
    }

    /// Launches with the run's language and `clock` at the scene's place, past the
    /// first-run ask, until the answer leaves from the scene's terminal.
    private func open(_ s: Setup, clock: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.terminate()
        XCUIDevice.shared.location = XCUILocation(location: s.location)
        let language = env["WB_STORE_LANGUAGE"] ?? "en"
        let locale = env["WB_STORE_LOCALE"] ?? "en_US"
        // The clock is the language's own, as the status bar's (24-hour in zh-Hans and vi:
        // store-expect.py's `clock`, `WB_STORE_CLOCK`), set explicitly.
        let hours = env["WB_STORE_CLOCK"] ?? "h12"
        app.launchArguments =
            ["-AppleLanguages", "(\(language))", "-AppleLocale", locale, "-WBClock", hours] + clock + s.arguments
        app.launch()
        // A fresh install asks first: `Use my location` (the script allowed location already).
        let ask = app.buttons["setup-use-location"]
        if ask.waitForExistence(timeout: 6) {
            ask.tap()
            allowSystemAlert(preferring: 1, timeout: 1)
        }
        // The main screen (`Finding your terminal…` has neither). The app takes only a fix
        // newer than its ask, and the simulator reports a place once, so `hold` keeps
        // moving it by a metre or two. `Couldn't find you just now` (the terminal list)
        // tries again at the next launch.
        let main = app.descendants(matching: .any)
            .matching(NSPredicate(format: "identifier IN %@", ["route-from", "direction"]))
            .firstMatch
        let fallback = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'setup-terminal-'")).firstMatch
        var tries = 0
        held = 0
        while !main.exists {
            // On a first launch the tap can miss while the screen settles: the ask still shows.
            if held > 0, ask.exists {
                ask.tap()
                allowSystemAlert(preferring: 1, timeout: 1)
            }
            hold(s.location, seconds: 4)
            if fallback.exists {
                guard tries < 2 else {
                    dump(app, "no-main")
                    break
                }
                tries += 1
                app.terminate()
                app.launch()
            } else if held > 150 {
                dump(app, "no-main")
                break
            }
        }
        // The answer leaves from the terminal you're at: a launch can first show
        // the trip back towards it until the confirming fix (`nearHold`) lands.
        if let from = s.from {
            let fromButton = app.buttons["route-from"]
            held = 0
            while !(fromButton.exists && fromButton.label.contains(from)), held < 120 { hold(s.location, seconds: 2) }
            if !(fromButton.exists && fromButton.label.contains(from)) { dump(app, "not-from-\(from)") }
        }
        return app
    }

    /// Keeps the simulator's location at `place`, nudged a metre or two every 2 s, for `seconds`.
    private func hold(_ place: CLLocation, seconds: Int) {
        var i = 0
        repeat {
            let nudge = i % 2 == 0 ? 0.00001 : -0.00001
            XCUIDevice.shared.location = XCUILocation(
                location: CLLocation(latitude: place.coordinate.latitude + nudge, longitude: place.coordinate.longitude))
            sleep(2)
            i += 2
            held += 2
        } while i < seconds
    }

    private var slow: Int { env["WB_STORE_SLOW"].flatMap(Int.init) ?? 1 }
}
