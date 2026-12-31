import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The main screen's table (docs/design/components.md "Rows"): the day over
/// the rows that depart on it, the column heads, and up to `limit` sailings. A
/// tap shows the row's boat in the panel (`ClockState.canShow`).
struct ClockRows: View {
    @Environment(AppModel.self) private var model
    let state: ClockState
    var limit: Int?
    /// With a time set: when each boat gets the rider there.
    private let chosen: Arrive?
    @Environment(\.inMenuBarPopover) private var inPopover

    init(state: ClockState, limit: Int? = nil, arrive: Arrive? = nil) {
        self.state = state
        self.limit = limit
        chosen = arrive
    }

    private func rows(_ limit: Int?) -> [SailingRowData] {
        state.rows(limit: limit, armed: model.armedKeys, alerts: model.armedAlerts, now: model.now)
    }

    /// Nil too when none of its boats is left to list: the usual rows, then.
    private var arrive: Arrive? {
        guard let chosen else { return nil }
        let left = Set(rows(nil).map(\.sailing.id))
        return chosen.listed.contains(where: left.contains) ? chosen : nil
    }

    var body: some View {
        // The boat you're on, one quiet row above the rows until its
        // timetable arrival: no reminder, so not a button.
        let departed = SailingRowData.departed(state, now: model.now)
        let rows = arrive.map { ClockState.rows(rows(nil), $0, around: state.answer.primary?.sailing.id) } ?? rows(limit)
        let listed = (arrive == nil ? [departed].compactMap { $0 } : []) + rows
        let busy = inPopover ? [:] : model.busyRows(listed, state)
        let table = table(listed, busy)
        VStack(spacing: 0) {
            ForEach(Array(listed.enumerated()), id: \.element.id) { i, r in
                if i == 0 || listed[i - 1].tableDay != r.tableDay {
                    SailingTableDay(r.tableDay, heads: i == 0 ? table : nil).padding(.top, i == 0 ? 0 : 18).wbRises(order: i)
                }
                Group {
                    if r.id == departed?.id {
                        line(r, table, busy[r.id]).accessibilityIdentifier("departed-row")
                    } else {
                        row(r, table, busy[r.id])
                    }
                }
                .wbRises(order: i)
            }
        }
    }

    private func table(_ listed: [SailingRowData], _ busy: [String: BusyRow]) -> SailingTable {
        var table = model.table(listed, busy: busy)
        table.there = arrive != nil
        return table
    }

    /// The day is over the rows, so none is shown in them; it is still heard.
    private func line(_ r: SailingRowData, _ table: SailingTable, _ busy: BusyRow?) -> SailingTableRow {
        var row = r.model
        row.day = nil
        row.boat = table.boats ? model.boats.boat(r.sailing, lang: state.lang) : nil
        row.busy = busy
        var cells = r.cells
        if let there = arrive?.rows.first(where: { $0.sailingId == r.sailing.id }) {
            cells.arrives = Labels.ArrivalCell(time: there.time, day: there.diff)
            row.arrival = [there.time, there.diff].joined(separator: DotSeparatedText.separator)
            row.spokenArrival = there.spoken
        }
        return SailingTableRow(row, cells: cells, table: table)
    }

    private func row(_ r: SailingRowData, _ table: SailingTable, _ busy: BusyRow?) -> some View {
        RowTapTarget(shows: state.canShow(r)) {
            model.tapBoat(r.sailing.id, inPopover: inPopover)
        } label: {
            line(r, table, busy)
        }
        // A track caption for this sailing: an 8 % wash, the row's echo of it (track-continuum.md §5).
        .background {
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .fill(WB.sea.opacity(model.trackEcho == r.sailing.id ? TrackTiming.rowEcho : 0))
                .padding(.horizontal, -8)
                .animation(.easeInOut(duration: TrackTiming.captionFade), value: model.trackEcho == r.sailing.id)
        }
    }
}

/// A sailing's row, on the main screen or in the full timetable: a button
/// when a tap shows its boat in the panel, else plain text.
struct RowTapTarget<Label: View>: View {
    let shows: Bool
    let action: () -> Void
    @ViewBuilder let label: Label

    var body: some View {
        if shows {
            Button(action: action) { label }
                .buttonStyle(.plain)
                .accessibilityHint(Text("Show this ferry"))
        } else {
            label
        }
    }
}

/// `Likely boat: Argo`, on a line of its own over the panel's actions: a tap
/// finds that boat in Live boats. Nothing while no boat is known, nor in the
/// menu-bar popover, which has no Live boats.
struct PanelBoat: View {
    @Environment(AppModel.self) private var model
    @Environment(\.inMenuBarPopover) private var inPopover
    let state: ClockState

    var body: some View {
        if !inPopover, let boat = model.panelBoat(state) {
            Button {
                model.findBoat(boat)
            } label: {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    // The Live boats tab's own symbol.
                    Image(systemName: "location.north").accessibilityHidden(true)
                    Text(verbatim: boat.line).fixedSize(horizontal: false, vertical: true)
                }
            }
            .buttonStyle(WBLinkButtonStyle(font: .wbAction))
            .wbPops()
            .padding(.top, 4)
            .accessibilityLabel(Text(verbatim: boat.line))
            .accessibilityHint(Text(verbatim: L10n.tr(model.lang, "boat.show")))
            .accessibilityIdentifier("panel-boat")
        }
    }
}

/// The main screen's pieces move over as one of them comes, goes or changes
/// places (docs/design/motion-accessibility.md, "Small moves").
struct ClockMoves: ViewModifier {
    @Environment(AppModel.self) private var model
    @Environment(\.wbMoves) private var moves

    func body(content: Content) -> some View {
        // Words that change where they stand change at once: a fade would show both.
        content.contentTransition(moves ? .identity : .interpolate).wbGlides(pieces, WBMoves.settleAfter)
    }

    /// What is on the screen, by name: any change in it plays.
    private var pieces: [String] {
        guard let s = model.shown else { return [] }
        var all = [s.from.id, s.to.id, s.answer.primary?.sailing.id ?? "", s.answer.state.rawValue]
        all += s.rows(limit: 3, armed: [], alerts: [:], now: model.now).map(\.id)
        all += [model.advisories.banner?.dismissKey, model.notice, model.reminderToast?.message].map { $0 ?? "" }
        all += model.reminderNotices.map(\.id)
        all += model.waitingReminders.map(\.key)
        all += model.lockScreenTrips.map(\.sailingId) + model.lockScreenCountdowns.map(\.sailingId)
        all += [
            model.panelBoat(s)?.line ?? "", "\(s.answer.picked)", "\(model.panelPick.ends?.arrive?.problem?.title.text ?? "")",
            "\(model.parking.line != nil)", "\(model.busyText(s) != nil)", "\(model.locationOff)",
        ]
        return all
    }
}

/// The panel's links on one line, or one under the other where they don't fit.
struct PanelLinks<Remind: View, Back: View>: View {
    let remind: Remind?
    let back: Back?

    var body: some View {
        if let remind, let back {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 0) {
                    remind.fixedSize()
                    Spacer(minLength: 16)
                    back.fixedSize()
                }
                VStack(alignment: .leading, spacing: 0) {
                    remind
                    back
                }
            }
            .wbSwaps()
        } else {
            remind.wbSwaps()
            back.wbSwaps()
        }
    }
}
