import Foundation
import Observation

/// WhenBoat advisories (and operator alerts) for the pair on screen: one
/// banner above the answer panel, the rest behind `N other notices`
/// (docs/domain/advisories.md). Selected from the cached `/alerts` list at the
/// injected instant; fetched while the main view is visible and with the
/// background refresh, never in demo mode. Never on glance surfaces.
///
/// Whenever what it selects from changes outside `update` (a fetch, the full
/// route ids arriving from the background scan, a dismissal), it calls
/// `onChange`: the holder selects again at its own instant and wakes at the
/// new `nextChange`. Without a holder it selects again itself.
@MainActor
@Observable
public final class AdvisoryModel {
    public private(set) var selection: AdvisorySelection = .none

    @ObservationIgnored private let store: SnapshotStore
    @ObservationIgnored private let sync: SyncEngine
    @ObservationIgnored private let dismissals: AdvisoryDismissals
    @ObservationIgnored private let clock: WBClock
    @ObservationIgnored private let fetches: Bool
    /// Runs after something changed what the banner selects from: a fetch,
    /// the pair's full route ids, a dismissal. The app recomputes everything
    /// (and so reschedules its wake-up at the new `nextChange`).
    @ObservationIgnored public var onChange: (() -> Void)?
    /// Runs after a fetch whose `suspensions` differ from the last one's (and
    /// after the first): alerts already waiting may need other words.
    @ObservationIgnored public var onSuspensions: (() -> Void)?
    @ObservationIgnored private var suspensions: [JSONValue]?
    /// What the last selection was for, to select again when route ids arrive.
    @ObservationIgnored private var shown: (state: ClockState, now: Date)?
    /// The pair's route ids from every cached day (computed off the main
    /// thread), keyed by timetable generation, cached range and pair.
    @ObservationIgnored private var routeIds: (key: String, ids: [String])?
    @ObservationIgnored private var routeIdsTask: (key: String, task: Task<Void, Never>)?
    @ObservationIgnored private var poll: Task<Void, Never>?

    public init(store: SnapshotStore, sync: SyncEngine, defaults: UserDefaults, clock: WBClock, fetches: Bool) {
        self.store = store
        self.sync = sync
        self.dismissals = AdvisoryDismissals(defaults: defaults)
        self.clock = clock
        self.fetches = fetches
    }

    /// Selects the banner for what the screen shows now. Pure over local data.
    public func update(state: ClockState?, now: Date) {
        guard let s = state else {
            shown = nil
            selection = .none
            return
        }
        shown = (s, now)
        let region = s.board.region
        let feed = store.advisoryFeed(region: region)
        // Operator alerts belong to the operator with realtime: off on a pair
        // that has none, and labelled with that operator's name.
        let theirs = BoardBuilder.operatorAlerts(s.board)
        let next = Advisories.select(
            .init(
                now: now, timeZone: s.board.timeZone, style: s.style,
                operatorName: theirs.name ?? Advisories.operatorName(store.manifest),
                view: AdvisoryView(
                    region: region, from: s.from.id, to: s.to.id, routeIds: pairRouteIds(s), operatorAlerts: theirs.show),
                fetchedAt: feed?.fetchedAt, alerts: feed?.alerts ?? [], dismissed: dismissals.keys, lang: s.lang))
        if next != selection { selection = next }
    }

    /// The pair's route ids from every cached day file. Until the full scan
    /// (once per timetable and pair) is back, the board's own sailings give a
    /// subset, so nothing shows that shouldn't.
    private func pairRouteIds(_ s: ClockState) -> [String] {
        let st = store.state
        let key = "\(st.generation ?? "-")|\(st.cached?.start ?? "")|\(st.cached?.end ?? "")|\(s.from.id)|\(s.to.id)"
        let known = Set(s.board.sailings.map(\.routeId))
        if let r = routeIds, r.key == key { return known.union(r.ids).sorted() }
        if routeIdsTask?.key != key {
            routeIdsTask?.task.cancel()
            let (store, from, to) = (store, s.from.id, s.to.id)
            let task = Task { [weak self] in
                let ids = await Task.detached(priority: .utility) { store.pairRouteIds(from: from, to: to) }.value
                guard !Task.isCancelled, let self else { return }
                self.routeIds = (key, ids)
                self.routeIdsTask = nil
                // A route-scoped item may now apply, and so may its start or end.
                self.changed()
            }
            routeIdsTask = (key, task)
        }
        return known.sorted()
    }

    /// ✕: this device only. The next visible notice, if any, takes its place.
    public func dismiss(_ item: AdvisoryItem) {
        dismissals.add(item.dismissKey)
        changed()
    }

    /// What the selection is made from changed: the holder selects again (and
    /// wakes at the new `nextChange`), or, without one, this does.
    private func changed() {
        if let onChange {
            onChange()
        } else if let shown {
            update(state: shown.state, now: shown.now)
        }
    }

    /// Fetches `/alerts` while the main view is visible (at once if the last
    /// try was a minute ago or more, then every 5 minutes), and stops when it
    /// isn't.
    public func setPolling(_ on: Bool) {
        guard on, fetches else {
            poll?.cancel()
            poll = nil
            return
        }
        guard poll == nil else { return }
        let (sync, clock) = (sync, clock)
        poll = Task { [weak self] in
            let model = self
            await sync.pollAdvisories(
                now: { clock.now() },
                onResult: { [weak model] result in await model?.fetched(result) })
        }
    }

    /// Fetches the list now, however recent the last try: a tapped route alert
    /// is about a notice the cached list may not have yet.
    public func fetchNow() async {
        guard fetches else { return }
        fetched(await sync.refreshAdvisories(now: clock.now()))
    }

    private func fetched(_ result: SyncEngine.AdvisoryRefresh) {
        switch result {
        case .replaced(let live):
            // Keys for advisories that are no longer in the list can go.
            dismissals.prune(keeping: live)
        case .confirmed: break
        case .failed: return
        }
        changed()
        let list = store.manifest.flatMap { store.advisoryFeed(region: $0.region) }?.suspensions ?? []
        guard list != suspensions else { return }
        suspensions = list
        onSuspensions?()
    }

    /// Reset: the dismissals and the cached lists go (the next view fetches again).
    public func reset() {
        dismissals.removeAll()
        store.removeAdvisoryFeeds()
        routeIds = nil
    }
}
