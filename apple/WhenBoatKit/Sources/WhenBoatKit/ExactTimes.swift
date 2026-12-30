import Foundation
import Observation

// `More exact times` (docs/domain/travel-time.md "More exact times"): the
// rider's yes or no, and the router's answers for the rounded points it was
// asked about. One small file outside backups, so neither a backup nor a new
// phone turns it on. The answers go when it, or location, is turned off.

/// The router's answer from one rounded point to one terminal.
public struct ExactAnswer: Codable, Hashable, Sendable, LocationRedacted {
    public static let redactedName = "ExactAnswer"
    var terminal: String
    var point: PointE6
    var routes: PlaceRoutes
    var at: Date
}

/// The file. `on` is nil until the rider has answered the question.
public struct ExactState: Codable, Hashable, Sendable, LocationRedacted {
    public static let redactedName = "ExactState"
    var on: Bool?
    var answers: [ExactAnswer] = []
    public init() {}
}

@MainActor
@Observable
public final class ExactTimes {
    static let most = 40
    static let keptFor: TimeInterval = 30 * 86_400

    struct Question: Hashable {
        var terminal: String
        var point: PointE6
    }

    /// Nil until the rider has answered.
    public private(set) var on: Bool?
    /// There was something to ask: the question stays on screen until it is answered.
    public private(set) var due = false
    /// `More exact times` may be offered: live data, and not a rider the store says is under 13.
    public var allowed = false {
        didSet { if allowed != oldValue { onChange?() } }
    }

    @ObservationIgnored private var answers: [ExactAnswer] = []
    @ObservationIgnored private var asking: Question?
    /// Goes up whenever the kept answers are deleted, so one still on its way then is dropped.
    @ObservationIgnored private var deletions = 0
    @ObservationIgnored private var store: TripFileStore<ExactState>?
    @ObservationIgnored private var now: @MainActor () -> Date = { .distantPast }
    @ObservationIgnored private var ask: @MainActor (RouteQuestion) async -> PlaceRoutes? = { _ in nil }
    /// The answer on screen may change.
    @ObservationIgnored var onChange: (() -> Void)?

    init() {}

    /// Reads the file. Until this runs nothing is offered, asked or used.
    public func start(
        store: TripFileStore<ExactState>, now: @escaping @MainActor () -> Date,
        ask: @escaping @MainActor (RouteQuestion) async -> PlaceRoutes?
    ) {
        self.store = store
        self.now = now
        self.ask = ask
        let saved = store.load() ?? ExactState()
        on = saved.on
        answers = saved.on == true ? current(saved.answers) : []
        if answers.count < saved.answers.count { save() }
    }

    /// The question's answer, or Settings' switch. Off deletes every kept answer.
    public func choose(_ on: Bool) {
        self.on = on
        if !on { drop() }
        save()
        onChange?()
    }

    /// Location was turned off, or the trips were forgotten: the answers go, the choice stays.
    public func forget() {
        let kept = !answers.isEmpty
        drop()
        guard kept else { return }
        save()
        onChange?()
    }

    /// Reset: the question comes back.
    public func reset() {
        on = nil
        due = false
        drop()
        store?.remove()
        onChange?()
    }

    private func drop() {
        answers = []
        asking = nil
        deletions += 1
    }

    /// The answers in use for `terminal`.
    private func usable(_ terminal: String) -> [ExactAnswer] {
        allowed && on == true ? answers.filter { $0.terminal == terminal } : []
    }

    /// Whether any answer could still narrow an estimate; without one, a hold an answer narrowed is released.
    var usesAnswers: Bool { allowed && on == true && !answers.isEmpty }

    /// `band` as the nearest kept answer narrows it, or as it is where none counts.
    func narrowed(_ band: PaceBand, table: TravelTable, terminal: String, mode: TravelMode, fix: HereFix) -> PaceBand {
        let kept = usable(terminal)
        guard let near = Engine.nearestPoint(table: table, terminal: terminal, fix: fix, points: kept.map(\.point))?.point,
            let answer = kept.first(where: { $0.point == near })
        else { return band }
        return Engine.exactBand(
            table: table, terminal: terminal, mode: mode, fix: fix, point: near, routed: answer.routes.paths(mode.accessMode), band: band)
            ?? band
    }

    /// A fix that counts, on the screen: asks the router about its rounded
    /// point in the background, or lets the question to the rider show.
    /// Nothing waits for it.
    /// Flow: docs/flows/time-to-terminal.md#ask-for-a-more-exact-time
    func consider(table: TravelTable, terminal: String, fix: HereFix, near: Bool, banded: Bool) {
        guard allowed, store != nil, on != false,
            Engine.asksHere(
                table: table, terminal: terminal, fix: fix, near: near, banded: banded, answered: usable(terminal).map(\.point))
        else { return }
        guard on == true else {
            if !due { due = true }
            return
        }
        let question = Question(terminal: terminal, point: Engine.routerPointE6(latE6: fix.latE6, lonE6: fix.lonE6))
        guard asking != question else { return }
        asking = question
        let deletions = deletions
        Task {
            let sent = RouteQuestion(latE6: question.point.latE6, lonE6: question.point.lonE6, terminal: terminal, leg: .to)
            let routes = await ask(sent)
            // Turned off or forgotten meanwhile: dropped.
            guard deletions == self.deletions else { return }
            if asking == question { asking = nil }
            if let routes { keep(question, routes) }
        }
    }

    /// Replaces the answer for the same point, then the oldest.
    private func keep(_ q: Question, _ routes: PlaceRoutes) {
        answers.removeAll { $0.terminal == q.terminal && $0.point == q.point }
        answers = current(answers + [ExactAnswer(terminal: q.terminal, point: q.point, routes: routes, at: now())])
        save()
        onChange?()
    }

    private func current(_ all: [ExactAnswer]) -> [ExactAnswer] {
        let now = now()
        return all.filter { $0.at <= now && now.timeIntervalSince($0.at) < Self.keptFor }.suffix(Self.most)
    }

    private func save() {
        var state = ExactState()
        state.on = on
        state.answers = answers
        store?.save(state)
    }
}
