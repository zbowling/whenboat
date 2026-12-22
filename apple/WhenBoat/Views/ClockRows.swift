import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The main screen's table: the day over the rows that depart on it, the
/// column heads, and up to `limit` sailings. A tap shows the row's boat in
/// the panel, or opens its reminder sheet when the panel already shows it.
struct ClockRows: View {
    @Environment(AppModel.self) private var model
    @Environment(\.presentSheet) private var present
    let state: ClockState
    var limit: Int?

    private func show(_ sheet: AppModel.Sheet) {
        if let present { present(sheet) } else { model.presentedSheet = sheet }
    }

    var body: some View {
        // The boat you're on, one quiet row above the rows until its
        // timetable arrival: no reminder, so not a button.
        let departed = SailingRowData.departed(state, now: model.now)
        let rows = state.rows(limit: limit, armed: model.armedKeys, alerts: model.armedAlerts, now: model.now)
        let listed = [departed].compactMap { $0 } + rows
        let table = model.table(listed)
        VStack(spacing: 0) {
            ForEach(Array(listed.enumerated()), id: \.element.id) { i, r in
                if i == 0 || listed[i - 1].tableDay != r.tableDay {
                    SailingTableDay(r.tableDay).padding(.top, i == 0 ? 0 : 18)
                }
                if i == 0 { SailingTableHead(table) }
                if r.id == departed?.id {
                    line(r, table).accessibilityIdentifier("departed-row")
                } else {
                    button(r, table)
                }
            }
        }
    }

    /// The day is over the rows, so none is shown in them; it is still heard.
    private func line(_ r: SailingRowData, _ table: SailingTable) -> SailingTableRow {
        var row = r.model
        row.day = nil
        row.boat = table.boats ? model.boats.boat(r.sailing, lang: state.lang) : nil
        return SailingTableRow(row, cells: r.cells, table: table)
    }

    private func button(_ r: SailingRowData, _ table: SailingTable) -> some View {
        let shows = state.canShow(r)
        return Button {
            if shows { model.showBoat(r.sailing.id) } else { show(.reminder(sailingId: r.sailing.id)) }
        } label: {
            line(r, table)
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
        } else {
            remind
            back
        }
    }
}
