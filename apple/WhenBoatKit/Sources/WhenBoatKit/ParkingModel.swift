import Foundation
import Observation

// The saved `/parking` document and the line made from it (docs/flows/parking.md).
// The request carries no route, terminal or identifier: the document covers the
// region and is matched here. Parking never changes an answer, a row or a leave alert.

/// The document as last received, and when a 200 or 304 last confirmed it.
public struct SavedParking: Codable, Hashable, Sendable {
    public var doc: ParkingDoc
    public var etag: String?
    public var fetchedAt: Date

    public init(doc: ParkingDoc, etag: String?, fetchedAt: Date) {
        self.doc = doc
        self.etag = etag
        self.fetchedAt = fetchedAt
    }
}

/// What one request for a region-wide document (`/parking`, `/busy`) gave.
public enum DocumentReply: Sendable, Equatable {
    case document(Data, etag: String?)
    /// A 304: the saved copy still holds.
    case confirmed
    /// A 404: the service doesn't serve it.
    case gone
    case failed
}

public extension SnapshotStore {
    private static var parkingFile: String { "parking.json" }

    var parking: SavedParking? { read(Self.parkingFile) }

    /// Nil drops the copy (a service without parking, Reset).
    func saveParking(_ saved: SavedParking?) {
        guard let saved else { return remove(Self.parkingFile) }
        try? write(saved, to: Self.parkingFile)
    }
}

public extension ParkingDoc {
    /// The document in `body`, or nil when the engine couldn't read every date and time in it.
    static func read(_ body: Data) -> Self? {
        guard let doc = try? JSONDecoder.wb.decode(Self.self, from: body), doc.isReadable else { return nil }
        return doc
    }

    private var isReadable: Bool {
        TimeZone(identifier: timeZone) != nil && lots.allSatisfy(\.isReadable)
            && (usual?.profiles.allSatisfy(\.isReadable) ?? true)
            && live.readings.allSatisfy { WBTime.parse($0.interval.end) != nil && WBTime.parse($0.liveUntil) != nil }
    }

    /// A real calendar date, `2026-12-07`.
    internal static func isDate(_ s: String) -> Bool {
        guard s.wholeMatch(of: /\d{4}-\d{2}-\d{2}/) != nil else { return false }
        return WBTime.addDays(s, 0) == s
    }

    /// `06:00`.
    internal static func isTime(_ s: String) -> Bool { s.wholeMatch(of: /([01]\d|2[0-3]):[0-5]\d/) != nil }
}

private extension ParkingDoc.UsualLevels {
    var isReadable: Bool {
        ParkingDoc.isDate(from) && ParkingDoc.isDate(to) && ParkingDoc.isTime(start) && (5...60).contains(stepMinutes)
            && (2...24 * 60).contains(levels.count) && levels.allSatisfy((0...100).contains)
            && UsualDay.minute(start) + (levels.count - 1) * stepMinutes < 24 * 60
    }
}

private extension ParkingDoc.Lot {
    var isReadable: Bool {
        source.url.hasPrefix("https://") && URL(string: source.url) != nil && ParkingDoc.isDate(source.checked)
            && rules.allSatisfy { rule in
                ParkingDoc.isDate(rule.from) && rule.until.map(ParkingDoc.isDate) ?? true
                    && rule.paid.allSatisfy { paid in
                        ParkingDoc.isTime(paid.start) && ParkingDoc.isTime(paid.end) && !paid.days.isEmpty
                            && paid.days.allSatisfy((1...7).contains)
                    }
            }
    }
}

/// Asks for the document while the answer or the timetable is on screen, keeps
/// the last copy, and holds the line for the boat on the panel.
@MainActor
@Observable
public final class ParkingModel {
    /// Rules change a few times a year.
    public static let rulesEvery: TimeInterval = 6 * 60 * 60
    /// With a source of live counts.
    public static let liveEvery: TimeInterval = 2 * 60
    /// The least time from a request that gave nothing usable to the next.
    public static let retry: TimeInterval = 5 * 60

    /// The document and when it was last confirmed, whether or not the manifest still lists parking (`listed`).
    public private(set) var saved: SavedParking?
    /// The manifest lists parking. When it stops, the line goes at once.
    public private(set) var listed = false
    /// The line under the answer, or nil.
    public private(set) var line: ParkingText?

    /// Runs after a request or Reset changed the saved copy.
    @ObservationIgnored public var onChange: (() -> Void)?
    @ObservationIgnored private let store: SnapshotStore
    @ObservationIgnored private let clock: WBClock
    /// Elapsed seconds on a clock that only runs forward: it times the retries, and `clock` dates the saved copy.
    @ObservationIgnored private let uptime: @Sendable () -> TimeInterval
    @ObservationIgnored private let sleep: @Sendable (TimeInterval) async throws -> Void
    @ObservationIgnored private let fetch: @Sendable (_ link: String, _ etag: String?) async -> DocumentReply
    @ObservationIgnored private var link: String?
    @ObservationIgnored private var poll: Task<Void, Never>?
    /// No request before this `uptime`.
    @ObservationIgnored private var heldUntil: TimeInterval?

    public init(
        store: SnapshotStore, clock: WBClock, uptime: @escaping @Sendable () -> TimeInterval = SyncEngine.uptime,
        sleep: @escaping @Sendable (TimeInterval) async throws -> Void = { try await Task.sleep(for: .seconds($0)) },
        fetch: @escaping @Sendable (_ link: String, _ etag: String?) async -> DocumentReply
    ) {
        self.store = store
        self.clock = clock
        self.uptime = uptime
        self.sleep = sleep
        self.fetch = fetch
        saved = store.parking
    }

    /// Asks while `link` has the manifest's address for the document: nil while
    /// the answer is off screen or the manifest doesn't list parking.
    ///
    /// Flow: docs/flows/parking.md#ask-for-the-whole-region
    public func ask(from link: String?) {
        guard link != self.link else { return }
        self.link = link
        restart()
    }

    private func restart() {
        poll?.cancel()
        poll = link.map { link in
            Task { [weak self, sleep] in
                while !Task.isCancelled {
                    guard let wait = self?.wait() else { return }
                    if wait > 0 { try? await sleep(wait) } else { await self?.request(link) }
                }
            }
        }
    }

    /// The seconds until the next request is due.
    private func wait() -> TimeInterval {
        var fresh: TimeInterval = 0
        if let saved {
            let age = clock.now().timeIntervalSince(saved.fetchedAt)
            // A copy from the future (the device's clock moved back) is asked for again.
            if age >= 0 { fresh = (saved.doc.live.status == "off" ? Self.rulesEvery : Self.liveEvery) - age }
        }
        return max(0, fresh, heldUntil.map { $0 - uptime() } ?? 0)
    }

    private func request(_ link: String) async {
        let reply = await fetch(link, saved?.etag)
        // The screen went away mid-request, or Reset: coming back asks again.
        guard !Task.isCancelled else { return }
        heldUntil = uptime() + Self.retry
        switch reply {
        case .document(let body, let etag):
            guard let doc = ParkingDoc.read(body) else { return }
            keep(SavedParking(doc: doc, etag: etag, fetchedAt: clock.now()))
            heldUntil = nil
        case .confirmed:
            guard var copy = saved else { return }
            copy.fetchedAt = clock.now()
            keep(copy)
            heldUntil = nil
        case .gone: keep(nil)
        case .failed: return
        }
        onChange?()
    }

    private func keep(_ copy: SavedParking?) {
        saved = copy
        store.saveParking(copy)
    }

    /// The line for what the panel shows. Pure over local data.
    public func update(state: ClockState?, settings: UserSettings, listed: Bool, now: Date) {
        if listed != self.listed { self.listed = listed }
        let next = listed ? state.flatMap { s in saved.flatMap { Parking.line(s, settings: settings, saved: $0, now: now) } } : nil
        if next != line { line = next }
    }

    /// Settings → Reset: the copy goes, and is asked for again while the screen shows.
    public func reset() {
        keep(nil)
        line = nil
        heldUntil = nil
        restart()
    }
}

public extension Parking {
    /// The line for the boat on the panel, or nil: no boat, the rider doesn't
    /// drive to its terminal, or no lot is listed there.
    ///
    /// Flow: docs/flows/parking.md#show-it-only-to-a-rider-who-drives
    static func line(_ s: ClockState, settings: UserSettings, saved: SavedParking, now: Date) -> ParkingText? {
        let from = s.from.id
        guard drives(settings, to: from), let boat = s.answer.primary?.sailing, let departure = WBTime.parse(boat.scheduledDeparture)
        else { return nil }
        return text(
            saved.doc, terminal: from, at: reachesLot(s, settings, departure: departure, now: now), now: now,
            fetchedAt: saved.fetchedAt, style: s.style, lang: s.lang)
    }

    /// The lot for the question after an On my way trip (`TripCheck`), or nil
    /// for a rider who doesn't drive to `terminal`. It is reached as the line
    /// says, but never held to now: a look late in the trip still means the
    /// car left before it.
    static func tripLot(
        _ settings: UserSettings, saved: SavedParking, terminal: String, scheduled: Date, marginMinutes: Int
    ) -> TripCheck.Lot? {
        guard drives(settings, to: terminal) else { return nil }
        let at = reachesLot(
            scheduledDeparture: scheduled, marginMinutes: marginMinutes, parkAndWalkMinutes: settings.driverDefaults?.parking[terminal],
            now: nil)
        return TripCheck.Lot(doc: saved.doc, terminal: terminal, at: at, fetchedAt: saved.fetchedAt)
    }

    /// How full the lot usually is for each of one day's boats, or nil for a
    /// rider who doesn't drive to their terminal.
    static func timetable(
        _ rows: [SailingRowData], _ s: ClockState, settings: UserSettings, saved: SavedParking, now: Date
    ) -> ParkingRows? {
        guard drives(settings, to: s.from.id) else { return nil }
        let ats = rows.map { row in
            s.canShow(row) ? WBTime.parse(row.sailing.scheduledDeparture).map { reachesLot(s, settings, departure: $0, now: now) } : nil
        }
        return self.rows(saved.doc, terminal: s.from.id, ats: ats, style: s.style, lang: s.lang)
    }

    private static func reachesLot(_ s: ClockState, _ settings: UserSettings, departure: Date, now: Date) -> Date {
        reachesLot(
            scheduledDeparture: departure, marginMinutes: s.plan.marginMinutes,
            parkAndWalkMinutes: settings.driverDefaults?.parking[s.from.id], now: now)
    }

    /// The settings the line and the timetable's bars go by. From a saved place, its own way to `terminal` counts,
    /// not the terminal's way or typed time.
    static func settings(_ settings: UserSettings, from end: FromEnd?, terminal: String?) -> UserSettings {
        guard case .place(_, let mode, _)? = end, let terminal else { return settings }
        var out = settings
        out.terminals[terminal] = TerminalTime(gettingThere: mode.rawValue)
        return out
    }

    /// Whether the rider drives to `terminal`, by what they chose or typed for it, never by a learned time.
    /// Their own Walk or Bike there wins over minutes carried over from a drive.
    static func drives(_ settings: UserSettings, to terminal: String) -> Bool {
        if [GettingThere.walk.rawValue, GettingThere.bike.rawValue].contains(settings.terminals[terminal]?.gettingThere) { return false }
        let time = settings.typedTime(terminal)
        return Pace.usualTakesLine(
            usual: UsualTime(minutes: 0, source: .typed, mode: nil), gettingThere: settings.gettingThere, ownTime: time?.ownTime ?? false,
            drove: time?.drove ?? false, terminalGettingThere: settings.terminals[terminal]?.gettingThere)
    }
}
