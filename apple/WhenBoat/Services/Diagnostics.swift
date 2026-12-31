#if DEBUG
import ActivityKit
import Foundation
import UserNotifications
import WhenBoatKit
import WidgetKit

/// Debug-only hooks used by the simulator acceptance tests (docs/testing.md).
/// Never compiled into release builds.
enum Diagnostics {
    // MARK: Live Activity demo (screenshots, UI tests)

    /// `-WBDemoTrip onTrack|close|cannot|arrived` (demo mode only): On my way
    /// scripts the trip's band in place of OS location, tagged `Demo location`.
    static func demoTrip(_ config: AppConfig) -> LiveDemoTrip? {
        guard config.demo else { return nil }
        return UserDefaults.standard.string(forKey: "WBDemoTrip").flatMap(LiveDemoTrip.init(rawValue:))
    }

    @MainActor private static var liveDemoStarted = false

    /// `-WBDemoLive show|trip` (demo mode only): once per launch, ends any
    /// activity left from an earlier run and shows the answer's boat on the
    /// Lock Screen with the answer's minutes, as Show on Lock Screen does
    /// (`trip`: then On my way, WhenBoat only). `-WBDemoLiveAt <instant>` then
    /// evaluates every activity at that later instant, as a background refresh
    /// would (the next-boat switch at last call, the end at departure).
    @MainActor
    static func startLiveDemoIfAsked(_ model: AppModel) async {
        #if os(iOS)
        guard model.config.demo, !liveDemoStarted, let what = UserDefaults.standard.string(forKey: "WBDemoLive") else { return }
        liveDemoStarted = true
        await model.endAllLiveActivities()
        guard let s = model.state, let p = s.answer.primary else { return }
        let id = p.sailing.id
        let (access, margin) = (s.plan.accessMinutes, s.plan.marginMinutes)
        _ = await model.showOnLockScreen(sailingId: id, access: access, margin: margin)
        #if !WOODSTOCK
        if what == "trip" { await model.startTrip(sailingId: id, access: access, margin: margin) }
        #endif
        if let later = UserDefaults.standard.string(forKey: "WBDemoLiveAt").flatMap(WBTime.parse) {
            await model.reconcileLiveActivities(at: later)
        }
        #endif
    }

    /// `-WBDumpNotifications YES`: writes the OS's pending notification requests
    /// to Documents/pending-notifications.json so a test can verify exactly what
    /// was scheduled (identifier, fire date, sound) without UI scraping. A
    /// leave alert's `fireAt` is on the app's clock: under `-WBFixedNow` its
    /// request sits `alertShift` later on the real clock (`AppConfig.alertShift`).
    @MainActor
    static func dumpPendingNotifications() async {
        guard UserDefaults.standard.bool(forKey: "WBDumpNotifications") else { return }
        let requests = await UNUserNotificationCenter.current().pendingNotificationRequests()
        let shift = AppConfig.current.alertShift
        let rows: [[String: String]] = requests.map { r in
            let fire =
                (r.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate()?.addingTimeInterval(-shift)
                ?? (r.trigger as? UNTimeIntervalNotificationTrigger)?.nextTriggerDate()
            return [
                "identifier": r.identifier,
                "fireAt": fire.map { ISO8601DateFormatter().string(from: $0) } ?? "none",
                "title": r.content.title,
                "body": r.content.body,
                "sound": r.content.sound.map(soundFileName) ?? "none",
                "interruptionLevel": "\(r.content.interruptionLevel.rawValue)",
            ]
        }
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        let doc: [String: Any] = [
            "authorization": settings.authorizationStatus.rawValue,
            "soundSetting": settings.soundSetting.rawValue,
            "pending": rows,
            "liveActivities": runningActivities(),
        ]
        let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("pending-notifications.json")
        if let data = try? JSONSerialization.data(withJSONObject: doc, options: [.prettyPrinted, .sortedKeys]) {
            try? data.write(to: url, options: .atomic)
        }
        // Append every snapshot so a test can inspect each state, not just the last.
        let log = url.deletingLastPathComponent().appendingPathComponent("pending-notifications.log.jsonl")
        if let line = try? JSONSerialization.data(withJSONObject: doc, options: [.sortedKeys]) {
            if let handle = try? FileHandle(forWritingTo: log) {
                handle.seekToEndOfFile()
                handle.write(line + Data("\n".utf8))
                try? handle.close()
            } else {
                try? (line + Data("\n".utf8)).write(to: log)
            }
        }
    }

    /// The running Live Activities (iOS): key, phase, the big row's words and leave-by.
    @MainActor
    private static func runningActivities() -> [[String: String]] {
        #if os(iOS)
        LiveActivities.running.map { a in
            let s = a.content.state
            return [
                "key": a.attributes.key, "phase": s.face.phase.rawValue, "claim": s.face.claim.rawValue,
                "lines": s.face.lines.compactMap { $0?.text }.joined(separator: " | "),
                "leaveBy": ISO8601DateFormatter().string(from: s.wall(s.face.leaveBy)),
            ]
        }
        #else
        []
        #endif
    }

    /// The bundled file a request will play, read back from the OS object via its
    /// public NSSecureCoding archive (UNNotificationSound exposes no name property).
    static func soundFileName(_ sound: UNNotificationSound) -> String {
        guard let data = try? NSKeyedArchiver.archivedData(withRootObject: sound, requiringSecureCoding: true) else {
            return "unarchivable"
        }
        if data.contains(Data("horn.caf".utf8)) { return "horn.caf" }
        return sound == .default ? "default" : "other"
    }

    /// The launch arguments that shape settings at startup: the widget demo
    /// flag, Woodstock's timing and `-WBGettingThere` on the real timetable.
    @MainActor
    static func applyLaunchArguments(_ s: inout UserSettings, config: AppConfig, store: SettingsStore) {
        applyWidgetDemo(appGroup: config.appGroup)
        applyTimingIfAsked(&s, pair: config.fixedPair, store: store)
        applyGettingThereToRealData(&s, demo: config.demo, store: store)
    }

    /// `-WBWidgetDemo YES|NO`: tells the widget extension (through the App
    /// Group) to show the demo timetable at the screenshot instant, for Home
    /// Screen screenshots. It writes one flag; real data is never touched.
    @MainActor
    static func applyWidgetDemo(appGroup: String?) {
        // Launch arguments arrive as strings ("YES"); `bool(forKey:)` reads them.
        guard UserDefaults.standard.object(forKey: "WBWidgetDemo") != nil,
            let shared = appGroup.flatMap(UserDefaults.init(suiteName:))
        else { return }
        shared.set(UserDefaults.standard.bool(forKey: "WBWidgetDemo"), forKey: "WBWidgetDemo")
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// `-WBDockMinutes <n>` (or `<a>,<b>`: the outbound FROM dock, then the
    /// other), `-WBMarginMinutes <n>` and `-WBWay outbound|inbound` (a
    /// companion app such as Woodstock): the rider's time to each dock, the
    /// margin and the direction, saved where the widgets read them, for
    /// screenshots and UI tests on a fresh simulator.
    static func applyTimingIfAsked(_ s: inout UserSettings, pair: FixedPair?, store: SettingsStore) {
        guard let pair else { return }
        let args = UserDefaults.standard
        let docks = args.string(forKey: "WBDockMinutes").map { $0.split(separator: ",").compactMap { Int($0) } }
        let margin = args.object(forKey: "WBMarginMinutes").map { _ in args.integer(forKey: "WBMarginMinutes") }
        let way = args.string(forKey: "WBWay").flatMap(FixedPair.Way.init(rawValue:))
        guard docks != nil || margin != nil || way != nil else { return }
        if let a = docks?.first {
            let b = docks?.dropFirst().first ?? a
            s = pair.setting(minutes: b, to: pair.b, in: pair.setting(minutes: a, to: pair.a, in: s))
            s.terminals[pair.a] = TerminalTime(typedMinutes: a)
            s.terminals[pair.b] = TerminalTime(typedMinutes: b)
        }
        if let margin { s.bufferMinutes = margin }
        if let way {
            s = pair.choosing(way, in: s)
            let r = pair.route(way)
            s.seed = TripPair(from: r.from, to: r.to)
        }
        s = pair.shape(s)
        store.save(s)
    }

    /// `-WBGettingThere walk|bike|drive|other` (Debug builds, demo mode or
    /// the real timetable): the rider's app-wide answer to `Getting there`,
    /// as a tap in Settings gives it, for screenshots and UI tests (a ride
    /// from the demo location, On my way by bike, the store screenshots' bike
    /// scene). A terminal's own way still wins. Unknown values change nothing.
    static func applyGettingThereIfAsked(_ s: inout UserSettings) {
        guard let raw = UserDefaults.standard.string(forKey: "WBGettingThere"), let way = GettingThere(rawValue: raw) else { return }
        s.gettingThere = way.rawValue
        s.gettingThereAsked = true
    }

    /// `-WBOwnTime <terminal id>` (demo mode): the rider reaches that
    /// terminal their own way (`TerminalTime.ownTime`, as a migrated bike or
    /// bus leg leaves it), for the mode row's UI test. Unknown ids change nothing.
    static func applyOwnTimeIfAsked(_ s: inout UserSettings) {
        guard let id = UserDefaults.standard.string(forKey: "WBOwnTime"), s.terminals[id] != nil else { return }
        s.terminals[id]?.ownTime = true
    }

    /// `-WBNoTypedTime YES` (demo mode): the rider has set no time to any
    /// terminal, for the location-off screens (`-WBFixedLocation denied`).
    static func clearTypedTimesIfAsked(_ s: inout UserSettings) {
        guard UserDefaults.standard.bool(forKey: "WBNoTypedTime") else { return }
        s.terminals = [:]
    }

    /// `-WBGettingThere` on the real timetable (the store screenshots), saved so
    /// `reloadSettings` keeps it. Demo mode applies it in `startDemo`.
    static func applyGettingThereToRealData(_ s: inout UserSettings, demo: Bool, store: SettingsStore) {
        guard !demo else { return }
        let before = s
        applyGettingThereIfAsked(&s)
        if s != before { store.save(s) }
    }

    /// `-WBDemoFresh YES` (demo mode): starts from a clean demo state, with no
    /// commutes, reminders or pending notifications left by an earlier run, so
    /// a UI test can run again on the same simulator. Real data is untouched.
    static func resetDemoIfAsked(suite: String?) {
        guard UserDefaults.standard.bool(forKey: "WBDemoFresh"), let suite else { return }
        UserDefaults(suiteName: suite)?.removePersistentDomain(forName: suite)
        UNUserNotificationCenter.current().removeAllPendingNotificationRequests()
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }

    /// `-WBDemoCancel <tripId>`: publishes a synthetic realtime document that
    /// cancels one demo trip on the fixed day, to exercise reminder reconciliation.
    static func injectDemoCancellation(into store: SnapshotStore, now: Date) {
        guard let trip = UserDefaults.standard.string(forKey: "WBDemoCancel") else { return }
        let date = WBTime.localDate(now, DemoData.zone)
        let observed = WBTime.rfc3339(now, DemoData.zone)
        let doc: [String: Any] = [
            "apiVersion": 1, "region": "sfbay", "status": "fresh", "observedAt": observed, "fetchedAt": observed,
            "trips": [["serviceDate": date, "tripId": trip, "status": "cancelled", "observedAt": observed, "stops": []]],
            "alerts": [],
        ]
        if let data = try? JSONSerialization.data(withJSONObject: doc) { try? store.writeRaw(data, to: "realtime.json") }
    }

    /// `-WBDemoEarlier <tripId>`: publishes a synthetic realtime document with a
    /// fresh estimate 3 minutes early for one demo trip at its first stop on
    /// the fixed day, to exercise an armed alert moving earlier.
    static func injectDemoEarlierEstimate(into store: SnapshotStore, now: Date) {
        guard let trip = UserDefaults.standard.string(forKey: "WBDemoEarlier") else { return }
        let date = WBTime.localDate(now, DemoData.zone)
        guard let stop = store.day(date)?.trips.first(where: { $0.tripId == trip })?.stops.first,
            let scheduled = stop.departure.flatMap(WBTime.parse)
        else { return }
        let observed = WBTime.rfc3339(now, DemoData.zone)
        let predicted = WBTime.rfc3339(scheduled.addingTimeInterval(-180), DemoData.zone)
        let doc: [String: Any] = [
            "apiVersion": 1, "region": "sfbay", "status": "fresh", "observedAt": observed, "fetchedAt": observed,
            "trips": [
                [
                    "serviceDate": date, "tripId": trip, "status": "scheduled", "observedAt": observed,
                    "stops": [["terminal": stop.terminal, "predictedDeparture": predicted, "skipped": false]],
                ]
            ],
            "alerts": [],
        ]
        if let data = try? JSONSerialization.data(withJSONObject: doc) { try? store.writeRaw(data, to: "realtime.json") }
    }

    /// `-WBDemoRename <tripId>[,<tripId>…]`: a new timetable that renames demo
    /// trips on the fixed day to `<tripId>-renamed` at the same times (as a
    /// changed calendar period renames real trips), so an armed reminder must
    /// follow its sailing to the new key (docs/domain/leave-time.md "Reconcile").
    static func renameDemoTrip(in store: SnapshotStore, now: Date) {
        guard let trips = UserDefaults.standard.string(forKey: "WBDemoRename")?.split(separator: ",").map(String.init) else { return }
        let date = WBTime.localDate(now, DemoData.zone)
        guard var day = store.day(date) else { return }
        for i in day.trips.indices where trips.contains(day.trips[i].tripId) { day.trips[i].tripId += "-renamed" }
        try? store.write(day, to: "days/\(date).json")
    }

    /// `-WBDemoDeliverAt <instant>`: a second after launch the OS hands over
    /// every armed leave alert, as a late delivery would, and the app judges
    /// it at `<instant>` (`AppModel.presentation`): shown while the boat is in
    /// port, nothing once it has left (docs/domain/leave-time.md "Delivery").
    /// `-WBDemoDeliverAfter <seconds>` waits longer, so the app can be in the
    /// background or ended by then.
    static var deliveryInstant: Date? {
        UserDefaults.standard.string(forKey: "WBDemoDeliverAt").flatMap(WBTime.parse)
    }

    /// Once per launch: coming back to the app doesn't send the alerts again.
    @MainActor private static var delivered = false

    @MainActor
    static func deliverArmedAlertsIfAsked(_ armed: [ArmedReminder]) async {
        guard deliveryInstant != nil, !delivered else { return }
        delivered = true
        let delay = max(1, UserDefaults.standard.double(forKey: "WBDemoDeliverAfter"))
        for r in armed {
            let content = UNMutableNotificationContent()
            content.title = r.title ?? ""
            content.body = r.body ?? ""
            content.interruptionLevel = .timeSensitive
            content.categoryIdentifier = "leave-alert"
            content.userInfo = ReminderScheduler.userInfo(r)
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: delay, repeats: false)
            try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: r.key, content: content, trigger: trigger))
        }
    }

    /// `-WBDemoKeep YES`: the next launch without arguments, such as the one
    /// from an alert's tap, is in demo mode at the same instant too. `NO`
    /// ends that.
    static func keepDemoIfAsked() {
        let defaults = UserDefaults.standard
        guard defaults.bool(forKey: "WBDemo"), defaults.object(forKey: "WBDemoKeep") != nil else { return }
        let keep = defaults.bool(forKey: "WBDemoKeep")
        for key in ["WBDemo", "WBFixedNow", "WBClock"] {
            if keep, let value = defaults.string(forKey: key) {
                defaults.set(value, forKey: key)
            } else {
                defaults.removeObject(forKey: key)
            }
        }
    }

    /// `-WBOpenURL whenboat://…`: opens a deep link at launch, as a tap on a
    /// widget or an alert would (screenshots of a pair other than the commute).
    @MainActor
    static func openURLIfAsked(_ model: AppModel) {
        guard let raw = UserDefaults.standard.string(forKey: "WBOpenURL"), let url = URL(string: raw) else { return }
        model.open(url)
    }

    /// `-WBDemoPlaces YES` (demo mode): Home and Work are saved, for the trip's two ends.
    @MainActor
    static func addDemoPlacesIfAsked(_ model: AppModel) {
        guard model.config.demo, UserDefaults.standard.bool(forKey: "WBDemoPlaces"), model.ends.places.isEmpty else { return }
        _ = model.save(SavedPlace(id: "demo-home", name: "Home", latE6: 37_790_500, lonE6: -122_399_500))
        _ = model.save(SavedPlace(id: "demo-work", name: "Work", latE6: 37_770_500, lonE6: -122_289_000))
    }

    /// `-WBDemoBoats YES` (demo mode): today's sailings get likely boats, for
    /// the timetable's screenshots and UI tests.
    @MainActor
    static func showDemoBoatsIfAsked(_ model: AppModel) {
        guard model.config.demo, UserDefaults.standard.bool(forKey: "WBDemoBoats"), let board = model.state?.board else { return }
        let fleet = [("Argo", 400, 50), ("Pisces", 225, 34), ("Mare Island", 330, 10)]
        let today = WBTime.localDate(model.now, board.timeZone)
        model.boats.show(
            board.sailings.filter { $0.serviceDate == today }.enumerated().map { i, s in
                let (name, people, bikes) = fleet[i % fleet.count]
                return LikelyBoat(serviceDate: s.serviceDate, tripId: s.tripId, name: name, people: people, bikes: bikes)
            })
    }

    /// `-WBDemoParking rules|live|usual` (demo mode): an invented lot at San
    /// Francisco, confirmed at `now`, for the parking line's screenshots and UI
    /// tests. `live` adds a synthetic count and `usual` synthetic usual
    /// levels, which the line marks Demo.
    static func injectDemoParking(into store: SnapshotStore, now: Date) {
        store.saveParking(nil)
        guard let mode = UserDefaults.standard.string(forKey: "WBDemoParking"), var manifest = store.manifest else { return }
        let instant = { (minutes: Double) in WBTime.rfc3339(now.addingTimeInterval(minutes * 60), DemoData.zone) }
        let count = { (kind: String, open: Int, of: Int) in
            #"""
            {"lot":"demo-lot","spaceType":"\#(kind)","countType":"openSpaces","value":\#(open),"effectiveCapacity":\#(of),
             "interval":{"start":"\#(instant(-8))","end":"\#(instant(-4))"},"liveUntil":"\#(instant(6))"}
            """#
        }
        let live = mode == "live"
        // Mondays only, so the other days of the timetable have no bar. Full from 5:40 PM.
        let usual = #"""
            {"lot":"demo-lot","days":[1],"from":"2026-10-05","to":"2026-11-30","daysCounted":8,"notOn":[],"start":"06:00",
             "stepMinutes":60,"levels":[5,10,20,30,35,40,45,50,60,65,70,84,98,100,90,60,30]}
            """#
        let body = #"""
            {"timeZone":"\#(DemoData.zone)","lots":[{"id":"demo-lot","terminal":"sf-ferry-building",
             "spaces":{"cars":100,"ev":10,"ada":null,"motorcycles":null},"rules":[{"from":"2026-12-01","until":null,
             "paid":[{"days":[1,2,3,4],"start":"06:00","end":"22:00","hourlyCents":75,"dailyCents":300,"mobileFeeCents":35}],
             "exempt":["adaEv"],"unknownOn":[]}],
             "pay":{"machine":true,"app":"ParkDemo","text":{"word":"PARK","to":"00000","zone":"DEMO"}},
             "source":{"name":"Demo City","url":"https://example.com/parking","checked":"2026-12-01"}}],
             "usual":{"synthetic":true,"profiles":[\#(mode == "usual" ? usual : "")]},
             "live":{"status":"\#(live ? "live" : "off")","synthetic":\#(live),
             "readings":[\#(live ? [count("general", 32, 90), count("ev", 3, 10)].joined(separator: ",") : "")]}}
            """#
        guard let doc = ParkingDoc.read(Data(body.utf8)) else { return assertionFailure("the demo lot is unreadable") }
        manifest.links.parking = "/v1/regions/sfbay/parking"
        try? store.write(manifest, to: "manifest.json")
        store.saveParking(SavedParking(doc: doc, etag: nil, fetchedAt: now))
    }

    /// `-WBDemoBusy YES` (demo mode): invented passenger counts, confirmed at
    /// `now`, for how full each boat usually is. The words mark them Demo.
    static func injectDemoBusy(into store: SnapshotStore, now: Date) {
        store.saveBusy(nil)
        guard UserDefaults.standard.bool(forKey: "WBDemoBusy"), var manifest = store.manifest else { return }
        manifest.links.busy = "/v1/regions/sfbay/busy"
        try? store.write(manifest, to: "manifest.json")
        store.saveBusy(SavedBusy(doc: DemoData.busy(now: now), etag: nil, fetchedAt: now))
    }

    /// `-WBDemoAdvisory YES|noService|suspended|unconfirmed` (demo mode): a synthetic `/alerts` list,
    /// confirmed at `now`, for the advisory banner's screenshots and UI tests.
    /// Every header says `Demo`. `YES` gives a reduced-service notice on the
    /// Seaplane route plus a Ferry Building notice (`1 other notice`); `noService`
    /// makes the first one a no-service notice (the slashed-circle glyph).
    /// On the water shuttle (Woodstock), the same two kinds: a reduced or no
    /// service notice on route 77075 and an Alameda Landing dock notice.
    /// `suspended` and `unconfirmed` also mark that route's boats of the next
    /// 90 minutes (docs/domain/suspensions.md).
    static func injectDemoAdvisories(into store: SnapshotStore, now: Date, network: DemoData.Network = .bay) {
        guard let mode = UserDefaults.standard.string(forKey: "WBDemoAdvisory"), mode != "NO" else { return }
        let none = mode == "noService"
        let marks = ["suspended", "unconfirmed"].contains(mode)
        let updated = WBTime.rfc3339(now.addingTimeInterval(-3600), DemoData.zone)
        let start = WBTime.rfc3339(now.addingTimeInterval(-2 * 3600), DemoData.zone)
        let end = WBTime.rfc3339(now.addingTimeInterval(6 * 3600), DemoData.zone)
        func item(_ fields: [String: JSONValue]) -> JSONValue {
            .object(
                [
                    "source": .string("whenboat"), "description": .null, "url": .null, "terminals": .array([]), "routes": .array([]),
                    "activePeriods": .array([.object(["start": .string(start), "end": .string(end)])]),
                    "updatedAt": .string(updated),
                ].merging(fields) { $1 })
        }
        let shuttle: [JSONValue] = [
            item([
                "id": .string("wb-demo-shuttle"), "routes": .array([.string("77075")]),
                "effect": .string(none ? "NO_SERVICE" : "REDUCED_SERVICE"),
                "header": .string(
                    marks
                        ? "Demo: the water shuttle has been suspended until further notice."
                        : none
                            ? "Demo: Woodstock is out of service this evening while the boat is repaired."
                            : "Demo: Woodstock is running every 44 minutes this evening."),
                "description": .string("A synthetic notice for demo mode. The demo timetable doesn't change."),
                "url": .string("https://whenboat.com"),
            ]),
            item([
                "id": .string("wb-demo-dock"), "terminals": .array([.string("alameda-bohol-circle")]), "effect": .string("OTHER_EFFECT"),
                "header": .string("Demo: the Alameda Landing gangway is narrowed. Allow an extra minute."),
            ]),
        ]
        let alerts: [JSONValue] =
            network == .waterShuttle
            ? shuttle
            : [
                item([
                    "id": .string("wb-demo-seaplane"), "routes": .array([.string("SEA")]),
                    "effect": .string(none ? "NO_SERVICE" : "REDUCED_SERVICE"),
                    "header": .string(
                        marks
                            ? "Demo: Seaplane ferry service has been suspended until further notice."
                            : none
                                ? "Demo: no Seaplane boats this evening while the dock is repaired."
                                : "Demo: Seaplane boats are running every 45 minutes this evening."),
                    "description": .string("A synthetic notice for demo mode. The demo timetable doesn't change."),
                    "url": .string("https://whenboat.com"),
                ]),
                item([
                    "id": .string("wb-demo-gate"), "terminals": .array([.string("sf-ferry-building")]), "effect": .string("OTHER_EFFECT"),
                    "header": .string("Demo: Gate E at the Ferry Building is closed. Board at Gate F."),
                ]),
            ]
        let shuttles = network == .waterShuttle
        let off: JSONValue = .object([
            "route": .string(shuttles ? "77075" : "SEA"), "service": .string(shuttles ? "shuttle" : "ferry"), "start": .null,
            "until": .string(WBTime.rfc3339(now.addingTimeInterval(90 * 60), DemoData.zone)), "state": .string(mode),
        ])
        let suspensions = marks ? [off] : []
        try? store.writeAdvisoryFeed(
            AdvisoryFeed(region: "sfbay", alerts: alerts, etag: nil, fetchedAt: now, suspensions: suspensions))
    }
}
#endif
