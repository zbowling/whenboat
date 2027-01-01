import Foundation

// The track continuum, the stable rail (docs/design/track-continuum.md):
// every sailing in the window keeps its place by time alone, a mode switch
// moves only the buoy, and every boat and the buoy carry a caption and a
// spoken sentence. Pinned by service/fixtures/track/continuum.json. Every
// panel draws it; `Engine.track` still gives the resting `Likely boarding`
// label and the panel's spoken label. TypeScript and Kotlin implement the
// same rules.

public enum RailRole: String, Hashable, Sendable { case primary, later, parked, pastLeave, departed }
public enum RailLook: String, Hashable, Sendable { case solid, outline, dashed, gone }
public enum GlyphLook: String, Hashable, Sendable { case solid, outline, dashed, gone, bead, ring }

public struct RailBoat: Hashable, Sendable {
    /// The view identity across mode switches.
    public var sailingId: String
    public var role: RailRole
    /// later or parked: the first catchable sailing after the primary.
    public var next: Bool
    /// pastLeave only: its row's reach class.
    public var reach: BoatReach?
    public var phase: BoatPhase
    public var look: RailLook
    /// Whole minutes to the pier on the headline's grid, 0…W; 0 for a departed boat.
    public var minutesToDock: Int
    public var dockAt: Date
    public var boardingEnd: Date?
    public var departsAt: Date
    /// departed only: whole minutes since departsAt (0 or 1).
    public var minutesSinceDeparture: Int?
}

/// A boat's or the buoy's caption and spoken sentence.
public struct RailMark: Hashable, Sendable {
    /// The sailing id, or `buoy`.
    public var id: String
    public var title: String
    public var status: String
    public var spoken: String

    public init(id: String, title: String, status: String, spoken: String) {
        self.id = id
        self.title = title
        self.status = status
        self.spoken = spoken
    }
}

public struct RailCaption: Hashable, Sendable {
    public var title: String
    public var status: String

    public init(title: String, status: String) {
        self.title = title
        self.status = status
    }
}

public struct Rail: Hashable, Sendable {
    public var mode: TrackMode
    public var windowMinutes: Int
    public var typicalHeadwayMinutes: Int?
    /// M = T_eff − B; nil without a primary, or when M ≤ 0 or M ≥ W.
    public var buoyMinutes: Int?
    /// Departure order.
    public var boats: [RailBoat]
    /// Accessibility order: departure order, with the buoy right after the primary.
    public var marks: [RailMark]
    public var groupLabel: String
    /// Every boat caption this language and noun can show, with the widest time: the view sizes the lane to the widest.
    public var captionWidest: [RailCaption]
    public var nextChange: Date?
}

public struct RailGlyph: Hashable, Sendable {
    public var sailingId: String
    public var look: GlyphLook
    /// The glyph's leading (pier-side) edge.
    public var bow: Double
    /// Its center.
    public var x: Double
    public var opacity: Double
    public var drawn: Bool
}

public struct RailLayout: Hashable, Sendable {
    /// The static wave: below the minimum width, or at rest. Nothing is drawn.
    public var still: Bool
    public var xBerth: Double
    public var xStartBow: Double
    public var buoyX: Double?
    /// In the rail's boat order; empty when still.
    public var glyphs: [RailGlyph]
}

public struct RailWindow: Hashable, Sendable {
    public var want: Int
    public var fit: Int?
    public var floor: Int
    public var window: Int
}

public enum ContinuumConstants {
    public static let windowMinMinutes = 60
    public static let windowMaxMinutes = 150
    public static let windowLeadRoomMinutes = 20
    /// W wants room for this many typical headways.
    /// Not called by the app: the window is worked out in whole numbers (`ceil10Quarter`).
    public static let windowHeadways = 2.5
    /// The slowest mode's buoy keeps this much rail behind it.
    public static let windowBuoyRoomMinutes = 10
    /// xBerth − xStartBow at the narrowest panel (288 pt): one headway must fit `overlap` on it.
    public static let narrowRailPoints = 174
    public static let overlap = 44.0
    /// The docked bow is this far from the panel's trailing edge.
    public static let berthInset = 53.0
    /// The parked boat's bow: its center on the 42 pt start.
    public static let startBow = 61.0
    /// A hull's center is this far behind its bow.
    public static let bowToCenter = 19.0
    /// At Leave now the bow touches the buoy's float, this far before its center.
    public static let buoyFloat = 6.0
    /// The buoy never comes nearer the berth than this.
    public static let buoyPierClearance = 8.0
    /// A departed boat's bow, past the berth under the pier.
    public static let departedOut = 42.0
    /// A departed boat's opacity in its first and second minute.
    public static let departedOpacity = [0.55, 0.32]
    /// A bead's center is this far behind its bow (its right edge).
    public static let beadToCenter = 3.0
    public static let beadHullClearance = 24.0
    public static let beadGap = 10.0
    /// A crowded parked boat waits as a bead with its bow here, at the rail's very start.
    public static let beadStartBow = 19.0
    /// The buoy's slide on a mode switch, shared by the three panels.
    public static let buoySlideSeconds = 0.6
    public static let lookLeadSeconds = 0.125
    public static let slideMinPoints = 0.5
}

private let railMinute: Int64 = 60_000

private func railFloorDiv(_ a: Int64, _ b: Int64) -> Int64 {
    let q = a / b
    return (a % b != 0 && (a < 0) != (b < 0)) ? q - 1 : q
}

private func ceil10(_ v: Int) -> Int { Int(-railFloorDiv(-Int64(v), 10)) * 10 }

extension Engine {
    /// The lower median of the gaps between the distinct scheduled departures of `date`'s sailings; nil with fewer than two.
    public static func typicalHeadwayMinutes(_ board: DepartureBoard, date: String) -> Int? {
        let minutes = Set(
            board.sailings.filter { $0.serviceDate == date }
                .compactMap { WBTime.parse($0.scheduledDeparture).map { railFloorDiv(WBTime.millis($0), railMinute) } }
        ).sorted()
        guard minutes.count >= 2 else { return nil }
        let gaps = zip(minutes.dropFirst(), minutes).map { Int($0 - $1) }.sorted()
        return gaps[(gaps.count - 1) / 2]
    }

    /// The window W: per route and plan, never per mode.
    /// Flow: docs/flows/track.md#set-the-window
    public static func continuumWindow(headway: Int?, slowestMinutes: Int, boardingLead: Int) -> RailWindow {
        let c = ContinuumConstants.self
        let want = min(
            c.windowMaxMinutes,
            max(c.windowMinMinutes, ceil10(slowestMinutes + c.windowLeadRoomMinutes), headway.map { ceil10Quarter($0) } ?? 0))
        // floor10(h × 174 / 44), in integers.
        let fit = headway.map { ($0 * c.narrowRailPoints) / (Int(c.overlap) * 10) * 10 }
        let floor = ceil10(slowestMinutes - boardingLead + c.windowBuoyRoomMinutes)
        return RailWindow(want: want, fit: fit, floor: floor, window: max(floor, fit.map { min(want, $0) } ?? want))
    }

    /// ceil10(2.5 × h) = ceil(h / 4) × 10.
    private static func ceil10Quarter(_ h: Int) -> Int { Int(-railFloorDiv(-Int64(h), 4)) * 10 }

    /// The boat captions the lane is sized for, in `lang` with `noun`.
    public static func captionWidest(lang: String = "en", noun: L10n.Noun = .ferry) -> [RailCaption] {
        let time = ["time": "12:58"]
        let title = L10n.tr(lang, "track.title.\(noun.rawValue)", time)
        return [
            L10n.tr(lang, "track.status.yourBoat", time), L10n.tr(lang, "track.status.yourBoatNow"),
            L10n.tr(lang, "track.status.yourBoatBoarding"), L10n.tr(lang, "track.status.next", time), L10n.tr(lang, "row.leave", time),
            L10n.tr(lang, "track.status.pastLeave"), L10n.tr(lang, "track.status.mightMake"), L10n.tr(lang, "row.cannot.walk"),
            L10n.tr(lang, "row.cannot.bike"), L10n.tr(lang, "row.cannot.drive"), L10n.tr(lang, "track.status.boarding"),
            L10n.tr(lang, "track.status.boardingMight"), L10n.tr(lang, "track.status.boardingCannot.walk"),
            L10n.tr(lang, "track.status.boardingCannot.bike"), L10n.tr(lang, "track.status.boardingCannot.drive"),
            L10n.tr(lang, "row.departed"), L10n.tr(lang, "gate.departsInHrMin", ["h": "2", "m": "58"]),
            L10n.tr(lang, "gate.departsAt", time), L10n.tr(lang, "gate.departingNow"), L10n.tr(lang, "arrival.row", time),
            L10n.tr(lang, "arrival.rowDay", time.merging(["day": L10n.tr(lang, "day.tomorrow")]) { $1 }),
        ].map { RailCaption(title: title, status: $0) }
    }

    /// The buoy captions this plan can show in each way of getting there, for
    /// a view to reserve the caption lane before any mode switch or minute
    /// step (spec §5, pinned by continuum.json `buoyCaptionWidest`):
    /// `Leave by 12:58` over `Walk`, `Bike`, `Drive` (with the plan's
    /// parking, as a drive's buoy says it) and the bus or another way's `to the terminal` (`to the
    /// dock` on Woodstock), each with two-digit minutes and the plan's margin.
    /// The rail's own buoy caption is measured beside them.
    public static func buoyCaptionWidest(plan: Plan, lang: String = "en") -> [RailCaption] {
        let wide = 88
        let title = L10n.tr(lang, "track.buoy.title", ["time": "12:58"])
        let margin = marginWords(plan.marginMinutes, lang: lang).text
        let parking = (plan.parkingMinutes ?? 0) > 0 ? plusWords(lang, segmentWords(lang, "parking", wide)).text : ""
        let ways = [
            segmentWords(lang, "mode.walk", wide).text, segmentWords(lang, "mode.bike", wide).text,
            segmentWords(lang, "mode.drive", wide).text + parking,
            segmentWords(lang, plan.accessTo == .dock ? "toDock" : "toTerminal", wide).text,
        ]
        return ways.map { RailCaption(title: title, status: $0 + margin) }
    }

    /// The buoy's plan words: the commute-window footnote form with the primary's own minutes.
    static func buoyPlan(_ plan: Plan, here: Here?, _ e: Evaluated, lang: String) -> (text: String, spoken: String) {
        let basis = e.accessMinutes
        let located = basis != plan.accessMinutes
        let raw: String? = located ? (here?.mode.rawValue ?? plan.mode?.rawValue) : plan.mode?.rawValue
        let mode = ["walk", "bike", "drive"].contains(raw ?? "") ? raw : nil
        let parking = !located && mode == "drive" ? max(0, plan.parkingMinutes ?? 0) : 0
        let head =
            mode.map { segmentWords(lang, "mode.\($0)", basis - parking) }
            ?? segmentWords(lang, plan.accessTo == .dock ? "toDock" : "toTerminal", basis)
        let rest =
            (parking > 0 ? [plusWords(lang, segmentWords(lang, "parking", parking))] : [])
            + [marginWords(plan.marginMinutes, lang: lang)]
        return (head.text + rest.map(\.text).joined(), head.spoken + rest.map(\.spoken).joined())
    }

    /// The rail under `answer` (spec §3): which sailings are on it, their roles,
    /// looks and minutes, the buoy, and every caption. `slowestMinutes` is the
    /// largest T_eff the mode picker offers (nil: the plan's own).
    /// Flow: docs/flows/track.md#place-boats-by-time-alone
    public static func continuum(  // swiftlint:disable:this function_body_length
        answer: Answer, board: DepartureBoard, plan: Plan, here: Here? = nil, now: Date, style: ClockStyle, lang: String = "en",
        noun: L10n.Noun = .ferry, slowestMinutes: Int? = nil
    ) -> Rail {
        let zone = board.timeZone
        let leaving = answer.state.hasBoat
        let p = leaving ? answer.primary : nil
        // The rail's day is today at the terminal, as the answer's: never the mode's primary (spec §3.1).
        let date = WBTime.localDate(now, zone)
        let ofDate = board.sailings.filter { $0.serviceDate == date }
        let lead = ofDate.map { boardingLeadMinutes($0.routeId) ?? 0 }.min() ?? 0
        let headway = typicalHeadwayMinutes(board, date: date)
        let window =
            continuumWindow(
                headway: headway, slowestMinutes: max(slowestMinutes ?? 0, plan.accessMinutes + plan.marginMinutes), boardingLead: lead
            ).window
        let groupLabel = L10n.tr(lang, "track.group")
        let widest = captionWidest(lang: lang, noun: noun)
        if answer.state == .expired || answer.state == .unverified || answer.state == .untimed
            || (leaving && board.schedule.coverage == nil)
        {
            return Rail(
                mode: .rest, windowMinutes: window, typicalHeadwayMinutes: headway, buoyMinutes: nil, boats: [], marks: [],
                groupLabel: groupLabel, captionWidest: widest, nextChange: nil)
        }
        let ctx = Context(board: board, now: now, plan: plan, here: here, style: style, lang: lang)
        let primary = p.flatMap { p in ctx.all.first { $0.sailing.id == p.sailing.id } }
        // Each boat counts its own whole minutes to the pier, so its place never depends on which boat the
        // mode lights. The primary's are the headline's: its leave-by is its dockAt less whole minutes.
        let grid = TrackGrid(leaveBy: nil, now: now, window: window)
        // Today's boats, as the answer counts them: departing today at the terminal, or on today's service date.
        func isToday(_ e: Evaluated) -> Bool {
            WBTime.localDate(e.effectiveDeparture, zone) == date || e.sailing.serviceDate == date
        }
        let n = WBTime.millis(now)
        let linger = Int64(TrackConstants.lingerMinutes) * railMinute

        var boats: [RailBoat] = []
        var evaluated: [String: Evaluated] = [:]
        var beyond = false
        var nextSet = false
        // A picked boat beyond W takes the one place there, so the answer's boat is always on the rail.
        let primaryBeyond = primary.map { grid.raw(trackTiming($0).dockAt) >= Int64(window) } ?? false
        for e in ctx.all.filter({ $0.usable && n < WBTime.millis($0.retainUntil) + linger }).sorted(by: departsBefore) {
            let t = trackTiming(e)
            var role: RailRole
            if WBTime.millis(t.departsAt) <= n {
                role = .departed
            } else if !isToday(e) {
                continue
            } else if e.leaveBy < now {
                role = .pastLeave
            } else if let pr = primary, e.sailing.id == pr.sailing.id {
                role = .primary
            } else if primary != nil {
                role = .later
            } else {
                continue
            }
            var minutes = 0
            if role != .departed {
                let r = grid.raw(t.dockAt)
                if r >= Int64(window) {
                    // Only the first boat at or beyond W is listed, parked at the rail's start.
                    if beyond || (primaryBeyond && role != .primary) { continue }
                    beyond = true
                    if role == .later { role = .parked }
                }
                minutes = grid.minutes(t.dockAt)
            }
            // The next option leaves after the answer's boat (before a picked one there can be others).
            let next = (role == .later || role == .parked) && !nextSet && primary.map { departsBefore($0, e) } == true
            if next { nextSet = true }
            evaluated[e.sailing.id] = e
            let look: RailLook =
                switch role {
                case .primary: .solid
                case .pastLeave: .dashed
                case .departed: .gone
                case .later, .parked: .outline
                }
            boats.append(
                RailBoat(
                    sailingId: e.sailing.id, role: role, next: next,
                    reach: role == .pastLeave ? trackReach(e, ctx) : nil,
                    phase: phase(e, now: now) ?? .approaching, look: look, minutesToDock: minutes, dockAt: t.dockAt,
                    boardingEnd: t.boardingEnd, departsAt: t.departsAt,
                    minutesSinceDeparture: role == .departed ? Int(railFloorDiv(n - WBTime.millis(t.departsAt), railMinute)) : nil))
        }

        var buoyMinutes: Int?
        if let pr = primary, boats.contains(where: { $0.role == .primary }) {
            let m = Int(railFloorDiv(WBTime.millis(trackTiming(pr).dockAt) - WBTime.millis(pr.leaveBy), railMinute))
            buoyMinutes = m > 0 && m < window ? m : nil
        }

        let words = RailWords(answer: answer, now: now, plan: plan, here: here, zone: zone, style: style, lang: lang, noun: noun)
        let marks = railMarks(boats, evaluated: evaluated, buoyMinutes: buoyMinutes, words: words)
        var candidates: [Date] = []
        for b in boats {
            if b.role == .departed {
                candidates += [
                    b.departsAt.addingTimeInterval(60), b.departsAt.addingTimeInterval(Double(TrackConstants.lingerMinutes * 60)),
                ]
                continue
            }
            candidates += [grid.stepAt(b.dockAt), b.dockAt, b.departsAt, b.boardingEnd].compactMap { $0 }
        }
        return Rail(
            mode: .countdown, windowMinutes: window, typicalHeadwayMinutes: headway, buoyMinutes: buoyMinutes, boats: boats,
            marks: marks, groupLabel: groupLabel, captionWidest: widest,
            nextChange: candidates.filter { WBTime.millis($0) > n }.min())
    }

    /// The words (spec §3.4), in departure order with the buoy right after the primary.
    /// What the words depend on besides the boats: the answer's state, the plan and location (the buoy's plan words), and how to say it.
    struct RailWords {
        let answer: Answer
        let now: Date
        let plan: Plan
        let here: Here?
        let zone: String
        let style: ClockStyle
        let lang: String
        let noun: L10n.Noun
    }

    private static func railMarks(
        _ boats: [RailBoat], evaluated: [String: Evaluated], buoyMinutes: Int?, words context: RailWords
    ) -> [RailMark] {
        let (answer, plan, here, zone, style, lang, noun) = (
            context.answer, context.plan, context.here, context.zone, context.style, context.lang, context.noun
        )
        func tr(_ key: String, _ params: [String: String] = [:]) -> String { L10n.tr(lang, key, params) }
        func visible(_ d: Date) -> String { WBTime.clock(d, zone, style) }
        func heard(_ d: Date) -> String { WBTime.full(d, zone, style, lang: lang) }
        let leaveNow = answer.state == .leaveNow
        let verb = here?.mode.rawValue
        var marks: [RailMark] = []
        for b in boats {
            guard let e = evaluated[b.sailingId] else { continue }
            let title = tr("track.title.\(noun.rawValue)", ["time": visible(e.scheduled)])
            let said = tr("track.title.\(noun.rawValue)", ["time": heard(e.scheduled)])
            let boarding = b.phase == .boarding
            if let gate = gateWords(b, e, context) {
                marks.append(
                    RailMark(id: b.sailingId, title: title, status: gate.status, spoken: L10n.sentences(lang, [said] + gate.spoken)))
                continue
            }
            var status: String
            var parts: [String]
            switch b.role {
            case .primary:
                let leave = leaveNow ? tr("answer.leaveNow") : tr("track.spoken.leaveBy", ["time": heard(e.leaveBy)])
                if boarding {
                    status = tr("track.status.yourBoatBoarding")
                    parts = [said, tr("track.spoken.yourBoatBoarding"), leave]
                } else {
                    status = leaveNow ? tr("track.status.yourBoatNow") : tr("track.status.yourBoat", ["time": visible(e.leaveBy)])
                    parts = [said, tr("track.spoken.yourBoat"), leave]
                }
            case .later, .parked:
                status = tr(b.next ? "track.status.next" : "row.leave", ["time": visible(e.leaveBy)])
                parts =
                    [said] + (b.next ? [tr("track.spoken.nextOption")] : []) + [tr("track.spoken.leaveAt", ["time": heard(e.leaveBy)])]
            case .pastLeave:
                let tight = b.reach == .tight
                let cannot = b.reach == .cannot && verb != nil
                let why =
                    tight
                    ? tr("track.spoken.mightMake") : cannot ? tr("track.spoken.cannot.\(verb!)") : tr("track.spoken.pastLeave")
                if boarding {
                    let key = tight ? "boardingMight" : cannot ? "boardingCannot.\(verb!)" : "boarding"
                    status = tr("track.status.\(key)")
                    parts = [said, tr("track.likelyBoarding"), why]
                } else if tight {
                    status = tr("track.status.mightMake")
                    parts = [said, tr("track.spoken.pastLeave"), why]
                } else if cannot {
                    status = tr("row.cannot.\(verb!)")
                    parts = [said, why]
                } else {
                    status = tr("track.status.pastLeave")
                    parts = [said, why]
                }
            case .departed:
                status = tr("row.departed")
                parts = [said, tr("track.spoken.departed")]
            }
            marks.append(RailMark(id: b.sailingId, title: title, status: status, spoken: L10n.sentences(lang, parts)))
            if b.role == .primary, buoyMinutes != nil {
                let words = buoyPlan(plan, here: here, e, lang: lang)
                let ferry = L10n.vehicle(lang, noun, .theTime, time: heard(e.scheduled))
                marks.append(
                    RailMark(
                        id: "buoy", title: tr("track.buoy.title", ["time": visible(e.leaveBy)]), status: words.text,
                        spoken: L10n.sentences(lang, [tr("track.spoken.buoy", ["time": heard(e.leaveBy), "ferry": ferry]), words.spoken])))
            }
        }
        return marks
    }

    /// Positions and crowding at a panel width (spec §3.5): time only, never the mode.
    /// Flow: docs/flows/track.md#fit-it-to-the-panel
    public static func continuumLayout(_ rail: Rail, width: Double) -> RailLayout {
        let c = ContinuumConstants.self
        let xBerth = width - c.berthInset
        let xStartBow = c.startBow
        let still = rail.mode == .rest || width < TrackConstants.minWidth
        if still { return RailLayout(still: true, xBerth: xBerth, xStartBow: xStartBow, buoyX: nil, glyphs: []) }
        let window = Double(rail.windowMinutes)
        func lin(_ m: Int) -> Double { xBerth - min(Double(m), window) / window * (xBerth - xStartBow) }
        let buoyX = rail.buoyMinutes.map { min(lin($0) + c.buoyFloat, xBerth - c.buoyPierClearance) }
        var glyphs: [RailGlyph] = rail.boats.map { b in
            let bow = b.role == .departed ? xBerth + c.departedOut : lin(b.minutesToDock)
            let opacity = b.role == .departed ? c.departedOpacity[min(1, b.minutesSinceDeparture ?? 0)] : 1
            return RailGlyph(
                sailingId: b.sailingId, look: GlyphLook(rawValue: b.look.rawValue)!, bow: bow, x: bow - c.bowToCenter, opacity: opacity,
                drawn: false)
        }
        // Crowding is decided by time alone, so a mode switch never changes it: the boat farthest from the pier
        // is placed first, then each nearer one, then the parked boat, then the departed one. Your boat is the one
        // exception, after the pass: always a hull in its own place, drawn over anything it overlaps.
        func rank(_ b: RailBoat) -> Int { b.role == .departed ? 2 : b.minutesToDock >= rail.windowMinutes ? 1 : 0 }
        let order = rail.boats.indices.sorted { i, j in
            rank(rail.boats[i]) != rank(rail.boats[j]) ? rank(rail.boats[i]) < rank(rail.boats[j]) : i > j
        }
        var hulls: [Double] = []
        var beads: [Double] = []
        for i in order {
            let g = glyphs[i]
            if hulls.allSatisfy({ abs($0 - g.x) >= c.overlap }) {
                hulls.append(g.x)
                glyphs[i].drawn = true
                continue
            }
            if rail.boats[i].role == .departed { continue }
            let bow = rail.boats[i].minutesToDock >= rail.windowMinutes ? c.beadStartBow : g.bow
            let x = bow - c.beadToCenter
            if hulls.allSatisfy({ abs($0 - x) >= c.beadHullClearance }) && beads.allSatisfy({ abs($0 - x) >= c.beadGap }) {
                beads.append(x)
                glyphs[i] = RailGlyph(
                    sailingId: g.sailingId, look: g.look == .dashed ? .ring : .bead, bow: bow, x: x, opacity: g.opacity, drawn: true)
            }
        }
        for (i, b) in rail.boats.enumerated() where b.role == .primary {
            let bow = lin(b.minutesToDock)
            glyphs[i] = RailGlyph(
                sailingId: b.sailingId, look: .solid, bow: bow, x: bow - c.bowToCenter, opacity: 1, drawn: true)
        }
        return RailLayout(still: false, xBerth: xBerth, xStartBow: xStartBow, buoyX: buoyX, glyphs: glyphs)
    }

    /// When a glyph the buoy crosses starts its look change, in seconds after the slide starts; nil when it isn't crossed.
    public static func continuumLookDelay(fromX: Double, toX: Double, bow: Double) -> Double? {
        let c = ContinuumConstants.self
        guard abs(toX - fromX) > c.slideMinPoints else { return nil }
        let y = (bow - fromX) / (toX - fromX)
        guard y > 0 && y < 1 else { return nil }
        return max(0, c.buoySlideSeconds * acos(1 - 2 * y) / Double.pi - c.lookLeadSeconds)
    }

    /// When the light hops from the old lit boat to the new one: at whichever's crossing, else the slide's midpoint; 0 with no slide.
    public static func continuumLightHop(fromX: Double, toX: Double, oldBow: Double, newBow: Double) -> Double {
        let c = ContinuumConstants.self
        guard abs(toX - fromX) > c.slideMinPoints else { return 0 }
        return continuumLookDelay(fromX: fromX, toX: toX, bow: oldBow) ?? continuumLookDelay(fromX: fromX, toX: toX, bow: newBow)
            ?? c.buoySlideSeconds / 2 - c.lookLeadSeconds
    }
}
