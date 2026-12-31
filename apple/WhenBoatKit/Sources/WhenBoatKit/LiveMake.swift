import Foundation

// Makes everything a Live Activity shows for the followed boat at one instant
// (docs/domain/live-activity.md "The engine: `liveContent`").

extension LiveContent {
    /// The Live Activity's content for the followed sailing at `now`. Pure and
    /// idempotent: passing back the `follow` and `memory` it returned gives the
    /// same content, with no second roll and no second alert.
    public static func make(
        board: DepartureBoard?, follow: LiveFollow, now: Date, settings: LiveSettings, alert: LiveAlert? = nil,
        here: LiveHere? = nil, memory: LiveMemory = LiveMemory()
    ) -> LiveResult {
        let (result, instants) = build(
            board: board, follow: follow, now: liveMs(now), settings: settings, alert: alert, here: here, memory: memory)
        guard var c = result.content, result.status == .show, let board else { return result }
        // nextChangeAt: the earliest instant after now at which any field would differ.
        let base = comparable(result)
        var change: LiveMillis? = instants.filter { $0 > liveMs(now) }.sorted().first { t in
            comparable(
                build(board: board, follow: result.follow, now: t, settings: settings, alert: alert, here: here, memory: result.memory)
                    .0) != base
        }
        // Every fresh estimate on the board goes stale at an instant that counts as a change (Pinned 18).
        for s in board.sailings {
            if let x = Engine.evaluate(s, now: now, plan: Plan(accessMinutes: 0, marginMinutes: 0, placeLabel: nil)).estimateExpiry,
                liveMs(x) > liveMs(now)
            {
                change = liveEarliest(change, liveMs(x))
            }
        }
        c.face.nextChangeAt = change.map(liveDate)
        var out = result
        out.content = c
        return out
    }

    /// Content with what changes on every post removed: the compact timer's
    /// start, Woodstock's next-shuttle mark, nextChangeAt, and the one-time
    /// alert (sent with the update that adds the trip's first cannot roll).
    private static func comparable(_ r: LiveResult) -> [AnyHashable] {
        func strip(_ f: LiveFace?) -> LiveFace? {
            guard var f else { return nil }
            if let timer = f.compact?.timer { f.compact?.timer = LiveTimer(start: Date(timeIntervalSince1970: 0), target: timer.target) }
            f.progress?.marks.removeAll { $0.kind == .next }
            f.nextChangeAt = nil
            return f
        }
        guard let c = r.content else { return [r.status] }
        return [r.status, LiveContent(face: strip(c.face)!, fallback: strip(c.fallback), alert: nil, stopLocation: c.stopLocation)]
    }

    private static func rekey(_ f: inout LiveFollow, from: String, to: String) {
        func swap(_ id: String) -> String { id == from ? to : id }
        f.picked = swap(f.picked)
        f.sailingId = swap(f.sailingId)
        f.boats = Dictionary(uniqueKeysWithValues: f.boats.map { (swap($0.key), $0.value) })
        f.rolls = f.rolls.map { LiveRoll(from: swap($0.from), to: swap($0.to), reason: $0.reason) }
    }

    // swiftlint:disable:next cyclomatic_complexity function_body_length
    private static func build(
        board: DepartureBoard?, follow follow0: LiveFollow, now: LiveMillis, settings: LiveSettings, alert: LiveAlert?, here: LiveHere?,
        memory memory0: LiveMemory
    ) -> (LiveResult, Set<LiveMillis>) {
        var follow = follow0
        guard let board else { return (LiveResult(status: .keep, content: nil, follow: follow, memory: memory0), []) }

        // Flow: docs/flows/live-countdown.md#find-the-followed-boat
        // Find the followed sailing: by id, else the same boat under a new trip id on a date the board verifies.
        var sailing = board.sailings.first { $0.id == follow.sailingId }
        if sailing == nil {
            let id = follow.sailingId
            let saved = follow.boats[id]
            let day = id.split(separator: ":", omittingEmptySubsequences: false).dropFirst().first.map(String.init) ?? ""
            let status = board.dates.first { $0.date == day }?.status
            let verified = status == .service || status == .noService
            if let saved, verified {
                let same = board.sailings.filter {
                    $0.serviceDate == day && WBTime.parse($0.scheduledDeparture).map(liveMs) == liveMs(saved.scheduledDeparture)
                }
                if same.count == 1 {
                    sailing = same[0]
                    rekey(&follow, from: id, to: same[0].id)
                }
            }
            if sailing == nil {
                if let saved, now >= liveMs(saved.scheduledDeparture) {
                    return (LiveResult(status: .end, content: nil, follow: follow, memory: memory0), [])
                }
                guard verified, let saved else {
                    return (LiveResult(status: .keep, content: nil, follow: follow, memory: memory0), [])
                }
                let live = LiveEngine(board: board, follow: follow, now: now, settings: settings, alert: alert, here: here)
                let shown = live.gone(id, scheduled: liveMs(saved.scheduledDeparture))
                return (LiveResult(status: shown.status, content: shown.content, follow: follow, memory: memory0), live.instants)
            }
        }

        let live = LiveEngine(board: board, follow: follow, now: now, settings: settings, alert: alert, here: here)
        var memory = memory0

        // Flow: docs/flows/live-countdown.md#go-back-to-the-first-boat
        // On my way undoes the lastCall rolls that assumed the rider hadn't left (Pinned 15).
        if let trip = live.follow.trip {
            let startedAt = liveMs(trip.startedAt)
            if let i = live.follow.rolls.firstIndex(where: { r in
                r.reason == .lastCall && (live.byId(r.from).map { $0.departure > startedAt } ?? false)
            }) {
                live.follow.sailingId = live.follow.rolls[i].from
                live.follow.rolls = Array(live.follow.rolls[..<i])
            }
            // The cap: location stops 90 minutes after On my way (inclusive).
            let cap = startedAt + LiveMillis(LiveConstants.tripCapMinutes) * liveMinute
            if trip.located && trip.stopped == nil && now >= cap { live.follow.trip?.stopped = .cap }
            if trip.located { live.instants.insert(cap) }
        }
        var cur = live.byId(live.follow.sailingId) ?? live.boat(sailing!)

        let band = live.follow.trip != nil ? live.usableBand() : nil
        if let band { live.instants.insert(live.bandExpiry(band)) }
        if let other = here?.other { live.instants.insert(live.bandExpiry(other)) }

        // Flow: docs/flows/live-countdown.md#go-back-to-the-first-boat
        // Back again: a newer usable, confident band for which the rolled-from boat is reachable undoes a cannot roll.
        if let trip = live.follow.trip, let band, band.confident, trip.stopped == nil, let last = live.follow.rolls.last,
            last.reason == .cannot, let from = live.byId(last.from), now < from.departure, !live.cannotRaw(from, band)
        {
            live.follow.rolls.removeLast()
            live.follow.sailingId = from.id
            cur = from
        }

        // Flow: docs/flows/live-countdown.md#roll-to-the-next-boat
        // Rolls: a cancellation at once; with no trip, the next-boat switch at last call (exclusive), repeated.
        func roll(_ from: String, _ to: String, _ reason: LiveRollReason) {
            live.follow.rolls.append(LiveRoll(from: from, to: to, reason: reason))
            live.follow.sailingId = to
        }
        while let nx = live.next(cur) {
            let reason: LiveRollReason? =
                !cur.usable ? .cancelled : (live.follow.trip == nil && now >= cur.lastCall ? .lastCall : nil)
            guard let reason else { break }
            roll(cur.id, nx.id, reason)
            cur = nx
        }
        for r in live.follow.rolls {
            if let b = live.byId(r.from) { live.record(b, nil) }
            if let b = live.byId(r.to) { live.record(b, nil) }
        }

        let shown: LiveShown
        if live.follow.trip == nil {
            shown = live.countdown(cur)
        } else if !cur.usable {
            shown = live.cancelledLast(cur)
        } else {
            var p = LiveEngine.TripClaim(claim: .none, cannotFrom: nil, under: .none, band: nil, pending: false, alert: nil)
            let mode = (here?.mode ?? settings.mode).rawValue
            let claimBand = band.flatMap { now < cur.departure ? $0 : nil }
            p.band = claimBand
            let trip = live.follow.trip!
            if let claimBand, trip.stopped == nil, trip.located {
                let c = live.classify(cur, claimBand, memory)
                memory = c.1
                p.claim = c.0
                if p.claim == .cannot {
                    let alertNow = !live.follow.alerted
                    if let nx = live.next(cur) {
                        roll(cur.id, nx.id, .cannot)
                        live.record(nx, nil)
                        let from = cur
                        p.cannotFrom = from
                        cur = nx
                        let c2 = live.classify(cur, claimBand, LiveMemory())
                        memory = c2.1
                        p.under = c2.0
                        if alertNow {
                            let ferry = live.v(.time, live.s(cur.scheduled))
                            p.alert = LiveAlertText(
                                title: live.tr("live.shortCannot.\(live.way(mode))", ["time": live.s(from.scheduled)]),
                                body: cur.arrivalAt.map { live.tr("live.nextArrives", ["ferry": ferry, "time": live.s($0)]) }
                                    ?? live.tr("live.next", ["ferry": ferry]))
                        }
                    } else {
                        live.follow.trip?.stopped = .lastBoat
                        if alertNow {
                            p.alert = LiveAlertText(
                                title: live.tr("live.shortCannot.\(live.way(mode))", ["time": live.s(cur.scheduled)]),
                                body: (live.nextDayLine(cur) ?? live.lastBoat()).text)
                        }
                    }
                    if alertNow { live.follow.alerted = true }
                } else if p.claim == .arrived {
                    live.follow.trip?.stopped = .arrived
                } else if let last = live.follow.rolls.last, last.reason == .cannot, let from = live.byId(last.from),
                    live.cannotRaw(from, claimBand)
                {
                    // A cannot roll made earlier keeps its sentence while the band still says can't for its from-boat.
                    p.under = p.claim
                    p.claim = .cannot
                    p.cannotFrom = from
                }
            } else if let claimBand, trip.located {
                // Location has stopped: a claim that stopped it shows while its band is usable.
                if trip.stopped == .arrived && live.classify(cur, claimBand, memory).0 == .arrived { p.claim = .arrived }
                if trip.stopped == .lastBoat && live.cannotRaw(cur, claimBand) { p.claim = .cannot }
            }
            p.pending = memory.cannotSeen?.sailingId == cur.id
            shown = live.tripContent(cur, p)
        }

        // follow.boats: the followed boat, both boats of every roll, and every boat whose leave-by the post shows (Pinned 14).
        live.record(cur, nil)
        for id in live.shownOrder {
            guard let b = live.byId(id) else { continue }
            let floor = liveEarliest(live.follow.boats[id]?.floor.map(liveMs), live.shown[id].flatMap { $0 })
            live.follow.boats[id] = LiveBoat(scheduledDeparture: liveDate(b.scheduled), floor: floor.map(liveDate))
        }

        // A late relaunch after final content's dismissAt ends at once.
        if shown.status == .end, let dismissAt = shown.content.face.dismissAt, now > liveMs(dismissAt) {
            return (LiveResult(status: .end, content: nil, follow: live.follow, memory: memory), live.instants)
        }
        return (LiveResult(status: shown.status, content: shown.content, follow: live.follow, memory: memory), live.instants)
    }
}
