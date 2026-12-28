import SwiftUI
import WhenBoatKit

// The timetable as a table (docs/design/components.md "Rows"): Leave,
// Departs, Arrives and, when a listed row has one, Likely boat. Woodstock has
// no Arrives, and no Leave when no listed row has a time to leave. At
// accessibility text sizes three times don't fit side by side, so each row is
// a `SailingRow`, whose words say what the heads would.

/// Which columns a table has, and the language of its heads.
public struct SailingTable: Hashable, Sendable {
    public var leaves: Bool
    public var arrivals: Bool
    public var boats: Bool
    public var lang: String
    /// With a time set the arrival column says when the rider is there (`You're there`).
    public var there = false

    public init(leaves: Bool = true, arrivals: Bool, boats: Bool, lang: String) {
        self.leaves = leaves
        self.arrivals = arrivals
        self.boats = boats
        self.lang = lang
    }

    /// The table for rows with these cells. Without arrivals (Woodstock),
    /// Leave is there only when a row has a time to leave: at the dock none does.
    public init(cells: [Labels.TableCells], arrivals: Bool, boats: Bool, lang: String) {
        self.init(leaves: arrivals || cells.contains { $0.leave != nil }, arrivals: arrivals, boats: boats, lang: lang)
    }

    /// How many time columns: Departs is always one.
    var times: Int { 1 + (leaves ? 1 : 0) + (arrivals ? 1 : 0) }
}

/// The columns: the times share the width in thirds, or take a fifth each
/// with the boat in what is left; the bell is last. Where that is too narrow
/// for the text (a small phone, large text), the boat takes a line of its own
/// under the times.
struct TableColumns: Layout {
    let table: SailingTable
    /// The row's text size as scaled.
    let em: CGFloat
    /// The heads sit on one bottom line when one of them wraps; a row's cells are centered.
    var bottom = false
    static let gap: CGFloat = 8
    static let boatGap: CGFloat = 3

    private struct Arranged {
        var frames: [CGRect] = []
        var size: CGSize = .zero
    }

    private func arrange(_ width: CGFloat, _ subviews: Subviews) -> Arranged {
        let inner = max(0, width - WB.Metric.rowTrailingColumn)
        let under = table.boats && width < em * 17.5
        let beside = table.boats && !under
        let time = beside ? width * 0.205 : inner / 3
        let times = table.times
        var frames: [CGRect] = []
        for (i, s) in subviews.enumerated() {
            let x: CGFloat
            let w: CGFloat
            if i < times {
                (x, w) = (CGFloat(i) * time, time - Self.gap)
            } else if i < subviews.count - 1 {
                (x, w) = under ? (0, inner) : (CGFloat(times) * time, inner - CGFloat(times) * time)
            } else {
                (x, w) = (inner, width - inner)
            }
            let h = s.sizeThatFits(.init(width: max(0, w), height: nil)).height
            frames.append(CGRect(x: x, y: 0, width: max(0, w), height: h))
        }
        let line = frames.enumerated().filter { !under || $0.offset != times }.map(\.element.height).max() ?? 0
        for i in frames.indices {
            frames[i].origin.y = under && i == times ? line + Self.boatGap : (line - frames[i].height) / (bottom ? 1 : 2)
        }
        let boat = under ? frames[times].height : 0
        return Arranged(frames: frames, size: CGSize(width: width, height: line + (boat > 0 ? boat + Self.boatGap : 0)))
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        arrange(proposal.replacingUnspecifiedDimensions(by: CGSize(width: 340, height: 0)).width, subviews).size
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (s, f) in zip(subviews, arrange(bounds.width, subviews).frames) {
            s.place(
                at: CGPoint(x: bounds.minX + f.minX, y: bounds.minY + f.minY), anchor: .topLeading,
                proposal: .init(width: f.width, height: f.height))
        }
    }
}

/// The day over its rows on the main screen (`Today`, `Tomorrow`), with the
/// column heads under the first one. One heading, heard as the day alone.
public struct SailingTableDay: View {
    let day: String
    let heads: SailingTable?

    public init(_ day: String, heads: SailingTable? = nil) {
        self.day = day
        self.heads = heads
    }

    public var body: some View {
        VStack(spacing: 0) {
            Text(day)
                .font(.wbAction).foregroundStyle(WB.ink)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.bottom, 7)
            if let heads { SailingTableHead(heads) }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(day)
        .accessibilityAddTraits(.isHeader)
    }
}

/// The column heads. Hidden from assistive tech: every row says its times
/// with what they are.
///
/// Flow: docs/flows/likely-boat.md#show-it-as-a-guess
public struct SailingTableHead: View {
    let table: SailingTable
    let named: Bool
    let above: CGFloat
    @ScaledMetric(relativeTo: .body) private var em: CGFloat = 17
    @Environment(\.dynamicTypeSize) private var typeSize

    /// `named`: whether a row under these heads has a boat; without one its
    /// column keeps its width, unnamed. `above`: room over the heads, taken
    /// only when they are drawn.
    public init(_ table: SailingTable, named: Bool = true, above: CGFloat = 0) {
        self.table = table
        self.named = named
        self.above = above
    }

    public var body: some View {
        if !typeSize.isAccessibilitySize {
            TableColumns(table: table, em: em, bottom: true) {
                if table.leaves { head("table.leave") }
                head("table.departs")
                if table.arrivals { head(table.there ? "ends.column" : "table.arrives") }
                if table.boats {
                    // Always one cell: the layout counts them.
                    ZStack { if named { head("table.boat") } }
                }
                Color.clear.frame(height: 1)
            }
            .padding(.top, above)
            .padding(.bottom, 7)
            .overlay(alignment: .bottom) { Rectangle().fill(WB.rule).frame(height: 1) }
            .accessibilityHidden(true)
        }
    }

    private func head(_ key: String) -> some View {
        Text(L10n.tr(table.lang, key))
            .font(.wbFootnote).foregroundStyle(WB.ink2)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// One sailing in the table's columns, then a line under them for the row's
/// own words (`past leave time`), its parking and its connection line. One accessibility
/// element, heard as `SailingRow` is.
public struct SailingTableRow: View {
    let row: SailingRowModel
    let cells: Labels.TableCells
    let table: SailingTable
    @ScaledMetric(relativeTo: .body) private var em: CGFloat = 17
    @Environment(\.dynamicTypeSize) private var typeSize

    public init(_ row: SailingRowModel, cells: Labels.TableCells, table: SailingTable) {
        self.row = row
        self.cells = cells
        self.table = table
    }

    public var body: some View {
        // One element whichever layout draws it: said here, outside the choice.
        ZStack {
            Group {
                if typeSize.isAccessibilitySize { SailingRow(row) } else { line }
            }
            .accessibilityHidden(true)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(row.spokenLabel)
    }

    private var line: some View {
        VStack(alignment: .leading, spacing: 3) {
            TableColumns(table: table, em: em) {
                if table.leaves {
                    time(cells.leave, font: .wbRowLeave(selected: row.selected), color: row.selected ? WB.ink : WB.ink2)
                }
                time(
                    row.departure, notes: [row.day, row.gate], font: .wbRowTime, color: row.status == nil ? WB.ink : WB.ink2,
                    struck: row.struck)
                if table.arrivals {
                    time(cells.arrives?.time, notes: [cells.arrives?.day], font: .wbRowLeave(selected: false), color: WB.ink2)
                }
                if table.boats { BoatCell(boat: row.boat) }
                // Always one cell, with or without its bell: the layout counts them.
                ZStack {
                    if row.armed { Image(systemName: "bell.fill").font(.wbNote).foregroundStyle(WB.accent) }
                }
                .frame(maxWidth: .infinity, alignment: .trailing)
            }
            if let words = cells.words { under(words, font: .wbZone) }
            if let parking = row.parking { LotCell(row: parking) }
            if let connection = row.connection { under(connection, font: .wbFootnote) }
        }
        .padding(.vertical, 8)
        .frame(minHeight: WB.Metric.rowHeight)
        .overlay(alignment: .bottom) { Rectangle().fill(WB.rule).frame(height: 1) }
        .contentShape(Rectangle())
    }

    /// A time, or a dash when the row has none, with its day and gate under it.
    private func time(_ text: String?, notes: [String?] = [], font: Font, color: Color, struck: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(text ?? "–").font(font).foregroundStyle(color).strikethrough(struck).lineLimit(1).minimumScaleFactor(0.8)
            ForEach(notes.compactMap { $0 }, id: \.self) { note in
                Text(note).font(.wbFootnote).foregroundStyle(WB.ink2).fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func under(_ text: String, font: Font) -> some View {
        Text(text)
            .font(font).foregroundStyle(WB.ink2)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.trailing, WB.Metric.rowTrailingColumn)
    }
}

/// The likely boat: its name, then the most people and bikes it carries.
/// Empty on a row with none.
struct BoatCell: View {
    let boat: Labels.Boat?

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let boat {
                Text(boat.name).font(.wbNote).foregroundStyle(WB.ink).fixedSize(horizontal: false, vertical: true)
                if let people = boat.people, let bikes = boat.bikes {
                    HStack(spacing: 9) {
                        count(people, "person.fill")
                        count(bikes, "bicycle")
                    }
                    .font(.wbZone).foregroundStyle(WB.ink2)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func count(_ n: String, _ symbol: String) -> some View {
        HStack(spacing: 4) {
            Image(systemName: symbol).imageScale(.small)
            Text(n).monospacedDigit()
        }
        .fixedSize()
    }
}
