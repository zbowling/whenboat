import Foundation

// Every engine string the Live Activity uses (docs/domain/live-activity.md "Text").

extension LiveEngine {

    func d(_ x: LiveMillis) -> String { WBTime.clock(liveDate(x), tz, style) }
    func s(_ x: LiveMillis) -> String { WBTime.full(liveDate(x), tz, style) }
    func day(_ x: LiveMillis) -> String { WBTime.dayLabel(localDate(x), today: today) }

    func ferry(_ b: LiveSailing) -> LiveLine {
        if laterDate(b) { return LiveLine("\(liveCapitalized(day(b.scheduled))) \(s(b.scheduled)) \(n)") }
        return plainFerry(b)
    }
    func plainFerry(_ b: LiveSailing) -> LiveLine { LiveLine("\(d(b.scheduled)) \(n)", "The \(s(b.scheduled)) \(n)") }
    func route() -> LiveLine {
        let a = board.from.shortName, b = board.to.shortName
        return LiveLine("\(a) → \(b)", "\(a) to \(b)")
    }
    func caption(_ b: LiveSailing, dayWords: Bool) -> LiveLine {
        let l = b.leaveBy, dep = b.scheduled
        if dayWords && laterDate(b) {
            let dy = liveCapitalized(day(dep))
            return LiveLine("\(dy) \(s(dep)) \(n) · leave by \(s(l))", "\(dy) \(s(dep)) \(n), leave by \(s(l))")
        }
        return LiveLine("Leave by \(d(l)) · \(d(dep)) \(n)", "Leave by \(s(l)) for the \(s(dep)) \(n)")
    }
    /// The trip's caption: `Be there by 5:15 · 5:20 ferry`, or with no buffer `For the 5:20 ferry`.
    func beThere(_ b: LiveSailing) -> LiveLine {
        let g = b.beThereBy, dep = b.scheduled
        if g == b.departure { return LiveLine("For the \(d(dep)) \(n)", "For the \(s(dep)) \(n)") }
        return LiveLine("Be there by \(d(g)) · \(d(dep)) \(n)", "Be there by \(s(g)) for the \(s(dep)) \(n)")
    }
    func beThereShort(_ b: LiveSailing) -> LiveLine? {
        b.beThereBy == b.departure ? nil : LiveLine("Be there by \(d(b.beThereBy))", "Be there by \(s(b.beThereBy))")
    }
    func thenLeave(_ b: LiveSailing, dayPeriods: Bool) -> LiveLine {
        let x: (LiveMillis) -> String = dayPeriods ? s : d
        return LiveLine(
            "Then \(x(b.scheduled)) \(n) · leave by \(x(b.leaveBy))", "Then the \(s(b.scheduled)) \(n), leave by \(s(b.leaveBy))")
    }
    func then(_ b: LiveSailing) -> LiveLine { LiveLine("Then \(d(b.scheduled)) \(n)", "Then the \(s(b.scheduled)) \(n)") }
    func thenArrives(_ b: LiveSailing, _ a: LiveMillis) -> LiveLine {
        LiveLine("Then \(d(b.scheduled)) \(n) · arrives \(d(a))", "Then the \(s(b.scheduled)) \(n) arrives at \(s(a))")
    }
    func ifYouMiss(_ b: LiveSailing, _ a: LiveMillis) -> LiveLine {
        LiveLine(
            "If you miss it: \(d(b.scheduled)) \(n) · arrives \(d(a))", "If you miss it, the \(s(b.scheduled)) \(n) arrives at \(s(a))")
    }
    func nextArrives(_ b: LiveSailing, _ a: LiveMillis) -> LiveLine {
        LiveLine("Next: \(d(b.scheduled)) \(n) · arrives \(d(a))", "Next: the \(s(b.scheduled)) \(n), arrives at \(s(a))")
    }
    /// `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM`: the next day's first boat.
    func nextDayLine(_ b: LiveSailing) -> LiveLine? {
        guard let x = nextDay(b) else { return nil }
        let depDay = localDate(x.scheduled), leaveDay = localDate(x.leaveBy)
        let prefix = leaveDay == depDay ? "" : "\(WBTime.dayLabel(leaveDay, today: today)) "
        let head = "Next: \(day(x.scheduled)) \(s(x.scheduled)) \(n)"
        return LiveLine("\(head) · leave by \(prefix)\(s(x.leaveBy))", "\(head), leave by \(prefix)\(s(x.leaveBy))")
    }
    func lastBoat() -> LiveLine { LiveLine("Last boat of the day") }
    func onTrack(_ b: LiveSailing) -> LiveLine {
        LiveLine("On track for the \(d(b.scheduled)) \(n)", "On track for the \(s(b.scheduled)) \(n)")
    }
    func mightMake(_ b: LiveSailing) -> LiveLine {
        LiveLine("Might make the \(d(b.scheduled)) \(n)", "Might make the \(s(b.scheduled)) \(n)")
    }
    func cannot(_ b: LiveSailing, _ mode: String) -> LiveLine {
        LiveLine("Can't \(mode) to the \(d(b.scheduled)) \(n) in time", "Can't \(mode) to the \(s(b.scheduled)) \(n) in time")
    }
    func atTerminal(_ b: LiveSailing) -> LiveLine {
        LiveLine("You're at the terminal", "You're at the terminal for the \(s(b.scheduled)) \(n)")
    }
    func pastLeave(_ b: LiveSailing) -> LiveLine {
        LiveLine("Past your leave time for the \(d(b.scheduled)) \(n)", "Past your leave time for the \(s(b.scheduled)) \(n)")
    }
    func oldBoat(_ b: LiveSailing, plain: LiveLine) -> LiveLine {
        LiveLine(
            "\(d(b.scheduled)) \(n) departs in", "The \(s(b.scheduled)) \(n) departs in", timer: liveDate(b.departure),
            plain: LivePlain(text: plain.text, spoken: plain.spoken))
    }
    /// The note for a boat that won't sail from here to there.
    func note(_ b: LiveSailing) -> LiveLine {
        let x = "\(d(b.scheduled)) \(n)", y = "\(s(b.scheduled)) \(n)"
        if b.sailing.status == .cancelled { return LiveLine("\(x) cancelled", "\(y) cancelled") }
        if b.sailing.status == .skipped { return LiveLine("\(x) skips this stop", "\(y) skips this stop") }
        if b.sailing.boarding == .none { return LiveLine("\(x) · no boarding here", "\(y), no boarding here") }
        let to = board.to.shortName
        return LiveLine("\(x) · no drop-off at \(to)", "\(y), no drop-off at \(to)")
    }
    func boardingLine(_ b: LiveSailing) -> LiveLine { LiveLine("Likely boarding", "The \(s(b.scheduled)) \(n) is likely boarding") }
    func arrivalOf(_ b: LiveSailing) -> LiveArrival? {
        b.arrivalAt.map { LiveArrival(line: LiveLine("Arrives \(d($0))", "Arrives at \(s($0))"), at: liveDate($0)) }
    }
    func leaveNow(_ b: LiveSailing) -> LiveLine { LiveLine("Leave now", "Leave now for the \(s(b.scheduled)) \(n)") }
    func departingNow(_ b: LiveSailing) -> LiveLine { LiveLine("Departing now", "The \(s(b.scheduled)) \(n) is departing now") }
    func shortCannot(_ b: LiveSailing, _ mode: String) -> LiveLine {
        LiveLine("Can't \(mode) to the \(d(b.scheduled))", "Can't \(mode) to the \(s(b.scheduled)) \(n) in time")
    }

    func tags(claimShown: Bool) -> [LiveLine] {
        var out: [LiveLine] = []
        if board.schedule.synthetic { out.append(LiveLine("Demo timetable")) }
        if claimShown && here?.demo.location == true { out.append(LiveLine("Demo location")) }
        if claimShown && here?.demo.table == true { out.append(LiveLine("Demo travel times")) }
        if settings.deviceZone != tz { out.append(LiveLine("Times in \(WBTime.zoneName(tz))")) }
        return out
    }

}
