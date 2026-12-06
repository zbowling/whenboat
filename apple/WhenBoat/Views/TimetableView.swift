import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The full timetable for the current pair, grouped by service date.
struct TimetableView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let showsClose: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text("Timetable").font(.system(.title2, weight: .bold)).foregroundStyle(WB.ink)
                Spacer()
                if showsClose {
                    Button("Done") { dismiss() }.buttonStyle(.plain).font(.body.weight(.semibold)).foregroundStyle(WB.ink)
                        .keyboardShortcut(.cancelAction)
                }
            }
            .padding(.horizontal, 24).padding(.top, 24)
            if let s = model.state {
                Text("\(s.from.shortName) → \(s.to.shortName)").font(.wbDetail).foregroundStyle(WB.ink2)
                    .padding(.horizontal, 24).padding(.top, 4)
                ScrollViewReader { proxy in
                    List {
                        let rows = s.rows(limit: nil, armed: model.armedKeys, now: model.now)
                        let dates = Array(Set(rows.map(\.serviceDate))).sorted()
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
                                    .listRowBackground(r.sailing.id == model.focusedSailingId ? WB.wash : WB.paper)
                                    .listRowSeparator(.hidden)
                                    .accessibilityHint("Remind me to leave for this ferry")
                                }
                            } header: {
                                Text(header(date, s)).wbLabelStyle()
                            }
                        }
                        ForEach(s.board.dates.filter { $0.status != .service }, id: \.date) { d in
                            Text(statusLine(d, s)).font(.wbFootnote).foregroundStyle(WB.ink2).listRowBackground(WB.paper)
                        }
                    }
                    .listStyle(.plain)
                    .scrollContentBackground(.hidden)
                    .onAppear { if let f = model.focusedSailingId { proxy.scrollTo(f, anchor: .center) } }
                }
            }
        }
        .background(WB.paper)
    }

    private func header(_ date: String, _ s: ClockState) -> String {
        let today = WBTime.localDate(model.now, s.board.timeZone)
        let label = WBTime.dayLabel(date, today: today)
        return label == "today" || label == "tomorrow" ? "\(label) · \(WBTime.absoluteDate(date))" : WBTime.absoluteDate(date)
    }

    private func statusLine(_ d: DatedStatus, _ s: ClockState) -> String {
        switch d.status {
        case .noService: "\(WBTime.absoluteDate(d.date)): no boats on this route"
        case .notCovered: "\(WBTime.absoluteDate(d.date)): no verified timetable yet"
        default: "\(WBTime.absoluteDate(d.date)): timetable unverified"
        }
    }
}
