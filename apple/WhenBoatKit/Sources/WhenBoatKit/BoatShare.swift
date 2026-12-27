import Foundation

// What a rider shares from Live boats: the words on the picture, the message
// and the link, and what that link says later. Pinned by
// service/fixtures/boat-share/cases.json. A link names a boat and, for an
// arrival, a stop and the timetable's time there: nothing about the rider.

public struct SharedBoat: Codable, Sendable, Equatable {
    /// `due`: the timetable's time.
    public struct Arrival: Codable, Sendable, Equatable {
        public var id: String
        public var place: String
        public var due: String

        public init(id: String, place: String, due: String) {
            self.id = id
            self.place = place
            self.due = due
        }
    }

    public var name: String
    /// When it was last seen.
    public var seen: String
    /// The place it is docked at.
    public var dock: String?
    /// Its next stop while it is on its way there.
    public var arrival: Arrival?

    public init(name: String, seen: String, dock: String? = nil, arrival: Arrival? = nil) {
        self.name = name
        self.seen = seen
        self.dock = dock
        self.arrival = arrival
    }
}

public struct ShareCard: Codable, Sendable, Equatable {
    public enum Kind: String, Sendable, CaseIterable { case arrival, boat }

    public var lead: String
    /// Large: a time or a boat's name.
    public var value: String
    public var period: String?
    public var detail: String
    /// An email's subject line.
    public var subject: String
    /// The caption until the rider edits it; the link follows it.
    public var text: String
    public var url: String
}

/// `due`: local time at the stop `to`, `2026-12-26T1125`.
public struct BoatLink: Codable, Sendable, Equatable {
    public var boat: String
    public var to: String?
    public var due: String?
}

public enum BoatShare {
    /// A boat's name in a link: `MV Mare Island` is `mare-island`.
    public static func slug(_ name: String) -> String {
        var name = name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if name.hasPrefix("mv ") { name.removeFirst(3) }
        return name.unicodeScalars.split { !isPlain($0) }.map { String($0) }.joined(separator: "-")
    }

    /// The picture's words, the message and the link. An arrival the boat
    /// doesn't have falls back to the boat.
    ///
    /// Flow: docs/flows/share-a-boat.md#say-it-on-the-card
    public static func card(
        _ boat: SharedBoat, _ kind: ShareCard.Kind, timeZone: String, style: ClockStyle, origin: String, lang: String = "en"
    ) -> ShareCard? {
        let link = "\(origin)/boat/\(slug(boat.name))"
        if kind == .arrival, let arrival = boat.arrival {
            guard let due = WBTime.parse(arrival.due) else { return nil }
            let date = WBTime.localDate(due, timeZone)
            let time = WBTime.full(due, timeZone, style, lang: lang)
            let morning = WBTime.parts(due, timeZone).hour < 12
            let digits = WBTime.clock(due, timeZone, .h24).replacingOccurrences(of: ":", with: "")
            return ShareCard(
                lead: L10n.tr(lang, "share.due", ["place": arrival.place]),
                value: WBTime.clock(due, timeZone, style),
                period: style == .h24 ? nil : L10n.tr(lang, morning ? "time.am" : "time.pm"),
                detail: "\(boat.name) · \(WBTime.absoluteDate(date, lang: lang))",
                subject: L10n.tr(lang, "share.dueAt", ["place": arrival.place, "time": time]),
                text: L10n.tr(lang, "share.textArrival", ["place": arrival.place, "time": time, "boat": boat.name]),
                url: "\(link)?to=\(arrival.id)&due=\(date)T\(digits)")
        }
        guard let seen = WBTime.parse(boat.seen) else { return nil }
        let day = WBTime.absoluteDate(WBTime.localDate(seen, timeZone), lang: lang)
        let lead = boat.dock.map { L10n.tr(lang, "share.docked", ["place": $0]) } ?? L10n.tr(lang, "share.out")
        return ShareCard(
            lead: lead,
            value: boat.name,
            period: nil,
            detail: "\(day) · \(WBTime.full(seen, timeZone, style, lang: lang))",
            subject: "\(boat.name) · \(lead)",
            text: boat.dock.map { L10n.tr(lang, "share.textDocked", ["boat": boat.name, "place": $0]) }
                ?? L10n.tr(lang, "share.textOut", ["boat": boat.name]),
            url: link)
    }

    /// What another app is given: the rider's caption, then the link.
    ///
    /// Flow: docs/flows/share-a-boat.md#write-a-caption
    public static func message(_ caption: String, url: String) -> String {
        "\(caption.trimmingCharacters(in: .whitespacesAndNewlines)) \(url)".trimmingCharacters(in: .whitespaces)
    }

    /// The boat a link names, read by hand so that every platform reads it
    /// alike; nil for any other address.
    ///
    /// Flow: docs/flows/share-a-boat.md#open-the-link
    public static func parse(_ url: String, origins: [String]) -> BoatLink? {
        guard let base = origins.map({ "\($0)/boat/" }).first(where: url.hasPrefix) else { return nil }
        let address = url.dropFirst(base.count).prefix { $0 != "#" }
        let path = address.prefix { $0 != "?" }
        let boat = (path.hasSuffix("/") ? path.dropLast() : path).lowercased()
        guard isSlug(boat) else { return nil }
        let query = address.dropFirst(path.count + 1).split(separator: "&", omittingEmptySubsequences: false)
        func value(_ key: String) -> String {
            query.first { $0.hasPrefix("\(key)=") }.map { String($0.dropFirst(key.count + 1)) } ?? ""
        }
        let (to, due) = (value("to"), value("due"))
        let trip = isSlug(to) && moment(due) != nil
        return BoatLink(boat: boat, to: trip ? to : nil, due: trip ? due : nil)
    }

    /// What a shared arrival says now: due, was due, or the day it was.
    ///
    /// Flow: docs/flows/share-a-boat.md#never-show-an-old-time-as-one-to-come
    public static func trip(
        due: String, place: String, now: Date, timeZone: String, style: ClockStyle, lang: String = "en"
    ) -> String? {
        guard let (date, hour, minute) = moment(due) else { return nil }
        let at = WBTime.instant(date: date, hour: hour, minute: minute, zone: timeZone)
        if now >= at, WBTime.localDate(now, timeZone) != date {
            return L10n.tr(lang, "share.tripOver", ["date": WBTime.absoluteDate(date, lang: lang)])
        }
        let time = WBTime.full(at, timeZone, style, lang: lang)
        return L10n.tr(lang, now < at ? "share.dueAt" : "share.wasDue", ["place": place, "time": time])
    }

    /// What of a report can be shared. An arrival only while the boat is on its
    /// way to its next stop and the timetable's time there is still ahead.
    ///
    /// Flow: docs/flows/share-a-boat.md#offer-the-arrival-or-the-boat
    public static func shareable(_ v: Vessel, name: (String) -> String?, now: Date) -> SharedBoat {
        let docked = v.state == "docked"
        // An event dock isn't a terminal, so it brings its own name.
        let event = v.event.flatMap { $0.docked ? $0.name : nil }
        var boat = SharedBoat(name: v.name, seen: v.observedAt, dock: (docked ? v.at.flatMap(name) : nil) ?? event)
        if !docked, let stop = v.trip?.nextStop, let place = name(stop), let due = v.trip?.nextStopScheduled,
            let at = WBTime.parse(due), at > now
        {
            boat.arrival = SharedBoat.Arrival(id: stop, place: place, due: due)
        }
        return boat
    }

    private static func isPlain(_ c: Unicode.Scalar) -> Bool { ("a"..."z").contains(c) || ("0"..."9").contains(c) }

    private static func isSlug(_ s: String) -> Bool {
        let c = s.unicodeScalars
        guard let first = c.first, isPlain(first), c.count <= 63 else { return false }
        return c.allSatisfy { isPlain($0) || $0 == "-" }
    }

    /// `2026-12-26T1125` as a date, hour and minute; nil unless it is a real local time.
    private static func moment(_ due: String) -> (date: String, hour: Int, minute: Int)? {
        let c = Array(due.utf8)
        let marks: [Int: UInt8] = [4: UInt8(ascii: "-"), 7: UInt8(ascii: "-"), 10: UInt8(ascii: "T")]
        guard c.count == 15, c.indices.allSatisfy({ i in marks[i].map { c[i] == $0 } ?? (48...57).contains(c[i]) })
        else { return nil }
        let date = String(due.prefix(10))
        guard let hour = Int(due.dropFirst(11).prefix(2)), let minute = Int(due.suffix(2)), hour < 24, minute < 60,
            WBTime.addDays(date, 0) == date
        else { return nil }
        return (date, hour, minute)
    }
}
