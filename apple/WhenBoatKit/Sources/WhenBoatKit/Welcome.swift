import Foundation

// The first launch after the trip is set up, the sheet after an update, and
// Your ferries, the routes a rider pinned (docs/flows/welcome.md). Pinned by
// welcome/cases.json.

/// A screen of the first launch, after `Where are you leaving from?`. The raw values are saved.
public enum WelcomeStep: String, Sendable, CaseIterable {
    /// `Which ferries do you ride?`
    case ferries
    /// Woodstock's one route: alerts, yes or no.
    case alerts
    case sharing
    /// `You're all set`, with what the app can do.
    case clips
}

/// What this app, device and age group have to offer.
public struct WelcomeOffer: Equatable, Sendable {
    /// Woodstock: nothing to pick or pin.
    public var oneRoute: Bool
    public var alerts: Bool
    public var sharing: Bool
    public var clips: Bool

    public init(oneRoute: Bool, alerts: Bool, sharing: Bool, clips: Bool) {
        self.oneRoute = oneRoute
        self.alerts = alerts
        self.sharing = sharing
        self.clips = clips
    }

    /// The screens, in order.
    /// Flow: docs/flows/welcome.md#choose-the-screens
    public var steps: [WelcomeStep] { WelcomeStep.allCases.filter(offers) }

    private func offers(_ step: WelcomeStep) -> Bool {
        switch step {
        case .ferries: !oneRoute
        case .alerts: oneRoute && alerts
        case .sharing: sharing
        case .clips: clips
        }
    }
}

/// How far a rider is through the first launch, and what news of an update they have seen.
public struct WelcomeState: Codable, Hashable, Sendable {
    /// The news this build has. Add one for the next sheet.
    public static let news = 1
    /// The sheet shows this many times to a rider who leaves it without answering.
    public static let newsShowsAtMost = 2

    /// The first launch's screen, kept as text so one only a newer build knows is ignored. Nil: not in it.
    public private(set) var step: String?
    /// The newest news the rider is done with.
    public private(set) var news: Int
    /// How often the newer news was left without an answer.
    public private(set) var shown: Int

    public init(step: String? = nil, news: Int = 0, shown: Int = 0) {
        self.step = step
        self.news = news
        self.shown = shown
    }

    /// A new rider answered the first question. The screens cover the news too.
    /// Flow: docs/flows/welcome.md#choose-the-screens
    public static let started = Self(step: WelcomeStep.allCases[0].rawValue, news: news)

    /// The screen to show, or nil.
    /// Flow: docs/flows/welcome.md#go-from-screen-to-screen
    public func at(_ offer: WelcomeOffer) -> WelcomeStep? {
        guard let saved = place else { return nil }
        return offer.steps.first { Self.order($0) >= saved }
    }

    /// Flow: docs/flows/welcome.md#go-from-screen-to-screen
    public func next(_ offer: WelcomeOffer) -> Self {
        guard let here = at(offer) else { return ended }
        guard let to = offer.steps.first(where: { Self.order($0) > Self.order(here) }) else { return ended }
        return moved(to)
    }

    /// Flow: docs/flows/welcome.md#go-from-screen-to-screen
    public func back(_ offer: WelcomeOffer) -> Self {
        guard let here = at(offer), let to = offer.steps.last(where: { Self.order($0) < Self.order(here) }) else { return self }
        return moved(to)
    }

    /// Whether the sheet after an update shows. `asked`: another question shows this launch. `nothingNew`: the rider has what it offers.
    /// Flow: docs/flows/welcome.md#tell-riders-what-is-new
    public func hasNews(setUp: Bool, ordinary: Bool, onTrip: Bool, asked: Bool, nothingNew: Bool) -> Bool {
        news < Self.news && step == nil && setUp && ordinary && !onTrip && !asked && !nothingNew
    }

    /// The sheet was answered.
    /// Flow: docs/flows/welcome.md#tell-riders-what-is-new
    public var newsDone: Self { .init(step: step, news: Self.news) }

    /// The app was left with the sheet up.
    /// Flow: docs/flows/welcome.md#tell-riders-what-is-new
    public var newsLeft: Self { shown + 1 >= Self.newsShowsAtMost ? newsDone : .init(step: step, news: news, shown: shown + 1) }

    private var ended: Self { .init(news: news, shown: shown) }
    private var place: Int? { step.flatMap(WelcomeStep.init).map(Self.order) }
    private func moved(_ to: WelcomeStep) -> Self { .init(step: to.rawValue, news: news, shown: shown) }
    private static func order(_ step: WelcomeStep) -> Int { WelcomeStep.allCases.firstIndex(of: step) ?? 0 }
}

/// Your ferries: the routes a rider pinned. On the device only.
public enum YourFerries {
    /// The most routes the sheet after an update lists.
    static let offerAtMost = 3

    /// Every route with alerts is pinned too. `picks`: Route alerts' routes, none while it is off.
    /// Flow: docs/flows/welcome.md#pin-a-route
    public static func absorbing(_ picks: [RoutePair], into pins: [RoutePair]) -> [RoutePair] {
        var out = pins
        for pair in picks where !out.contains(pair) { out.append(pair) }
        return out
    }

    /// The routes to choose from: those at `from`, the one on screen first, and the rest, in the catalog's `order`.
    /// Flow: docs/flows/welcome.md#pin-a-route
    public static func groups(
        _ choices: [RoutePair], order: [String], from: String, to: String
    ) -> (near: [RoutePair], more: [RoutePair]) {
        let place = Dictionary(order.enumerated().map { ($1, $0) }, uniquingKeysWith: { a, _ in a })
        func rank(_ id: String) -> Int { place[id] ?? order.count }
        func ends(_ p: RoutePair) -> (Int, Int) { (min(rank(p.a), rank(p.b)), max(rank(p.a), rank(p.b))) }
        func other(_ p: RoutePair) -> Int { rank(p.a == from ? p.b : p.a) }
        let shown = RoutePair(from, to)
        let near = choices.filter { $0.a == from || $0.b == from }
            .sorted { ($0 == shown ? -1 : other($0)) < ($1 == shown ? -1 : other($1)) }
        return (near, choices.filter { $0.a != from && $0.b != from }.sorted { ends($0) < ends($1) })
    }

    /// What the sheet after an update lists: the route on screen, then the remembered trips, latest first.
    /// Flow: docs/flows/welcome.md#tell-riders-what-is-new
    public static func offered(
        served: [RoutePair], pins: [RoutePair], shown: RoutePair?, memory: [TripEntry]
    ) -> [RoutePair] {
        var seen = Set(pins)
        let latest = memory.sorted { ($0.date, $0.lastAt) > ($1.date, $1.lastAt) }.map { RoutePair($0.from, $0.to) }
        let left = ([shown].compactMap { $0 } + latest).filter { served.contains($0) && seen.insert($0).inserted }
        return Array(left.prefix(offerAtMost))
    }

    /// The way a tapped route opens, or nil when the next boat decides (`RouteAlerts.way`).
    /// Flow: docs/flows/welcome.md#switch-to-a-pinned-route
    public static func way(_ pair: RoutePair, located: String?, from: String) -> (from: String, to: String)? {
        for start in [located, from] {
            if start == pair.a { return (pair.a, pair.b) }
            if start == pair.b { return (pair.b, pair.a) }
        }
        return nil
    }

    /// The pins as the catalog names their terminals now, each once.
    public static func current(_ pins: [RoutePair], in catalog: TerminalCatalog?) -> [RoutePair] {
        absorbing(pins.map { $0.current(in: catalog) }, into: [])
    }
}
