import Foundation

// Layer 2, on the way, with and without location (docs/domain/live-activity.md "Layer 2").

extension LiveEngine {

    func maxAgeMs() -> LiveMillis { LiveMillis(TravelConstants.layer(here?.mode ?? .walk).maxAgeSeconds) * 1000 }

    /// A usable band: status band, fresh enough for the mode, and not the other end.
    func usableBand() -> LiveBand? {
        guard let h = here, follow.trip?.located == true, h.status == .band, let band = h.band else { return nil }
        func usable(_ x: LiveBand?) -> Bool { x.map { now - liveMs($0.observedAt) <= maxAgeMs() } ?? false }
        guard usable(band) else { return nil }
        if usable(h.other), let other = h.other, other.hiMinutes < band.reachMinutes { return nil }
        return band
    }

    func bandExpiry(_ band: LiveBand) -> LiveMillis { liveMs(band.observedAt) + maxAgeMs() + 1 }

    /// Flow: docs/flows/live-countdown.md#judge-the-trip-from-a-fix
    func cannotRaw(_ b: LiveSailing, _ band: LiveBand) -> Bool {
        let slack = next(b) != nil ? 0 : LiveMillis(LiveConstants.lastBoatSlackMinutes) * liveMinute
        return liveMs(band.observedAt) + LiveMillis(band.reachMinutes) * liveMinute > b.endAt + slack
    }

    /// The claim for `b` from `band` (the order arrived, cannot, onTrack, close, none), and the memory after it.
    /// Flow: docs/flows/live-countdown.md#judge-the-trip-from-a-fix
    func classify(_ b: LiveSailing, _ band: LiveBand, _ memory: LiveMemory) -> (LiveClaim, LiveMemory) {
        let raw = cannotRaw(b, band)
        let observed = liveMs(band.observedAt)
        // Walk at lo 0 only. Never a drive (parking and the walk are ahead), and never a bike: its
        // reach 0 is anything within about 500 m and may come from a cell across the water.
        let firm = band.precise && band.agrees
        if firm && here?.mode == .walk && band.loMinutes == 0 {
            return (.arrived, LiveMemory())
        }
        var after = LiveMemory()
        if band.precise && raw {
            let seen = memory.cannotSeen
            if band.agrees, let seen, seen.sailingId == b.id,
                liveMs(seen.observedAt) <= observed - LiveMillis(LiveConstants.cannotSpacingSeconds) * 1000
            {
                return (.cannot, LiveMemory())
            }
            after = LiveMemory(
                cannotSeen: seen?.sailingId == b.id ? seen : LiveMemory.Seen(sailingId: b.id, observedAt: band.observedAt))
        }
        guard band.confident else { return (.none, after) }
        let hi = Pace.pacedMinutes(band.minutes, pace: settings.pace)
        return (observed + LiveMillis(hi) * liveMinute <= b.beThereBy ? .onTrack : .close, after)
    }

    func missLine(_ b: LiveSailing) -> LiveLine {
        guard let nx = next(b) else { return lastBoat() }
        return nx.arrivalAt.map { ifYouMiss(nx, $0) } ?? then(nx)
    }

    struct TripClaim {
        var claim: LiveClaim
        /// The boat the cannot sentence names, after a move.
        var cannotFrom: LiveSailing?
        /// The followed boat's own claim under the cannot sentence.
        var under: LiveClaim
        var band: LiveBand?
        var pending: Bool
        var alert: LiveAlertText?
    }

    /// Flow: docs/flows/live-countdown.md#word-the-trip
    func tripContent(_ b: LiveSailing, _ p: TripClaim) -> LiveShown {  // swiftlint:disable:this cyclomatic_complexity function_body_length
        let trip = follow.trip!
        let startedAt = liveMs(trip.startedAt)
        if now >= b.endAt {
            let reach = startedAt < b.lastCall && trip.stopped != .lastBoat
            return ended(b, arrival: reach ? arrivalToday(b) : nil)
        }
        let mode = (here?.mode ?? settings.mode).rawValue
        let phase: LivePhase = now >= b.departure ? .departing : trip.stopped == .arrived ? .atTerminal : .onTheWay
        let claim: LiveClaim = phase == .departing ? .none : p.claim
        let ownReach = startedAt < b.lastCall
        var short: LiveLine?
        var dayWord = false
        var arrivalClaim = claim
        var arrivalInSecond = false
        let lastBoatCannot = claim == .cannot && p.cannotFrom == nil
        var lines: [LiveLine?]
        if claim == .cannot, let from = p.cannotFrom {
            let second: LiveLine
            if p.under == .close {
                second = mightMake(b)
            } else if let a = b.arrivalAt {
                second = nextArrives(b, a)
                arrivalInSecond = true
            } else {
                second = then(b)
            }
            lines = [cannot(from, mode), second]
            short = shortCannot(from, mode)
            arrivalClaim = p.under
        } else if lastBoatCannot {
            let nd = nextDayLine(b)
            if nd != nil { dayWord = true }
            lines = [cannot(b, mode), nd]
            short = shortCannot(b, mode)
        } else if claim == .onTrack {
            lines = [onTrack(b), beThereShort(b)]
            short = LiveLine(tr("live.onTrack"))
        } else if claim == .close {
            lines = [mightMake(b), missLine(b)]
            short = LiveLine(tr("live.mightMakeIt"))
        } else if claim == .arrived {
            lines = [atTerminal(b), missLine(b)]
        } else if phase == .atTerminal {
            lines = [ferryHere(b), missLine(b)]
        } else if trip.stopped == .lastBoat {
            let nd = nextDayLine(b)
            if nd != nil { dayWord = true }
            lines = [beThere(b), nd]
        } else if ownReach {
            let second: LiveLine
            switch rolledFrom() {
            case let r? where r.reason == .cannot: second = oldBoat(r.from, plain: beThereNoGate(r.from))
            case let r? where r.reason == .cancelled: second = note(r.from)
            default: second = missLine(b)
            }
            lines = [beThere(b), second]
        } else {
            lines = [missLine(b), beThere(b)]
        }

        // Whose arrival shows: the followed boat's, when it's reachable by the best evidence.
        let reachable =
            !b.later && trip.stopped != .lastBoat && !lastBoatCannot
            && (arrivalClaim == .onTrack || arrivalClaim == .arrived
                || ((arrivalClaim == .none || arrivalClaim == .close) && !p.pending && ownReach))
        let arrival = reachable ? arrivalToday(b) : nil

        let youHave = phase == .onTheWay && trip.stopped != .lastBoat && !lastBoatCannot && now < b.beThereBy
        let big: LiveBig
        let compact: LiveCompact
        if phase == .departing {
            big = .headline(departingNow(b))
            compact = LiveCompact(glyph: .dock, timer: nil, text: nil)
        } else if youHave {
            big = .lead(LiveLine(tr("live.youHave")), target: liveDate(b.beThereBy))
            compact = LiveCompact(glyph: .buoy, timer: LiveTimer(start: liveDate(now), target: liveDate(b.beThereBy)), text: nil)
        } else {
            big = .lead(LiveLine(tr("live.departsIn")), target: liveDate(b.departure))
            compact = LiveCompact(glyph: .dock, timer: LiveTimer(start: liveDate(now), target: liveDate(b.departure)), text: nil)
        }
        var stale: [LiveMillis] = []
        if youHave { stale.append(b.beThereBy) }
        if claim != .none, let band = p.band { stale.append(bandExpiry(band)) }
        if dayWord { stale.append(midnight()) }
        let staleAt = stale.min() ?? endStale(b)
        let bar = tripBar(b, startedAt: startedAt)

        let fbBig: LiveBig =
            youHave && staleAt < b.beThereBy
            ? .lead(LiveLine(tr("live.youHave")), target: liveDate(b.beThereBy))
            : .lead(LiveLine(tr("live.departsIn")), target: liveDate(b.departure))
        let fbSecond: LiveLine
        if let r = rolledFrom(), r.reason == .cannot {
            fbSecond = oldBoat(r.from, plain: beThereNoGate(r.from))
        } else if let nx = next(b) {
            fbSecond = then(nx)
        } else {
            fbSecond = lastBoat()
        }
        let fb = fallback(
            .trip, phase, b, big: fbBig, lines: [phase == .atTerminal ? ferryHere(b) : beThere(b), fbSecond], progress: bar,
            onMyWay: false,
            compact: phase == .departing ? LiveCompact(glyph: .dock, timer: nil, text: nil) : dockTimer(b))

        let boarding = boarding(b)
        let tags = tags(claimShown: claim != .none)
        let stopLocation =
            !trip.located || trip.stopped != nil || now >= b.departure
            || now >= startedAt + LiveMillis(LiveConstants.tripCapMinutes) * liveMinute
        let f = face(
            .trip, phase, claim, b, ferry: ferry(b), big: big, arrival: arrival, lines: lines, boarding: boarding, compact: compact,
            short: short, tags: tags, onMyWay: false,
            spoken: sentence(
                headline: big.headline, namesBoat: true, lines: lines, arrival: arrival?.line, boarding: boarding, tags: tags,
                arrivalInSecond: arrivalInSecond),
            progress: bar, staleAt: staleAt)
        return LiveShown(status: .show, content: LiveContent(face: f, fallback: fb, alert: p.alert, stopLocation: stopLocation))
    }

    /// `That sailing is no longer in the timetable`, from the saved departure (Pinned 20).
    /// Flow: docs/flows/live-countdown.md#end-it
    func gone(_ id: String, scheduled: LiveMillis) -> LiveShown {
        let planMs = LiveMillis(t + m) * liveMinute
        let leaveBy = liveEarliest(scheduled - planMs, follow.boats[id]?.floor.map(liveMs))!
        let departure = leaveBy + planMs
        let lead = Engine.boardingLeadMinutes("")
        let dismissAt = now + LiveMillis(LiveConstants.goneDismissMinutes) * liveMinute
        let ferry = LiveLine(v(.timeStart, d(scheduled)), v(.theTimeStart, s(scheduled)))
        let lines: [LiveLine?] = [LiveLine(tr("live.sailingGone")), nil]
        let tags = tags(claimShown: false)
        let f = LiveFace(
            layer: follow.trip != nil ? .trip : .countdown, phase: .ended, claim: .none, sailingId: id, ferry: ferry, route: route(),
            big: .headline(ferry), arrival: nil, lines: lines, boarding: nil, compact: nil, short: nil, tags: tags,
            demo: marksDemo(tags), onMyWay: false,
            spoken: sentence(headline: ferry, namesBoat: true, lines: lines, arrival: nil, boarding: nil, tags: tags),
            leaveBy: liveDate(leaveBy),
            lastCall: liveDate(max(leaveBy, departure - LiveMillis(t + LiveConstants.lastCallMinutes) * liveMinute)),
            boardingFrom: lead.map { liveDate(departure - LiveMillis($0) * liveMinute) },
            beThereBy: liveDate(departure - LiveMillis(m) * liveMinute),
            departure: liveDate(departure), endAt: liveDate(scheduled), arrivalAt: nil, progress: nil, staleAt: liveDate(dismissAt),
            nextChangeAt: nil, dismissAt: liveDate(dismissAt))
        return LiveShown(status: .end, content: LiveContent(face: f, fallback: nil, alert: nil, stopLocation: true))
    }
}
