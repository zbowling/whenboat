import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The full timetable for the current pair, one section per service date. A
/// sheet on iPhone; the right-hand column on iPad and the Mac window.
struct TimetableView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let showsClose: Bool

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
                Text("\(s.from.shortName) → \(s.to.shortName)")
                    .font(.wbSubtitle).foregroundStyle(WB.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, WB.Metric.gutter)
                    .padding(.top, 2)
                list(s)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(WB.bg)
    }

    private func list(_ s: ClockState) -> some View {
        let rows = s.rows(limit: nil, armed: model.armedKeys, now: model.now)
        let dates = Array(Set(rows.map(\.serviceDate))).sorted()
        let inset = EdgeInsets(top: 0, leading: WB.Metric.gutter, bottom: 0, trailing: WB.Metric.gutter)
        return ScrollViewReader { proxy in
            List {
                ForEach(dates, id: \.self) { date in
                    Section {
                        ForEach(rows.filter { $0.serviceDate == date }) { r in
                            Button {
                                model.presentedSheet = .reminder(sailingId: r.sailing.id)
                            } label: {
                                SailingRow(r.model)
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
                ForEach(s.board.dates.filter { $0.status != .service }, id: \.date) { d in
                    Text(statusLine(d))
                        .font(.wbNext).foregroundStyle(WB.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.vertical, 8)
                        .listRowInsets(inset)
                        .listRowBackground(WB.bg)
                        .listRowSeparator(.hidden)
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

    private func statusLine(_ d: DatedStatus) -> String {
        switch d.status {
        case .noService: "\(WBTime.absoluteDate(d.date)): no boats on this route"
        case .notCovered: "\(WBTime.absoluteDate(d.date)): no verified timetable yet"
        default: "\(WBTime.absoluteDate(d.date)): timetable unverified"
        }
    }
}
