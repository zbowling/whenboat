import Foundation
import Testing

@testable import WhenBoatKit

// A terminal renamed since a trip was saved (as the web board's
// `resolveSaved`). The catalog lists the old id in `retired` with its
// `replacedBy`; without following it, the trip would drop to the catalog's
// first pair and the default minutes.

@Suite("A renamed terminal")
struct RenamedTerminalTests {
    static let now = WBTime.parse("2026-12-07T16:48:00-08:00")!

    /// The demo bay, whose catalog says `retired`.
    static func store(retired: [TerminalCatalog.Retired]) throws -> SnapshotStore {
        let store = SnapshotStore(
            directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-renamed-\(UUID().uuidString)"))
        DemoData.install(into: store, now: now)
        var catalog = try #require(store.terminals)
        catalog.retired = retired
        try store.write(catalog, to: "terminals.json")
        store.invalidate()
        return store
    }

    /// The demo's trip as saved before the rename: to `alameda-point`, which
    /// the timetable now calls `alameda-seaplane`, with a time typed for each end.
    static var settings: UserSettings { saved("alameda-point") }

    static func saved(_ home: String) -> UserSettings {
        var s = demoTripSettings()
        s.browseRoute = .init(from: "sf-ferry-building", to: home)
        s.terminals = [home: TerminalTime(typedMinutes: 12), "sf-ferry-building": TerminalTime(typedMinutes: 15)]
        s.seed = TripPair(from: "sf-ferry-building", to: home)
        return s
    }

    @Test func theCatalogFollowsReplacedBy() {
        let live = DemoData.catalog(.bay)
        func catalog(_ retired: [TerminalCatalog.Retired]) -> TerminalCatalog {
            TerminalCatalog(apiVersion: 1, region: "sfbay", scheduleVersion: "v", terminals: live, retired: retired)
        }
        let renamed = catalog([.init(id: "alameda-point", replacedBy: "alameda-seaplane")])
        #expect(renamed.resolved("alameda-point") == "alameda-seaplane")
        #expect(renamed.resolved("sf-ferry-building") == "sf-ferry-building", "a listed terminal is itself")
        #expect(renamed.resolved("nowhere") == nil)
        #expect(catalog([.init(id: "alameda-point", replacedBy: nil)]).resolved("alameda-point") == nil, "gone for good")
        // Renamed twice: followed through, at most 4 hops; a loop is unknown.
        let chain = catalog([.init(id: "a", replacedBy: "b"), .init(id: "b", replacedBy: "alameda-seaplane")])
        #expect(chain.resolved("a") == "alameda-seaplane")
        let long = catalog((0..<5).map { .init(id: "h\($0)", replacedBy: $0 == 4 ? "alameda-seaplane" : "h\($0 + 1)") })
        #expect(long.resolved("h1") == "alameda-seaplane")
        #expect(long.resolved("h0") == nil, "more than 4 hops")
        #expect(catalog([.init(id: "a", replacedBy: "b"), .init(id: "b", replacedBy: "a")]).resolved("a") == nil)
        #expect(catalog([.init(id: "a", replacedBy: "gone")]).resolved("a") == nil, "a replacement the catalog doesn't list")
    }

    /// The saved trip keeps answering after the rename: the same pair under
    /// its new id with the rider's own minutes, never the catalog's first pair
    /// with the default ones.
    @Test func aSavedTripFollowsTheRename() throws {
        let store = try Self.store(retired: [.init(id: "alameda-point", replacedBy: "alameda-seaplane")])
        for decision in [nil, try TripWiring.decision(Self.settings.following(store.terminals), store: store, now: Self.now)] {
            func state(_ s: UserSettings) throws -> ClockState {
                try #require(TripSurface.state(settings: s, store: store, decision: decision, now: Self.now, deviceTimeZone: DemoData.zone))
            }
            let renamed = try state(Self.settings)
            #expect(renamed.from.id == "sf-ferry-building" && renamed.to.id == "alameda-seaplane")
            #expect(renamed.plan.accessMinutes == 15, "the rider's own minutes")
            #expect(renamed.answer.text == (try state(Self.saved("alameda-seaplane"))).answer.text)
        }
    }

    /// Every surface's flip and pair lookups see the same ids, and the
    /// settings themselves are not rewritten.
    @Test func followingIsReadOnlyAndCoversTheBrowsedPair() throws {
        let store = try Self.store(retired: [.init(id: "alameda-point", replacedBy: "alameda-seaplane")])
        var s = Self.settings
        s.browseRoute = .init(from: "alameda-point", to: "sf-ferry-building")
        let followed = s.following(store.terminals)
        #expect(followed.seed == TripPair(from: "sf-ferry-building", to: "alameda-seaplane"))
        #expect(followed.terminals["alameda-seaplane"]?.typedMinutes == 12 && followed.terminals["alameda-point"] == nil)
        #expect(followed.browseRoute == .init(from: "alameda-seaplane", to: "sf-ferry-building"))
        #expect(s.seed?.to == "alameda-point", "the saved settings keep what was saved")
        s.browsing = true
        let browsing = try #require(ClockState.make(settings: s, store: store, now: Self.now, deviceTimeZone: DemoData.zone))
        #expect(browsing.from.id == "alameda-seaplane" && browsing.to.id == "sf-ferry-building")
        // A pair asked for by its old id (a tapped alert, an intent's route). Neither the
        // browsed pair nor the fallback for an unknown terminal (the catalog's first pair)
        // gives it, so this fails without the override being followed.
        let third = try #require(store.terminals?.terminals.first { $0.id == "oakland" })
        let fallback = try #require(
            ClockState.make(
                settings: s, store: store, now: Self.now, deviceTimeZone: DemoData.zone,
                routeOverride: .init(from: third.id, to: "nowhere")))
        #expect(fallback.from.id != third.id || fallback.to.id != "alameda-seaplane", "the fallback is another pair")
        let asked = try #require(
            ClockState.make(
                settings: s, store: store, now: Self.now, deviceTimeZone: DemoData.zone,
                routeOverride: .init(from: third.id, to: "alameda-point")))
        #expect(asked.from.id == third.id && asked.to.id == "alameda-seaplane")
        #expect(asked.route == .init(from: third.id, to: "alameda-seaplane"))
    }

    /// A renamed terminal follows in the typed times and the seed.
    @Test func typedTimesAndTheSeedFollowARename() throws {
        var s = UserSettings()
        s.terminals = ["alameda-point": TerminalTime(typedMinutes: 23)]
        s.seed = TripPair(from: "alameda-point", to: TripWiring.work)
        let store = try Self.store(retired: [.init(id: "alameda-point", replacedBy: TripWiring.home)])
        let followed = s.following(store.terminals)
        #expect(followed.terminals == [TripWiring.home: TerminalTime(typedMinutes: 23)])
        #expect(followed.seed == TripPair(from: TripWiring.home, to: TripWiring.work))
    }

    // MARK: The surfaces that plan with the rider's minutes

    /// An App Intent's minutes for a pair (`IntentContext.plan`, which is
    /// `TripSurface.plan`): a time typed before the rename still counts for
    /// the terminal under its new id.
    @Test func anIntentPlansWithTheTypedTimeAfterARename() throws {
        let store = try Self.store(retired: [.init(id: "alameda-point", replacedBy: "alameda-seaplane")])
        let intents = HereSourceChecks.code(try HereSourceChecks.read("Shared/App/IntentSupport.swift"))
        // The commute model: an intent plans with the typed time of the terminal as the timetable names it now.
        #expect(intents.contains("TripSurface.plan(settings: settings, store: store"))
        var typed = UserSettings()
        typed.terminals = ["alameda-point": TerminalTime(typedMinutes: 23)]
        typed.bufferMinutes = 4
        let plan = TripSurface.plan(settings: typed, store: store, decision: nil, from: "alameda-point")
        #expect(plan.accessMinutes == 23 && plan.marginMinutes == 4)
        #expect(TripSurface.plan(settings: typed, store: store, decision: nil, from: "alameda-seaplane") == plan)
    }

    // MARK: Armed reminders

    /// A reminder armed for the first boat at least half an hour ahead on
    /// `from` → `to` as the timetable names them now, saved as it was before
    /// the rename: `was` in place of `now` in its terminals, key and sailing id.
    static func reminder(
        _ store: SnapshotStore, from: String, to: String, was old: String, now renamed: String
    ) throws
        -> (saved: ArmedReminder, sailing: Sailing, board: DepartureBoard)
    {
        let today = WBTime.localDate(now, DemoData.zone)
        let board = try #require(store.board(from: from, to: to, windowStart: today, days: 2, now: now))
        let sailing = try #require(board.sailings.first { WBTime.parse($0.scheduledDeparture)! > now.addingTimeInterval(1800) })
        let dep = WBTime.parse(sailing.scheduledDeparture)!
        func before(_ r: TerminalRef) -> TerminalRef {
            r.id == renamed ? TerminalRef(id: old, name: "Alameda Point", shortName: "Alameda Point") : r
        }
        let origin = before(board.from)
        let saved = ArmedReminder(
            key: ReminderPlanner.key(region: board.region, serviceDate: sailing.serviceDate, tripId: sailing.tripId, originId: origin.id),
            region: board.region, sailingId: sailing.id.replacingOccurrences(of: renamed, with: old), serviceDate: sailing.serviceDate,
            tripId: sailing.tripId, from: origin, to: before(board.to), scheduledDeparture: dep,
            fireAt: dep.addingTimeInterval(-20 * 60), accessMinutes: 15, marginMinutes: 5, sound: .horn, timeZone: board.timeZone)
        return (saved, sailing, board)
    }

    /// A reminder armed before the rename kept the retired ids: its board
    /// lookup found nothing, so it was only ever "missing data, keep" (no
    /// earlier estimate or cancellation reached it), the row under the new
    /// id showed no bell, and arming from that row made a second OS request
    /// for the same boat. It is found on the pair as named now and re-keyed
    /// there: the key the row has, the sailing's id, the new terminals.
    @Test(arguments: [true, false])
    func anArmedReminderFollowsTheRename(originRenamed: Bool) throws {
        let store = try Self.store(retired: [.init(id: "alameda-point", replacedBy: "alameda-seaplane")])
        let (from, to) = originRenamed ? ("alameda-seaplane", "sf-ferry-building") : ("sf-ferry-building", "alameda-seaplane")
        let (saved, sailing, board) = try Self.reminder(store, from: from, to: to, was: "alameda-point", now: "alameda-seaplane")
        #expect([saved.from.id, saved.to.id].contains("alameda-point"))
        let lookup: (String, String) -> DepartureBoard? = {
            store.board(from: $0, to: $1, windowStart: saved.serviceDate, days: 2, now: Self.now)
        }
        // As it was: no board under the retired id.
        #expect(lookup(saved.from.id, saved.to.id) == nil)

        let out = ReminderPlanner.reconcile(saved, following: store.terminals, now: Self.now, style: .h12, board: lookup)
        #expect(out.action == .keep)
        let rekey = try #require(out.rekey)
        let rowKey = ReminderPlanner.key(region: board.region, serviceDate: sailing.serviceDate, tripId: sailing.tripId, originId: from)
        #expect(rekey == ReminderRekey(tripId: sailing.tripId, sailingId: sailing.id, key: rowKey, from: board.from, to: board.to))
        let followed = saved.rekeyed(rekey)
        #expect(followed.from == board.from && followed.to == board.to && followed.sailingId == sailing.id)
        #expect((followed.key != saved.key) == originRenamed, "the key carries the origin's id")
        #expect(followed.fireAt == saved.fireAt && followed.accessMinutes == 15, "the same alert")
        // The row for that boat now has the reminder's key: one bell, one request.
        var s = UserSettings()
        s.browsing = true
        s.browseRoute = .init(from: from, to: to)
        let state = try #require(ClockState.make(settings: s, store: store, now: Self.now, deviceTimeZone: DemoData.zone))
        let row = try #require(state.rows(limit: nil, armed: [followed.key], now: Self.now).first { $0.id == sailing.id })
        #expect(row.armed && row.reminderKey == followed.key)
        // Followed once: the same data again changes nothing.
        let again = ReminderPlanner.reconcile(followed, following: store.terminals, now: Self.now, style: .h12, board: lookup)
        #expect(again.action == .keep && again.rekey == nil)

        // Delivery judges it on the same board, and re-keys the same way.
        let shown = ReminderPlanner.deliver(saved, following: store.terminals, now: saved.fireAt, style: .h12, board: lookup)
        #expect(shown.action == .show && shown.rekey == rekey)
        // The boat has gone: nothing, as for any reminder (not "keep" for want of a board).
        let late = WBTime.parse(sailing.scheduledDeparture)!.addingTimeInterval(60)
        let lateOut = ReminderPlanner.deliver(saved, following: store.terminals, now: late, style: .h12) {
            store.board(from: $0, to: $1, windowStart: saved.serviceDate, days: 2, now: late)
        }
        #expect(lateOut.action == .drop)
    }

    /// The boat gone from the timetable that renamed the terminal: removed
    /// with the engine's words, as for any reminder. Under the retired ids
    /// it was kept for ever (no board is never a cancellation).
    @Test func aFollowedReminderWhoseBoatIsGoneIsRemoved() throws {
        let store = try Self.store(retired: [.init(id: "alameda-point", replacedBy: "alameda-seaplane")])
        var (saved, _, _) = try Self.reminder(
            store, from: "alameda-seaplane", to: "sf-ferry-building", was: "alameda-point", now: "alameda-seaplane")
        saved.tripId = "gone-trip"
        saved.scheduledDeparture = saved.scheduledDeparture.addingTimeInterval(7 * 60)
        let out = ReminderPlanner.reconcile(saved, following: store.terminals, now: Self.now, style: .h12) {
            store.board(from: $0, to: $1, windowStart: saved.serviceDate, days: 2, now: Self.now)
        }
        #expect(out.action == .remove && out.rekey == nil)
        #expect(out.text.message == ReminderPlanner.goneMessage("en"))
    }

    /// Nothing to follow: no rename, a terminal gone for good, or two ends
    /// that would become one. The reminder is reconciled as saved.
    @Test func aReminderWithNothingToFollowIsReconciledAsSaved() throws {
        let renamed = try Self.store(retired: [.init(id: "alameda-point", replacedBy: "alameda-seaplane")])
        let (saved, sailing, board) = try Self.reminder(
            renamed, from: "alameda-seaplane", to: "sf-ferry-building", was: "alameda-point", now: "alameda-seaplane")
        var current = saved
        current.from = board.from
        current.sailingId = sailing.id
        current.key = ReminderPlanner.key(
            region: board.region, serviceDate: sailing.serviceDate, tripId: sailing.tripId, originId: board.from.id)
        #expect(current.following(renamed.terminals) == current)
        let kept = ReminderPlanner.reconcile(current, following: renamed.terminals, now: Self.now, style: .h12) {
            renamed.board(from: $0, to: $1, windowStart: current.serviceDate, days: 2, now: Self.now)
        }
        #expect(kept.action == .keep && kept.rekey == nil)

        let gone = try Self.store(retired: [.init(id: "alameda-point", replacedBy: nil)])
        #expect(saved.following(gone.terminals) == saved)
        var asked: [String] = []
        let out = ReminderPlanner.reconcile(saved, following: gone.terminals, now: Self.now, style: .h12) { from, to in
            asked = [from, to]
            return gone.board(from: from, to: to, windowStart: saved.serviceDate, days: 2, now: Self.now)
        }
        #expect(asked == ["alameda-point", "sf-ferry-building"])
        #expect(out.action == .keep && out.rekey == nil, "missing data is never a cancellation")
        let merged = try Self.store(retired: [.init(id: "alameda-point", replacedBy: "sf-ferry-building")])
        #expect(saved.following(merged.terminals) == saved)
        #expect(saved.following(nil) == saved)
    }

    /// The scheduler reconciles and delivers through the catalog, and a
    /// tapped alert's pair is read through it before it is shown.
    @Test func theAppFollowsArmedRemindersAndTappedAlerts() throws {
        let scheduler = HereSourceChecks.code(try HereSourceChecks.read("Shared/App/ReminderScheduler.swift"))
        // `named: labels`: the words name the terminals as the app shows them (WoodstockTests).
        let followed = "saved, following: store.terminals, named: labels, now: now, style: style, lang: EngineLanguage.current"
        #expect(scheduler.contains("ReminderPlanner.reconcile(\n                \(followed)"))
        #expect(scheduler.contains("ReminderPlanner.deliver(\n            \(followed)"))
        #expect(!scheduler.contains("store.board(from: saved.from.id"), "never a board by the ids as saved")
        let notices = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel+Notices.swift"))
        #expect(notices.contains("let (from, to) = followedPair(from, to)"))
        #expect(notices.contains("UserSettings.Route(from: from, to: to).following(store.terminals)"))
    }

    /// Gone for good (no replacement), or a rename that would make both ends
    /// one terminal: nothing is followed, and the screen falls back to the
    /// catalog's first pair, never to another dock's times under this trip.
    @Test func aTerminalGoneForGoodStillFallsBack() throws {
        let store = try Self.store(retired: [.init(id: "alameda-point", replacedBy: nil)])
        let state = try #require(ClockState.make(settings: Self.settings, store: store, now: Self.now, deviceTimeZone: DemoData.zone))
        let first = try #require(store.terminals?.terminals.first)
        #expect(state.from.id == first.id && first.destinations.contains(state.to.id))
        let merged = try Self.store(retired: [.init(id: "alameda-point", replacedBy: "sf-ferry-building")])
        #expect(Self.settings.following(merged.terminals).seed?.to == "alameda-point")
    }
}
