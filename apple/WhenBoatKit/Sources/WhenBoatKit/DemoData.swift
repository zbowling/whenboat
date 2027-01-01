import Foundation

/// A synthetic, clearly-labelled SF Bay–style timetable for demo mode,
/// previews, screenshots and the simulator. Never mixed with real data
/// (it lives in its own SnapshotStore directory) and always `synthetic: true`.
/// Rules: docs/platforms/apple.md "Launch arguments".
public enum DemoData {
    public static let zone = "America/Los_Angeles"
    public static let screenshotInstant = WBTime.parse("2026-12-07T16:48:00-08:00")!
    /// Woodstock's screenshot instant: Tue 2026-12-08 5:04 PM, the
    /// study's moment (a Monday has no water shuttle).
    public static let waterShuttleInstant = WBTime.parse("2026-12-08T17:04:00-08:00")!

    /// Which synthetic network: WhenBoat's San Francisco Bay demo, or the
    /// Oakland–Alameda Water Shuttle alone, for Woodstock by WhenBoat.
    public enum Network: Sendable { case bay, waterShuttle }

    static let terminals: [Terminal] = [
        .init(
            id: "sf-ferry-building", name: "San Francisco Ferry Building", shortName: "San Francisco", operator: "demo", url: nil,
            wheelchairBoarding: true,
            destinations: ["alameda-seaplane", "main-street-alameda", "oakland", "harbor-bay"]),
        .init(
            id: "alameda-seaplane", name: "Alameda Seaplane Lagoon Ferry Terminal", shortName: "Alameda Seaplane", operator: "demo",
            url: nil, wheelchairBoarding: true,
            destinations: ["sf-ferry-building"]),
        .init(
            id: "main-street-alameda", name: "Main Street Alameda Ferry Terminal", shortName: "Main Street Alameda", operator: "demo",
            url: nil, wheelchairBoarding: true,
            destinations: ["oakland", "sf-ferry-building"]),
        .init(
            id: "oakland", name: "Oakland Ferry Terminal", shortName: "Oakland", operator: "demo", url: nil, wheelchairBoarding: true,
            destinations: ["main-street-alameda", "sf-ferry-building"]),
        .init(
            id: "harbor-bay", name: "Harbor Bay Ferry Terminal", shortName: "Harbor Bay", operator: "demo", url: nil,
            wheelchairBoarding: true,
            destinations: ["sf-ferry-building"]),
    ]

    /// (route, stops, weekday times, weekend times, minutes between stops)
    static let patterns: [(String, [String], [String], [String], Int)] = [
        (
            "SEA", ["sf-ferry-building", "alameda-seaplane"],
            ["07:10", "08:40", "12:00", "15:25", "16:35", "17:20", "18:05", "19:00", "20:10"], ["10:00", "12:30", "15:00", "17:30"], 25
        ),
        (
            "SEA", ["alameda-seaplane", "sf-ferry-building"],
            ["06:30", "07:00", "07:35", "08:20", "09:15", "11:50", "14:55", "17:25", "18:40"], ["09:15", "11:45", "14:15", "16:45"], 25
        ),
        (
            "OA", ["sf-ferry-building", "main-street-alameda", "oakland"], ["07:45", "12:15", "16:50", "17:50", "18:50"],
            ["11:00", "15:30"], 18
        ),
        ("OA", ["oakland", "main-street-alameda", "sf-ferry-building"], ["06:40", "07:40", "08:40", "16:15"], ["10:00", "14:30"], 18),
        ("HB", ["sf-ferry-building", "harbor-bay"], ["16:40", "17:40", "18:40"], [], 25),
        ("HB", ["harbor-bay", "sf-ferry-building"], ["06:30", "07:30", "08:30"], [], 25),
    ]

    /// The synthetic water shuttle: the real terminal ids (so Woodstock's dock
    /// labels apply) on a made-up timetable, one boat shuttling every 22
    /// minutes with a 7-minute ride, every day but Monday.
    static let shuttleTerminals: [Terminal] = [
        .init(
            id: "alameda-bohol-circle", name: "Alameda Bohol Circle Dock", shortName: "Alameda Bohol Circle", operator: "demo",
            url: nil, wheelchairBoarding: true, destinations: ["jack-london-water-shuttle"]),
        .init(
            id: "jack-london-water-shuttle", name: "Jack London Square Water Shuttle Dock", shortName: "Jack London Water Shuttle",
            operator: "demo", url: nil, wheelchairBoarding: true, destinations: ["alameda-bohol-circle"]),
    ]

    static func catalog(_ network: Network) -> [Terminal] { network == .bay ? terminals : shuttleTerminals }

    /// (route, stops, times, minutes between stops) running on an ISO weekday.
    static func sailings(_ network: Network, weekday: Int) -> [(String, [String], [String], Int)] {
        switch network {
        case .bay:
            return patterns.map { ($0.0, $0.1, weekday >= 6 ? $0.3 : $0.2, $0.4) }
        case .waterShuttle:
            guard weekday != 1 else { return [] }
            // From Alameda every 22 minutes 7:10 AM to 7:16 PM; back 11 minutes after each.
            let starts = stride(from: 7 * 60 + 10, through: 19 * 60 + 16, by: 22)
            let clock = { (m: Int) in String(format: "%02d:%02d", m / 60, m % 60) }
            return [
                ("77075", ["alameda-bohol-circle", "jack-london-water-shuttle"], starts.map(clock), 7),
                ("77075", ["jack-london-water-shuttle", "alameda-bohol-circle"], starts.map { clock($0 + 11) }, 7),
            ]
        }
    }

    static let schedule = ScheduleInfo(
        version: "demo-1", synthetic: true,
        source: .init(id: "demo", name: "WhenBoat demo (synthetic, not a real timetable)", feedVersion: "demo-1", url: nil),
        coverage: nil)

    public static func day(_ date: String, network: Network = .bay) -> DayFile {
        var trips: [DayTrip] = []
        for (route, stops, times, gap) in sailings(network, weekday: WBTime.isoWeekday(date)) {
            for t in times {
                let h = Int(t.prefix(2))!, m = Int(t.suffix(2))!
                let start = WBTime.instant(date: date, hour: h, minute: m, zone: zone)
                let s = stops.enumerated().map { i, terminal in
                    let time = WBTime.rfc3339(start.addingTimeInterval(Double(i * gap * 60)), zone)
                    return DayStop(terminal: terminal, stopId: terminal, arrival: time, departure: time, pickup: .normal, dropOff: .normal)
                }
                trips.append(
                    DayTrip(
                        tripId: "\(route)-\(stops[0].prefix(3))-\(t.replacingOccurrences(of: ":", with: ""))", routeId: route,
                        headsign: nil, stops: s))
            }
        }
        var sched = schedule
        sched.coverage = nil
        return DayFile(
            apiVersion: 1, region: "sfbay", date: date, status: trips.isEmpty ? .noService : .service, timeZone: zone, schedule: sched,
            trips: trips)
    }

    /// Writes a three-week demo snapshot around `now` into `store`.
    public static func install(into store: SnapshotStore, now: Date, network: Network = .bay) {
        let today = WBTime.localDate(now, zone)
        let start = WBTime.addDays(today, -1)
        let end = WBTime.addDays(today, 20)
        let coverage = Coverage(start: start, end: end)
        let manifest = Manifest(
            apiVersion: 1, region: "sfbay", name: "San Francisco Bay (demo)", timeZone: zone,
            schedule: .init(version: schedule.version, synthetic: true, coverage: coverage, publishedAt: nil, source: schedule.source),
            realtime: .init(supported: false, status: .none, observedAt: nil, pollSeconds: nil),
            operators: [
                .init(id: "demo", name: "Demo operator", url: "https://whenboat.com/support", attribution: "Synthetic demo timetable")
            ],
            links: .init(terminals: "", day: "", realtime: ""))
        // The demo store is its own directory: start it fresh (realtime, cached
        // advisories and sync markers included), switching to the new timetable
        // in one step like any other install, so a reader never finds it empty.
        store.removeRealtime()
        store.removeAdvisoryFeeds()
        do {
            let staging = try store.stage(version: schedule.version)
            try staging.write(
                TerminalCatalog(
                    apiVersion: 1, region: "sfbay", scheduleVersion: schedule.version, terminals: catalog(network), retired: []),
                to: "terminals.json")
            var d = start
            while d < end {
                var file = day(d, network: network)
                file.schedule.coverage = coverage
                try staging.write(file, to: "days/\(d).json")
                d = WBTime.addDays(d, 1)
            }
            try staging.write(manifest, to: "manifest.json")
            try store.commit(staging) {
                $0 = SnapshotStore.State()
                $0.cached = coverage
                $0.lastSync = now
            }
        } catch {
            assertionFailure("demo install failed: \(error)")
        }
    }

    /// Invented passenger counts for the demo's departures on every weekday, the
    /// last eight weeks up to three days before `now`. Every fourth departure has none.
    public static func busy(now: Date) -> BusyDoc {
        let last = WBTime.addDays(WBTime.localDate(now, zone), -3)
        let counts: [(people: [Int], bikes: [Int])] = [
            ([193, 178, 215, 31, 130, 246, 202, 205], [46, 32, 40, 5, 18, 25, 54, 46]),
            ([52, 61, 44, 70, 38, 66, 59, 48], [6, 9, 4, 11, 3, 8, 7, 5]),
            ([371, 388, 352, 400, 290, 365, 379, 340], [22, 31, 27, 35, 12, 30, 28, 24]),
        ]
        let trips = (0..<7).flatMap { back -> [BusyDoc.Trip] in
            let date = WBTime.addDays(last, -back)
            let day = WBTime.isoWeekday(date)
            return sailings(.bay, weekday: day).flatMap { _, stops, times, _ in
                times.enumerated().filter { $0.offset % 4 != 0 }.map { i, time in
                    BusyDoc.Trip(
                        from: stops[0], to: Array(stops.dropFirst()), departs: time, day: day,
                        on: (0..<8).reversed().map { WBTime.addDays(date, -7 * $0) }, people: counts[i % 4 - 1].people,
                        bikes: counts[i % 4 - 1].bikes, usualBoat: .init(people: 400, bikes: 50))
                }
            }
        }
        return BusyDoc(
            timeZone: zone, synthetic: true, source: "Demo operator", from: WBTime.addDays(last, -365), to: last, notOn: [], trips: trips)
    }

    /// Woodstock's demo choices on the water shuttle: the study's
    /// 8 minutes to each dock and a 2 minute margin, Towards Oakland.
    public static func waterShuttleSettings(_ s: UserSettings) -> UserSettings {
        let pair = FixedPair.waterShuttle
        var s = s
        s.accessMinutesByTerminal = [pair.a: 8, pair.b: 8]
        s.browseMarginMinutes = 2
        // The same choices in the commute model: 8 minutes to each dock, 2 early, Towards Oakland.
        s.terminals = [pair.a: TerminalTime(typedMinutes: 8), pair.b: TerminalTime(typedMinutes: 8)]
        s.bufferMinutes = 2
        s.seed = TripPair(from: pair.a, to: pair.b)
        return pair.choosing(.outbound, in: s)
    }

    /// WhenBoat's demo choices in the commute model: Alameda Seaplane ⇄ San
    /// Francisco, 12 minutes to the Seaplane Lagoon and 15 to the Ferry
    /// Building, 5 early, with the two remembered trips a migrated commute
    /// seeds (out in the morning, back from noon), so the screenshot instant
    /// shows the way back.
    public static func tripSettings(_ s: UserSettings) -> UserSettings {
        var s = s
        s.seed = TripPair(from: commute.home, to: commute.work)
        s.terminals = [commute.home: TerminalTime(typedMinutes: 12), commute.work: TerminalTime(typedMinutes: 15)]
        s.bufferMinutes = 5
        s.pendingTripMigration = TripSetup.Pending(
            entries: [
                TripSetup.SeedEntry(from: commute.home, to: commute.work, at: 495, picked: false),
                TripSetup.SeedEntry(from: commute.work, to: commute.home, at: 1065, picked: false),
            ], setupShown: true, notes: [], dropped: [])
        return s
    }

    /// The demo choices as a version with saved commutes stored them (schema 2, `commute`), migrated as at an update.
    public static func settingsFromACommute() -> UserSettings {
        guard let saved = try? JSONSerialization.jsonObject(with: JSONEncoder.wb.encode([commute])),
            let data = try? JSONSerialization.data(withJSONObject: ["schemaVersion": 2, "commutes": saved, "defaultCommuteId": commute.id])
        else { return UserSettings() }
        return SettingsCodec.decode(data)
    }

    /// The commute behind the screenshots, as an older version saved one: home Alameda Seaplane, work SF Ferry Building.
    public static var commute: Commute {
        Commute(
            id: "demo-commute", name: "Alameda ⇄ SF", timeZone: zone, days: [1, 2, 3, 4, 5], home: "alameda-seaplane",
            work: "sf-ferry-building",
            morning: .init(start: "06:30", end: "10:00", accessMinutes: 12, marginMinutes: 5, mode: .bike, placeLabel: "home"),
            evening: .init(start: "16:00", end: "19:30", accessMinutes: 15, marginMinutes: 5, mode: .walk, placeLabel: "work"))
    }
}
