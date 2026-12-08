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
