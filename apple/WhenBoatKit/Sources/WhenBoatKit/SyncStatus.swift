import Foundation

/// What Settings says under `Update now`. The words are the app's own.
/// Rules: docs/design/components.md "Settings".
public enum SyncStatus: Equatable, Sendable {
    case updating
    /// The last try failed. The timetable on the device goes on answering.
    case failed
    /// The last good sync: its day in the timetable's zone (nil: today) and its time.
    case updated(day: String?, time: String)
}

extension Coverage {
    /// The days of a range for Settings' `9 days saved offline (Sun Dec 6 – Mon Dec 14)`: how many, the first and the
    /// last one in it. Nil with none.
    public func saved(lang: String) -> (count: Int, first: String, last: String)? {
        let count = WBTime.daysBetween(start, end)
        guard count > 0 else { return nil }
        return (count, WBTime.absoluteDate(start, lang: lang), WBTime.absoluteDate(WBTime.addDays(end, -1), lang: lang))
    }
}

extension SnapshotStore {
    /// Nil before the first sync, when there is nothing to say.
    public func syncStatus(syncing: Bool, now: Date, style: ClockStyle, lang: String) -> SyncStatus? {
        if syncing { return .updating }
        let state = state
        if state.lastSyncError != nil { return .failed }
        guard let last = state.lastSync, let zone = manifest?.timeZone else { return nil }
        let date = WBTime.localDate(last, zone)
        return .updated(
            day: date == WBTime.localDate(now, zone) ? nil : WBTime.absoluteDate(date, lang: lang),
            time: WBTime.full(last, zone, style, lang: lang))
    }
}
