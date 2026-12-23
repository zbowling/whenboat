import Foundation
import Testing

@testable import WhenBoatKit

// service/fixtures/live/cases.json: the Live Activity's content, table-driven
// in both clocks (docs/domain/live-activity.md, "The engine: liveContent").

enum LiveFixture {
    nonisolated(unsafe) static let doc = Fixtures.json("live/cases.json")
    static let groups = ["countdown", "follow", "trip", "woodstock"]
    static func cases(_ group: String) -> [[String: Any]] { (doc[group] as! [String: Any])["cases"] as! [[String: Any]] }

    /// Instants as epoch ms, and every `{ h12, h24 }` pair as the clock's form.
    static func project(_ v: Any, _ key: String) -> Any {
        if let s = v as? String { return WBTime.parse(s).map { NSNumber(value: Fixtures.millis($0)!) } ?? s }
        if let a = v as? [Any] { return a.map { project($0, key) } }
        if let o = v as? [String: Any] {
            if Set(o.keys) == ["h12", "h24"] { return o[key]! }
            return o.mapValues { project($0, key) }
        }
        return v
    }

    static func ms(_ d: Date?) -> Any { d.map { NSNumber(value: Fixtures.millis($0)!) } ?? NSNull() }
    static func opt(_ v: Any?) -> Any { v ?? NSNull() }

    static func line(_ l: LiveLine?) -> Any {
        guard let l else { return NSNull() }
        var o: [String: Any] = ["text": l.text, "spoken": l.spoken]
        if let t = l.timer { o["timer"] = ["target": ms(t)] }
        if let p = l.plain { o["plain"] = ["text": p.text, "spoken": p.spoken] }
        return o
    }

    static func face(_ f: LiveFace) -> [String: Any] {
        let big: [String: Any] =
            switch f.big {
            case .headline(let h): ["headline": line(h)]
            case .lead(let l, let target): ["lead": line(l), "target": ms(target)]
            }
        return [
            "layer": f.layer.rawValue, "phase": f.phase.rawValue, "claim": f.claim.rawValue, "sailingId": f.sailingId,
            "ferry": line(f.ferry), "route": line(f.route), "big": big,
            "arrival": opt(f.arrival.map { ["line": line($0.line), "at": ms($0.at)] as [String: Any] }),
            "lines": f.lines.map(line), "boarding": line(f.boarding),
            "compact": opt(
                f.compact.map { c in
                    [
                        "glyph": c.glyph.rawValue,
                        "timer": opt(c.timer.map { ["start": ms($0.start), "target": ms($0.target)] as [String: Any] }),
                        "text": line(c.text),
                    ] as [String: Any]
                }),
            "short": line(f.short), "tags": f.tags.map(line), "offers": ["onMyWay": f.onMyWay], "spoken": f.spoken,
            "leaveBy": ms(f.leaveBy), "lastCall": ms(f.lastCall), "boardingFrom": ms(f.boardingFrom), "beThereBy": ms(f.beThereBy),
            "departure": ms(f.departure), "endAt": ms(f.endAt), "arrivalAt": ms(f.arrivalAt),
            "progress": opt(
                f.progress.map { p in
                    [
                        "start": ms(p.start), "end": ms(p.end),
                        "marks": p.marks.map { ["kind": $0.kind.rawValue, "at": ms($0.at)] as [String: Any] },
                    ] as [String: Any]
                }),
            "staleAt": ms(f.staleAt), "nextChangeAt": ms(f.nextChangeAt), "dismissAt": ms(f.dismissAt),
        ]
    }

    static func content(_ c: LiveContent?) -> Any {
        guard let c else { return NSNull() }
        var o = face(c.face)
        o["fallback"] = opt(c.fallback.map(face))
        o["alert"] = opt(c.alert.map { ["title": $0.title, "body": $0.body] })
        o["stopLocation"] = c.stopLocation
        return o
    }

    static func follow(_ f: LiveFollow) -> Any {
        [
            "picked": f.picked, "sailingId": f.sailingId,
            "boats": f.boats.mapValues { ["scheduledDeparture": ms($0.scheduledDeparture), "floor": ms($0.floor)] },
            "rolls": f.rolls.map { ["from": $0.from, "to": $0.to, "reason": $0.reason.rawValue] },
            "alerted": f.alerted,
            "trip": opt(
                f.trip.map {
                    ["startedAt": ms($0.startedAt), "located": $0.located, "stopped": opt($0.stopped?.rawValue)] as [String: Any]
                }),
        ]
    }

    static func memory(_ m: LiveMemory) -> Any {
        ["cannotSeen": opt(m.cannotSeen.map { ["sailingId": $0.sailingId, "observedAt": ms($0.observedAt)] as [String: Any] })]
    }

    /// Canonical JSON: key order doesn't matter.
    static func canon(_ v: Any) -> String {
        String(data: try! JSONSerialization.data(withJSONObject: ["v": v], options: [.sortedKeys, .prettyPrinted]), encoding: .utf8)!
    }

    // MARK: Inputs

    static func followIn(_ o: [String: Any]) -> LiveFollow {
        let boats = (o["boats"] as! [String: [String: Any]]).mapValues {
            LiveBoat(scheduledDeparture: Fixtures.date($0["scheduledDeparture"])!, floor: Fixtures.date($0["floor"]))
        }
        let rolls = (o["rolls"] as! [[String: Any]]).map {
            LiveRoll(from: $0["from"] as! String, to: $0["to"] as! String, reason: LiveRollReason(rawValue: $0["reason"] as! String)!)
        }
        let trip = (o["trip"] as? [String: Any]).map {
            LiveTrip(
                startedAt: Fixtures.date($0["startedAt"])!, located: $0["located"] as! Bool,
                stopped: ($0["stopped"] as? String).flatMap(LiveTripStopped.init(rawValue:)))
        }
        return LiveFollow(
            picked: o["picked"] as! String, sailingId: o["sailingId"] as? String, boats: boats, rolls: rolls,
            alerted: o["alerted"] as! Bool, trip: trip)
    }

    static func band(_ any: Any?) -> LiveBand? {
        guard let o = any as? [String: Any] else { return nil }
        return LiveBand(
            loMinutes: o["loMinutes"] as! Int, hiMinutes: o["hiMinutes"] as! Int, reachMinutes: o["reachMinutes"] as! Int,
            floorMinutes: o["floorMinutes"] as! Int, observedAt: Fixtures.date(o["observedAt"])!, confident: o["confident"] as! Bool,
            precise: o["precise"] as! Bool, agrees: o["agrees"] as! Bool)
    }

    static func here(_ any: Any?) -> LiveHere? {
        guard let o = any as? [String: Any] else { return nil }
        let demo = o["demo"] as! [String: Any]
        return LiveHere(
            mode: TravelMode(rawValue: o["mode"] as! String)!, status: Here.Status(rawValue: o["status"] as! String)!,
            offReason: (o["offReason"] as? String).flatMap(TravelOffReason.init(rawValue:)), band: band(o["band"]),
            other: band(o["other"]), demo: TravelDemo(table: demo["table"] as! Bool, location: demo["location"] as! Bool))
    }

    static func run(_ c: [String: Any], _ style: ClockStyle) -> (got: [String: String], want: [String: String]) {
        let out = make(c, style)
        let e = project(c["expect"]!, style.rawValue) as! [String: Any]
        return (
            [
                "status": out.status.rawValue, "content": canon(content(out.content)), "follow": canon(follow(out.follow)),
                "memory": canon(memory(out.memory)),
            ],
            [
                "status": e["status"] as! String, "content": canon(e["content"]!), "follow": canon(e["follow"]!),
                "memory": canon(e["memory"]!),
            ]
        )
    }

    /// The case's content, its board changed by `edit`.
    static func make(_ c: [String: Any], _ style: ClockStyle, edit: (DepartureBoard) -> DepartureBoard = { $0 }) -> LiveResult {
        let i = c["input"] as! [String: Any]
        let board = (i["board"] as? String).map { edit(Fixtures.decode(DepartureBoard.self, (doc["boards"] as! [String: Any])[$0]!)) }
        let st = i["settings"] as! [String: Any]
        let plan = st["plan"] as! [String: Any]
        let settings = LiveSettings(
            accessMinutes: plan["accessMinutes"] as! Int, marginMinutes: plan["marginMinutes"] as! Int,
            mode: TravelMode(rawValue: plan["mode"] as! String)!, pace: st["pace"] as! String,
            variant: LiveVariant(rawValue: st["variant"] as! String)!, noun: st["noun"] as! String,
            deviceZone: st["deviceZone"] as! String, style: style)
        let alert = (i["alert"] as? [String: Any]).map {
            LiveAlert(
                sailingId: $0["sailingId"] as! String, fireAt: Fixtures.date($0["fireAt"])!,
                leadMinutes: $0["leadMinutes"] as? Int ?? 0, accessMinutes: $0["accessMinutes"] as! Int,
                marginMinutes: $0["marginMinutes"] as! Int)
        }
        let seen = ((i["memory"] as! [String: Any])["cannotSeen"] as? [String: Any]).map {
            LiveMemory.Seen(sailingId: $0["sailingId"] as! String, observedAt: Fixtures.date($0["observedAt"])!)
        }
        return LiveContent.make(
            board: board, follow: followIn(i["follow"] as! [String: Any]), now: Fixtures.date(i["now"])!, settings: settings,
            alert: alert, here: here(i["here"]), memory: LiveMemory(cannotSeen: seen))
    }
}

struct LiveCase: CustomTestStringConvertible, Sendable {
    let group: String
    let index: Int
    let id: String
    let style: ClockStyle
    var testDescription: String { "\(id) [\(style.rawValue)]" }
    static var all: [Self] {
        LiveFixture.groups.flatMap { g in
            LiveFixture.cases(g).enumerated().flatMap { i, c in
                ClockStyle.allCases.map { Self(group: g, index: i, id: c["id"] as! String, style: $0) }
            }
        }
    }
}

@Suite("Live Activity content (live/cases.json)")
struct LiveFixtureTests {
    @Test func constants() {
        let c = LiveFixture.doc["constants"] as! [String: Any]
        #expect(LiveConstants.lastCallMinutes == c["lastCallMinutes"] as! Int)
        let leads = c["boardingLeadMinutes"] as! [String: Any]
        #expect(Engine.boardingLeadMinutes("FX") == leads["default"] as? Int)
        #expect(Engine.boardingLeadMinutes("77075") == nil)
        #expect(leads["77075"] is NSNull)
        #expect(Engine.trackWindowMinutes(20) == 60)
        #expect(Engine.trackWindowMinutes(45) == 70)
        let age = c["maxAgeSeconds"] as! [String: Any]
        #expect(TravelConstants.layer(.walk).maxAgeSeconds == age["walk"] as! Int)
        #expect(TravelConstants.layer(.drive).maxAgeSeconds == age["drive"] as! Int)
        #expect(TravelConstants.layer(.bike).maxAgeSeconds == age["bike"] as! Int)
        #expect(LiveConstants.lastBoatSlackMinutes == c["lastBoatSlackMinutes"] as! Int)
        #expect(LiveConstants.cannotSpacingSeconds == c["cannotSpacingSeconds"] as! Int)
        #expect(LiveConstants.tripCapMinutes == c["tripCapMinutes"] as! Int)
        #expect(LiveConstants.hereHorizonMinutes == c["hereHorizonMinutes"] as! Int)
        #expect(LiveConstants.goneDismissMinutes == c["goneDismissMinutes"] as! Int)
        #expect(LiveConstants.estimateFreshSeconds == c["estimateFreshSeconds"] as! Int)
        #expect(LiveCase.all.count == 222)
    }

    @Test(arguments: LiveCase.all)
    func live(_ c: LiveCase) {
        let r = LiveFixture.run(LiveFixture.cases(c.group)[c.index], c.style)
        #expect(r.got["status"] == r.want["status"])
        #expect(r.got["content"] == r.want["content"])
        #expect(r.got["follow"] == r.want["follow"])
        #expect(r.got["memory"] == r.want["memory"])
    }

    /// `LiveContent.make` replaces `CatchGlance`'s line, whose glance/cases.json
    /// `live` line and route it reproduces exactly.
    @Test(arguments: ClockStyle.allCases)
    func glanceLive(_ style: ClockStyle) {
        for g in Fixtures.json("glance/cases.json")["live"] as! [[String: Any]] {
            let board = Fixtures.decode(DepartureBoard.self, g["board"]!)
            let plan = g["plan"] as! [String: Any]
            let out = LiveContent.make(
                board: board, follow: LiveFollow(picked: g["sailingId"] as! String), now: Fixtures.date(g["now"])!,
                settings: LiveSettings(
                    accessMinutes: plan["accessMinutes"] as! Int, marginMinutes: plan["marginMinutes"] as! Int, mode: .walk,
                    pace: "usual", variant: .whenboat, noun: "ferry", deviceZone: board.timeZone, style: style))
            let e = g["expect"] as! [String: Any]
            let want = e[style.rawValue] as! [String: String]
            #expect(out.content?.face.lines[0]?.text == want["line"], "\(g["id"]!)")
            #expect(out.content?.face.route.text == want["route"], "\(g["id"]!)")
            #expect(out.content.map { Fixtures.millis($0.face.leaveBy) } == Fixtures.millis(Fixtures.date(e["leaveBy"])), "\(g["id"]!)")
        }
    }
}
