import SwiftUI
import UserNotifications
import WhenBoatKit

// The first launch after the trip is set up, the sheet after an update, and
// Your ferries (docs/flows/welcome.md). The rules are WhenBoatKit's
// `WelcomeState` and `YourFerries`; the place the rider is at is saved in the
// settings, and the rest is only this launch's.

/// What this launch knows about the first launch's screens and the sheet after an update. In memory only.
@MainActor
@Observable
final class WelcomePrompt {
    /// Opened from a widget, an alert or a link, until the app is left: that rider gets their answer.
    var aside = false
    /// Another question, or this sheet, has shown since the app started.
    var asked = false
    /// The sheet is on screen, so leaving the app counts.
    var newsShows = false
    /// The way the screens slide.
    var forward = true
    /// Every route the timetable has, once read (`loadWelcomeRoutes`).
    fileprivate(set) var routes: [RoutePair] = []
}

/// A route by its terminals' names.
struct FerryRow: Hashable, Identifiable {
    let pair: RoutePair
    let label: String
    var id: RoutePair { pair }
}

extension AppModel {
    /// Woodstock's one route.
    var onlyRoute: RoutePair? { config.fixedPair.map { RoutePair($0.a, $0.b) } }

    private var alertsOffered: Bool { routeAlerts != nil && age.group.allowsAlerts }

    var welcomeOffer: WelcomeOffer {
        WelcomeOffer(oneRoute: onlyRoute != nil, alerts: alertsOffered, sharing: sharingOffered, clips: onlyRoute == nil)
    }

    /// An ordinary open. `-WBWelcome` stages a screen for tests and screenshots.
    private var ordinaryOpen: Bool {
        #if DEBUG
        if UserDefaults.standard.string(forKey: "WBWelcome") != nil { return !welcome.aside }
        #endif
        return !welcome.aside && !config.staged && !config.demo
    }

    // MARK: The first launch

    /// The first launch's screen to show over the answer, or nil.
    var welcomeStep: WelcomeStep? {
        guard setupStage == .none, ordinaryOpen, state != nil else { return nil }
        return settings.welcome.at(welcomeOffer)
    }

    /// The first run or one of the first launch's screens covers the main screen.
    var isCovered: Bool { setupStage != .none || welcomeStep != nil }

    /// Something hides the answer: another tab, a sheet, the first run or the sheet after an update.
    var answerCovered: Bool { mainTab != .next || presentedSheet != nil || isCovered || welcome.newsShows }

    /// The rider answered `Where are you leaving from?`.
    func startWelcome() {
        welcome.forward = true
        settings.welcome = .started
    }

    func welcomeNext() { turn(forward: true) { $0.next($1) } }
    func welcomeBack() { turn(forward: false) { $0.back($1) } }

    /// The leaving screen slides the way it last drew, so a new way is drawn first.
    private func turn(forward: Bool, _ change: @escaping (WelcomeState, WelcomeOffer) -> WelcomeState) {
        let go = { [self] in settings.welcome = change(settings.welcome, welcomeOffer) }
        guard welcome.forward != forward else { return go() }
        welcome.forward = forward
        Task { go() }
    }

    #if DEBUG
    /// `-WBWelcome <screen>`: that screen; `news`: the sheet after an update; `start`: whatever comes, from `-WBSetup ask`.
    func stageWelcome() {
        guard let stage = UserDefaults.standard.string(forKey: "WBWelcome"), stage != "start" else { return }
        settings.welcome = stage == "news" ? WelcomeState() : WelcomeState(step: stage, news: WelcomeState.news)
    }
    #endif

    /// Nothing is left to show, such as sharing for a rider the store says is under 18.
    func endEmptyWelcome() {
        if settings.welcome.step != nil, settings.welcome.at(welcomeOffer) == nil {
            settings.welcome = settings.welcome.next(welcomeOffer)
        }
    }

    // MARK: The sheet after an update

    /// The sheet's routes to pin (none in Woodstock, which offers its alerts), or nil when it isn't its turn.
    var welcomeNews: [FerryRow]? {
        guard let state, settings.welcome.news < WelcomeState.news else { return nil }
        let shown = RoutePair(state.from.id, state.to.id)
        let offered =
            onlyRoute == nil
            ? YourFerries.offered(served: welcome.routes, pins: pins, shown: shown, memory: tripDevice.trips) : []
        let nothingNew = onlyRoute.map { !alertsOffered || alertsOn($0) } ?? offered.isEmpty
        let asked = welcome.asked || sharingAsk != .none || migrationNote != nil
        let due = settings.welcome.hasNews(
            setUp: setupStage == .none, ordinary: ordinaryOpen, onTrip: !lockScreenTrips.isEmpty, asked: asked, nothingNew: nothingNew)
        return due ? offered.map(ferryRow) : nil
    }

    /// The sheet after an update came or went. Once it has gone, a held announcement may go.
    func newsShown(_ shows: Bool) {
        welcome.newsShows = shows
        if !shows, tripScreen.heldAnnouncement != nil { recompute() }
    }

    func newsAnswered() {
        welcome.asked = true
        settings.welcome = settings.welcome.newsDone
    }

    /// The app left the front.
    func welcomeLeft() {
        welcome.aside = false
        guard welcome.newsShows, welcomeNews != nil else { return }
        welcome.asked = true
        settings.welcome = settings.welcome.newsLeft
    }

    /// Opened from a widget, an alert or a link: the answer, with nothing asked over it.
    func openedForAnswer() {
        sharing.open = false
        welcome.aside = true
    }

    /// The picks of the first launch's screen or the sheet: pinned, and with alerts when the rider said so.
    func welcomePin(_ pairs: [RoutePair], alerts: Bool) async {
        pin(pairs)
        if alerts { await followTelling(pairs) }
        welcomeAnswered()
    }

    func welcomeAlerts() async {
        if let onlyRoute { await followTelling([onlyRoute]) }
        welcomeAnswered()
    }

    /// With notifications refused, the main screen says so and offers the settings, as after the bell.
    func followTelling(_ pairs: [RoutePair]) async {
        await followRoutes(pairs)
        if await scheduler.authorizationStatus() == .denied { noteAlertsSilenced() }
    }

    /// On to the next screen, or the sheet is done.
    func welcomeAnswered() {
        if welcomeStep != nil { welcomeNext() } else { newsAnswered() }
    }

    /// The routes to choose from, read while a screen or the sheet may need them.
    func loadWelcomeRoutes() async {
        guard onlyRoute == nil, settings.welcome.step != nil || settings.welcome.news < WelcomeState.news else { return }
        let store = store
        let trips = await Task.detached(priority: .userInitiated) { store.routeTimetable()?.trips }.value
        welcome.routes = trips.map { RouteAlerts.choices($0) } ?? []
    }
}

// MARK: Your ferries

extension AppModel {
    /// The pinned routes, as the timetable names their terminals now.
    var pins: [RoutePair] { YourFerries.current(settings.pins, in: store.terminals) }

    func alertsOn(_ pair: RoutePair) -> Bool { routeAlerts?.follows(pair, catalog: store.terminals) == true }

    func ferryRow(_ pair: RoutePair) -> FerryRow { FerryRow(pair: pair, label: ferryLabel(pair)) }

    /// `{a} and {b}`, by the terminals' short names.
    func ferryLabel(_ pair: RoutePair) -> String { RouteAlerts.label(shortName(pair.a), shortName(pair.b), lang: lang) }

    func shortName(_ id: String) -> String {
        let now = store.terminals?.resolved(id) ?? id
        return store.terminals?.terminals.first { $0.id == now }?.shortName ?? id
    }

    /// Flow: docs/flows/welcome.md#pin-a-route
    func pin(_ pairs: [RoutePair]) { settings.pins = YourFerries.absorbing(pairs, into: pins) }

    /// Its alerts stop first, or they would pin it again.
    /// Flow: docs/flows/welcome.md#pin-a-route
    func unpin(_ pair: RoutePair) async {
        if alertsOn(pair) { await unfollowRoute(pair) }
        settings.pins = pins.filter { $0 != pair }
    }

    /// Every route with alerts is pinned too. Woodstock has no pins.
    func pinAlertRoutes() {
        guard onlyRoute == nil, let alerts = routeAlerts?.state, alerts.on, !alerts.picked.isEmpty else { return }
        pin(YourFerries.current(alerts.picked, in: store.terminals))
    }

    /// A tapped route in Your ferries: a pick.
    /// Flow: docs/flows/welcome.md#switch-to-a-pinned-route
    func openFerry(_ pair: RoutePair) {
        let located = locationOn ? location.located?.terminal : nil
        let way = YourFerries.way(pair, located: located, from: state?.from.id ?? "") ?? nextWay(pair)
        browse(from: way.from, to: way.to)
    }
}
