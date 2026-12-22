import Foundation

// Layer 1, the countdown with no location (docs/domain/live-activity.md "Layer 1").

extension LiveEngine {

    /// Flow: docs/flows/live-countdown.md#count-down-to-the-leave-time
    func countdown(_ b: LiveSailing) -> LiveShown {  // swiftlint:disable:this function_body_length
        let nx = next(b)
        if !b.usable { return cancelledLast(b) }
        if now >= b.endAt { return ended(b, arrival: nil) }
        let phase: LivePhase =
            now < b.leaveBy ? .leave : now < b.lastCall ? .leaveNow : now < b.departure ? .pastLastCall : .departing
        let counting = phase == .leave || phase == .leaveNow
        let later = laterDate(b)
        let onMyWay = offer(b)
        let bar = countdownBar(b)
        var dayWord = later
        var lines: [LiveLine?]
        if counting {
            let rolled = rolledFrom()
            let second: LiveLine
            if let r = rolled, r.reason == .lastCall, !woodstock {
                second = oldBoat(r.from, plain: pastLeave(r.from))
            } else if let r = rolled, r.reason == .cancelled {
                second = note(r.from)
            } else if let nx {
                second = thenLeave(nx, dayPeriods: later)
                record(nx, nx.leaveBy)
            } else {
                second = lastBoat()
            }
            lines = [caption(b, dayWords: true), second]
            record(b, b.leaveBy)
        } else {
            let nd = nextDayLine(b)
            if nd != nil { dayWord = true }
            lines = [nd, woodstock ? nil : oldBoat(b, plain: pastLeave(b))]
        }
        let arrival = counting && !b.later ? arrivalToday(b) : nil
        let boarding = boarding(b)
        let big: LiveBig
        let compact: LiveCompact
        switch phase {
        case .leave:
            big = .lead(LiveLine(tr("live.leaveIn")), target: liveDate(b.leaveBy))
            compact = LiveCompact(glyph: .mark, timer: LiveTimer(start: liveDate(now), target: liveDate(b.leaveBy)), text: nil)
        case .leaveNow:
            big = .headline(leaveNow(b))
            compact = LiveCompact(glyph: .mark, timer: nil, text: LiveLine(tr("live.now"), tr("answer.leaveNow")))
        case .pastLastCall:
            big = .headline(LiveLine(tr("answer.noMoreToday")))
            compact = LiveCompact(glyph: .dock, timer: LiveTimer(start: liveDate(now), target: liveDate(b.departure)), text: nil)
        default:
            big = .headline(departingNow(b))
            compact = LiveCompact(glyph: .dock, timer: nil, text: nil)
        }
        var stale: [LiveMillis] = []
        if phase == .leave { stale.append(b.leaveBy) }
        if phase == .leaveNow { stale.append(b.lastCall) }
        if dayWord { stale.append(midnight()) }
        let staleAt = stale.min() ?? endStale(b)

        // The fallback (Pinned 12): a post that goes stale at last call has the switch as its fallback.
        let fb: LiveFace
        if staleAt == b.lastCall, phase != .pastLastCall, let nx {
            let second = woodstock ? (next(nx).map(then) ?? lastBoat()) : oldBoat(b, plain: pastLeave(b))
            fb = fallback(
                .countdown, phase, nx, big: .lead(LiveLine(tr("live.departsIn")), target: liveDate(nx.departure)),
                lines: [caption(nx, dayWords: false), second], progress: countdownBar(nx), onMyWay: onMyWay)
            record(nx, nx.leaveBy)
        } else {
            // In pastLastCall the boat's own timed line is left out (the big row counts to the same instant).
            let rolled = counting ? rolledFrom() : nil
            let second: LiveLine
            if let r = rolled, r.reason == .lastCall, !woodstock {
                second = oldBoat(r.from, plain: pastLeave(r.from))
            } else if let nx, counting {
                second = then(nx)
            } else {
                second = lastBoat()
            }
            record(b, b.leaveBy)
            fb = fallback(
                .countdown, phase, b, big: .lead(LiveLine(tr("live.departsIn")), target: liveDate(b.departure)),
                lines: [caption(b, dayWords: false), second], progress: bar, onMyWay: onMyWay)
        }

        let tags = tags(claimShown: false)
        let f = face(
            .countdown, phase, .none, b, ferry: ferry(b), big: big, arrival: arrival, lines: lines, boarding: boarding,
            compact: compact, short: nil, tags: tags, onMyWay: onMyWay,
            spoken: sentence(
                headline: big.headline, namesBoat: phase == .leaveNow || phase == .departing, lines: lines, arrival: arrival?.line,
                boarding: boarding, tags: tags, skipFirst: phase == .leaveNow),
            progress: bar, staleAt: staleAt)
        return LiveShown(status: .show, content: LiveContent(face: f, fallback: fb, alert: nil, stopLocation: true))
    }

    /// A followed boat that won't sail, with no next boat today (Pinned 11).
    /// Flow: docs/flows/live-countdown.md#end-it
    func cancelledLast(_ b: LiveSailing) -> LiveShown {
        if now >= b.endAt { return ended(b, arrival: nil) }
        let nd = nextDayLine(b)
        let note = note(b)
        let lines: [LiveLine?] = [nd, note]
        let tags = tags(claimShown: false)
        let layer: LiveLayer = follow.trip != nil ? .trip : .countdown
        let headline = LiveLine(tr("answer.noMoreToday"))
        record(b, nil)
        let mark = LiveCompact(glyph: .mark, timer: nil, text: nil)
        let f = face(
            layer, .pastLastCall, .none, b, ferry: ferry(b), big: .headline(headline), arrival: nil, lines: lines, boarding: nil,
            compact: mark, short: nil, tags: tags, onMyWay: false,
            spoken: sentence(headline: headline, namesBoat: false, lines: lines, arrival: nil, boarding: nil, tags: tags),
            progress: nil, staleAt: nd != nil ? midnight() : endStale(b))
        let fb = fallback(
            layer, .pastLastCall, b, big: .headline(note), lines: [lastBoat(), nil], progress: nil, onMyWay: false, compact: mark)
        return LiveShown(status: .show, content: LiveContent(face: f, fallback: fb, alert: nil, stopLocation: true))
    }

    /// Final content once the followed boat can't roll and has reached its endAt.
    /// Flow: docs/flows/live-countdown.md#end-it
    func ended(_ b: LiveSailing, arrival: LiveArrival?) -> LiveShown {
        let nx = b.usable ? next(b) : nil
        let last = follow.trip?.stopped == .lastBoat || nx == nil
        let nd = last ? nextDayLine(b) : nil
        let headline = last ? LiveLine(tr("answer.noMoreToday")) : ferry(b)
        var lines: [LiveLine?] = [nd, nil]
        if let nx, !last { lines = [nx.arrivalAt.map { thenArrives(nx, $0) } ?? then(nx), nil] }
        let shownArrival = last ? nil : arrival
        var dismissAt = b.usable ? (b.arrivalAt ?? b.endAt) : b.endAt
        if nd != nil { dismissAt = min(dismissAt, midnight()) }
        let tags = tags(claimShown: false)
        let f = face(
            follow.trip != nil ? .trip : .countdown, .ended, .none, b, ferry: ferry(b), big: .headline(headline),
            arrival: shownArrival, lines: lines, boarding: nil, compact: nil, short: nil, tags: tags, onMyWay: false,
            spoken: sentence(
                headline: headline, namesBoat: !last, lines: lines, arrival: shownArrival?.line, boarding: nil, tags: tags),
            progress: nil, staleAt: dismissAt, dismissAt: dismissAt)
        return LiveShown(status: .end, content: LiveContent(face: f, fallback: nil, alert: nil, stopLocation: true))
    }

}
