import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The compact screen (iPhone, Mac popover): masthead, route, the sky answer
/// panel, three rows, the timetable link and the footnote.
struct ClockScreen: View {
    @Environment(AppModel.self) private var model
    @Environment(\.presentSheet) private var present
    #if os(macOS)
    @Environment(\.openSettings) private var openSettings
    #endif
    var inPopover = false
    @State private var width: CGFloat = 390

    private var narrow: Bool { width <= WB.Metric.narrowWidth }
    private var gutter: CGFloat { narrow ? WB.Metric.narrowGutter : WB.Metric.gutter }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                Masthead { settingsButton }
                    .padding(.leading, gutter)
                    .padding(.trailing, gutter - 4)
                    .padding(.top, inPopover ? 12 : 8)
                // The menu-bar popover shows no advisories or journey line (advisories.md, design/surfaces.md).
                ClockBody(rowsLimit: 3, gutter: gutter, narrow: narrow, showsAdvisory: !inPopover, showsJourney: !inPopover)
            }
            .padding(.bottom, 24)
        }
        .onGeometryChange(for: CGFloat.self) {
            $0.size.width
        } action: {
            width = $0
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(WB.bg)
        .refreshable { await model.pullToRefresh() }
    }

    private var settingsButton: some View {
        Button {
            #if os(macOS)
            if inPopover {
                openSettings()
                NSApp.activate()
                return
            }
            #endif
            if let present { present(.settings) } else { model.presentedSheet = .settings }
        } label: {
            GearIcon()
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Settings")
    }
}

/// iPad and the Mac window: the route and the answer panel in the left column
/// (at most 480 wide), the full timetable on the right.
struct WideClockScreen: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    Masthead {
                        #if !os(macOS)
                        Button {
                            model.presentedSheet = .settings
                        } label: {
                            GearIcon()
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Settings")
                        .keyboardShortcut(",", modifiers: .command)
                        #endif
                    }
                    .padding(.leading, WB.Metric.gutter)
                    .padding(.trailing, WB.Metric.gutter - 4)
                    .padding(.top, 16)
                    ClockBody(rowsLimit: nil, showsRows: false, gutter: WB.Metric.gutter, narrow: false)
                }
                .padding(.bottom, 32)
                .frame(maxWidth: 480, alignment: .leading)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .scrollBounceBehavior(.basedOnSize)
            .frame(minWidth: 360, idealWidth: 460, maxWidth: 480)
            Rectangle().fill(WB.rule).frame(width: 1).ignoresSafeArea()
            TimetableView(showsClose: false, showsAdvisory: false)
                .frame(minWidth: 320, maxWidth: .infinity)
        }
        .background(WB.bg)
    }
}

/// Route → advisory → answer panel → notices → rows → link → footnote. At
/// accessibility text sizes the advisory and the answer panel lead and the
/// route follows them. The pieces from the advisory down (`ClockAdvisory`,
/// `ClockPanel`, `ClockFooter`) are shared with Woodstock's screen.
struct ClockBody: View {
    @Environment(AppModel.self) private var model
    @Environment(\.presentSheet) private var present
    @Environment(\.dynamicTypeSize) private var typeSize
    var rowsLimit: Int?
    var showsRows = true
    var gutter: CGFloat = WB.Metric.gutter
    var narrow = false
    var showsAdvisory = true  // The owner's advisory banner, directly above the answer panel.
    var showsJourney = true  // The journey line and the dots after TO (commute-model.md): main screen only.

    /// Sheets go through the environment's action when there is one (the Mac popover).
    private func show(_ sheet: AppModel.Sheet) {
        if let present { present(sheet) } else { model.presentedSheet = sheet }
    }

    var body: some View {
        if let s = model.state {
            VStack(alignment: .leading, spacing: 0) {
                if typeSize.isAccessibilitySize {
                    ClockAdvisory(gutter: gutter, shows: showsAdvisory).padding(.top, 16)
                    ClockPanel(state: s, narrow: narrow).padding(.top, banner == nil ? 16 : 12)
                    route(s).padding(.top, WB.Metric.routeToPanel)
                } else {
                    route(s).padding(.top, WB.Metric.mastheadToRoute)
                    ClockAdvisory(gutter: gutter, shows: showsAdvisory).padding(.top, WB.Metric.routeToPanel - 8)
                    ClockPanel(state: s, narrow: narrow).padding(.top, banner == nil ? WB.Metric.routeToPanel : 12)
                }
                ClockFooter(
                    state: s, rowsLimit: rowsLimit, showsRows: showsRows, gutter: gutter,
                    footnote: Footnote.content(s))
            }
        } else {
            EmptyClock().padding(.horizontal, WB.Metric.panelMargin).padding(.top, WB.Metric.mastheadToRoute)
        }
    }

    private var banner: AdvisoryItem? { showsAdvisory ? model.advisories.banner : nil }

    private func route(_ s: ClockState) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            RouteView(
                caption: s.caption, spokenCaption: s.spokenCaption, from: s.from.name, to: s.to.name,
                onFlip: { model.flipDirection() }, onChooseFrom: { show(.pickFrom) }, onChooseTo: { show(.pickTo) },
                journey: showsJourney ? s.youLine() : nil)
            // One quiet line under a trip the app picked, until the rider's first pick or the third visit
            // (commute-model.md "The one-tap override"). Never a focus stop: the stops' hints already say it.
            if model.tripHintShows {
                Text("Not your trip? Tap to change.")
                    .font(.wbZone)
                    .foregroundStyle(WB.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.leading, 30)
                    .accessibilityHidden(true)
                    .accessibilityIdentifier("trip-hint")
            }
            if model.isAwayFromCommute {
                Button("Back to my commute") { model.returnToCommute() }
                    .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                    .padding(.leading, 30)
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        .padding(.horizontal, gutter)
    }
}

/// One banner per view: the first visible advisory, `+N more` for the rest.
/// Nothing (and no space) when there is none or `shows` is false.
struct ClockAdvisory: View {
    @Environment(AppModel.self) private var model
    @Environment(\.presentSheet) private var present
    var gutter: CGFloat = WB.Metric.gutter
    var shows = true

    var body: some View {
        if shows, let item = model.advisories.banner {
            AdvisoryNotice(
                banner: item, moreLabel: model.advisories.moreLabel,
                onOpenList: { if let present { present(.notices) } else { model.presentedSheet = .notices } },
                onDismiss: { model.dismissAdvisory(item) }
            )
            .padding(.horizontal, gutter)
            .id(item.dismissKey)
        }
    }
}

/// The answer panel with `Remind me to leave` (or `Reminder set · 5:00 PM`)
/// when there is a boat to leave for, and only then (never on a day with no
/// boats), at the panel's side margins. Its foot is the track (boat
/// progress): the engine's `Track` for this state, which the panel also
/// speaks (`track.panelSpoken`).
struct ClockPanel: View {
    @Environment(AppModel.self) private var model
    @Environment(\.presentSheet) private var present
    @Environment(\.scenePhase) private var phase
    @Environment(\.inMenuBarPopover) private var inPopover
    #if os(macOS)
    /// The window holding this panel (the main window, or the menu-bar window) is on screen.
    @State private var windowVisible = false
    #endif
    /// A tap on the track's boat or buoy (an easter egg, motion spec §17.1).
    @State private var taps = TrackTaps()
    let state: ClockState
    var narrow = false
    /// The gap between the words and the wave when the caller sets it
    /// (Woodstock on a day with no boats); nil is WhenBoat's.
    var waveGap: CGFloat?

    private func show(_ sheet: AppModel.Sheet) {
        if let present { present(sheet) } else { model.presentedSheet = sheet }
    }

    var body: some View {
        let s = state
        let track = trackInput(s)
        Group {
            // Woodstock (a fixed pair) is quiet on a day with no trips; WhenBoat offers the next boat's every day.
            if let p = s.answer.primary, s.answer.offersReminder(quiet: model.config.fixedPair != nil) {
                AnswerPanel(answer: s.answer, style: s.style, narrow: narrow, track: track) {
                    remindAction(s, p.sailing).padding(.top, 4)
                    #if WOODSTOCK && os(iOS)
                    WoodstockLockScreenLink(state: s, sailing: p.sailing)
                    #endif
                }
            } else {
                AnswerPanel(answer: s.answer, style: s.style, narrow: narrow, footSpacing: waveGap, track: track)
            }
        }
        .padding(.horizontal, WB.Metric.panelMargin)
        .environment(\.trackMotion, motion)
        .environment(\.wbClock, model.config.clock)
        .environment(\.trackTaps, taps)
        .onAppear {
            // A light haptic, and a quiet splash unless the rider's sound is Quiet; never in the menu-bar popover.
            taps.action = { [model, inPopover] _ in TapFeedback.tapped(sound: model.settings.reminderSound, popover: inPopover) }
        }
        #if os(macOS)
        .background(WindowVisibility { windowVisible = $0 })
        #endif
    }

    /// The engine's track for the state on screen, at the instant it was
    /// computed (the model wakes at its `nextChange`).
    private func trackInput(_ s: ClockState) -> TrackFootInput {
        let t = s.track(now: model.now)
        return TrackFootInput(
            track: t, now: model.now, validUntil: s.shownUntil(t), routeKey: "\(s.from.id)>\(s.to.id)",
            variant: WBVariant.current.track)
    }

    /// The ambient runs only while the panel shows: the scene active (on the
    /// Mac, its window on screen) with no sheet over it. Sheets open on the
    /// main window, so the menu-bar window only has to be open.
    private var motion: TrackMotionContext {
        #if os(macOS)
        let showing = windowVisible
        #else
        let showing = phase == .active
        #endif
        let covered = !inPopover && model.presentedSheet != nil
        return TrackMotionContext(waveMotion: model.settings.waveMotion, visible: showing && !covered, still: AppModel.stillTrack)
    }

    /// `Remind me to leave`, or `Reminder set · 5:00 PM` with a filled bell.
    private func remindAction(_ s: ClockState, _ sailing: Sailing) -> some View {
        let key = ReminderPlanner.key(
            region: s.board.region, serviceDate: sailing.serviceDate, tripId: sailing.tripId, originId: s.from.id)
        let armed = model.armedReminders.first { $0.key == key }
        let title: String
        let symbol: String
        if let armed {
            title =
                model.remindersDeliverable
                ? "Reminder set · \(WBTime.full(armed.fireAt, armed.timeZone, s.style))" : "Reminder set · notifications are off"
            symbol = model.remindersDeliverable ? "bell.fill" : "bell.slash"
        } else {
            title = "Remind me to leave"
            symbol = "bell"
        }
        return Button {
            show(.reminder(sailingId: sailing.id))
        } label: {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Image(systemName: symbol).accessibilityHidden(true)
                Text(title).fixedSize(horizontal: false, vertical: true)
            }
        }
        .buttonStyle(WBLinkButtonStyle(font: .wbAction))
        .accessibilityLabel(title)
    }
}

/// Under the answer panel: notices, up to `rowsLimit` rows, `Full timetable`
/// (with a chevron in Woodstock) and the footnote (nil: the caller places it,
/// as Woodstock does at the foot of the screen).
struct ClockFooter: View {
    @Environment(AppModel.self) private var model
    @Environment(\.presentSheet) private var present
    let state: ClockState
    var rowsLimit: Int?
    /// The rows and `Full timetable` (false: the iPad's and Mac's column,
    /// where the timetable is beside the answer).
    var showsRows = true
    /// False: `Full timetable` without the rows, `linkUnderPanel` under the
    /// panel (Woodstock on a day the pair has no boats, as in study D's
    /// `.more`). WhenBoat lists its rows in every state.
    var listsRows = true
    var gutter: CGFloat = WB.Metric.gutter
    let footnote: Footnote.Content?
    /// `Full timetable ›`: Woodstock's link ends in an `ink2` chevron.
    var linkChevron = false

    /// The gap between the panel (or a notice under it) and the link's 44 pt
    /// target when there are no rows.
    static let linkUnderPanel: CGFloat = 6

    private func show(_ sheet: AppModel.Sheet) {
        if let present { present(sheet) } else { model.presentedSheet = sheet }
    }

    var body: some View {
        notices.padding(.horizontal, gutter)
        if showsRows {
            if listsRows {
                rows(state).padding(.horizontal, gutter).padding(.top, WB.Metric.panelToRows)
            }
            Button {
                show(.timetable)
            } label: {
                if linkChevron {
                    HStack(spacing: 6) {
                        Text("Full timetable")
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(WB.ink2)
                            .accessibilityHidden(true)
                    }
                } else {
                    Text("Full timetable")
                }
            }
            .buttonStyle(WBLinkButtonStyle())
            .padding(.horizontal, gutter)
            .padding(.top, listsRows ? WB.Metric.rowsToLink - 11 : Self.linkUnderPanel)
        }
        if let footnote {
            Footnote(footnote)
                .padding(.horizontal, gutter)
                .padding(.top, showsRows ? 16 : 24)
        }
        // After the footnote, its own element: only while the walk from here is long and the rider hasn't said how they get there.
        if model.askMode { NotWalkingAction().padding(.horizontal, gutter) }
    }

    /// Notices sit under the answer panel: a sentence and up to two one-tap actions.
    @ViewBuilder private var notices: some View {
        if let n = model.notice {
            NoticeView(text: n) { model.notice = nil }.padding(.top, 14)
        }
        ForEach(model.reminderNotices) { n in
            ReminderNoticeView(notice: n).padding(.top, 14)
        }
        if let toast = model.reminderToast {
            NoticeView(text: toast.message, symbol: "bell.fill") { model.reminderToast = nil }.padding(.top, 14)
        }
    }

    private func rows(_ s: ClockState) -> some View {
        VStack(spacing: 0) {
            // The boat you're on, one quiet row above the rows until its
            // timetable arrival: no reminder, so not a button.
            if let d = SailingRowData.departed(s, now: model.now) {
                SailingRow(d.model).accessibilityIdentifier("departed-row")
            }
            ForEach(s.rows(limit: rowsLimit, armed: model.armedKeys, alerts: model.armedAlerts, now: model.now)) { r in
                Button {
                    show(.reminder(sailingId: r.sailing.id))
                } label: {
                    SailingRow(r.model)
                }
                .buttonStyle(.plain)
                .accessibilityHint("Remind me to leave for this ferry")
            }
        }
    }
}

extension SailingRowData {
    /// Arrivals (`arrives 5:45`) on the main rows and the timetable, and the
    /// boat you're on above the main rows only (docs/domain/commute-model.md
    /// section 4). Not on glanceable surfaces: the Siri/Shortcuts snippet uses
    /// `model(arrivals: false)`. Woodstock leaves them out by layout: its
    /// docks are a 7-minute ride apart.
    #if WOODSTOCK
    static let showsArrivals = false
    #else
    static let showsArrivals = true
    #endif

    /// The boat you're on above the main rows (`ClockState.departedRow`), or
    /// nil: always nil in Woodstock, whose main screen has no such row. The
    /// full timetable lists it in both apps (`TimetableView`), because its
    /// connection line is a timetable fact (docs/domain/connections.md,
    /// "Departed rows").
    static func departed(_ s: ClockState, now: Date) -> Self? { showsArrivals ? s.departedRow(now: now) : nil }

    /// The row as the main screen shows it: the engine's day under the time
    /// when the boat departs on another day than today.
    var model: SailingRowModel { model(day: day) }

    /// The main screen's row without its arrival: the Siri/Shortcuts snippet,
    /// a glanceable surface where v1 shows no arrivals.
    func model(arrivals: Bool) -> SailingRowModel { model(day: day, arrivals: arrivals) }

    /// The row with `day` (nil: no day) under its time. The timetable passes
    /// one only when the boat departs on another date than its section's,
    /// and its connection line (`Connections.timetable`), if any; nothing else
    /// ever passes one (docs/domain/connections.md, Where it shows). Built
    /// by the kit (`rowModel`), with arrivals only where this app shows them.
    func model(day: String?, connection: ConnectionRow? = nil, arrivals: Bool = true) -> SailingRowModel {
        rowModel(day: day, connection: connection, arrivals: arrivals && Self.showsArrivals)
    }
}

/// `Not walking?` (a UI label, never in the engine's footnote): the five
/// `Getting there` labels alone, as on Android. Any choice answers it for good.
struct NotWalkingAction: View {
    @Environment(AppModel.self) private var model
    @State private var choosing = false

    var body: some View {
        Button("Not walking?") { choosing = true }
            .buttonStyle(WBLinkButtonStyle(font: .wbFootnote))
            .frame(minHeight: WB.Metric.tapTarget, alignment: .leading)
            .accessibilityLabel("Not walking? Change how you get there.")
            .accessibilityIdentifier("not-walking")
            .confirmationDialog("Getting there", isPresented: $choosing, titleVisibility: .visible) {
                ForEach(Pace.gettingThere, id: \.id) { option in
                    Button(option.label) { model.answerGettingThere(option.id) }
                }
                Button("Cancel", role: .cancel) {}
            }
    }
}

/// The engine's footnote (`Walk 15 min + 5 min margin`, …) with this
/// platform's own segments where the engine leaves its `operator`
/// placeholder: the engine's operator words (`San Francisco Bay Ferry
/// timetable`, `Golden Gate Ferry usual schedule`, or `Demo timetable`, the
/// visible synthetic marker), and the realtime word.
/// Broken only at a dot; heard as the engine's spoken segments. A segment
/// with a link (`© OpenStreetMap contributors` with any band label) opens
/// it, and VoiceOver offers it as an action.
struct Footnote: View {
    struct Content: Hashable {
        var text: String
        var spoken: String
        /// Each linked segment's text and where it goes.
        var links: [String: URL] = [:]
    }

    let content: Content
    @Environment(\.openURL) private var openURL

    init(_ content: Content) { self.content = content }

    var body: some View {
        DotSeparatedText(content.text, links: content.links)
            .font(.wbFootnote).foregroundStyle(WB.ink2)
            .lineSpacing(2.4)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(content.spoken)
            .accessibilityActions {
                ForEach(content.links.keys.sorted(), id: \.self) { text in
                    Button(text) { if let url = content.links[text] { openURL(url) } }
                }
            }
    }

    /// The links of `segments` (the footnote's, or the reminder sheet's caption).
    nonisolated static func links(_ segments: [FootnoteSegment]) -> [String: URL] {
        var links: [String: URL] = [:]
        for s in segments {
            if let text = s.text, let url = s.url.flatMap(URL.init(string:)) { links[text] = url }
        }
        return links
    }

    /// WhenBoat's: the operator's timetable (or `Demo timetable`) and the realtime word.
    nonisolated static func content(_ state: ClockState) -> Content {
        content(state, operatorWords: [state.operatorLine, realtime(state)])
    }

    /// The engine's segments, `operatorWords` at its placeholder: shown
    /// joined with ` · `, heard as sentences.
    nonisolated static func content(_ state: ClockState, operatorWords: [String?]) -> Content {
        let words = operatorWords.compactMap { $0 }
        return Content(
            text: state.footnote(operatorWords: words).joined(separator: " · "),
            spoken: state.footnoteSpoken(operatorWords: words).joined(separator: ". "),
            links: links(state.answer.footnote))
    }

    /// `live estimates` or `estimates delayed` while the overlay is on.
    nonisolated static func realtime(_ state: ClockState) -> String? {
        switch state.board.realtime.status {
        case .fresh: "live estimates"
        case .stale: "estimates delayed"
        default: nil
        }
    }
}

/// A reconcile notice: what changed, and the next sailings as one-tap reminders.
struct ReminderNoticeView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.presentSheet) private var present
    let notice: ReminderNotice

    var body: some View {
        // The summary and the actions sit in the sentence's column (under its
        // first letter, whatever the glyph), with ✕ at the trailing edge.
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            NoteLine(text: notice.message, symbol: symbol) {
                if let detail = notice.detail {
                    // The planner's summary after an alert moved earlier.
                    DotSeparatedText(detail)
                        .font(.wbSummary).foregroundStyle(WB.ink2)
                        .padding(.top, 2)
                }
                ForEach(notice.alternatives, id: \.self) { alt in
                    Button(alt.label) {
                        model.dismissNotice(notice)
                        if let from = notice.from, let to = notice.to { model.show(from: from, to: to) }
                        if let present {
                            present(.reminder(sailingId: alt.sailingId))
                        } else {
                            model.presentedSheet = .reminder(sailingId: alt.sailingId)
                        }
                    }
                    .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                }
                if notice.action == .turnOnNotifications {
                    Button("Turn on notifications") { Task { await model.turnOnNotifications() } }
                        .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                }
            }
            Spacer(minLength: 0)
            DismissButton { model.dismissNotice(notice) }
        }
        .accessibilityElement(children: .contain)
    }

    private var symbol: String {
        if notice.action == .turnOnNotifications { return "bell.slash" }
        return notice.symbol == .bell ? "bell.fill" : "info.circle"
    }
}

struct NoticeView: View {
    let text: String
    var symbol = "info.circle"
    let dismiss: () -> Void

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            NoteLine(text: text, symbol: symbol)
            Spacer(minLength: 0)
            DismissButton(action: dismiss)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Nothing cached and the bundled timetable couldn't be installed: say so in
/// the panel (no wave), with the honest error and a way to try again.
struct EmptyClock: View {
    @Environment(AppModel.self) private var model
    @ScaledMetric(relativeTo: .largeTitle) private var headline: CGFloat = WBType.headline

    var body: some View {
        SkyPanel(showsWave: false) {
            VStack(alignment: .leading, spacing: 10) {
                Text("Getting the timetable…", innerTracking: -0.8)
                    .font(.wbHeadline(min(headline, WBType.headlineCap)))
                    .foregroundStyle(WB.ink)
                    .fixedSize(horizontal: false, vertical: true)
                if let n = model.notice, !model.syncing {
                    Text(n).font(.wbNext).foregroundStyle(WB.ink2).fixedSize(horizontal: false, vertical: true)
                    Button("Try again") { Task { await model.refresh() } }
                        .buttonStyle(WBLinkButtonStyle())
                }
            }
        }
    }
}
