import SwiftUI
import WhenBoatKit

// MARK: Rows

/// One upcoming sailing: departure, the engine's row words (`leave 5:00`,
/// `cancelled`, `leave now · might make it`, …), optional bell.
public struct SailingRowModel: Identifiable, Hashable, Sendable {
    public var id: String
    public var departure: String
    /// The engine's `tomorrow`, `Mon` or `Mon Dec 14` under the time when the
    /// boat departs on another day than today (`Labels.rowDay`); nil today.
    public var day: String?
    public var leaveBy: String
    /// The engine's status word, or nil when the boat is catchable.
    public var status: String?
    /// The engine's row words, shown verbatim (`Engine.rows`).
    public var statusText: String
    /// As heard: `leave by 5:00 PM`, `leave now, might make it`, …
    public var spokenStatus: String
    /// Cancelled or skipping this stop: the time is struck through.
    public var struck: Bool
    public var selected: Bool
    public var armed: Bool
    public var spokenDeparture: String
    /// ` tomorrow`, ` on Mon`: said after `5:20 PM ferry`; empty today.
    public var spokenDay: String
    public var spokenLeaveBy: String
    public var armedAt: String?

    public init(
        id: String, departure: String, day: String? = nil, leaveBy: String, status: String?, statusText: String? = nil,
        spokenStatus: String? = nil, struck: Bool = false, selected: Bool, armed: Bool, spokenDeparture: String, spokenDay: String = "",
        spokenLeaveBy: String, armedAt: String?
    ) {
        self.id = id
        self.departure = departure
        self.day = day
        self.leaveBy = leaveBy
        self.status = status
        self.statusText = statusText ?? status ?? "leave \(leaveBy)"
        self.spokenStatus = spokenStatus ?? status ?? "leave by \(spokenLeaveBy)"
        self.struck = struck
        self.selected = selected
        self.armed = armed
        self.spokenDeparture = spokenDeparture
        self.spokenDay = spokenDay
        self.spokenLeaveBy = spokenLeaveBy
        self.armedAt = armedAt
    }
}

/// A 48 pt row, columns `64 | flex | 28`, with a `rule` hairline. A boat on
/// another day carries its day under the time (`5:20` over `tomorrow`), so a
/// time never describes another day's boat unlabelled. At accessibility
/// sizes the time sits above the leave-by so nothing truncates.
public struct SailingRow: View {
    let row: SailingRowModel
    @ScaledMetric(relativeTo: .body) private var timeColumn: CGFloat = WB.Metric.rowTimeColumn
    @Environment(\.dynamicTypeSize) private var typeSize

    public init(_ row: SailingRowModel) { self.row = row }

    public var body: some View {
        let layout =
            typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 0))
        HStack(alignment: .center, spacing: 0) {
            layout {
                VStack(alignment: .leading, spacing: 2) {
                    Text(row.departure)
                        .font(.wbRowTime)
                        .foregroundStyle(row.status == nil ? WB.ink : WB.ink2)
                        .strikethrough(row.struck)
                    if let day = row.day {
                        Text(day).font(.wbFootnote).foregroundStyle(WB.ink2).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(minWidth: typeSize.isAccessibilitySize ? nil : timeColumn, alignment: .leading)
                Text(row.statusText)
                    .font(.wbRowLeave(selected: row.selected && row.status == nil))
                    .foregroundStyle(row.selected && row.status == nil ? WB.ink : WB.ink2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            Group {
                if row.armed {
                    Image(systemName: "bell.fill").font(.wbNote).foregroundStyle(WB.accent)
                }
            }
            .frame(width: WB.Metric.rowTrailingColumn, alignment: .trailing)
        }
        .padding(.vertical, 10)
        .frame(minHeight: WB.Metric.rowHeight)
        .overlay(alignment: .bottom) { Rectangle().fill(WB.rule).frame(height: 1) }
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            [
                "\(row.spokenDeparture) ferry\(row.spokenDay)",
                row.spokenStatus,
                row.armedAt.map { "Reminder set for \($0)" },
            ].compactMap { $0 }.joined(separator: ", "))
    }
}
