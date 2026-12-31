import Foundation
import Testing

@testable import WhenBoatKit

// The watch's own trip choice (docs/platforms/apple.md "The watch's own
// choice"): applied on the wrist with no caption, the swap, kept or
// cleared by what the phone sends next, `Use iPhone's trip`, the picker's
// lists (only served destinations), and the complications reading the same
// state. Watch-only decisions, no shared fixture: the choice never leaves the watch.

@Suite("Watch: the watch's own trip choice")
struct WatchTripTests {
    static let seaplane = "alameda-seaplane"
    static let sf = "sf-ferry-building"
    static let oakland = "oakland"
    static let mainStreet = "main-street-alameda"
    static let harborBay = "harbor-bay"

    /// The demo commuter at the morning instant, and the decision the phone would send.
    static func scene(_ now: Date = TripWiring.morning) throws -> (UserSettings, SnapshotStore, TripDecision) {
        let store = TripWiring.store(now: now)
        let settings = DemoData.tripSettings(UserSettings())
        let phone = try #require(TripSurface.demoDecision(settings: settings, store: store, now: now))
        return (settings, store, phone)
    }

    /// The same answer: its state, sailing and leave-by.
    static func same(_ a: Answer, _ b: Answer) -> Bool {
        a.state == b.state && a.primary?.sailing.id == b.primary?.sailing.id && a.primary?.leaveBy == b.primary?.leaveBy
    }

    @Test func withoutAChoiceTheWatchFollowsThePhone() throws {
        let (settings, store, phone) = try Self.scene()
        let now = TripWiring.morning
        let s = try #require(WatchTrip.state(settings: settings, store: store, phone: phone, choice: nil, now: now))
        let leg = try #require(phone.leg(at: now))
        #expect(s.route.from == leg.from && s.route.to == leg.to)
        #expect(s.caption == nil && s.spokenCaption == nil)
        // `Use iPhone's trip` is no choice at all: exactly the phone's state.
        let phoneState = try #require(TripSurface.state(settings: settings, store: store, decision: phone, now: now))
        #expect(
            s.route == phoneState.route && Self.same(s.answer, phoneState.answer) && s.plan.accessMinutes == phoneState.plan.accessMinutes)
    }

    @Test func aChoiceOnTheWatchHasNoCaption() throws {
        let (settings, store, phone) = try Self.scene()
        let now = TripWiring.morning
        let choice = WatchChoice(from: Self.oakland, to: Self.mainStreet, setAt: now)
        let s = try #require(WatchTrip.state(settings: settings, store: store, phone: phone, choice: choice, now: now))
        #expect(s.route.from == Self.oakland && s.route.to == Self.mainStreet)
        #expect(s.caption == nil && s.spokenCaption == nil)
        // It holds: no later leg takes over (the phone's evening leg doesn't).
        #expect(s.tripNextChange == nil)
        let evening = now.addingTimeInterval(10 * 3600)
        let later = try #require(WatchTrip.state(settings: settings, store: store, phone: phone, choice: choice, now: evening))
        #expect(later.route.from == Self.oakland && later.route.to == Self.mainStreet)
    }

    @Test func aChoiceTakesTheUsualTimeToItsFrom() throws {
        let (settings, store, phone) = try Self.scene()
        let now = TripWiring.morning
        // The demo types 15 min to the Ferry Building and 12 to the Seaplane Lagoon.
        let toSF = WatchChoice(from: Self.sf, to: Self.seaplane, setAt: now)
        let d = try #require(WatchTrip.decision(phone: phone, choice: toSF, settings: settings, catalog: store.terminals))
        #expect(d.timeline[0].minutes == 15 && d.timeline[0].pair == toSF.pair)
        // SF → Seaplane is also the phone's evening leg, so the phone's legs follow from
        // there (item W7): the choice ends when the phone comes round to it.
        #expect(d.timeline.dropFirst().allSatisfy { leg in phone.timeline.contains(leg) })
        // Elsewhere: the default time, as the phone's decision would have it.
        let other = WatchChoice(from: Self.harborBay, to: Self.sf, setAt: now)
        let o = try #require(WatchTrip.decision(phone: phone, choice: other, settings: settings, catalog: store.terminals))
        #expect(o.timeline[0].minutes == settings.usualTime(terminal: Self.harborBay, locationOn: false).minutes)
    }

    @Test func theSwapReversesTheTripOnScreen() throws {
        let (settings, store, phone) = try Self.scene()
        let now = TripWiring.morning
        let shown = try #require(WatchTrip.state(settings: settings, store: store, phone: phone, choice: nil, now: now))
        let pair = TripPair(from: shown.route.from, to: shown.route.to)
        let swapped = try #require(WatchTrip.swapped(pair, catalog: store.terminals, now: now))
        #expect(swapped.pair == pair.reversed && swapped.setAt == now)
        let s = try #require(WatchTrip.state(settings: settings, store: store, phone: phone, choice: swapped, now: now))
        #expect(s.route.from == pair.to && s.route.to == pair.from && s.caption == nil)
        // Swapping again is the reverse once more: the swap itself doesn't know the phone's trip.
        let back = try #require(WatchTrip.swapped(swapped.pair, catalog: store.terminals, now: now))
        #expect(back.pair == pair)
    }

    @Test func swappingBackOrPickingThePhonesTripFollowsThePhoneAgain() throws {
        let (settings, store, phone) = try Self.scene()
        let now = TripWiring.morning
        let phoneTrip = try #require(WatchTrip.phoneTrip(settings: settings, store: store, phone: phone, now: now))
        #expect(phoneTrip == phone.leg(at: now)?.pair)
        // Swapped once: the watch's own choice.
        let away = try #require(WatchTrip.choosing(phoneTrip.reversed, phoneTrip: phoneTrip, now: now))
        #expect(away.pair == phoneTrip.reversed && away.setAt == now)
        // Swapped back, or the phone's trip picked under `Your trips`: no choice, so the
        // phone's evening leg takes over as usual instead of the morning trip staying pinned.
        #expect(WatchTrip.choosing(phoneTrip, phoneTrip: phoneTrip, now: now) == nil)
        let evening = now.addingTimeInterval(10 * 3600)
        let later = try #require(WatchTrip.state(settings: settings, store: store, phone: phone, choice: nil, now: evening))
        let eveningLeg = try #require(phone.leg(at: evening))
        #expect(later.route.from == eveningLeg.from && later.route.to == eveningLeg.to && later.caption == nil)
        // No phone trip known: every pick is the watch's own.
        #expect(WatchTrip.choosing(phoneTrip, phoneTrip: nil, now: now)?.pair == phoneTrip)
    }

    @Test func theChoiceEndsWhenThePhonesOwnTripComesRoundToIt() throws {
        // Item W7: a morning swap to the way home ends once the phone's evening leg is that trip.
        let (settings, store, phone) = try Self.scene()
        let now = TripWiring.morning
        let morning = try #require(phone.leg(at: now))
        let evening = try #require(phone.timeline.first { $0.at > now && $0.pair != morning.pair })
        let choice = try #require(WatchTrip.choosing(evening.pair, phoneTrip: morning.pair, now: now))
        // Before the evening leg: the watch's own choice.
        let before = evening.at.addingTimeInterval(-60)
        #expect(!WatchTrip.ended(choice, phone: phone, now: before))
        let held = try #require(WatchTrip.state(settings: settings, store: store, phone: phone, choice: choice, now: before))
        #expect(held.route.from == evening.from && held.caption == nil)
        // From the evening leg: the phone has caught up, and the app clears it.
        let after = evening.at.addingTimeInterval(60)
        #expect(WatchTrip.ended(choice, phone: phone, now: after))
        let caught = try #require(WatchTrip.state(settings: settings, store: store, phone: phone, choice: choice, now: after))
        #expect(caught.route.from == evening.from && caught.route.to == evening.to && caught.caption == nil)
        // Even with the file still on the wrist (a complication's later entry), the phone's
        // later legs come back: the decision carries them after the caught-up leg.
        let followed = try #require(WatchTrip.decision(phone: phone, choice: choice, settings: settings, catalog: store.terminals))
        #expect(followed.timeline.contains { $0.at == evening.at && $0.pair == evening.pair })
        // A choice the phone never reaches holds as before.
        let other = WatchChoice(from: Self.oakland, to: Self.mainStreet, setAt: now)
        #expect(!WatchTrip.ended(other, phone: phone, now: after))
    }

    @Test func theWatchShowsItsChoiceOnlyWhileItIsServedAndOnScreen() throws {
        let (settings, store, phone) = try Self.scene()
        let now = TripWiring.morning
        let catalog = store.terminals
        let choice = WatchChoice(from: Self.oakland, to: Self.mainStreet, setAt: now)
        let mine = WatchTrip.state(settings: settings, store: store, phone: phone, choice: choice, now: now)
        #expect(WatchTrip.shows(choice, state: mine, catalog: catalog))
        let theirs = WatchTrip.state(settings: settings, store: store, phone: phone, choice: nil, now: now)
        #expect(!WatchTrip.shows(nil, state: theirs, catalog: catalog))
        // A stored choice the timetable no longer serves: the screen follows the
        // phone, so the picker checks `Use iPhone's trip`, not a trip.
        var oneWay = try #require(catalog)
        for i in oneWay.terminals.indices where oneWay.terminals[i].id == Self.oakland {
            oneWay.terminals[i].destinations.removeAll { $0 == Self.mainStreet }
        }
        #expect(!WatchTrip.shows(choice, state: theirs, catalog: oneWay))
        #expect(!WatchTrip.shows(choice, state: nil, catalog: catalog))
    }

    @Test func noSwapWhenTheWayBackIsNotServed() throws {
        let store = TripWiring.store()
        var catalog = try #require(store.terminals)
        // A one-way route: Harbor Bay to San Francisco only.
        for i in catalog.terminals.indices where catalog.terminals[i].id == Self.sf {
            catalog.terminals[i].destinations.removeAll { $0 == Self.harborBay }
        }
        #expect(WatchTrip.swapped(TripPair(from: Self.harborBay, to: Self.sf), catalog: catalog, now: TripWiring.morning) == nil)
        #expect(WatchTrip.served(TripPair(from: Self.sf, to: Self.harborBay), catalog: catalog) == nil)
        // A choice that is no longer served is ignored: the watch follows the phone.
        let stale = WatchChoice(from: Self.sf, to: Self.harborBay, setAt: TripWiring.morning)
        #expect(WatchTrip.live(stale, catalog: catalog) == nil)
        let phone = TripDecision(madeAt: TripWiring.morning, timeline: [])
        #expect(WatchTrip.decision(phone: phone, choice: stale, settings: UserSettings(), catalog: catalog) == phone)
    }

    /// `Forget my trips`, or a setup closed with nothing chosen: the watch asks for a terminal until one is picked.
    @Test func withNoTripKnownTheWatchShowsNoneUntilOneIsPicked() throws {
        let (settings, now) = (UserSettings(), TripWiring.morning)
        let store = TripWiring.store(now: now)
        for phone in [nil, TripDecision(madeAt: now, timeline: [])] {
            #expect(WatchTrip.state(settings: settings, store: store, phone: phone, choice: nil, now: now) == nil)
            #expect(WatchTrip.phoneTrip(settings: settings, store: store, phone: phone, now: now) == nil)
            // Even the pair the main screens open on is the rider's own once it is picked on the wrist.
            let pair = TripPair(from: settings.browseRoute.from, to: settings.browseRoute.to)
            let choice = try #require(WatchTrip.choosing(pair, phoneTrip: nil, now: now))
            let s = try #require(WatchTrip.state(settings: settings, store: store, phone: phone, choice: choice, now: now))
            #expect(s.route.from == pair.from && s.route.to == pair.to)
        }
    }

    /// The list the watch fetched itself marks its boats, as on the phone.
    @Test func aSuspendedRouteIsSuspendedOnTheWatch() throws {
        let (settings, store, phone) = try Self.scene()
        let now = TripWiring.morning
        let before = try #require(WatchTrip.state(settings: settings, store: store, phone: phone, choice: nil, now: now))
        #expect(before.answer.state == .leave && store.cachedSuspensions.isEmpty)
        let region = try #require(store.manifest?.region)
        let route = try #require(before.answer.primary?.sailing.routeId)
        let body = Data(
            #"""
            {"region":"\#(region)","observedAt":null,"alerts":[],"suspensions":[
              {"route":"\#(route)","service":"ferry","start":null,"until":"2026-12-08T03:00:00-08:00","state":"suspended"}]}
            """#.utf8)
        try store.writeAdvisoryFeed(try #require(AdvisoryFeed.read(body, region: region, etag: nil, fetchedAt: now)))
        #expect(!store.cachedSuspensions.isEmpty)
        let after = try #require(WatchTrip.state(settings: settings, store: store, phone: phone, choice: nil, now: now))
        #expect(after.answer.state == .suspended && after.absoluteTitle == after.answer.text.headline)
    }

    @Test func aRenamedTerminalKeepsTheChoice() throws {
        let store = TripWiring.store()
        var catalog = try #require(store.terminals)
        catalog.retired = [.init(id: "old-oakland", replacedBy: Self.oakland)]
        let choice = WatchChoice(from: "old-oakland", to: Self.sf, setAt: TripWiring.morning)
        #expect(WatchTrip.live(choice, catalog: catalog) == TripPair(from: Self.oakland, to: Self.sf))
    }

    @Test func thePhoneSendingTheSameDecisionAgainKeepsTheChoice() throws {
        let (_, _, phone) = try Self.scene()
        let now = TripWiring.morning.addingTimeInterval(600)
        let choice = WatchChoice(from: Self.oakland, to: Self.sf, setAt: now)
        // On activation, with a settings change, in reply to the watch's request.
        #expect(WatchTrip.afterPhone(choice, old: phone, new: phone, now: now) == choice)
        // Decided again on a refresh, the same trip now: still the watch's choice.
        var again = phone
        again.madeAt = now
        again.timeline[0].at = now
        #expect(WatchTrip.afterPhone(choice, old: phone, new: again, now: now) == choice)
    }

    @Test func aNewTripFromThePhoneWins() throws {
        let (_, _, phone) = try Self.scene()
        let now = TripWiring.morning.addingTimeInterval(600)
        let choice = WatchChoice(from: Self.oakland, to: Self.sf, setAt: now)
        let current = try #require(phone.leg(at: now))
        // A pick on the phone (or a new automatic choice): another trip now.
        let picked = TripDecision(
            madeAt: now, timeline: [TripLeg(at: now, from: current.to, to: current.from, minutes: 15, mode: nil)])
        #expect(WatchTrip.afterPhone(choice, old: phone, new: picked, now: now) == nil)
        // The phone has no trip any more (`Forget my trips`, a reset).
        #expect(WatchTrip.afterPhone(choice, old: phone, new: nil, now: now) == nil)
        // The first decision the watch ever gets.
        #expect(WatchTrip.afterPhone(choice, old: nil, new: phone, now: now) == nil)
        // No choice stays no choice.
        #expect(WatchTrip.afterPhone(nil, old: phone, new: picked, now: now) == nil)
    }

    @Test func thePickerOffersOnlyServedDestinations() throws {
        let store = TripWiring.store()
        let catalog = store.terminals
        // By name (Alameda Seaplane, Harbor Bay, Main Street, Oakland, San Francisco), never FROM itself.
        #expect(WatchTrip.origins(catalog: catalog).map(\.id) == [Self.seaplane, Self.harborBay, Self.mainStreet, Self.oakland, Self.sf])
        #expect(WatchTrip.destinations(from: Self.seaplane, catalog: catalog).map(\.id) == [Self.sf])
        #expect(WatchTrip.destinations(from: Self.oakland, catalog: catalog).map(\.id) == [Self.mainStreet, Self.sf])
        #expect(
            WatchTrip.destinations(from: Self.sf, catalog: catalog).map(\.id)
                == [Self.seaplane, Self.harborBay, Self.mainStreet, Self.oakland])
        #expect(WatchTrip.destinations(from: "nowhere", catalog: catalog).isEmpty)
        #expect(WatchTrip.origins(catalog: nil).isEmpty && WatchTrip.destinations(from: Self.sf, catalog: nil).isEmpty)
    }

    @Test func yourTripsComeFromThePhonesDecisionAndTheSeed() throws {
        let (settings, store, phone) = try Self.scene()
        let now = TripWiring.morning
        let trips = WatchTrip.usualTrips(phone: phone, settings: settings, catalog: store.terminals, now: now)
        // The phone's trip now first, then its way back; each once.
        #expect(trips.first == phone.leg(at: now)?.pair)
        #expect(Set(trips) == [TripPair(from: Self.seaplane, to: Self.sf), TripPair(from: Self.sf, to: Self.seaplane)])
        #expect(trips.count == Set(trips).count)
        // Nothing known: the seed and its reverse; nothing at all: an empty section.
        var seeded = UserSettings()
        seeded.seed = TripPair(from: Self.oakland, to: Self.mainStreet)
        #expect(
            WatchTrip.usualTrips(phone: nil, settings: seeded, catalog: store.terminals, now: now)
                == [TripPair(from: Self.oakland, to: Self.mainStreet), TripPair(from: Self.mainStreet, to: Self.oakland)])
        #expect(WatchTrip.usualTrips(phone: nil, settings: UserSettings(), catalog: store.terminals, now: now).isEmpty)
    }

    @Test func yourTripsSkipUnservedPairsAndStayShort() throws {
        let store = TripWiring.store()
        let now = TripWiring.morning
        let legs = [
            (Self.oakland, Self.sf), (Self.seaplane, Self.harborBay), (Self.harborBay, Self.sf), (Self.mainStreet, Self.oakland),
        ]
        .enumerated().map { i, p in TripLeg(at: now.addingTimeInterval(Double(i) * 3600), from: p.0, to: p.1, minutes: 10, mode: nil) }
        let phone = TripDecision(madeAt: now, timeline: legs)
        let trips = WatchTrip.usualTrips(phone: phone, settings: UserSettings(), catalog: store.terminals, now: now)
        // Seaplane to Harbor Bay has no boat; the list stops at four.
        #expect(trips.count == WatchTrip.maxUsualTrips)
        #expect(!trips.contains(TripPair(from: Self.seaplane, to: Self.harborBay)))
        #expect(
            trips == [
                TripPair(from: Self.oakland, to: Self.sf), TripPair(from: Self.harborBay, to: Self.sf),
                TripPair(from: Self.mainStreet, to: Self.oakland), TripPair(from: Self.sf, to: Self.oakland),
            ])
        // Later in the day the current leg leads, then the later ones, then the earlier.
        let afternoon = WatchTrip.usualTrips(
            phone: phone, settings: UserSettings(), catalog: store.terminals, now: now.addingTimeInterval(2 * 3600 + 60))
        #expect(
            afternoon.prefix(3) == [
                TripPair(from: Self.harborBay, to: Self.sf), TripPair(from: Self.mainStreet, to: Self.oakland),
                TripPair(from: Self.oakland, to: Self.sf),
            ])
    }

    @Test func theComplicationsReadTheSameState() throws {
        let (settings, store, phone) = try Self.scene()
        let now = TripWiring.morning
        for choice in [nil, WatchChoice(from: Self.oakland, to: Self.mainStreet, setAt: now)] {
            let app = try #require(WatchTrip.state(settings: settings, store: store, phone: phone, choice: choice, now: now))
            // `LeaveProvider` on watchOS: the decision `WatchTrip.decision` gives, through `TripSurface.state`.
            let followed = WatchTrip.decision(phone: phone, choice: choice, settings: settings, catalog: store.terminals)
            let complication = try #require(TripSurface.state(settings: settings, store: store, decision: followed, now: now))
            #expect(app.route == complication.route && Self.same(app.answer, complication.answer))
            #expect(app.plan.accessMinutes == complication.plan.accessMinutes && app.plan.marginMinutes == complication.plan.marginMinutes)
            #expect(app.tripNextChange == complication.tripNextChange)
        }
    }

    @Test func theChoiceFileSitsBesideTheDecisionOutsideBackups() throws {
        let file = TripFiles.watchChoice(appGroup: nil, demo: true)
        #expect(file.url.lastPathComponent == "watch-choice.json")
        #expect(file.url.deletingLastPathComponent() == TripFiles.decision(appGroup: nil, demo: true).url.deletingLastPathComponent())
        let temp = TripWiring.temp(WatchChoice.self)
        let choice = WatchChoice(from: Self.oakland, to: Self.sf, setAt: TripWiring.morning)
        temp.save(choice)
        #expect(temp.load() == choice && temp.isExcludedFromBackup)
        temp.remove()
        #expect(temp.load() == nil)
        // Like every trip value, it prints redacted.
        #expect("\(choice)" == "WatchChoice(redacted)")
    }
}
