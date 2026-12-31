import SwiftUI
import WhenBoatKit

// MARK: Rows

/// One upcoming sailing (docs/design/components.md "Rows"): departure, the
/// engine's row words (`leave 5:00`, `cancelled`, `leave now · might make it`,
/// …), optional bell.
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
    /// The engine's whole heard row (`SailingRowData.spoken`): `5:20 PM ferry
    /// tomorrow, leave by 5:00 PM`. Nil: the engine's today form from
    /// `spokenDeparture` and `spokenStatus`.
    public var spokenRow: String?
    public var spokenLeaveBy: String
    public var armedAt: String?
    /// The engine's connection line under the row (`For the 8:40 ferry to San
    /// Francisco`), verbatim; the full timetable only, nil everywhere else.
    public var connection: String?
    /// The same as heard: `For the 8:40 AM ferry to San Francisco`.
    public var spokenConnection: String?
    /// The engine's `arrives 5:45` after the row words (`leave 5:00 · arrives
    /// 5:45`, `departed · arrives 5:45`), verbatim; nil when the row has none
    /// or the surface leaves arrivals out (Woodstock, widgets).
    public var arrival: String?
    /// The same as heard: `arrives at 5:45 PM`.
    public var spokenArrival: String?
    /// The boat likely to run the sailing; the main rows and the timetable only.
    public var boat: Labels.Boat?
    /// The engine's `est. 5:30` under the time; nil when the row has none or the surface leaves it out (Siri's list).
    public var estimate: String?
    /// The same as heard, after the status and before the arrival: `estimated 5:30 PM`.
    public var spokenEstimate: String?
    /// The gate a boat still to board leaves from (`Gate G`), under its time; nil where the terminal has none.
    public var gate: String?
    /// How full the lot usually is for this boat; the full timetable only.
    public var parking: ParkingRows.Row?
    /// How full its boat usually is; the main rows and the timetable only.
    public var busy: BusyRow?
    /// The engine language the row's words are in (its joins and fallbacks).
    public var lang: String

    public init(
        id: String, departure: String, day: String? = nil, leaveBy: String, status: String?, statusText: String? = nil,
        spokenStatus: String? = nil, struck: Bool = false, selected: Bool, armed: Bool, spokenDeparture: String, spokenRow: String? = nil,
        spokenLeaveBy: String, armedAt: String?, connection: String? = nil, spokenConnection: String? = nil,
        arrival: String? = nil, spokenArrival: String? = nil, estimate: String? = nil, spokenEstimate: String? = nil,
        boat: Labels.Boat? = nil, gate: String? = nil, lang: String = "en"
    ) {
        self.id = id
        self.departure = departure
        self.day = day
        self.leaveBy = leaveBy
        self.status = status
        self.statusText = statusText ?? status ?? L10n.tr(lang, "row.leave", ["time": leaveBy])
        self.spokenStatus = spokenStatus ?? status ?? L10n.tr(lang, "row.spoken.leave", ["time": spokenLeaveBy])
        self.struck = struck
        self.selected = selected
        self.armed = armed
        self.spokenDeparture = spokenDeparture
        self.spokenRow = spokenRow
        self.spokenLeaveBy = spokenLeaveBy
        self.armedAt = armedAt
        self.connection = connection
        self.spokenConnection = spokenConnection
        self.arrival = arrival
        self.spokenArrival = spokenArrival
        self.estimate = estimate
        self.spokenEstimate = spokenEstimate
        self.boat = boat
        self.gate = gate
        self.lang = lang
    }

    /// The middle column's words: the engine's row words, then its arrival
    /// joined with ` · ` (the join is layout, docs/domain/commute-model.md
    /// "Row strings").
    public var words: String { [statusText, arrival].compactMap { $0 }.joined(separator: DotSeparatedText.separator) }

    /// The row's one accessibility element: `5:20 PM ferry, leave by 5:00 PM,
    /// arrives at 5:45 PM, Reminder set for 5:00 PM` (`4:35 PM ferry,
    /// departed, arrives at 5:00 PM`). An estimate comes before the arrival
    /// (`leave by 5:00 PM, estimated 5:30 PM, arrives at 5:45 PM`). A likely boat is heard after the
    /// arrival (`likely the Argo, up to 400 people and 50 bikes`), then the
    /// parking lot (`Parking: usually almost full`), and a gate after the
    /// ferry (`5:20 PM ferry, Gate G, leave by 5:00 PM`). How full the boat
    /// usually is comes next, as a sentence (`Usually busier`). With a
    /// connection, its heard line comes after the time and status and before the reminder, as sentences:
    /// `7:42 AM ferry, leave by 7:32 AM. For the 8:00 AM ferry to San
    /// Francisco and the 8:05 AM to South San Francisco. Reminder set for
    /// 7:32 AM` (docs/domain/connections.md, Screen readers). Never a separate
    /// focus stop.
    /// The row is the engine's whole sentence (`voice.row…`), the joins are
    /// the catalog's (`punct.spokenSeparator`, `punct.sentenceJoin`), and
    /// `Reminder set for 5:00 PM` is one localized UI sentence.
    public var spokenLabel: String {
        let comma = L10n.tr(lang, "punct.spokenSeparator")
        let status = [gate, spokenStatus].compactMap { $0 }.joined(separator: comma)
        let row = spokenRow ?? L10n.tr(lang, "voice.row", ["time": spokenDeparture, "status": status])
        let head = [row, spokenEstimate, spokenArrival, boat?.spoken, parking?.label].compactMap { $0 }.joined(separator: comma)
        // A translation that puts an article before the time says `{time|art}`
        // (Spanish `para la 1:00`, `para las 5:00`): the engine fills it.
        let reminder = armedAt.map { L10n.fill(lang, String(localized: "Reminder set for \($0)", bundle: .module), ["time": $0]) }
        if busy == nil, spokenConnection == nil { return [head, reminder].compactMap { $0 }.joined(separator: comma) }
        return [head, busy?.spoken, spokenConnection, reminder].compactMap { $0 }.joined(separator: L10n.tr(lang, "punct.sentenceJoin"))
    }
}

/// A 48 pt row, columns `64 | flex | 28`, with a `rule` hairline. A boat on
/// another day carries its day under the time (`5:20` over `tomorrow`), so a
/// time never describes another day's boat unlabelled. Its estimate and its
/// gate are there too. At accessibility
/// sizes the time sits above the leave-by so nothing truncates. In the full
/// timetable a row may carry the engine's connection line under everything
/// else, and then grows by that line (docs/domain/connections.md, How it looks).
public struct SailingRow: View {
    let row: SailingRowModel
    @ScaledMetric(relativeTo: .body) private var timeColumn: CGFloat = WB.Metric.rowTimeColumn
    @Environment(\.dynamicTypeSize) private var typeSize

    public init(_ row: SailingRowModel) { self.row = row }

    public var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            line
            if row.boat != nil || row.busy != nil {
                // No column head says it at these sizes.
                Text(L10n.tr(row.lang, row.boat == nil ? "busy.head" : "table.boat")).font(.wbFootnote).foregroundStyle(WB.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                BoatCell(boat: row.boat, busy: row.busy)
            }
            if let parking = row.parking { LotCell(row: parking) }
            // The connection line: from the time's leading edge to the bell
            // column, in the size and color of the day under the time. Words
            // only, no glyph and no accent.
            if let connection = row.connection {
                Text(connection)
                    .font(.wbFootnote).foregroundStyle(WB.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.trailing, WB.Metric.rowTrailingColumn)
            }
        }
        .padding(.vertical, 10)
        .frame(minHeight: WB.Metric.rowHeight)
        .overlay(alignment: .bottom) { Rectangle().fill(WB.rule).frame(height: 1) }
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(row.spokenLabel)
    }

    /// The engine's row words, and its arrival after them in regular `ink2`
    /// (`leave 5:00 · arrives 5:45`), broken only at a dot. The answer's
    /// `leave 5:00` stays medium `ink`; the arrival never takes the emphasis.
    @ViewBuilder private var words: some View {
        let emphasis = row.selected && row.status == nil
        if row.arrival == nil {
            Text(row.statusText)
                .font(.wbRowLeave(selected: emphasis))
                .foregroundStyle(emphasis ? WB.ink : WB.ink2)
                .fixedSize(horizontal: false, vertical: true)
        } else {
            let statusParts = row.statusText.components(separatedBy: DotSeparatedText.separator).count
            DotSeparatedText(row.words) { i, text in
                emphasis && i < statusParts ? text.font(.wbRowLeave(selected: true)).foregroundStyle(WB.ink) : text
            }
            .font(.wbRowLeave(selected: false))
            .foregroundStyle(WB.ink2)
        }
    }

    /// The time (and its day), the engine's row words and the bell.
    private var line: some View {
        let layout =
            typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: 0))
        return HStack(alignment: .center, spacing: 0) {
            layout {
                VStack(alignment: .leading, spacing: 2) {
                    Text(row.departure)
                        .font(.wbRowTime)
                        .foregroundStyle(row.status == nil ? WB.ink : WB.ink2)
                        .strikethrough(row.struck)
                    ForEach([row.day, row.estimate, row.gate].compactMap { $0 }, id: \.self) { note in
                        Text(note).font(.wbFootnote).foregroundStyle(WB.ink2).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(minWidth: typeSize.isAccessibilitySize ? nil : timeColumn, alignment: .leading)
                words
            }
            Spacer(minLength: 8)
            Group {
                if row.armed {
                    Image(systemName: "bell.fill").font(.wbNote).foregroundStyle(WB.accent)
                }
            }
            .frame(width: WB.Metric.rowTrailingColumn, alignment: .trailing)
        }
    }
}

extension SailingRowData {
    /// The row as a surface draws it, with `day` (nil: no day) under its time
    /// and its connection line, if any (the full timetable only;
    /// docs/domain/connections.md, Where it shows). `arrivals: false` leaves
    /// the arrival out, shown and heard: glanceable surfaces, and every row
    /// in Woodstock, whose `departed` row then reads `departed` alone, with
    /// its connection line. `estimates: false` leaves the estimate out:
    /// glanceable surfaces.
    public func rowModel(
        day: String?, connection: ConnectionRow? = nil, arrivals: Bool, estimates: Bool = true
    ) -> SailingRowModel {
        // No leave time: the status is the arrival, which a product without arrivals (Woodstock) leaves out.
        let hidden = kind == .noLeaveTime && !arrivals
        let estimated = estimates ? estimatedAt.map { String(localized: "estimated \($0)", bundle: .module) } : nil
        // Where the status is the arrival, the estimate is heard before it, inside the engine's sentence.
        let first = !hidden && [.noLeaveTime, .atTerminal].contains(kind) ? estimated : nil
        let heard = [first, spokenStatus].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: L10n.tr(lang, "punct.spokenSeparator"))
        return SailingRowModel(
            id: id, departure: departure, day: day, leaveBy: leaveBy, status: hidden ? "" : status, statusText: hidden ? "" : statusText,
            spokenStatus: hidden ? "" : heard,
            struck: sailing.status == .cancelled || sailing.status == .skipped,
            selected: selected, armed: armed, spokenDeparture: spokenDeparture,
            spokenRow: hidden
                ? L10n.vehicle(lang, .ferry, .time, time: spokenDeparture)
                : day == nil ? nil : spoken.replacingOccurrences(of: spokenStatus, with: heard),
            spokenLeaveBy: spokenLeaveBy, armedAt: armed ? armedAt ?? spokenLeaveBy : nil, connection: connection?.label,
            spokenConnection: connection?.spoken, arrival: arrivals ? arrival : nil,
            spokenArrival: arrivals ? spokenArrival : nil, estimate: estimates ? estimate : nil,
            spokenEstimate: first == nil ? estimated : nil, gate: gate, lang: lang)
    }
}
