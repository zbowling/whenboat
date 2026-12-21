import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The compact screen (iPhone, Mac popover): masthead, route, the sky answer
/// panel, three rows, the timetable link and the footnote.
struct ClockScreen: View {
    @Environment(AppModel.self) private var model
    #if os(macOS)
    @Environment(\.presentSheet) private var present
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
        .modifier(ScrollsToPickedBoat())
        .scrollBounceBehavior(.basedOnSize)
        .background(WB.bg)
        .refreshable { await model.pullToRefresh() }
    }

    /// The Mac's popover has no tabs, so its gear opens the Settings window.
    @ViewBuilder private var settingsButton: some View {
        #if os(macOS)
        Button {
            if inPopover {
                MenuBarPopover.openSettingsAlone(openSettings)
            } else if let present {
                present(.settings)
            } else {
                model.presentedSheet = .settings
            }
        } label: {
            GearIcon()
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Settings")
        #endif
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
                    Masthead {}
                        .padding(.leading, WB.Metric.gutter)
                        .padding(.trailing, WB.Metric.gutter - 4)
                        .padding(.top, 16)
                    ClockBody(rowsLimit: nil, showsRows: false, gutter: WB.Metric.gutter, narrow: false)
                }
                .padding(.bottom, 32)
                .frame(maxWidth: 480, alignment: .leading)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .modifier(ScrollsToPickedBoat())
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
    var showsAdvisory = true  // the WhenBoat advisory banner, directly above the answer panel.
    var showsJourney = true  // The journey line and the dots after TO (commute-model.md): main screen only.

    /// Sheets go through the environment's action when there is one (the Mac popover).
    private func show(_ sheet: AppModel.Sheet) {
        if let present { present(sheet) } else { model.presentedSheet = sheet }
    }

    var body: some View {
        if let s = model.shown {
            VStack(alignment: .leading, spacing: 0) {
                if typeSize.isAccessibilitySize {
                    ClockAdvisory(gutter: gutter, shows: showsAdvisory).padding(.top, 16)
                    ClockPanel(state: s, narrow: narrow).padding(.top, banner == nil ? 16 : 12)
                    route(s).padding(.top, WB.Metric.panelMargin)
                } else {
                    let toPanel = WB.Metric.panelMargin
                    route(s).padding(.top, WB.Metric.panelMargin)
                    ClockAdvisory(gutter: gutter, shows: showsAdvisory).padding(.top, toPanel - 8)
                    ClockPanel(state: s, narrow: narrow).padding(.top, banner == nil ? toPanel : 12)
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
                caption: s.caption, spokenCaption: s.spokenCaption, from: s.from, to: s.to,
                onFlip: { model.flipDirection() }, onChooseFrom: { show(.pickFrom) }, onChooseTo: { show(.pickTo) },
                journey: showsJourney ? s.youLine() : nil,
                // Directions to FROM (docs/design/directions.md): the main screen's, never the menu-bar popover's.
                directions: showsJourney ? model.directionsControl(s) : nil,
                modes: showsJourney && model.choosesGettingThere ? AnyView(GettingThereRow(state: s)) : nil
            )
            .background(alignment: .topLeading) { DirectionsOpenedMarker() }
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
/// boats), at the panel's side margins. Its foot is the track continuum (the
/// stable rail, docs/design/track-continuum.md): the engine's `Rail` for this
/// state, with the `Track`'s `Likely boarding` and the panel's spoken label
/// (`track.panelSpoken`).
struct ClockPanel: View {
    @Environment(AppModel.self) private var model
    @Environment(\.presentSheet) private var present
    @Environment(\.scenePhase) private var phase
    @Environment(\.inMenuBarPopover) private var inPopover
    #if os(macOS)
    /// The window holding this panel (the main window, or the menu-bar window) is on screen.
    @State private var windowVisible = false
    #endif
    /// A tap on a boat or the buoy (its caption, haptic and splash), and the captioned sailing's row wash.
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
            let remind = s.answer.offersReminder(quiet: model.config.fixedPair != nil)
            if let p = s.answer.primary, remind || model.lockScreenTrips.contains(where: { $0.sailingId == p.sailing.id }) {
                AnswerPanel(answer: s.answer, style: s.style, lang: s.lang, narrow: narrow, track: track) {
                    #if os(iOS) && !WOODSTOCK
                    ClockActions(state: s, sailing: p.sailing, reminder: remind ? remindAction(s, p.sailing) : nil)
                        .padding(.top, 4)
                    #else
                    remindAction(s, p.sailing).padding(.top, 4)
                    #endif
                    #if WOODSTOCK && os(iOS)
                    // The next shuttle's, whichever boat the panel shows.
                    if let next = model.state, let sailing = next.answer.primary?.sailing {
                        WoodstockLockScreenLink(state: next, sailing: sailing)
                    }
                    #endif
                    if s.answer.picked { backToNext }
                }
            } else if s.answer.picked {
                // At the terminal: no leave time to be reminded of, but a way back.
                AnswerPanel(answer: s.answer, style: s.style, lang: s.lang, narrow: narrow, track: track) {
                    backToNext.padding(.top, 4)
                }
            } else {
                AnswerPanel(answer: s.answer, style: s.style, lang: s.lang, narrow: narrow, footSpacing: waveGap, track: track)
            }
        }
        .padding(.horizontal, WB.Metric.panelMargin)
        .environment(\.trackMotion, motion)
        .environment(\.wbClock, model.config.clock)
        .environment(\.trackTaps, taps)
        .onAppear {
            // A light haptic, and a quiet splash unless the rider's sound is Quiet; never in the menu-bar popover.
            taps.action = { [model, inPopover] _ in TapFeedback.tapped(sound: model.settings.reminderSound, popover: inPopover) }
            // The popover has no rows: only the main screen's caption washes a row.
            taps.echo = { [model, inPopover] id in if !inPopover { model.trackEcho = id } }
        }
        #if os(macOS)
        .background(WindowVisibility { windowVisible = $0 })
        #endif
    }

    /// The engine's rail for the state on screen, at the instant it was
    /// computed (the model wakes at its `nextChange`), with the track's
    /// `Likely boarding` and spoken label, and the buoy's words in every way
    /// of getting there (the caption lane is reserved for them).
    private func trackInput(_ s: ClockState) -> TrackFootInput {
        let t = s.track(now: model.now)
        let rail = model.rail(s)
        return TrackFootInput(
            rail: rail, boarding: t.boarding, panelSpoken: t.panelSpoken,
            buoyCaptions: Engine.buoyCaptionWidest(plan: s.plan, lang: s.lang),
            now: model.now, validUntil: s.shownUntil(t, rail: rail), routeKey: "\(s.from.id)>\(s.to.id)", variant: WBVariant.current.track)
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

    /// Under a boat picked from the rows: the next boat again.
    private var backToNext: some View {
        Button {
            model.showBoat(nil)
        } label: {
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Image(systemName: "arrow.uturn.backward").accessibilityHidden(true)
                Text("Back to the next ferry").fixedSize(horizontal: false, vertical: true)
            }
        }
        .buttonStyle(WBLinkButtonStyle(font: .wbAction))
        .accessibilityLabel("Back to the next ferry")
        .accessibilityIdentifier("back-to-next")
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
                ? String(localized: "Reminder set · \(WBTime.full(armed.fireAt, armed.timeZone, s.style, lang: s.lang))")
                : String(localized: "Reminder set · notifications are off")
            symbol = model.remindersDeliverable ? "bell.fill" : "bell.slash"
        } else {
            title = String(localized: "Remind me to leave")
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
        .accessibilityIdentifier("remind-me")
    }
}

#if os(iOS) && !WOODSTOCK
private struct ClockActions<Reminder: View>: View {
    @Environment(AppModel.self) private var model
    @State private var working = false
    @State private var failed = false
    let state: ClockState
    let sailing: Sailing
    let reminder: Reminder?

    var body: some View {
        Group {
            if let trip = model.lockScreenTrips.first(where: { $0.sailingId == sailing.id }) {
                actions {
                    Button("Stop") { model.stopTrip(trip) }
                        .accessibilityIdentifier("clock-stop-trip")
                }
            } else if let trip = model.panelTrip(state) {
                actions {
                    Button("On my way") {
                        working = true
                        Task {
                            failed = await !model.startPanelTrip(trip)
                            working = false
                        }
                    }
                    .disabled(working)
                    .accessibilityIdentifier("clock-on-my-way")
                }
            } else {
                reminder
            }
        }
        .alert("On my way", isPresented: $failed) {
            Button("Close", role: .cancel) {}
        } message: {
            Text("Try again")
        }
    }

    private func actions(@ViewBuilder _ trip: () -> some View) -> some View {
        let button = trip().buttonStyle(WBPrimaryButtonStyle()).fixedSize(horizontal: false, vertical: true)
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 16) {
                button.fixedSize()
                reminder.fixedSize()
            }
            VStack(alignment: .leading, spacing: 6) {
                button
                reminder
            }
        }
        .padding(.top, 8)
    }
}
#endif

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
            .accessibilityIdentifier("full-timetable")
            .padding(.horizontal, gutter)
            .padding(.top, listsRows ? WB.Metric.rowsToLink - 11 : Self.linkUnderPanel)
        }
        if let footnote {
            Footnote(footnote)
                .padding(.horizontal, gutter)
                .padding(.top, showsRows ? 16 : 24)
        }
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
                let shows = s.canShow(r)
                Button {
                    if shows { model.showBoat(r.sailing.id) } else { show(.reminder(sailingId: r.sailing.id)) }
                } label: {
                    SailingRow(r.model)
                }
                .buttonStyle(.plain)
                // A track caption for this sailing: an 8 % wash, the row's echo of it (track-continuum.md §5).
                .background {
                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                        .fill(WB.sea.opacity(model.trackEcho == r.sailing.id ? TrackTiming.rowEcho : 0))
                        .padding(.horizontal, -8)
                        .animation(.easeInOut(duration: TrackTiming.captionFade), value: model.trackEcho == r.sailing.id)
                }
                .accessibilityHint(shows ? Text("Show this ferry") : Text("Remind me to leave for this ferry"))
            }
        }
    }
}

/// A boat picked from a row further down: the column goes back to its top, where the panel shows it.
struct ScrollsToPickedBoat: ViewModifier {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var position = ScrollPosition(edge: .top)

    func body(content: Content) -> some View {
        content
            .scrollPosition($position)
            .onChange(of: model.panelPick.state?.answer.primary?.sailing.id) { _, picked in
                guard picked != nil else { return }
                withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.35)) { position.scrollTo(edge: .top) }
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
                Text(String(localized: "Getting the timetable…"), innerTracking: -0.8)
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
