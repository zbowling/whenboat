import Foundation

// The Live Activity's content (docs/domain/live-activity.md, "The engine:
// liveContent"). Pure: (board, follow, now, settings, alert?, here?, memory?)
// → { status, content, follow, memory }. No I/O, no clock. One content object
// for both layers: the countdown with no location, and a trip the rider
// started with On my way, with or without location. Pinned by
// service/fixtures/live/cases.json; TypeScript (`liveContent`, the reference)
// and Kotlin (`liveContent`) implement the same rules. The engine is in
// LiveEngine.swift and the files beside it; `LiveContent.make` is in LiveMake.swift.

/// Pinned by live/cases.json `constants` (tuning, decision 18).
public enum LiveConstants {
    /// Last call is this long before the rider's own minutes would only just reach the boat.
    public static let lastCallMinutes = 1
    /// The day's last boat needs the reach to miss it by more than this before it says "can't".
    public static let lastBoatSlackMinutes = TravelConstants.lastBoatSlackMinutes
    /// A "can't" needs a second precise fix at least this much newer than the first.
    public static let cannotSpacingSeconds = 20
    /// Location stops this long after On my way. Inclusive.
    public static let tripCapMinutes = 90
    /// On my way is offered only for a boat departing within this many minutes.
    public static let hereHorizonMinutes = TravelConstants.hereHorizonMinutes
    /// `That sailing is no longer in the timetable` is dismissed this long after it shows.
    public static let goneDismissMinutes = 10
    /// Not called by the app: the engine reads `Engine.freshEstimateSeconds`.
    public static let estimateFreshSeconds = Engine.freshEstimateSeconds
}

public enum LiveVariant: String, Codable, Hashable, Sendable { case whenboat, woodstock }
public enum LiveRollReason: String, Codable, Hashable, Sendable { case lastCall, cannot, cancelled }
public enum LiveTripStopped: String, Codable, Hashable, Sendable { case arrived, lastBoat, cap }

public struct LiveSettings: Hashable, Sendable {
    public var accessMinutes: Int
    public var marginMinutes: Int
    public var mode: TravelMode
    /// A step id of pace/cases.json `paces`: it scales the band's upper bound, never its reach.
    public var pace: String
    public var variant: LiveVariant
    public var noun: String
    public var deviceZone: String
    public var style: ClockStyle
    /// The language of every line (docs/localization.md), at the time the content is made.
    public var lang: String

    public init(
        accessMinutes: Int, marginMinutes: Int, mode: TravelMode, pace: String, variant: LiveVariant, noun: String,
        deviceZone: String, style: ClockStyle, lang: String = "en"
    ) {
        self.accessMinutes = accessMinutes; self.marginMinutes = marginMinutes; self.mode = mode; self.pace = pace
        self.variant = variant; self.noun = noun; self.deviceZone = deviceZone; self.style = style; self.lang = lang
    }
}

public struct LiveRoll: Codable, Hashable, Sendable {
    public var from: String
    public var to: String
    public var reason: LiveRollReason
    public init(from: String, to: String, reason: LiveRollReason) { self.from = from; self.to = to; self.reason = reason }
}

public struct LiveBoat: Codable, Hashable, Sendable {
    public var scheduledDeparture: Date
    /// The earliest leave-by shown for this boat (never later).
    public var floor: Date?
    public init(scheduledDeparture: Date, floor: Date?) { self.scheduledDeparture = scheduledDeparture; self.floor = floor }
}

public struct LiveTrip: Codable, Hashable, Sendable {
    public var startedAt: Date
    public var located: Bool
    public var stopped: LiveTripStopped?
    public init(startedAt: Date, located: Bool, stopped: LiveTripStopped? = nil) {
        self.startedAt = startedAt; self.located = located; self.stopped = stopped
    }
}

/// What the caller keeps with the activity and passes back each call.
public struct LiveFollow: Codable, Hashable, Sendable {
    /// The boat the rider picked; never changes (except a re-key).
    public var picked: String
    /// The boat followed now.
    public var sailingId: String
    /// Every boat named so far.
    public var boats: [String: LiveBoat]
    /// Latched, in order.
    public var rolls: [LiveRoll]
    /// The trip's one alert was sent.
    public var alerted: Bool
    public var trip: LiveTrip?

    public init(
        picked: String, sailingId: String? = nil, boats: [String: LiveBoat] = [:], rolls: [LiveRoll] = [], alerted: Bool = false,
        trip: LiveTrip? = nil
    ) {
        self.picked = picked; self.sailingId = sailingId ?? picked; self.boats = boats; self.rolls = rolls
        self.alerted = alerted; self.trip = trip
    }
}

/// The armed alert, for the floor.
public struct LiveAlert: Hashable, Sendable {
    public var sailingId: String
    public var fireAt: Date
    /// How long before the leave time the alert sounds.
    public var leadMinutes: Int
    public var accessMinutes: Int
    public var marginMinutes: Int
    /// The leave time the alert is for.
    public var leaveBy: Date { fireAt.addingTimeInterval(Double(leadMinutes * 60)) }

    public init(sailingId: String, fireAt: Date, leadMinutes: Int = 0, accessMinutes: Int, marginMinutes: Int) {
        self.sailingId = sailingId; self.fireAt = fireAt; self.leadMinutes = leadMinutes
        self.accessMinutes = accessMinutes; self.marginMinutes = marginMinutes
    }
}

/// `travelBand`'s minutes plus `floorMinutes`, `precise` and `agrees`. In memory only.
public struct LiveBand: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "LiveBand"
    public var loMinutes: Int
    public var hiMinutes: Int
    public var reachMinutes: Int
    public var floorMinutes: Int
    public var observedAt: Date
    public var confident: Bool
    public var precise: Bool
    public var agrees: Bool

    public init(
        loMinutes: Int, hiMinutes: Int, reachMinutes: Int, floorMinutes: Int, observedAt: Date, confident: Bool, precise: Bool,
        agrees: Bool
    ) {
        self.loMinutes = loMinutes; self.hiMinutes = hiMinutes; self.reachMinutes = reachMinutes; self.floorMinutes = floorMinutes
        self.observedAt = observedAt; self.confident = confident; self.precise = precise; self.agrees = agrees
    }

    public var minutes: PaceMinutes { PaceMinutes(hiMinutes: hiMinutes, floorMinutes: floorMinutes) }
}

/// travel-time.md's in-memory location state without the hold; a trip with location only.
public struct LiveHere: Hashable, Sendable, LocationRedacted {
    public static let redactedName = "LiveHere"
    public var mode: TravelMode
    public var status: Here.Status
    public var offReason: TravelOffReason?
    public var band: LiveBand?
    public var other: LiveBand?
    public var demo: TravelDemo

    public init(
        mode: TravelMode, status: Here.Status, offReason: TravelOffReason? = nil, band: LiveBand? = nil, other: LiveBand? = nil,
        demo: TravelDemo = .none
    ) {
        self.mode = mode; self.status = status; self.offReason = offReason; self.band = band; self.other = other; self.demo = demo
    }
}

/// Process memory only; never in the activity's content.
public struct LiveMemory: Hashable, Sendable {
    public struct Seen: Hashable, Sendable {
        public var sailingId: String
        public var observedAt: Date
        public init(sailingId: String, observedAt: Date) { self.sailingId = sailingId; self.observedAt = observedAt }
    }
    public var cannotSeen: Seen?
    public init(cannotSeen: Seen? = nil) { self.cannotSeen = cannotSeen }
}

/// A timed line's form where no in-line timer can be drawn.
public struct LivePlain: Codable, Hashable, Sendable {
    public var text: String
    public var spoken: String
}

/// An engine string. A timed line is its lead before an OS timer to `timer`.
public struct LiveLine: Codable, Hashable, Sendable {
    public var text: String
    public var spoken: String
    public var timer: Date?
    public var plain: LivePlain?
    public init(_ text: String, _ spoken: String? = nil, timer: Date? = nil, plain: LivePlain? = nil) {
        self.text = text; self.spoken = spoken ?? text; self.timer = timer; self.plain = plain
    }
    /// What VoiceOver hears: the plain form of a timed line.
    var heard: String { plain?.spoken ?? spoken }
}

public enum LiveLayer: String, Codable, Hashable, Sendable { case countdown, trip }
public enum LivePhase: String, Codable, Hashable, Sendable { case leave, leaveNow, pastLastCall, onTheWay, atTerminal, departing, ended }
public enum LiveClaim: String, Codable, Hashable, Sendable { case none, onTrack, close, cannot, arrived }
public enum LiveGlyph: String, Codable, Hashable, Sendable { case mark, buoy, dock }

/// The big row: a headline, or a lead before an OS timer to `target`.
public enum LiveBig: Codable, Hashable, Sendable {
    case headline(LiveLine)
    case lead(LiveLine, target: Date)
    var headline: LiveLine? { if case .headline(let l) = self { return l }; return nil }
}

public struct LiveArrival: Codable, Hashable, Sendable {
    public var line: LiveLine
    public var at: Date
}

public struct LiveTimer: Codable, Hashable, Sendable {
    public var start: Date
    public var target: Date
}

public struct LiveCompact: Codable, Hashable, Sendable {
    public var glyph: LiveGlyph
    public var timer: LiveTimer?
    public var text: LiveLine?
}

public struct LiveMark: Codable, Hashable, Sendable {
    public enum Kind: String, Codable, Hashable, Sendable { case leaveBy, beThereBy, next }
    public var kind: Kind
    public var at: Date
}

public struct LiveProgress: Codable, Hashable, Sendable {
    public var start: Date
    public var end: Date
    public var marks: [LiveMark]
}

/// Everything a surface draws; a fallback is one of these on its own.
public struct LiveFace: Codable, Hashable, Sendable {
    public var layer: LiveLayer
    public var phase: LivePhase
    public var claim: LiveClaim
    public var sailingId: String
    public var ferry: LiveLine
    public var route: LiveLine
    public var big: LiveBig
    public var arrival: LiveArrival?
    /// The two lines under the big row, in the order every surface draws them.
    public var lines: [LiveLine?]
    public var boarding: LiveLine?
    public var compact: LiveCompact?
    public var short: LiveLine?
    public var tags: [LiveLine]
    /// Whether a tag marks demo data (the timetable, a demo location or demo
    /// travel times), in any language: surfaces read this, never the words.
    /// Nil in a face posted by an older build.
    public var demo: Bool?
    public var onMyWay: Bool
    public var spoken: String
    public var leaveBy: Date
    public var lastCall: Date
    public var boardingFrom: Date?
    public var beThereBy: Date
    public var departure: Date
    public var endAt: Date
    public var arrivalAt: Date?
    public var progress: LiveProgress?
    public var staleAt: Date?
    public var nextChangeAt: Date?
    public var dismissAt: Date?
}

public struct LiveAlertText: Codable, Hashable, Sendable {
    public var title: String
    public var body: String
}

public struct LiveContent: Codable, Hashable, Sendable {
    public var face: LiveFace
    /// Shown from `staleAt` until the next update, on every surface.
    public var fallback: LiveFace?
    public var alert: LiveAlertText?
    public var stopLocation: Bool
}

public enum LiveStatus: String, Codable, Hashable, Sendable { case show, keep, end }

/// keep: leave the activity as it is (content nil). end: with content, end with it; with nil, end at once.
public struct LiveResult: Hashable, Sendable {
    public var status: LiveStatus
    public var content: LiveContent?
    public var follow: LiveFollow
    public var memory: LiveMemory
}
