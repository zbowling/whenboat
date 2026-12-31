import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The full timetable for the current pair, one section per service date
/// (docs/platforms/apple.md "Timetable"), with `Demo timetable` under the
/// subtitle for synthetic data. A sheet on iPhone; the right-hand column on
/// iPad and the Mac window. For the water shuttle towards Oakland (Woodstock's
/// `Full timetable`, and WhenBoat's when the pair is the shuttle), a row that
/// connects with a ferry carries the engine's line (`For the 8:40 ferry to San
/// Francisco`), and the engine's note is the list's first row
/// (docs/domain/connections.md).
///
/// The list is its own scroll area under the heading, so days of rows never
/// lengthen the screen (beside the answer it's as tall as the window). It
/// opens with the answer's boat centered (a tapped alert's sailing first),
/// follows the next boat until the rider scrolls, and centers again when
/// the trip changes (`TimetableCentering`, the web board's rule): a tick or
/// new data with the same boat never moves it. Day headers stay pinned,
/// opaque, while their rows pass under them (that edge needs no fade); a
/// short fade at the bottom says there's more. Under Reduce Motion every
/// move is a jump. docs/platforms/apple.md "The timetable's own scroll area".
struct TimetableView: View {
    @Environment(AppModel.self) private var model
    private var dismiss = CloseSheet()
    private var show = ShowSheet()
    @Environment(\.terminalLabels) private var labels
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.topBand) private var band
    let showsClose: Bool
    /// The advisory banner above the list. Off in the right-hand column, where
    /// the banner above the answer beside it serves both.
    var showsAdvisory = true
    @State private var centering = TimetableCentering()
    @State private var edges = ScrollEdges()
    /// Rows on screen and whether a scroll is ours: read while centering,
    /// never drawn, so a reference the view doesn't observe.
    @State private var scroll = ScrollNotes()

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if scrollsTitle {
                // At accessibility sizes Done has its own line, and the title
                // block is the list's first row, so it scrolls away and leaves
                // the screen to the rows (A11Y-IOS-06, A11Y-IOS-07). `Demo
                // timetable` stays on Done's line, pinned: the list opens
                // scrolled to the focused sailing, past the title block, and
                // synthetic data always shows its marker (invariant 6).
                let synthetic = model.state?.synthetic == true
                if showsClose || synthetic {
                    HStack(alignment: .firstTextBaseline) {
                        if synthetic { demoMarker }
                        Spacer(minLength: 8)
                        if showsClose { done }
                    }
                    .padding(.horizontal, WB.Metric.gutter)
                    .padding(.top, 8)
                }
            } else {
                titleBlock
            }
            if let s = model.shown { list(s) }
        }
        // The rows never pass behind the clock.
        .padding(.top, scrollsTitle ? band.height : 0)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(WB.bg)
        // Beside the answer, the column is one labelled region whose reading
        // order starts at its heading. The sheet is already its own screen.
        .modifier(TimetableRegion(isColumn: !showsClose))
    }

    /// The title block scrolls with the list at accessibility text sizes.
    private var scrollsTitle: Bool { typeSize.isAccessibilitySize }

    private var done: some View {
        Button("Done") { dismiss() }
            .buttonStyle(WBLinkButtonStyle())
            .keyboardShortcut(.cancelAction)
    }

    /// `Demo timetable`, the visible marker for synthetic data.
    private var demoMarker: some View {
        Text(verbatim: L10n.tr(model.lang, "operator.demo"))
            .font(.wbFootnote).foregroundStyle(WB.ink2)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityIdentifier("timetable-demo-marker")
    }

    /// `Timetable` (with Done beside it at the usual sizes), the route,
    /// `Demo timetable` and the advisory.
    @ViewBuilder private var titleBlock: some View {
        HStack(alignment: .firstTextBaseline) {
            // One word on one line: at the largest sizes it shrinks a little
            // rather than break as `Timetabl` / `e` (A11Y-IOS-06).
            Text("Timetable").font(.wbTitle).foregroundStyle(WB.ink)
                .lineLimit(1).minimumScaleFactor(0.6)
                .accessibilityAddTraits(.isHeader)
            Spacer()
            if showsClose, !scrollsTitle { done }
        }
        .padding(.leading, WB.Metric.gutter)
        // Beside the clock, and the full-width lines start under it.
        .padding(.trailing, scrollsTitle ? WB.Metric.gutter : max(WB.Metric.gutter, band.trailing))
        .padding(.top, scrollsTitle ? 4 : showsClose ? 20 : band.isPresent ? 0 : 28)
        .frame(minHeight: scrollsTitle ? 0 : band.height, alignment: .bottom)
        if let s = model.state {
            Text(verbatim: "\(s.from.label(labels, short: true)) → \(s.to.label(labels, short: true))")
                .font(.wbSubtitle).foregroundStyle(WB.ink2)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, WB.Metric.gutter)
                .padding(.top, 2)
            // Synthetic data always shows the visible marker (the footnote's
            // source of truth, `schedule.synthetic`), as on Android. At
            // accessibility sizes it is pinned on Done's line instead.
            if s.synthetic, !scrollsTitle {
                demoMarker
                    .padding(.horizontal, WB.Metric.gutter)
                    .padding(.top, 4)
            }
            // Whose delays and cancellations the rows show.
            if let credit = Footnote.realtimeCredit(s) {
                Footnote(credit)
                    // A sheet doesn't take the app's tint, and the link would be the system's blue.
                    .tint(WB.accent)
                    .padding(.horizontal, WB.Metric.gutter)
                    .padding(.top, 4)
                    .accessibilityIdentifier("timetable-realtime-credit")
            }
            if showsAdvisory, let item = model.advisories.banner {
                AdvisoryNotice(
                    banner: item, moreLabel: model.advisories.moreLabel,
                    onOpenList: { show(.notices) },
                    onDismiss: { model.dismissAdvisory(item) }
                )
                .padding(.horizontal, WB.Metric.gutter)
                .padding(.top, 14)
                .id(item.dismissKey)
            }
        }
    }

    private func list(_ s: ClockState) -> some View {
        let rows = s.rows(limit: nil, armed: model.armedKeys, alerts: model.armedAlerts, now: model.now)
        // The boat you're on, first in its date's section until its timetable
        // arrival. In Woodstock too (which shows no arrival: the row reads
        // `departed`, then its line): a rider who has just boarded the shuttle
        // opens this list to see which Oakland ferry it meets
        // (docs/domain/connections.md, "Departed rows").
        let departed = s.departedRow(now: model.now)
        // The rows' connection lines by sailing id (only the shuttle towards Oakland has any).
        let connections = model.connections
        // Every row the list shows, the boat you're on included: its connection
        // is a timetable fact too (docs/domain/connections.md, Where it shows).
        let listed = [departed].compactMap { $0 } + rows
        let today = WBTime.localDate(model.now, s.board.timeZone)
        // Each date in order: its rows, or the engine's one line when it has
        // nothing to list (`No boats tomorrow`, `No verified timetable for Thu yet`).
        let lines = Dictionary(
            s.board.dates.filter { $0.date >= today }.compactMap { d in
                Labels.dateLine(date: d.date, status: d.status, today: today, lang: s.lang).map { (d.date, $0) }
            }, uniquingKeysWith: { a, _ in a })
        let dates = s.timetableDates(listed, now: model.now)
        let inset = EdgeInsets(top: 0, leading: WB.Metric.gutter, bottom: 0, trailing: WB.Metric.gutter)
        // The list stays on the next boat: a pick never moves it under the rider's finger.
        // From a saved place the next boat is the next one from there.
        let next = (model.panelPick.ends?.base ?? model.state)?.answer.primary?.sailing.id
        let center = CenterInput(
            key: .init(from: s.from.id, to: s.to.id, focused: model.focusedSailingId),
            target: TimetableCentering.target(
                ids: rows.map(\.sailing.id), selected: rows.first { $0.id == next }?.sailing.id, focused: model.focusedSailingId))
        // One set of columns for every day, so they line up down the list.
        let busy = model.busyRows(listed, s)
        let table = model.table(listed, busy: busy)
        return ScrollViewReader { proxy in
            List {
                leadRows(noted: listed.contains(where: { connections[$0.id] != nil }), inset: inset)
                ForEach(dates, id: \.self) { date in
                    let boats = rows.filter { $0.serviceDate == date }
                    let lot = model.lot(boats, s)
                    Section {
                        if let d = departed, d.serviceDate == date {
                            tableRow(d, table, date: date, today: today, connection: connections[d.id], busy: busy[d.id])
                                .listRowInsets(inset)
                                .listRowBackground(WB.bg)
                                .listRowSeparator(.hidden)
                                .accessibilityIdentifier("departed-row")
                        }
                        if let line = lines[date], boats.isEmpty {
                            Text(line)
                                .font(.wbNext).foregroundStyle(WB.ink2)
                                .fixedSize(horizontal: false, vertical: true)
                                .padding(.vertical, 8)
                                .listRowInsets(inset)
                                .listRowBackground(WB.bg)
                                .listRowSeparator(.hidden)
                        }
                        ForEach(Array(boats.enumerated()), id: \.element.id) { i, r in
                            if let full = lot?.divider, full.index == i {
                                LotFullDivider(full.label)
                                    .listRowInsets(inset)
                                    .listRowBackground(WB.bg)
                                    .listRowSeparator(.hidden)
                                    .accessibilityIdentifier("timetable-lot-full")
                            }
                            RowTapTarget(shows: s.canShow(r)) {
                                tapped(r)
                            } label: {
                                tableRow(
                                    r, table, date: date, today: today, connection: connections[r.id], busy: busy[r.id],
                                    parking: lot?.rows[i])
                            }
                            .id(r.sailing.id)
                            .listRowInsets(inset)
                            .listRowBackground(r.sailing.id == model.focusedSailingId ? WB.panel : WB.bg)
                            .listRowSeparator(.hidden)
                            .accessibilityIdentifier("timetable-row-\(r.sailing.id)")
                            .onAppear { scroll.onScreen.insert(r.sailing.id) }
                            .onDisappear { scroll.onScreen.remove(r.sailing.id) }
                        }
                    } header: {
                        let day = listed.filter { $0.serviceDate == date }
                        dayHeader(
                            header(date, s), day.isEmpty ? nil : table, day: model.table(day, busy: busy), demo: lot?.demo == true,
                            note: day.contains { busy[$0.id] != nil } ? model.busyNote(date) : nil)
                    }
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .environment(\.defaultMinListRowHeight, 0)
            .accessibilityIdentifier("timetable-list")
            .modifier(scrolling(proxy, center))
        }
    }

    /// The section is the service date: a boat leaving on another day (a
    /// GTFS 24:30 trip) says which under its time.
    private func tableRow(
        _ r: SailingRowData, _ table: SailingTable, date: String, today: String, connection: ConnectionRow?,
        busy: BusyRow?, parking: ParkingRows.Row? = nil
    ) -> SailingTableRow {
        var row = r.model(
            day: r.departureDate == date ? nil : WBTime.dayLabel(r.departureDate, today: today, lang: table.lang), connection: connection)
        row.boat = table.boats ? model.boats.boat(r.sailing, lang: table.lang) : nil
        row.busy = busy
        row.parking = parking
        return SailingTableRow(row, cells: r.cells, table: table)
    }

    /// A boat that can still be caught shows in the panel: beside the list, or under this sheet, which closes.
    private func tapped(_ row: SailingRowData) {
        model.tapBoat(row.sailing.id)
        if showsClose { dismiss() }
    }

    /// The list's first rows: the title block at accessibility sizes, then
    /// the connections note when a listed row has a connection (`noted`).
    @ViewBuilder private func leadRows(noted: Bool, inset: EdgeInsets) -> some View {
        if scrollsTitle {
            VStack(alignment: .leading, spacing: 0) { titleBlock }
                .padding(.bottom, 4)
                .listRowInsets(EdgeInsets())
                .listRowBackground(WB.bg)
                .listRowSeparator(.hidden)
        }
        // The engine's note, once at the top of the list (under the
        // subtitle and any advisory, before the first section header)
        // whenever a listed row has a connection: whose reading it is,
        // and that it isn't a promise. It scrolls with the list, so at
        // the largest text sizes it doesn't hold the screen.
        if noted {
            Text(Connections.connectionsNote(model.lang))
                .font(.wbFootnote).foregroundStyle(WB.ink2)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 4)
                .listRowInsets(inset)
                .listRowBackground(WB.bg)
                .listRowSeparator(.hidden)
                .accessibilityIdentifier("timetable-connections-note")
        }
    }

    /// The list's own scroll area: the centering, the rider's scroll that
    /// ends it, and the bottom fade.
    private func scrolling(_ proxy: ScrollViewProxy, _ center: CenterInput) -> TimetableScrolling {
        TimetableScrolling(
            edges: edges,
            scroll: scroll,
            onEdges: { edges = $0 },
            onRiderScroll: { centering.riderScrolled() },
            onCenter: {
                guard let move = centering.update(key: center.key, target: center.target) else { return }
                scroll.ours += 1
                defer { scroll.ours -= 1 }
                // One pass for the list to lay out its new rows before the scroll.
                await Task.yield()
                let glide = move.animated && !reduceMotion
                if glide {
                    withAnimation(.easeInOut(duration: 0.35)) { proxy.scrollTo(move.id, anchor: .center) }
                } else {
                    proxy.scrollTo(move.id, anchor: .center)
                }
                // On first appearance a List may not have laid out a row far
                // down yet (tomorrow's sailing from a tapped alert), and the
                // scroll lands short: try again until the row is on screen,
                // for about a second, unless the rider takes over or the
                // trip changes (which cancels this task).
                try? await Task.sleep(for: .milliseconds(glide ? 400 : 60))
                for _ in 0..<12 {
                    guard !Task.isCancelled, centering.isCentering(move.id), !scroll.onScreen.contains(move.id) else { return }
                    proxy.scrollTo(move.id, anchor: .center)
                    try? await Task.sleep(for: .milliseconds(80))
                }
            },
            center: center)
    }

    /// A day's header, pinned at the top while its rows pass under it: on the
    /// page's own ground (opaque), edge to edge, so the rows never show
    /// through its words (A11Y-IOS-05), with room under the words so a row's
    /// clipped glyphs never touch them. With rows under it, the column heads
    /// are pinned with it. `day`: the table for this day's rows alone. `demo`: a
    /// row's usual parking level is invented. `note`: whose days say how full the boats are.
    private func dayHeader(_ text: String, _ table: SailingTable?, day: SailingTable, demo: Bool, note: String?) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(text)
                .wbLabelStyle()
                .padding(.bottom, 6)
                .accessibilityAddTraits(.isHeader)
            if demo {
                Text("Demo").font(.wbFootnote).foregroundStyle(WB.ink2).padding(.bottom, 4)
                    .accessibilityIdentifier("timetable-parking-demo")
            }
            if let note {
                Text(note).font(.wbZone).foregroundStyle(WB.ink2).padding(.bottom, 4)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("timetable-how-full")
            }
            if let table { SailingTableHead(table, day: day, above: 2) }
        }
        .padding(.top, 14)
        .padding(.horizontal, WB.Metric.gutter)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(WB.bg)
        .listRowInsets(EdgeInsets())
    }

    /// `Yesterday · Sun Dec 6`, `today · Mon Dec 7` (shown uppercase), or just the date further out.
    private func header(_ date: String, _ s: ClockState) -> String {
        let today = WBTime.localDate(model.now, s.board.timeZone)
        let absolute = WBTime.absoluteDate(date, lang: s.lang)
        // By the dates, not the label's words: the engine's labels are in the rider's language.
        let label: String
        switch date {
        case WBTime.addDays(today, -1): label = String(localized: "Yesterday")
        case today, WBTime.addDays(today, 1): label = WBTime.dayLabel(date, today: today, lang: s.lang)
        default: return absolute
        }
        return "\(label) · \(absolute)"
    }
}

/// What the list centers (`TimetableCentering`), as one value for `.task(id:)`.
private struct CenterInput: Equatable {
    var key: TimetableCentering.Key
    var target: String?
}

/// What the centering reads but never draws: the rows on screen (a scroll
/// that landed short tries again) and whether a scroll in flight is ours.
@MainActor
private final class ScrollNotes {
    var onScreen: Set<String> = []
    /// Centerings in flight (a cancelled one may end after the next began).
    var ours = 0
}

/// See `TimetableView.scrolling`: a drag, a flick, the wheel or the trackpad
/// is the rider's place from then on; `.task(id:)` runs the centering on
/// open and whenever its input changes.
private struct TimetableScrolling: ViewModifier {
    let edges: ScrollEdges
    let scroll: ScrollNotes
    let onEdges: (ScrollEdges) -> Void
    let onRiderScroll: () -> Void
    let onCenter: () async -> Void
    let center: CenterInput

    func body(content: Content) -> some View {
        content
            .onScrollPhaseChange { _, phase in
                if phase == .interacting || phase == .tracking { onRiderScroll() }
            }
            .onScrollGeometryChange(for: ScrollEdges.self, of: ScrollEdges.init) { _, new in onEdges(new) }
            .modifier(WheelScrolls(scroll: scroll, onRiderScroll: onRiderScroll))
            .overlay {
                // At the screen's edge, where the rows are cut off: at the safe area it dims a whole row above a clear one.
                BottomFade()
                    .frame(maxHeight: .infinity, alignment: .bottom)
                    .ignoresSafeArea(edges: .bottom)
                    .opacity(edges.below ? 1 : 0)
            }
            .task(id: center) { await onCenter() }
    }
}

/// Whether the list has rows out of sight below. (Above, the pinned opaque
/// day header already sits at the edge, so a fade there would never show.)
private struct ScrollEdges: Equatable {
    var below = false

    init() {}

    init(_ g: ScrollGeometry) {
        below = g.visibleRect.maxY < g.contentSize.height - 1
    }
}

/// A mouse's wheel on the Mac may scroll without an interacting phase:
/// there, the offset moving while the content keeps its height and no
/// centering is in flight is the rider's scroll too. Elsewhere, nothing.
private struct WheelScrolls: ViewModifier {
    let scroll: ScrollNotes
    let onRiderScroll: () -> Void

    /// The scroll offset and the content's height.
    struct Spot: Equatable {
        var y: CGFloat
        var height: CGFloat

        init(_ g: ScrollGeometry) {
            y = g.contentOffset.y
            height = g.contentSize.height
        }
    }

    private func moved(_ old: Spot, _ new: Spot) {
        if scroll.ours == 0, old.height == new.height, abs(old.y - new.y) > 0.5 { onRiderScroll() }
    }

    func body(content: Content) -> some View {
        #if os(macOS)
        content.onScrollGeometryChange(for: Spot.self, of: Spot.init, action: moved)
        #else
        content
        #endif
    }
}

/// A short fade into the background at the list's bottom: there's more
/// below. Decorative: never hit-tested, never read.
private struct BottomFade: View {
    var body: some View {
        LinearGradient(colors: [WB.bg, WB.bg.opacity(0)], startPoint: .bottom, endPoint: .top)
            .frame(height: 28)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

/// The right-hand column as a region named `Timetable` (its heading leads it).
private struct TimetableRegion: ViewModifier {
    let isColumn: Bool

    func body(content: Content) -> some View {
        if isColumn {
            content.accessibilityElement(children: .contain).accessibilityLabel("Timetable")
        } else {
            content
        }
    }
}
