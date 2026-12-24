import Foundation

// Every engine string the Live Activity uses (docs/domain/live-activity.md
// "Text"), from the catalog in the content's language (`settings.lang`).

extension LiveEngine {

    func d(_ x: LiveMillis) -> String { WBTime.clock(liveDate(x), tz, style) }
    func s(_ x: LiveMillis) -> String { WBTime.full(liveDate(x), tz, style, lang: lang) }
    func day(_ x: LiveMillis) -> String { WBTime.dayLabel(localDate(x), today: today, lang: lang) }
    /// A template in the content's language.
    func tr(_ key: String, _ params: [String: String] = [:]) -> String { L10n.tr(lang, key, params) }
    /// `5:20 ferry` (shown), `the 5:20 PM ferry`, `The 5:20 PM ferry` (heard).
    func v(_ form: L10n.VehicleForm, _ time: String) -> String { L10n.vehicle(lang, noun, form, time: time) }
    /// The spoken form of a shown line: ` · ` as the language's `, `.
    func said(_ text: String) -> String { L10n.said(lang, text) }
    /// `tomorrow 7:00 AM ferry`: a boat on a later date, named with its day.
    func dayFerry(_ x: LiveMillis) -> String { WBTime.dayVehicle(noun, time: s(x), date: localDate(x), today: today, lang: lang) }
    /// Which `Can't …` a mode says; a way the catalog doesn't word reads as the walk.
    func way(_ mode: String) -> String { mode == "drive" || mode == "bike" ? mode : "walk" }

    /// A line about the boat, ending with its gate where the terminal has gates.
    /// Flow: docs/flows/answer.md#name-the-gate
    func gated(_ b: LiveSailing, _ line: LiveLine) -> LiveLine {
        guard let gate = b.sailing.gate else { return line }
        return LiveLine(L10n.afterGate(lang, line.text, gate), said(L10n.afterGate(lang, line.spoken, gate)))
    }

    func ferry(_ b: LiveSailing) -> LiveLine {
        if laterDate(b) { return LiveLine(liveCapitalized(dayFerry(b.scheduled))) }
        return plainFerry(b)
    }
    /// The boat's own line: `5:20 ferry` (Spanish `Inicio de viaje a las 5:20`), heard `The 5:20 PM ferry`.
    func plainFerry(_ b: LiveSailing) -> LiveLine { LiveLine(v(.timeStart, d(b.scheduled)), v(.theTimeStart, s(b.scheduled))) }
    func route() -> LiveLine {
        let r = Labels.routeLine(from: board.from, to: board.to, lang: lang)
        return LiveLine(r.text, r.spoken)
    }
    func caption(_ b: LiveSailing, dayWords: Bool) -> LiveLine {
        let l = b.leaveBy, dep = b.scheduled
        if dayWords && laterDate(b) {
            let text = tr("live.dayCaption", ["ferry": liveCapitalized(dayFerry(dep)), "leave": s(l)])
            return gated(b, LiveLine(text, said(text)))
        }
        return gated(
            b,
            LiveLine(
                tr("answer.detail.leaveBy", ["leave": d(l), "ferry": v(.time, d(dep))]),
                tr("answer.spoken.leaveBy", ["leave": s(l), "ferry": v(.theTime, s(dep))])))
    }
    /// The trip's caption: `Be there by 5:15 · 5:20 ferry`, or with no buffer `For the 5:20 ferry`.
    func beThere(_ b: LiveSailing) -> LiveLine { gated(b, beThereNoGate(b)) }
    /// The same caption for a boat the rider can't make, which never says its gate.
    func beThereNoGate(_ b: LiveSailing) -> LiveLine {
        let g = b.beThereBy, dep = b.scheduled
        if g == b.departure { return about("live.for", b) }
        return LiveLine(
            tr("live.beThereByFerry", ["time": d(g), "ferry": v(.time, d(dep))]),
            tr("live.spoken.beThereByFerry", ["time": s(g), "ferry": v(.theTime, s(dep))]))
    }
    func beThereShort(_ b: LiveSailing) -> LiveLine? {
        b.beThereBy == b.departure
            ? nil : LiveLine(tr("live.beThereBy", ["time": d(b.beThereBy)]), tr("live.beThereBy", ["time": s(b.beThereBy)]))
    }
    func thenLeave(_ b: LiveSailing, dayPeriods: Bool) -> LiveLine {
        let x: (LiveMillis) -> String = dayPeriods ? s : d
        return LiveLine(
            tr("live.thenLeave", ["ferry": v(.time, x(b.scheduled)), "leave": x(b.leaveBy)]),
            tr("live.spoken.thenLeave", ["ferry": v(.theTime, s(b.scheduled)), "leave": s(b.leaveBy)]))
    }
    func then(_ b: LiveSailing) -> LiveLine {
        LiveLine(tr("gate.then", ["ferry": v(.time, d(b.scheduled))]), tr("live.spoken.then", ["ferry": v(.theTime, s(b.scheduled))]))
    }
    func thenArrives(_ b: LiveSailing, _ a: LiveMillis) -> LiveLine {
        LiveLine(
            tr("gate.thenArrives", ["ferry": v(.time, d(b.scheduled)), "time": d(a)]),
            tr("live.spoken.thenArrives", ["ferry": v(.theTime, s(b.scheduled)), "time": s(a)]))
    }
    func ifYouMiss(_ b: LiveSailing, _ a: LiveMillis) -> LiveLine {
        LiveLine(
            tr("live.ifYouMiss", ["ferry": v(.time, d(b.scheduled)), "time": d(a)]),
            tr("live.spoken.ifYouMiss", ["ferry": v(.theTime, s(b.scheduled)), "time": s(a)]))
    }
    func nextArrives(_ b: LiveSailing, _ a: LiveMillis) -> LiveLine {
        LiveLine(
            tr("live.nextArrives", ["ferry": v(.time, d(b.scheduled)), "time": d(a)]),
            tr("live.spoken.nextArrives", ["ferry": v(.theTime, s(b.scheduled)), "time": s(a)]))
    }
    /// `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM`: the next day's first boat.
    func nextDayLine(_ b: LiveSailing) -> LiveLine? {
        guard let x = nextDay(b) else { return nil }
        let depDay = localDate(x.scheduled), leaveDay = localDate(x.leaveBy)
        let text = tr(
            "answer.nextDetail",
            [
                "ferry": dayFerry(x.scheduled),
                "leave": WBTime.dayTime(s(x.leaveBy), date: leaveDay == depDay ? nil : leaveDay, today: today, lang: lang),
            ])
        return LiveLine(text, said(text))
    }
    func lastBoat() -> LiveLine { LiveLine(tr("answer.lastBoat")) }
    /// A line about one boat, `{ferry}` shown without and heard with day periods.
    func about(_ key: String, _ b: LiveSailing) -> LiveLine {
        LiveLine(tr(key, ["ferry": v(.theTime, d(b.scheduled))]), tr(key, ["ferry": v(.theTime, s(b.scheduled))]))
    }
    func onTrack(_ b: LiveSailing) -> LiveLine { gated(b, about("live.onTrackFor", b)) }
    func mightMake(_ b: LiveSailing) -> LiveLine { gated(b, about("live.mightMake", b)) }
    func cannot(_ b: LiveSailing, _ mode: String) -> LiveLine { about("note.cannot.\(way(mode))", b) }
    func atTerminal(_ b: LiveSailing) -> LiveLine {
        gated(b, LiveLine(tr("live.atTerminal"), tr("live.spoken.atTerminal", ["ferry": v(.theTime, s(b.scheduled))])))
    }
    /// The boat's own line at the terminal, ending with its gate.
    func ferryHere(_ b: LiveSailing) -> LiveLine { gated(b, plainFerry(b)) }
    func pastLeave(_ b: LiveSailing) -> LiveLine { about("note.pastLeave", b) }
    func oldBoat(_ b: LiveSailing, plain: LiveLine) -> LiveLine {
        LiveLine(
            tr("live.departsInFerry", ["ferry": v(.timeSubject, d(b.scheduled))]),
            tr("live.departsInFerry", ["ferry": v(.theTimeStart, s(b.scheduled))]), timer: liveDate(b.departure),
            plain: LivePlain(text: plain.text, spoken: plain.spoken))
    }
    /// The note for a boat that won't sail from here to there.
    func note(_ b: LiveSailing) -> LiveLine {
        let x = d(b.scheduled), y = s(b.scheduled)
        if b.sailing.status == .cancelled {
            return LiveLine(tr("\(noun.rawValue).cancelled", ["time": x]), tr("\(noun.rawValue).cancelled", ["time": y]))
        }
        func both(_ key: String, _ params: [String: String] = [:]) -> LiveLine {
            let text = tr(key, params.merging(["ferry": v(.timeSubject, x)]) { a, _ in a })
            return LiveLine(text, said(tr(key, params.merging(["ferry": v(.timeSubject, y)]) { a, _ in a })))
        }
        if b.sailing.status == .skipped { return both("note.skips") }
        if b.sailing.boarding == .none { return both("live.noBoarding") }
        return both("live.noDropOff", ["to": board.to.shortName])
    }
    func boardingLine(_ b: LiveSailing) -> LiveLine {
        LiveLine(tr("track.likelyBoarding"), tr("track.spoken.likelyBoarding", ["ferry": v(.theTimeStart, s(b.scheduled))]))
    }
    func arrivalOf(_ b: LiveSailing) -> LiveArrival? {
        b.arrivalAt.map {
            LiveArrival(line: LiveLine(tr("arrival.line", ["time": d($0)]), tr("arrival.spoken.line", ["time": s($0)])), at: liveDate($0))
        }
    }
    func leaveNow(_ b: LiveSailing) -> LiveLine {
        let spoken = tr("live.spoken.leaveNow", ["ferry": v(.theTime, s(b.scheduled))])
        return LiveLine(tr("answer.leaveNow"), said(L10n.afterGate(lang, spoken, b.sailing.gate)))
    }
    func departingNow(_ b: LiveSailing) -> LiveLine {
        LiveLine(tr("gate.departingNow"), tr("live.spoken.departingNow", ["ferry": v(.theTimeStart, s(b.scheduled))]))
    }
    func shortCannot(_ b: LiveSailing, _ mode: String) -> LiveLine {
        LiveLine(
            tr("live.shortCannot.\(way(mode))", ["time": d(b.scheduled)]),
            tr("note.cannot.\(way(mode))", ["ferry": v(.theTime, s(b.scheduled))]))
    }

    func tags(claimShown: Bool) -> [LiveLine] {
        var out: [LiveLine] = []
        if board.schedule.synthetic { out.append(LiveLine(tr("operator.demo"))) }
        if claimShown && here?.demo.location == true { out.append(LiveLine(tr("footnote.demoLocation"))) }
        if claimShown && here?.demo.table == true { out.append(LiveLine(tr("footnote.demoTravelTimes"))) }
        if settings.deviceZone != tz { out.append(LiveLine(tr("answer.zoneNote", ["zone": WBTime.zoneName(tz, lang: lang)]))) }
        return out
    }

    /// Whether `tags` marks demo data: every tag but the zone note (always last) does.
    func marksDemo(_ tags: [LiveLine]) -> Bool { tags.count > (settings.deviceZone != tz ? 1 : 0) }

}
