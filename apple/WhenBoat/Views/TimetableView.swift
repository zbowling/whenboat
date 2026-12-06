import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The full timetable for the current pair, one section per service date,
/// with `Demo timetable` under the subtitle for synthetic data. A sheet on
/// iPhone; the right-hand column on iPad and the Mac window.
struct TimetableView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.terminalLabels) private var labels
    let showsClose: Bool
    /// The advisory banner above the list. Off in the right-hand column, where
    /// the banner above the answer beside it serves both.
    var showsAdvisory = true

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text("Timetable").font(.wbTitle).foregroundStyle(WB.ink).accessibilityAddTraits(.isHeader)
                Spacer()
                if showsClose {
                    Button("Done") { dismiss() }
                        .buttonStyle(WBLinkButtonStyle())
                        .keyboardShortcut(.cancelAction)
                }
            }
            .padding(.horizontal, WB.Metric.gutter)
            .padding(.top, showsClose ? 20 : 28)
            if let s = model.state {
                Text("\(s.from.label(labels, short: true)) → \(s.to.label(labels, short: true))")
                    .font(.wbSubtitle).foregroundStyle(WB.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, WB.Metric.gutter)
                    .padding(.top, 2)
                // Synthetic data always shows the visible marker (the footnote's
                // source of truth, `schedule.synthetic`), as on Android.
                if s.synthetic {
                    Text("Demo timetable")
                        .font(.wbFootnote).foregroundStyle(WB.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.horizontal, WB.Metric.gutter)
                        .padding(.top, 4)
                        .accessibilityIdentifier("timetable-demo-marker")
                }
                if showsAdvisory, let item = model.advisories.banner {
                    AdvisoryNotice(
                        banner: item, moreLabel: model.advisories.moreLabel,
                        onOpenList: { model.presentedSheet = .notices },
                        onDismiss: { model.dismissAdvisory(item) }
                    )
                    .padding(.horizontal, WB.Metric.gutter)
                    .padding(.top, 14)
                    .id(item.dismissKey)
                }
                list(s)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(WB.bg)
    }

    private func list(_ s: ClockState) -> some View {
        let rows = s.rows(limit: nil, armed: model.armedKeys, now: model.now)
        let today = WBTime.localDate(model.now, s.board.timeZone)
        // Each date in order: its rows, or the engine's one line when it has
        // nothing to list (`No boats tomorrow`, `No verified timetable for Thu yet`).
        let lines = Dictionary(
            s.board.dates.filter { $0.date >= today }.compactMap { d in
                Labels.dateLine(date: d.date, status: d.status, today: today).map { (d.date, $0) }
            }, uniquingKeysWith: { a, _ in a })
        let dates = Set(rows.map(\.serviceDate)).union(lines.keys).sorted()
        let inset = EdgeInsets(top: 0, leading: WB.Metric.gutter, bottom: 0, trailing: WB.Metric.gutter)
        return ScrollViewReader { proxy in
            List {
                ForEach(dates, id: \.self) { date in
                    Section {
                        if let line = lines[date], !rows.contains(where: { $0.serviceDate == date }) {
                            Text(line)
                                .font(.wbNext).foregroundStyle(WB.ink2)
                                .fixedSize(horizontal: false, vertical: true)
                                .padding(.vertical, 8)
                                .listRowInsets(inset)
                                .listRowBackground(WB.bg)
                                .listRowSeparator(.hidden)
                        }
                        ForEach(rows.filter { $0.serviceDate == date }) { r in
                            Button {
                                model.presentedSheet = .reminder(sailingId: r.sailing.id)
                            } label: {
                                // The section is the service date: a boat leaving on
                                // another day (a GTFS 24:30 trip) says which.
                                SailingRow(r.model(day: r.departureDate == date ? nil : WBTime.dayLabel(r.departureDate, today: today)))
                            }
                            .buttonStyle(.plain)
                            .id(r.sailing.id)
                            .listRowInsets(inset)
                            .listRowBackground(r.sailing.id == model.focusedSailingId ? WB.panel : WB.bg)
                            .listRowSeparator(.hidden)
                            .accessibilityHint("Remind me to leave for this ferry")
                        }
                    } header: {
                        Text(header(date, s))
                            .wbLabelStyle()
                            .padding(.top, 18)
                            .padding(.bottom, 2)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .listRowInsets(inset)
                            .accessibilityAddTraits(.isHeader)
                    }
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .environment(\.defaultMinListRowHeight, 0)
            .onAppear { if let f = model.focusedSailingId { proxy.scrollTo(f, anchor: .center) } }
        }
    }

    /// `today · Mon Dec 7` (shown uppercase), or just the date further out.
    private func header(_ date: String, _ s: ClockState) -> String {
        let today = WBTime.localDate(model.now, s.board.timeZone)
        let label = WBTime.dayLabel(date, today: today)
        return label == "today" || label == "tomorrow" ? "\(label) · \(WBTime.absoluteDate(date))" : WBTime.absoluteDate(date)
    }
}
