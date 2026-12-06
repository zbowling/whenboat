import Foundation

/// A synthetic, clearly-labelled SF Bay–style timetable for demo mode,
/// previews, screenshots and the simulator. Never mixed with real data
/// (it lives in its own SnapshotStore directory) and always `synthetic: true`.
public enum DemoData {
    public static let zone = "America/Los_Angeles"
    public static let screenshotInstant = WBTime.parse("2026-12-07T16:48:00-08:00")!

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

    static let schedule = ScheduleInfo(
        version: "demo-1", synthetic: true,
        source: .init(id: "demo", name: "WhenBoat demo (synthetic, not a real timetable)", feedVersion: "demo-1", url: nil),
        coverage: nil)

    public static func day(_ date: String) -> DayFile {
        let weekend = WBTime.isoWeekday(date) >= 6
        var trips: [DayTrip] = []
        for (route, stops, weekday, weekendTimes, gap) in patterns {
            for t in weekend ? weekendTimes : weekday {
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
    public static func install(into store: SnapshotStore, now: Date) {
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
                TerminalCatalog(apiVersion: 1, region: "sfbay", scheduleVersion: schedule.version, terminals: terminals, retired: []),
                to: "terminals.json")
            var d = start
            while d < end {
                var file = day(d)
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

    /// The screenshot commute: home Alameda Seaplane, work SF Ferry Building.
    public static var commute: Commute {
        Commute(
            id: "demo-commute", name: "Alameda ⇄ SF", timeZone: zone, days: [1, 2, 3, 4, 5], home: "alameda-seaplane",
            work: "sf-ferry-building",
            morning: .init(start: "06:30", end: "10:00", accessMinutes: 12, marginMinutes: 5, mode: .bike, placeLabel: "home"),
            evening: .init(start: "16:00", end: "19:30", accessMinutes: 15, marginMinutes: 5, mode: .walk, placeLabel: "work"))
    }
}
