#if os(iOS)
import ActivityKit
import AppIntents
import SwiftUI
import WhenBoatKit
import WhenBoatUI
import WidgetKit

/// The Live Activity and Dynamic Island (docs/domain/live-activity.md, "What
/// each surface shows"). Every word is the engine's (`LiveContent.make`);
/// the OS draws only the ticking digits and the bars' fill. Every
/// presentation draws `fallback` once the content is stale
/// (`context.isStale`), so none composes its own stale view. Calm v3: one
/// accent, Helvetica, the sky panel (Woodstock: Harbor night).
struct CatchLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: CatchActivityAttributes.self) { context in
            // The tint, the system action color and every word and glyph come from one palette
            // (`LiveLockScreenOrWatch`), never the app's dynamic tokens (docs/domain/live-activity.md "Colors").
            LiveLockScreenOrWatch(context: context)
                .widgetURL(Self.url(context.attributes, context.state.shown(stale: context.isStale)))
        } dynamicIsland: { context in
            let s = context.state
            let face = s.shown(stale: context.isStale)
            return DynamicIsland {
                // The island is always black: every region draws the dark set (`.livePalette(.dark)`).
                DynamicIslandExpandedRegion(.leading) {
                    LiveGlyphView(face.compact?.glyph ?? .mark).frame(width: 30, height: 18).padding(.leading, 6).padding(.top, 4)
                        .livePalette(.dark)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if let arrival = face.arrival {
                        LiveIslandArrival(arrival: arrival).livePalette(.dark)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    // The route is left out so it fits; the Lock Screen and VoiceOver carry it. The tags
                    // stay: every presentation that writes a clock time also says `Demo timetable` or the zone.
                    LiveBody(attributes: context.attributes, state: s, face: face, bigSize: 34, headlineSize: 28, island: true)
                        .padding(.horizontal, 6)
                        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                        .livePalette(.dark)
                }
            } compactLeading: {
                LiveCompactLeading(face: face).livePalette(.dark)
            } compactTrailing: {
                LiveCompactTrailing(state: s, face: face).livePalette(.dark)
            } minimal: {
                LiveMinimal(state: s, face: face).livePalette(.dark)
            }
            .widgetURL(Self.url(context.attributes, face))
            .keylineTint(LivePalette.island.accent)
        }
        .supplementalActivityFamilies([.small])
    }

    /// Opens that sailing in the timetable, without persisting browsing. It
    /// only navigates: no URL ever starts a trip.
    static func url(_ a: CatchActivityAttributes, _ face: LiveFace) -> URL? {
        link(host: "sailing", a, face)
    }

    /// `On my way` on the activity opens the reminder sheet for the followed
    /// boat, where the rider taps On my way (docs/domain/live-activity.md
    /// "Starting a trip"). It only navigates.
    static func remindURL(_ a: CatchActivityAttributes, _ face: LiveFace) -> URL? {
        link(host: "remind", a, face)
    }

    private static func link(host: String, _ a: CatchActivityAttributes, _ face: LiveFace) -> URL? {
        var c = URLComponents()
        c.scheme = "whenboat"
        c.host = host
        c.path = "/" + face.sailingId
        c.queryItems = [URLQueryItem(name: "from", value: a.fromId), URLQueryItem(name: "to", value: a.toId)]
        return c.url
    }
}

/// The Lock Screen (and the banner on iPhones without the island), or the
/// watch's Smart Stack (`.small`).
struct LiveLockScreenOrWatch: View {
    let context: ActivityViewContext<CatchActivityAttributes>
    @Environment(\.activityFamily) private var family
    @Environment(\.colorScheme) private var scheme
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.isLuminanceReduced) private var dimmed

    var body: some View {
        let face = context.state.shown(stale: context.isStale)
        // One reading of the appearance for the tint and everything on it. The watch's Smart Stack and the
        // Always-On Lock Screen draw the dark set on the system's black.
        let palette = LivePalette(
            place: family == .small || dimmed ? .dark : .lockScreen, dark: scheme == .dark, increased: contrast == .increased)
        Group {
            if family == .small {
                LiveWatch(state: context.state, face: face)
            } else {
                LiveLockScreen(attributes: context.attributes, state: context.state, face: face)
            }
        }
        .environment(\.livePalette, palette)
        .activityBackgroundTint(palette.panel)
        .activitySystemActionForegroundColor(palette.accent)
    }
}

/// Rows 1–5 (docs/domain/live-activity.md, "iPhone: Lock Screen"): the route
/// with its tags or button, the big row with the arrival, `lines[0]`,
/// `lines[1]`, then the bar with `Likely boarding` at its dock end.
struct LiveLockScreen: View {
    @Environment(\.livePalette) private var palette
    let attributes: CatchActivityAttributes
    let state: LiveActivityState
    let face: LiveFace

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if face.tags.count > 1 {
                // Two tags or more (`Demo timetable · Demo location`) get their own line: a tag never truncates.
                route
                LiveTags(face: face).padding(.top, 1)
            } else {
                HStack(alignment: .firstTextBaseline, spacing: 0) {
                    // The route truncates first; the tag (the visible demo marker) never does.
                    route
                    Spacer(minLength: 8)
                    if face.tags.isEmpty {
                        // The capsule draws a little past its row, which leaves the lines below their full size.
                        LiveButton(attributes: attributes, state: state, face: face).padding(.vertical, -2)
                    } else {
                        LiveTags(face: face).fixedSize().layoutPriority(1)
                    }
                }
            }
            LiveBody(
                attributes: attributes, state: state, face: face, bigSize: 40, headlineSize: 36, island: false,
                buttonBelow: !face.tags.isEmpty
            )
            .padding(.top, 2)
        }
        .padding(.horizontal, 18)
        .padding(.top, 14)
        .padding(.bottom, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        // The palette's own ground, opaque, edge to edge: the OS draws the tint over its own material (about half
        // strength on iOS 27.2), so without it the wallpaper and the system's appearance would be behind the words.
        .background(palette.ground)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
    }

    private var route: some View {
        Text(attributes.routeLabel ?? face.route.text)
            .font(.helvetica(14, .medium, relativeTo: .footnote))
            .foregroundStyle(palette.ink2)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .truncationMode(.tail)
            .accessibilityLabel(attributes.routeLabel ?? face.route.spoken)
    }
}

/// The big row, the two lines and the bar: shared by the Lock Screen and the expanded island.
struct LiveBody: View {
    @Environment(\.livePalette) private var palette
    let attributes: CatchActivityAttributes
    let state: LiveActivityState
    let face: LiveFace
    let bigSize: CGFloat
    let headlineSize: CGFloat
    let island: Bool
    var buttonBelow = false

    @Environment(\.dynamicTypeSize) private var typeSize

    /// The claim or the `cannot` sentence is bold; so is the `Next:` line under it.
    private var claimShown: Bool { face.claim != .none }

    /// The drop order at larger text (docs/domain/live-activity.md "When it
    /// doesn't fit"): the bar first, then `lines[1]` when it's a caption, a
    /// `Then …` line or an old-boat line. Never the claim, the `cannot`
    /// sentence or the `Next:` line under it. The 160 pt fit on a device at
    /// each size is probe P11 (live-activity.md).
    /// In the island the tags take the bar's room (the island's height is fixed; the words carry everything).
    private var showsBar: Bool { typeSize < .xLarge && !(island && !face.tags.isEmpty) }
    private var showsSecond: Bool { typeSize < .xxLarge || face.claim == .cannot }
    private var bigRow: some View {
        let (lead, lines): (CGFloat, Int) = island ? (15, 2) : (17, 1)
        return LiveBigRow(state: state, face: face, size: bigSize, headlineSize: headlineSize, leadSize: lead, leadLines: lines)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // The island's lead can wrap: the button sits on its last line, beside the digits, so the row grows no taller.
            HStack(alignment: island ? .lastTextBaseline : .firstTextBaseline, spacing: 8) {
                // On the Lock Screen the answer keeps its room: the timer never truncates; the arrival shrinks first.
                // In the island the button keeps its own (it never wraps).
                bigRow.layoutPriority(island ? 0 : 1)
                Spacer(minLength: 6)
                if island {
                    LiveButton(attributes: attributes, state: state, face: face, part: .withoutCross)
                        .dynamicTypeSize(...DynamicTypeSize.large)  // At larger text the lead needs the room.
                } else if let arrival = face.arrival {
                    // Smaller beside a long lead; left out when it fits at no size (VoiceOver and the island carry it).
                    ViewThatFits(in: .horizontal) {
                        ForEach([15, 13, 11] as [CGFloat], id: \.self) { size in
                            Text(arrival.line.text).foregroundStyle(palette.ink).lineLimit(1)
                                .font(.helvetica(size, .bold, relativeTo: .subheadline).monospacedDigit())
                        }
                        Color.clear.frame(width: 0, height: 0)
                    }
                    .accessibilityHidden(true)
                }
            }
            // The words are one element on the first line drawn (the engine's sentence, never a duration); the button
            // beside `lines[1]` stays its own element, so VoiceOver reaches `Stop` and `On my way` there too.
            let first = face.lines[0]
            let second = face.lines.count > 1 ? face.lines[1] : nil
            let drawsSecond = second != nil && showsSecond
            HStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 2) {
                    if let first {
                        // How the leave time expects the rider to travel, as the main screen's row draws it.
                        let way = LiveActivityRun.shownWay(attributes.gettingThere, phase: face.phase)
                        HStack(alignment: .firstTextBaseline, spacing: 5) {
                            if let way {
                                Image(systemName: TravelModeRow.symbol(way)).font(.subheadline.weight(.medium)).foregroundStyle(palette.ink)
                                    // Taller than the words beside it: it takes no height from the rows.
                                    .padding(.vertical, -4)
                            }
                            let words = LiveLineText(
                                state: state, line: first, size: 15, style: .subheadline, weight: claimShown ? .bold : .medium,
                                color: palette.ink)
                            if island, first.timer == nil {
                                // The island's height is fixed: a smaller line, rather than a wrap that cuts off the tags.
                                ViewThatFits(in: .horizontal) {
                                    words
                                    words.dynamicTypeSize(...DynamicTypeSize.large)
                                    words
                                }
                            } else {
                                words
                            }
                        }
                        .liveWords([face.spoken, way.map(LiveSpoken.way)].compactMap(\.self).joined(separator: " "), carries: true)
                    }
                    // The button's row is drawn whenever the button moved below, even with no `lines[1]`: `Stop` never goes.
                    if drawsSecond || buttonBelow {
                        HStack(alignment: .firstTextBaseline) {
                            if drawsSecond, let second {
                                LiveLineText(
                                    state: state, line: second, size: 14, style: .footnote,
                                    weight: face.claim == .cannot ? .bold : .regular,
                                    color: face.claim == .cannot ? palette.ink : palette.ink2
                                ).liveWords(face.spoken, carries: first == nil)
                            }
                            if buttonBelow {
                                Spacer(minLength: 6)
                                LiveButton(attributes: attributes, state: state, face: face)
                            }
                        }
                    }
                }
                if island {
                    Spacer(minLength: 6)
                    LiveButton(attributes: attributes, state: state, face: face, part: .cross)
                        .dynamicTypeSize(...DynamicTypeSize.large)
                        .padding(.top, drawsSecond ? 0 : 6)  // Beside one line it would touch `On my way`.
                }
            }
            .padding(.top, 2)
            .accessibilityElement(children: .contain)
            if island, !face.tags.isEmpty {
                LiveTags(face: face).padding(.top, 2)
            }
            if showsBar, face.phase != .ended, let progress = face.progress {
                LiveBar(state: state, face: face, progress: progress).padding(.top, buttonBelow ? 10 : 8)
            }
        }
    }
}

/// `Leave here in 11:47`, `You have 12:00`, `Departs in 5:00`, or a headline
/// (`Leave now`, `No more boats today`, `Departing now`, `5:20 ferry`).
struct LiveBigRow: View {
    @Environment(\.livePalette) private var palette
    let state: LiveActivityState
    let face: LiveFace
    let size: CGFloat
    let headlineSize: CGFloat
    var leadSize: CGFloat = 17
    /// A long lead (`Umalis dito sa loob ng`) wraps up beside the digits where the row is narrow, and shrinks elsewhere.
    var leadLines = 1
    /// The number and the headline scale with Dynamic Type (capped by the
    /// presentation at xxLarge), as the app's number does.
    @ScaledMetric(relativeTo: .largeTitle) private var scale: CGFloat = 1

    var body: some View {
        let s = min(scale, 1.3)
        switch face.big {
        case .lead(let lead, let target):
            let hours = face.countsHours(to: target)
            let digits = size * s * (hours && leadLines > 1 ? 0.85 : 1)  // Longer digits make room for a wrapped lead.
            HStack(alignment: .lastTextBaseline, spacing: 8) {
                Text(lead.text).font(.helvetica(leadSize, .medium, relativeTo: .body)).foregroundStyle(palette.lead)
                    .lineLimit(leadLines).minimumScaleFactor(0.7)
                LiveTimerText(target: state.wall(target), size: digits)
                    .frame(width: LiveTimerText.width(size: digits, hours: hours), alignment: .leading)
            }
            // The lead's words, then the system timer's own reading: always current.
            .accessibilityElement(children: .combine)
        case .headline(let headline):
            Text(headline.text, innerTracking: -0.02 * headlineSize * s)
                .font(.helvetica(fixed: headlineSize * s, .bold))
                .foregroundStyle(palette.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
                .accessibilityLabel(headline.spoken)
        }
    }
}

/// An engine line: its text, and for a timed line its lead before the system
/// timer (`5:20 ferry departs in 16:00`).
struct LiveLineText: View {
    let state: LiveActivityState
    let line: LiveLine
    let size: CGFloat
    let style: Font.TextStyle
    let weight: WBType.Weight
    let color: Color

    var body: some View {
        Group {
            if let target = line.timer {
                let end = state.wall(target)
                Text("\(line.text) \(Text(timerInterval: end.addingTimeInterval(-86_400)...end, countsDown: true))")
                    .accessibilityElement(children: .combine)
            } else {
                Text(line.text)
            }
        }
        .font(.helvetica(size, weight, relativeTo: style).monospacedDigit())
        .foregroundStyle(color)
        .lineLimit(2)
        .minimumScaleFactor(0.85)
    }
}

/// The tags (`Demo timetable`, `Times in Pacific Time`): the visible demo marker.
struct LiveTags: View {
    @Environment(\.livePalette) private var palette
    let face: LiveFace

    var body: some View {
        Text(face.tags.map(\.text).joined(separator: " · "))
            .font(.helvetica(12, relativeTo: .caption2))
            .foregroundStyle(palette.ink2)
            // A tag is the visible demo or zone marker: it wraps, never truncates.
            .lineLimit(2)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityLabel(LiveSpoken.tags(face))
    }
}

/// The thin track with the dock at its trailing end (docs/domain/live-activity.md
/// "The bar"): the OS fills it between two engine instants; the buoy marks
/// leave-by or be-there-by; the boat waits at the dock (on a trip it is the
/// destination, never a moving thing); Woodstock's next shuttle is a fainter
/// boat behind. Decorative: the words carry everything.
struct LiveBar: View {
    @Environment(\.livePalette) private var palette
    let state: LiveActivityState
    let face: LiveFace
    let progress: LiveProgress
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private static let dockWidth: CGFloat = 26

    var body: some View {
        VStack(alignment: .trailing, spacing: 2) {
            GeometryReader { geo in
                // A widget's flexible timer can hand down a width that isn't finite: never place by it.
                let width = geo.size.width.isFinite ? geo.size.width : 0
                let track = max(1, width - Self.dockWidth - 4)
                ZStack(alignment: .leading) {
                    fill.frame(width: track)
                    ForEach(Array(progress.marks.enumerated()), id: \.offset) { _, mark in
                        let x = track * fraction(mark.at)
                        if mark.kind == .next {
                            WhenBoatMark(boat: palette.boat, dash: palette.sea, edge: palette.boatEdge)
                                .frame(width: 22, height: 11).opacity(0.4).offset(x: x - 11, y: -7)
                        } else if track - x >= 24 {
                            // A buoy within 24 pt of the dock is hidden; the words still say it.
                            LiveGlyphView(.buoy).frame(width: 8, height: 14).offset(x: x - 4, y: -8)
                        }
                    }
                    HStack(spacing: 2) {
                        WhenBoatMark(boat: palette.boat, dash: palette.sea, edge: palette.boatEdge).frame(width: 22, height: 11)
                        LiveGlyphView(.dock, tint: palette.ink2).frame(width: Self.dockWidth - 8, height: 11)
                    }
                    .offset(x: track - 18, y: -6)
                }
                .frame(height: geo.size.height)
            }
            .frame(height: 18)
            if let boarding = face.boarding {
                Text(boarding.text)
                    .font(.helvetica(12, .medium, relativeTo: .caption))
                    .foregroundStyle(palette.ink2)
                    .accessibilityHidden(true)
            }
        }
        .accessibilityHidden(true)
    }

    @ViewBuilder private var fill: some View {
        let start = state.wall(progress.start), end = state.wall(progress.end)
        if reduceMotion {
            // Static at the last update's fraction (the instant it was posted).
            ProgressView(value: state.stillFraction(progress))
                .progressViewStyle(.linear).tint(palette.accent)
        } else {
            ProgressView(timerInterval: start...max(start, end), countsDown: false) {
                EmptyView()
            } currentValueLabel: {
                EmptyView()
            }
            .progressViewStyle(.linear)
            .tint(palette.accent)
        }
    }

    private func fraction(_ at: Date) -> CGFloat {
        let total = progress.end.timeIntervalSince(progress.start)
        guard total > 0 else { return 1 }
        return CGFloat(min(1, max(0, at.timeIntervalSince(progress.start) / total)))
    }
}

/// Compact leading: the glyph that says what the number counts to; `DEMO` with demo data.
struct LiveCompactLeading: View {
    @Environment(\.livePalette) private var palette
    let face: LiveFace

    var body: some View {
        HStack(spacing: 4) {
            LiveGlyphView(face.compact?.glyph ?? .mark).frame(width: 24, height: 14)
            if face.isDemo {
                Text("DEMO").font(.helvetica(fixed: 9, .bold)).foregroundStyle(palette.ink2)
            }
        }
        .padding(.leading, 2)
        // Spoken with the timer (`LiveSpoken`), the tags included.
        .accessibilityHidden(true)
    }
}

struct LiveCompactTimer: View {
    @Environment(\.livePalette) private var palette
    let state: LiveActivityState
    let face: LiveFace

    var body: some View {
        Group {
            if let text = face.compact?.text {
                Text(text.text).accessibilityLabel(LiveSpoken.withTags(face, Text(verbatim: text.spoken)))
            } else if let timer = face.compact?.timer {
                let target = state.wall(timer.target)
                let start = min(state.wall(timer.start), target)
                // A timer in a widget is horizontally flexible: a width for m:ss, mm:ss or h:mm:ss, chosen at each update.
                let seconds = timer.target.timeIntervalSince(timer.start)
                Text(timerInterval: start...target, countsDown: true)
                    .multilineTextAlignment(.trailing)
                    .frame(width: seconds >= 3600 ? 58 : seconds >= 600 ? 44 : 34, alignment: .trailing)
                    .accessibilityLabel(LiveSpoken.timer(face, timer, start: start, target: target))
            }
        }
        .font(.helvetica(fixed: 15, .bold).monospacedDigit())
        .foregroundStyle(palette.ink)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
}

/// Minimal: the glyph inside a ring the OS fills toward the compact target
/// (no words); `Now` as text in `leaveNow`; `DEMO` with demo data.
struct LiveMinimal: View {
    @Environment(\.livePalette) private var palette
    let state: LiveActivityState
    let face: LiveFace

    var body: some View {
        Group {
            if let text = face.compact?.text {
                VStack(spacing: 0) {
                    Text(text.text).font(.helvetica(fixed: face.isDemo ? 10 : 12, .bold))
                    if face.isDemo { Text("DEMO").font(.helvetica(fixed: 6, .bold)) }
                }
                .foregroundStyle(palette.ink)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(LiveSpoken.withTags(face, Text(verbatim: text.spoken)))
            } else if let timer = face.compact?.timer {
                let target = state.wall(timer.target)
                let start = min(state.wall(timer.start), target)
                ProgressView(timerInterval: start...target, countsDown: false) {
                    EmptyView()
                } currentValueLabel: {
                    // Demo data: `DEMO` in the ring in place of the glyph (the ring still counts).
                    if face.isDemo {
                        Text("DEMO").font(.helvetica(fixed: 7, .bold)).foregroundStyle(palette.ink)
                    } else {
                        LiveGlyphView(face.compact?.glyph ?? .mark).frame(width: 14, height: 10)
                    }
                }
                .progressViewStyle(.circular)
                .tint(palette.accent)
                .accessibilityLabel(LiveSpoken.timer(face, timer, start: start, target: target))
            } else if face.isDemo {
                Text("DEMO").font(.helvetica(fixed: 8, .bold)).foregroundStyle(palette.ink).accessibilityLabel(face.spoken)
            } else {
                LiveGlyphView(face.compact?.glyph ?? .mark).frame(width: 18, height: 12).accessibilityLabel(face.spoken)
            }
        }
    }
}

/// The watch's Smart Stack (`.small`): the glyph, the big row, then `ferry`
/// joined with `short` (`6:05 ferry · Can't walk to the 5:20`), then the tags.
struct LiveWatch: View {
    @Environment(\.livePalette) private var palette
    let state: LiveActivityState
    let face: LiveFace

    private var bigRow: some View {
        LiveBigRow(state: state, face: face, size: 22, headlineSize: 18, leadSize: 13, leadLines: 2)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            // The glyph gives its room to a lead that needs two lines.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) {
                    LiveGlyphView(face.compact?.glyph ?? .mark).frame(width: 22, height: 13)
                    bigRow
                }
                bigRow
            }
            Text(([face.ferry.text] + (face.short.map { [$0.text] } ?? [])).joined(separator: " · "))
                .font(.helvetica(fixed: 13, .medium))
                .foregroundStyle(palette.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .accessibilityLabel(face.spoken)
            if !face.tags.isEmpty { LiveTags(face: face) }
        }
        .padding(8)
    }
}

/// What VoiceOver hears for the compact and minimal timer: the big row's lead
/// and the timer's own reading when both count to the same instant; the timer
/// alone otherwise (a fallback's compact counts to departure under `You have`).
enum LiveSpoken {
    static func timer(_ face: LiveFace, _ timer: LiveTimer, start: Date, target: Date) -> Text {
        let digits = Text(timerInterval: start...target, countsDown: true)
        guard case .lead(let lead, let at) = face.big, at == timer.target else { return withTags(face, digits) }
        return withTags(face, Text(verbatim: lead.spoken + " ") + digits)
    }

    /// `Walk`, `Bike`, `Drive` or `Custom time`, the engine's label.
    static func way(_ way: GettingThere) -> String { L10n.tr(EngineLanguage.current, "gettingThere.\(way.rawValue).label") }

    /// The tags' spoken form after the label (`Demo timetable`): VoiceOver
    /// hears the demo marker where a sighted rider sees `DEMO`.
    static func withTags(_ face: LiveFace, _ label: Text) -> Text {
        guard !face.tags.isEmpty else { return label }
        return label + Text(verbatim: join + tags(face))
    }

    static func tags(_ face: LiveFace) -> String { face.tags.map(\.spoken).joined(separator: join) }

    private static var join: String { L10n.tr(EngineLanguage.current, "punct.sentenceJoin") }
}
#endif
