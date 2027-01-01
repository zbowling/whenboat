import Foundation
import WhenBoatKit

// Both ends of the trip on WhenBoat's main screen (docs/design/arrive-by.md):
// where the rider leaves from, where they go after the ferry and the time they
// need to be there. `AppModel.state` stays the next boat: the menu bar,
// widgets, Live Activities, the watch and Siri never read these. Woodstock has
// neither end.

/// The main screen's answer with both ends, and what their rows say.
struct MainEnds {
    var state: ClockState
    /// The answer before a time or a pick: what the sheet's live box works from.
    var base: ClockState
    /// The answer with no boat tapped: the time's boat, else the next one.
    var untapped: ClockState
    var from: FromEnd
    var to: ToEnd
    /// The time set for this trip.
    var time: ArriveTime?
    /// Nil with no time, and while the minutes after the ferry aren't known.
    var arrive: Arrive?
    /// The panel shows a boat the rider tapped, not the one the time chose.
    var picked: Bool

    /// Minutes in use come from the travel table, for a place at either end.
    var usesTable: Bool {
        if case .place(_, let mode, _?) = from, mode != .other { return true }
        if time != nil, case .place(_, let mode, _?) = to, mode != .other { return true }
        return false
    }
}

extension AppModel {
    /// What is stored, with every terminal as the timetable names it now.
    var ends: TripEnds { tripDevice.ends.following(store.terminals) }

    /// The travel table, read only once a place needs it.
    var placesTable: TravelTable? { location.tripTable }

    /// The table for a place's minutes at `terminal`, on a trip between it and
    /// `other`: their boats may use other gates there than the table's.
    private func placesTable(at terminal: String, with other: String) -> PlaceTable {
        guard let a = store.terminal(terminal), let b = store.terminal(other) else { return PlaceTable(placesTable) }
        return PlaceTable(placesTable, covers: BoardBuilder.locationApplies(.init(a), .init(b)))
    }

    /// The same for the trip on screen.
    func placesTable(at terminal: String) -> PlaceTable {
        guard let s = state else { return PlaceTable(placesTable) }
        return placesTable(at: terminal, with: terminal == s.from.id ? s.to.id : s.from.id)
    }

    /// The panel for a new state: the boat picked over the next one, and both ends.
    func nextPanel(over next: ClockState?) -> PanelPick {
        let state = pickedState(over: next)
        let ends = next.flatMap { mainEnds(over: $0, picked: pickedBoat(over: $0)) }
        var panel = panelPick
        panel.state = state
        panel.ends = ends
        return panel
    }

    private func mainEnds(over next: ClockState, picked: String?) -> MainEnds? {
        guard config.fixedPair == nil else { return nil }
        let from = next.from.id, to = next.to.id
        let ends = ends
        let places = !ends.places.isEmpty
        let fromEnd = ends.fromEnd(
            from,
            EndsInput(
                table: places ? placesTable(at: from, with: to) : PlaceTable(nil), pace: settings.pace, locationOn: locationOn,
                way: shownGettingThere(from: from), usual: usualTime(from, zone: next.board.timeZone)))
        let toEnd = ends.toEnd(
            to, table: places ? placesTable(at: to, with: from) : PlaceTable(nil), pace: settings.pace, usual: learnedMinutes(to))
        let base = next.leaving(fromEnd, pace: settings.pace, now: now)
        let time = ends.time(to: to, now: now)
        var main = MainEnds(state: base, base: base, untapped: base, from: fromEnd, to: toEnd, time: time, arrive: nil, picked: false)
        if let time, let after = toEnd.minutes {
            let by = ArriveBy(at: time.at, setAt: time.setAt, afterMinutes: after)
            let found = base.arriving(by: by, picked: picked, now: now)
            main.state = found.state
            main.arrive = found.arrive
            main.untapped = picked == nil ? found.state : base.arriving(by: by, now: now).state
            if let picked, found.state.answer.primary?.sailing.id == picked {
                main.picked = main.untapped.answer.primary?.sailing.id != picked
            }
        } else if let picked, let state = base.picking(picked, now: now) {
            main.state = state
            main.picked = true
        }
        return main
    }

    private func usualTime(_ terminal: String, zone: String) -> UsualTime {
        settings.usualTime(
            terminal: terminal, memory: tripDevice.trips, locationOn: locationOn, catalog: store.terminals, now: now, timeZone: zone)
    }

    /// The minutes learned from the rider's trips from `terminal`, for `Your usual time` after the ferry.
    func learnedMinutes(_ terminal: String) -> Int? {
        guard let zone = store.manifest?.timeZone else { return nil }
        let usual = usualTime(terminal, zone: zone)
        return usual.source == .learned ? usual.minutes : nil
    }

    /// `Show 5:20 ferry`: from a boat the rider picked, or a sounded alert's, to the one the answer would choose:
    /// the time's boat with a time set, else the next one. Nil when there is no other boat to leave for.
    func wayBack(_ s: ClockState, inPopover: Bool) -> Said? {
        let ends = inPopover ? nil : panelPick.ends
        guard ends?.picked ?? s.answer.picked, let base = ends?.untapped ?? state else { return nil }
        return Engine.wayBack(from: s.answer, to: base.answer, now: now, style: s.style, lang: s.lang)
    }

    /// The rider leaves from a saved place, so nothing follows them from where they are.
    var leavesFromPlace: Bool { panelPick.ends?.from.isPlace == true }

    // MARK: What the rider sets

    private func updateEnds(_ change: (inout TripEnds) -> Void) {
        var ends = ends
        change(&ends)
        guard ends != tripDevice.ends else { return }
        let removed = tripDevice.ends.places.contains { place in !ends.places.contains { $0.id == place.id } }
        tripDevice.ends = ends
        saveDevice(erases: removed)
        recompute()
    }

    /// Nil: where they are now, or their own minutes.
    func leave(_ choice: FromChoice?) {
        guard let from = state?.from.id else { return }
        updateEnds { $0.leave(from: from, choice) }
    }

    /// `Where you are now`: a tap that may turn location on and ask for it.
    func leaveFromHere() {
        leave(nil)
        guard let from = state?.from.id else { return }
        if shownGettingThere(from: from) == .other {
            let usual = GettingThere(setting: settings.gettingThere)
            chooseGettingThere(usual == .other ? .walk : usual)
        }
        guard locationOff else { return }
        if location.refused || location.approximate { presentedSheet = .turnOnLocation(.distance) } else { setUseLocation(true) }
    }

    /// `Your own time`: the terminal's typed minutes, as in Settings.
    func leaveInOwnTime(_ minutes: Int) {
        guard let from = state?.from.id else { return }
        leave(nil)
        setTypedMinutes(minutes, terminal: from)
        // With location on an estimate would win: this is the mode row's `Custom time`.
        if locationOn { chooseGettingThere(.other) }
    }

    /// Where they go after the ferry and when they need to be there, for the trip on screen.
    func arrive(at: Date, going choice: ToChoice) {
        guard let s = state else { return }
        // The time chooses the boat again.
        panelPick.boat = nil
        updateEnds {
            $0.go(after: s.to.id, choice)
            $0.time = ArriveTime(at: at, setAt: config.clock.now(), from: s.from.id, to: s.to.id)
        }
    }

    func clearArriveTime() {
        panelPick.boat = nil
        updateEnds { $0.time = nil }
    }

    /// A time belongs to where the rider goes: picking another destination, or swapping, ends it.
    func endArriveTime(unless pair: TripPair?) {
        guard let pair, let time = ends.time, time.to != pair.to else { return }
        tripDevice.ends.time = nil
    }

    /// The place as stored: one with a saved place's name has moved that place. Nil when there are 12 already.
    func save(_ place: SavedPlace) -> SavedPlace? {
        var kept: SavedPlace?
        updateEnds { kept = $0.add(place) }
        return kept
    }

    /// Where the trip on screen goes after the ferry, saved or not.
    func goingTo(_ terminal: String) -> ToChoice {
        ends.goingTo(terminal, table: placesTable(at: terminal), pace: settings.pace, usual: learnedMinutes(terminal))
    }

    /// The time picker's clock is the app's setting, not the device's.
    var pickerLocale: Locale {
        var parts = Locale.Components(locale: .current)
        parts.hourCycle = settings.clockStyle == .h24 ? .zeroToTwentyThree : .oneToTwelve
        return Locale(components: parts)
    }

    // MARK: Travel times for a pin

    static func makeRouter(_ config: AppConfig) -> PlaceRouter {
        PlaceRouter(base: config.apiBase, region: "sfbay", now: { config.clock.now() })
    }

    /// Pins are sent to be timed, and the pin screen says so. Not for a child, by the store's age.
    var asksAboutPins: Bool { age.group.allowsAlerts }

    /// The router's answer for a pin. The demo asks nothing.
    func ask(_ question: RouteQuestion, still: @escaping @MainActor () -> Bool = { true }) async -> PlaceRoutes? {
        guard asksAboutPins, !config.demo else { return nil }
        return await router.ask(question, still: still)
    }

    /// The pin's map has the address field. Not where nothing is sent, or once the service said it has no search here.
    var findsPlaces: Bool { asksAboutPins && !searchGone && (!config.demo || Self.demoSearch) }

    /// `-WBDemoSearch YES`: the demo's address field, over three made-up answers.
    private static var demoSearch: Bool {
        #if DEBUG
        UserDefaults.standard.bool(forKey: "WBDemoSearch")
        #else
        false
        #endif
    }

    /// What a typed address could mean. The demo asks nothing.
    func find(_ text: String) async -> SearchReply {
        guard findsPlaces else { return .down }
        if config.demo {
            // A text that ends so is never answered, for the keyboard's Search in a UI test.
            if text.hasSuffix("wait") { try? await Task.sleep(for: .seconds(600)) }
            return Self.demoPlaces(text)
        }
        let reply = await PlaceSearch.ask(base: config.apiBase, region: "sfbay", text)
        if reply == .noSearch { searchGone = true }
        return reply
    }

    private static func demoPlaces(_ text: String) -> SearchReply {
        let all = [
            FoundPlace(kind: .address, name: "1355 Market Street", detail: "San Francisco", latE6: 37_776_700, lonE6: -122_416_600),
            FoundPlace(kind: .near, name: "1323 Market Street", detail: "Oakland", latE6: 37_811_200, lonE6: -122_279_300),
            FoundPlace(kind: .place, name: "Pier 39", detail: "San Francisco", latE6: 37_808_700, lonE6: -122_409_800),
        ]
        return .found(
            all.filter { $0.name.localizedCaseInsensitiveContains(text) },
            attribution: "© OpenStreetMap contributors, Overture Maps Foundation")
    }

    /// Better minutes for the places on screen: the screen draws again when they come.
    /// Flow: docs/flows/arrive-by.md#ask-the-router
    func askFor(_ questions: [RouteQuestion]) {
        for q in questions {
            Task {
                guard let answer = await ask(q) else { return }
                updateEnds { $0.keep(answer, for: q) }
            }
        }
    }

    func removePlace(_ id: String) { updateEnds { $0.remove(id) } }

    /// `12 min walk to the ferry` for a place in a sheet's list by the way at its top. With no time, `Too far to walk`
    /// where another way has one, else that it needs the rider's minutes.
    func placeTime(_ place: SavedPlace, by way: GettingThere, _ terminal: String, _ leg: PlaceLeg) -> String {
        let found = TripEnds.minutes(
            choice(place, by: way, terminal, leg), place, terminal: terminal, leg: leg, table: placesTable(at: terminal),
            pace: settings.pace)
        if let n = found.minutes { return EndsText.minutes(n, found.mode, leg, lang: lang) }
        let tooFar = found.mode == .walk && [GettingThere.bike, .drive].contains { hasTime(place, by: $0, terminal, leg) }
        return L10n.tr(lang, tooFar ? "ends.tooFar" : "ends.setMinutes")
    }

    /// A place by the way at the top of a sheet; under `Custom time`, by the rider's minutes for it, else its likely way.
    func choice(_ place: SavedPlace, by way: GettingThere, _ terminal: String, _ leg: PlaceLeg) -> PlaceChoice {
        let own = ends.ownMinutes(place.id, terminal, leg)
        if way != .other || own != nil { return PlaceChoice(place: place.id, mode: way, minutes: own) }
        return PlaceChoice(place: place.id, mode: likelyWay(place, terminal, leg))
    }

    /// The way a sheet opens with when nothing says one: a walk where a saved place is a short one, else their likely way.
    func likelyWay(_ terminal: String, _ leg: PlaceLeg) -> GettingThere? {
        let ways = ends.places.map { likelyMode($0, terminal, leg) }.filter { $0 != .other }
        return ways.contains(.walk) ? .walk : ways.first
    }

    /// The way for a place the rider chooses: one they didn't pick themselves gives way where it has no time.
    func way(_ way: GettingThere, picked: Bool, for place: SavedPlace, _ terminal: String, _ leg: PlaceLeg) -> GettingThere {
        guard !picked, way != .other else { return way }
        return hasTime(place, by: way, terminal, leg) ? way : likelyWay(place, terminal, leg)
    }

    /// An estimate, not the rider's own minutes.
    private func hasTime(_ place: SavedPlace, by way: GettingThere, _ terminal: String, _ leg: PlaceLeg) -> Bool {
        let time = TripEnds.minutes(
            PlaceChoice(place: place.id, mode: way), place, terminal: terminal, leg: leg, table: placesTable(at: terminal),
            pace: settings.pace)
        return time.minutes != nil
    }

    private func likelyWay(_ place: SavedPlace, _ terminal: String, _ leg: PlaceLeg) -> GettingThere {
        let way = likelyMode(place, terminal, leg)
        return way == .other ? .walk : way
    }

    /// The way a new place starts on, `other` when none has a time.
    func likelyMode(_ place: SavedPlace, _ terminal: String, _ leg: PlaceLeg) -> GettingThere {
        TripEnds.likelyMode(place, terminal: terminal, leg: leg, table: placesTable(at: terminal), pace: settings.pace)
    }
}
