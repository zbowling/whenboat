import Foundation

// One wording, with a day label, for a timetable date with nothing to list,
// for a sailing offered instead of another and for a main-screen row from
// another day (docs/domain/leave-time.md, "Timetable lines and
// alternatives"). Pinned by service/fixtures/labels.

public enum Labels {
    /// The line under a timetable date that has nothing to list, from the
    /// board's per-pair status: nil for `service` (the rows speak), `No boats
    /// today|tomorrow|on Sat|on Mon Dec 14` for `noService`, and `No verified
    /// timetable for today|tomorrow|Thu|Fri Dec 25 yet` otherwise. `today` is
    /// the terminal-local date of now.
    public static func dateLine(date: String, status: DateStatus, today: String) -> String? {
        let day = WBTime.dayLabel(date, today: today)
        switch status {
        case .service: return nil
        case .noService: return day == "today" || day == "tomorrow" ? "No boats \(day)" : "No boats on \(day)"
        case .notCovered, .unknown: return "No verified timetable for \(day) yet"
        }
    }

    /// `Use the 6:05 PM ferry`, `Use the 7:10 AM ferry tomorrow`, `… on Mon`,
    /// `… on Mon Dec 14`: a sailing offered instead of one that was cancelled,
    /// skipped, gone or too late. The day is the terminal-local date the boat
    /// departs (a GTFS 24:30 trip is `tomorrow`), relative to the date of now.
    public static func alternative(departure: Date, now: Date, timeZone: String, style: ClockStyle) -> String {
        let time = WBTime.full(departure, timeZone, style)
        let date = WBTime.localDate(departure, timeZone)
        let day = WBTime.dayLabel(date, today: WBTime.localDate(now, timeZone))
        switch day {
        case "today": return "Use the \(time) ferry"
        case "tomorrow": return "Use the \(time) ferry tomorrow"
        default: return "Use the \(time) ferry on \(day)"
        }
    }

    /// The day under a main-screen row's time when its boat departs on another
    /// terminal-local day than today: `tomorrow`, `Mon` (2–6 days ahead) or
    /// `Mon Dec 14`; nil for today. It uses the date the boat departs (its
    /// scheduled departure in `timeZone`, the board's zone), never its service
    /// date, so a GTFS 24:30 trip seen at 11:50 PM is `tomorrow` and seen at
    /// 12:10 AM is today. Identical in 12 and 24 hour time.
    public static func rowDay(departure: Date, now: Date, timeZone: String) -> String? {
        let date = WBTime.localDate(departure, timeZone)
        let today = WBTime.localDate(now, timeZone)
        return date == today ? nil : WBTime.dayLabel(date, today: today)
    }
}
