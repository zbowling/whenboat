import Foundation

// The reminder's words, in the rider's language.
extension ReminderPlanner {
    static func title(_ lang: String) -> String { L10n.tr(lang, "reminder.title") }
    static func goneMessage(_ lang: String) -> String { L10n.tr(lang, "reminder.gone") }

    static func cancelledMessage(_ dep: String, _ lang: String) -> String { L10n.tr(lang, "reminder.cancelled", ["time": dep]) }

    static func body(_ dep: String, from: TerminalRef, to: TerminalRef, _ lang: String) -> String {
        L10n.tr(lang, "reminder.body", ["time": dep, "from": from.shortName, "to": to.shortName])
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
