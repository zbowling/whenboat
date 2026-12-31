import Foundation
import Testing

@testable import WhenBoatKit

/// What reconcile told the rider, kept until they dismiss it
/// (docs/domain/leave-time.md "Reconcile", "With the app closed").
@Suite("Reminder notices are kept")
struct ReminderNoticeTests {
    static func at(_ s: String) -> Date { WBTime.parse(s)! }
    static func place(_ id: String, _ name: String) -> TerminalRef { TerminalRef(id: id, name: name, shortName: name) }

    static func alert(_ trip: String = "T1720", fireAt: String = "2026-12-07T16:55:00-08:00") -> ArmedReminder {
        ArmedReminder(
            key: "sfbay|2026-12-07|\(trip)|sf-ferry-building", region: "sfbay",
            sailingId: "sfbay:2026-12-07:\(trip):sf-ferry-building:alameda-seaplane", serviceDate: "2026-12-07", tripId: trip,
            from: place("sf-ferry-building", "San Francisco"), to: place("alameda-seaplane", "Alameda Seaplane"),
            scheduledDeparture: at("2026-12-07T17:20:00-08:00"), fireAt: at(fireAt), accessMinutes: 15, marginMinutes: 5, sound: .horn,
            timeZone: "America/Los_Angeles", leadMinutes: 5)
    }

    static let removal = ReminderNotice(
        removed: alert(), message: "The 5:20 PM ferry was cancelled, so its reminder was removed.",
        alternatives: ["sfbay:2026-12-07:T1805:sf-ferry-building:alameda-seaplane"])
    static let moved = ReminderNotice(
        id: "sfbay|2026-12-07|T1720|sf-ferry-building", message: "Boat horn set for 4:52 PM",
        detail: "15 min travel + 5 min margin · alert at 4:52 PM", confirms: alert(fireAt: "2026-12-07T16:52:00-08:00"))
    static let permission = ReminderNotice(id: "permission", message: "Notifications are off", action: .turnOnNotifications)

    /// One settings file, read again as the next launch does.
    static func saved(_ body: (UserDefaults, SavedNotices) throws -> Void) throws {
        let suite = "wb-notices-\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        try body(defaults, SavedNotices(defaults: defaults))
    }

    @Test func aNoticeIsThereAtTheNextLaunch() throws {
        try Self.saved { defaults, notices in
            #expect(notices.load().isEmpty)
            notices.save([Self.removal, Self.moved])
            #expect(SavedNotices(defaults: defaults).load() == [Self.removal, Self.moved])
            // Dismissed, then Reset.
            notices.save([Self.moved])
            #expect(notices.load() == [Self.moved])
            notices.save([])
            #expect(defaults.object(forKey: SavedNotices.key) == nil)
        }
    }

    /// `Notifications are off` is about the phone's settings now: the next check says it again if it still holds.
    @Test func aProblemIsNotKept() throws {
        try Self.saved { _, notices in
            notices.save([Self.permission, Self.removal])
            #expect(notices.load() == [Self.removal])
            notices.save([Self.permission])
            #expect(notices.load().isEmpty)
        }
    }

    @Test func onlyARemovalIsSaidOutsideTheApp() {
        #expect(Self.removal.isRemoval)
        #expect(!Self.moved.isRemoval)
        #expect(!Self.permission.isRemoval)
    }

    /// Without a sound or an action, and without the reminder, which is over:
    /// tapped, it opens the boat's timetable.
    @Test func whatIsPostedIsPlain() throws {
        let scheduler = HereSourceChecks.code(try HereSourceChecks.read("Shared/App/ReminderScheduler.swift"))
        let from = try #require(scheduler.range(of: "static func request(_ removal: ReminderNotice)"))
        let body = scheduler[from.upperBound...].prefix { $0 != "}" }
        #expect(body.contains("content.body = removal.message"))
        #expect(body.contains(#""sailingId": removal.sailingId, "from": removal.from, "to": removal.to"#))
        for other in ["sound", "categoryIdentifier", "userInfoKey", "interruptionLevel"] { #expect(!body.contains(other), "\(other)") }
        let model = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel+Notices.swift"))
        #expect(model.contains("guard UIApplication.shared.applicationState == .background else { return }"))
        #expect(model.contains("for n in found where n.isRemoval { await scheduler.post(n) }"))
    }

    /// However a removal's message ends, the notification that said it goes too. An alert set again for the boat has
    /// the same identifier: once it has sounded, it stays.
    @Test func whatIsPostedGoesWithItsMessage() throws {
        let scheduler = HereSourceChecks.code(try HereSourceChecks.read("Shared/App/ReminderScheduler.swift"))
        let from = try #require(scheduler.range(of: "func withdraw(_ removals: [ReminderNotice], now: Date)"))
        let body = scheduler[from.upperBound...].prefix(400)
        #expect(body.contains("armed.filter { $0.fireAt <= now }"))
        #expect(body.contains("center.removeDeliveredNotifications(withIdentifiers: over)"))
        // The list's own observer: its end, its ✕, a new alert and Reset all go through it.
        let app = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel.swift"))
        #expect(app.contains("var reminderNotices: [ReminderNotice] = [] { didSet { saveNotices(was: oldValue) } }"))
        let model = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel+Notices.swift"))
        #expect(model.contains("scheduler.withdraw(old.filter { $0.isRemoval && !shown.contains($0.id) }, now: now)"))
    }

    /// A new timetable renames the trip: the confirmation states the same alert under its new key.
    @Test func aConfirmationFollowsItsTrip() {
        let rekey = ReminderRekey(
            tripId: "T1720N", sailingId: "sfbay:2026-12-07:T1720N:sf-ferry-building:alameda-seaplane",
            key: "sfbay|2026-12-07|T1720N|sf-ferry-building")
        var notice = Self.moved
        notice.follow(rekey, from: "sfbay|2026-12-07|T1805|sf-ferry-building")
        #expect(notice == Self.moved, "another reminder's")
        notice.follow(rekey, from: Self.moved.id)
        #expect(notice.id == rekey.key)
        #expect(notice.confirms?.key == rekey.key)
        #expect(notice.confirms?.fireAt == Self.moved.confirms?.fireAt)
        #expect(notice.message == Self.moved.message)
    }

    /// The labels are made when shown, so a notice found the evening before
    /// says today's words, and a boat that has left is no longer offered.
    @Test func theBoatsOfferedAreAsTheyAreNow() throws {
        let evening = Self.at("2026-12-11T18:00:00-08:00")
        let store = SnapshotStore(
            directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-notices-\(UUID().uuidString)"))
        DemoData.install(into: store, now: evening)
        let board = try #require(store.board(from: "sf-ferry-building", to: "harbor-bay", windowStart: "2026-12-11", days: 4, now: evening))
        let monday = board.sailings.filter { $0.serviceDate == "2026-12-14" }.prefix(2)
        var alert = Self.alert()
        (alert.from, alert.to) = (board.from, board.to)
        let notice = ReminderNotice(removed: alert, message: "", alternatives: monday.map(\.id) + ["sfbay:2026-12-14:gone:a:b"])
        let labels = { (now: String) in notice.offers(store: store, now: Self.at(now), style: .h12, lang: "en").map(\.label) }
        #expect(labels("2026-12-11T18:00:00-08:00") == ["Use the 4:40 PM ferry on Mon", "Use the 5:40 PM ferry on Mon"])
        #expect(labels("2026-12-13T09:00:00-08:00") == ["Use the 4:40 PM ferry tomorrow", "Use the 5:40 PM ferry tomorrow"])
        #expect(labels("2026-12-14T16:40:00-08:00") == ["Use the 5:40 PM ferry"])
        #expect(labels("2026-12-14T17:40:00-08:00").isEmpty)
    }

    /// reminders/cases.json `removalNotice`: the message names a time and no day.
    @Test func aRemovalEndsWithItsBoatsDay() throws {
        let cases = Fixtures.cases((Fixtures.json("reminders/cases.json")["removalNotice"] as! [String: Any])["cases"])
        #expect(!cases.isEmpty)
        for c in cases {
            let holds = ReminderNotice.removalHolds(
                departure: try #require(Fixtures.date(c["departure"])), offers: c["offers"] as! Int,
                now: try #require(Fixtures.date(c["now"])), timeZone: c["timeZone"] as! String)
            #expect(holds == c["expect"] as! Bool, "\(c["id"] as! String)")
        }
    }

    /// Monday's 5:20 to Alameda Seaplane, with the 6:05 and the 7:00 offered:
    /// the instants at which the main screen looks at its message again.
    @Test func theScreenLooksAgainAsEachBoatLeavesAndAtMidnight() throws {
        let store = SnapshotStore(
            directory: FileManager.default.temporaryDirectory.appendingPathComponent("wb-notices-\(UUID().uuidString)"))
        let start = Self.at("2026-12-07T15:00:00-08:00")
        DemoData.install(into: store, now: start)
        let board = store.board(from: "sf-ferry-building", to: "alameda-seaplane", windowStart: "2026-12-07", days: 1, now: start)
        let offered = try #require(board).sailings.filter { s in
            ["T18:05", "T19:00"].contains { s.scheduledDeparture.contains($0) }
        }
        #expect(offered.count == 2)
        let removal = ReminderNotice(removed: Self.alert(), message: "", alternatives: offered.map(\.id))
        let next = { (n: ReminderNotice, now: String) in n.removalEnd(store: store, now: Self.at(now)) }
        #expect(next(removal, "2026-12-07T15:00:00-08:00") == Self.at("2026-12-07T17:20:00-08:00"))
        #expect(next(removal, "2026-12-07T17:20:00-08:00") == Self.at("2026-12-07T18:05:00-08:00"))
        #expect(next(removal, "2026-12-07T18:05:00-08:00") == Self.at("2026-12-07T19:00:00-08:00"))
        #expect(next(removal, "2026-12-07T19:00:00-08:00") == nil, "both have left")

        // Opened again days later, before that day's 5:20: it has ended.
        try Self.saved { _, notices in
            notices.save([removal])
            let kept = notices.load()
            #expect(kept == [removal])
            #expect(kept.allSatisfy { next($0, "2026-12-10T16:40:00-08:00") == nil })
        }

        // Saved by a build that kept no departure: it ends with the boat's service date.
        var older = removal
        older.departure = nil
        #expect(next(older, "2026-12-07T23:59:59-08:00") == Self.at("2026-12-08T00:00:00-08:00"))
        #expect(next(older, "2026-12-08T00:00:00-08:00") == nil)

        // The app asks at every recompute, the first one after a launch included, and wakes for the answer.
        let model = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel+Notices.swift"))
        #expect(model.contains("let next = n.removalEnd(store: store, now: now)"))
        let app = HereSourceChecks.code(try HereSourceChecks.read("WhenBoat/App/AppModel.swift"))
        #expect(app.contains("confirmationsEnd = endStaleConfirmations()"))
    }
}
