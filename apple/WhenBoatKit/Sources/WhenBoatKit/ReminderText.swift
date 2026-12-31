import Foundation

// The reminder's words, in the rider's language (docs/domain/leave-time.md
// "Catch this boat").
extension ReminderPlanner {
    /// `Get ready to leave for the ferry` while the leave time is ahead, else `Time to leave for the ferry`.
    static func title(soon: Bool, _ lang: String) -> String { L10n.tr(lang, soon ? "reminder.soonTitle" : "reminder.title") }
    static func goneMessage(_ lang: String) -> String { L10n.tr(lang, "reminder.gone") }

    static func cancelledMessage(_ dep: String, _ lang: String) -> String { L10n.tr(lang, "reminder.cancelled", ["time": dep]) }

    /// `Leave by 5:00 PM for the 5:20 PM ferry …` with a `leaveBy`, else `Leave now for the 5:20 PM ferry …`.
    /// `mayNotRun`: the boat is suspended, and the body ends `This boat may not run.`
    static func body(
        _ dep: String, leaveBy: String?, from: TerminalRef, to: TerminalRef, mayNotRun: Bool = false, _ lang: String
    ) -> String {
        var params = ["time": dep, "from": from.shortName, "to": to.shortName]
        if let leaveBy { params["leave"] = leaveBy }
        let body = L10n.tr(lang, leaveBy == nil ? "reminder.body" : "reminder.soonBody", params)
        return mayNotRun ? L10n.tr(lang, "reminder.mayNotRun", ["body": body]) : body
    }

    /// The reminder with the words its pending alert needs now that `board`
    /// says something else about the boat than when it was armed: `This boat
    /// may not run.` added, or taken away again. The OS shows an alert with the
    /// words it was given, so they change while it waits. Nil when they are right.
    /// Flow: docs/flows/suspensions.md#say-it-in-the-reminder
    public static func reworded(
        _ r: ArmedReminder, board: DepartureBoard?, style: ClockStyle, lang: String = "en"
    ) -> ArmedReminder? {
        guard let board, let sailing = locate(r, board: board).sailing else { return nil }
        let mayNotRun = sailing.suspension != nil
        guard mayNotRun != (r.mayNotRun ?? false) else { return nil }
        let full = { WBTime.full($0, board.timeZone, style, lang: lang) }
        var out = r
        out.mayNotRun = mayNotRun ? true : nil
        out.body = body(
            full(r.scheduledDeparture), leaveBy: (r.leadMinutes ?? 0) > 0 ? full(r.leaveBy) : nil, from: board.from, to: board.to,
            mayNotRun: mayNotRun, lang)
        return out
    }

    static func confirmation(_ sound: ReminderSound, _ fire: String, _ lang: String) -> String {
        L10n.tr(lang, sound == .horn ? "reminder.hornSet" : "reminder.quietSet", ["time": fire])
    }

    static func summary(_ dep: String, _ board: DepartureBoard, access: Int, margin: Int, fire: String, _ lang: String) -> String {
        L10n.tr(
            lang, "reminder.summary",
            [
                "from": board.from.shortName, "to": board.to.shortName, "time": dep, "access": "\(access)", "margin": "\(margin)",
                "alert": fire,
            ])
    }
}

extension ReminderPlanner {
    /// An armed reminder's line in Settings (`reminder.line`):
    /// `San Francisco → Alameda Seaplane, 5:20 PM ferry · alert 5:00 PM`
    /// (Spanish `…, inicio de viaje a la 1:00 p. m. · alerta a las 12:40 p. m.`).
    /// Both times carry their day period on a 12-hour clock (TypeScript's `reminderLine`).
    public static func line(
        from: String, to: String, departure: Date, fireAt: Date, timeZone: String, style: ClockStyle, lang: String = "en"
    ) -> String {
        L10n.tr(
            lang, "reminder.line",
            [
                "from": from, "to": to, "time": WBTime.full(departure, timeZone, style, lang: lang),
                "alert": WBTime.full(fireAt, timeZone, style, lang: lang),
            ])
    }
}
