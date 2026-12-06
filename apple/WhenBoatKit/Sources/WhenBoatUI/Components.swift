import SwiftUI
import WhenBoatKit

// The pieces of Study A. Every string comes from the engine; views only lay it out.

/// The three levels of attention: headline, detail, next — plus notes.
public struct AnswerView: View {
    let answer: Answer
    let style: ClockStyle
    let compact: Bool
    @ScaledMetric(relativeTo: .largeTitle) private var headlineSize: CGFloat = 64
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    public init(answer: Answer, style: ClockStyle, compact: Bool = false) {
        self.answer = answer
        self.style = style
        self.compact = compact
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: compact ? 6 : 10) {
            Text(answer.text.headline)
                .font(.wbHeadline(min(compact ? headlineSize * 0.62 : headlineSize, 132)))
                .tracking(-0.035 * headlineSize)
                .lineSpacing(-4)
                .foregroundStyle(WB.ink)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.bottom, compact ? 2 : 8)
            detail
                .font(.wbDetail)
                .foregroundStyle(WB.ink)
                .fixedSize(horizontal: false, vertical: true)
            if let next = answer.text.next {
                Text(next).font(.wbNext).foregroundStyle(WB.ink2)
            }
            ForEach(answer.text.notes, id: \.self) { note in
                Text(note).font(.wbFootnote).foregroundStyle(WB.ink)
                    .padding(.top, 2)
            }
            if let zone = answer.text.zoneNote {
                Text(zone).font(.wbFootnote).foregroundStyle(WB.ink2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Engine.spokenSummary(answer, style: style))
        .accessibilityAddTraits(.updatesFrequently)
        .id(answer.primary?.sailing.id ?? answer.state.rawValue)
        .transition(reduceMotion ? .identity : .opacity)
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: answer.primary?.sailing.id)
    }

    /// "Leave work by 5:00 · 5:20 ferry" with the middle dot in the accent.
    @ViewBuilder private var detail: some View {
        let parts = answer.text.detail.components(separatedBy: " · ")
        if parts.count == 2 {
            Text("\(parts[0]) \(Text("·").foregroundStyle(WB.accent)) \(parts[1])")
        } else {
            Text(answer.text.detail)
        }
    }
}

/// FROM / TO with the direction caption and the flip button.
public struct RouteBlock: View {
    let caption: String?
    let from: String
    let to: String
    let onFlip: (() -> Void)?
    let onChooseRoute: (() -> Void)?

    public init(caption: String?, from: String, to: String, onFlip: (() -> Void)?, onChooseRoute: (() -> Void)? = nil) {
        self.caption = caption; self.from = from; self.to = to; self.onFlip = onFlip; self.onChooseRoute = onChooseRoute
    }

    public var body: some View {
        VStack(spacing: 0) {
            Rectangle().fill(WB.ink).frame(height: 1.5)
            HStack(alignment: .center, spacing: 12) {
                Button {
                    onChooseRoute?()
                } label: {
                    VStack(alignment: .leading, spacing: 3) {
                        if let caption { Text(caption).wbLabelStyle().padding(.bottom, 6) }
                        Text("From").wbLabelStyle()
                        Text(from).font(.wbStop).foregroundStyle(WB.ink).fixedSize(horizontal: false, vertical: true)
                        Text("To").wbLabelStyle().padding(.top, 6)
                        Text(to).font(.wbStop).foregroundStyle(WB.ink).fixedSize(horizontal: false, vertical: true)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(onChooseRoute == nil)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(caption.map { "\($0.capitalized). " } ?? "")From \(from) to \(to)")
                .accessibilityHint(onChooseRoute == nil ? "" : "Choose terminals")
                if let onFlip {
                    Button(action: onFlip) {
                        Image(systemName: "arrow.up.arrow.down")
                            .font(.system(size: 18, weight: .medium))
                            .foregroundStyle(WB.ink)
                            .frame(width: 44, height: 44)
                            .overlay(Circle().stroke(WB.rule, lineWidth: 1))
                            .contentShape(Circle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Switch direction")
                    .accessibilityHint("Shows \(to) to \(from)")
                    #if !os(watchOS)
                    .keyboardShortcut(.space, modifiers: [])
                    #endif
                }
            }
            .padding(.vertical, 12)
            Rectangle().fill(WB.rule).frame(height: 1)
        }
    }
}

/// The single wake line separating the answer from the rows.
public struct WakeLine: View {
    public init() {}
    public var body: some View {
        WakeShape()
            .stroke(WB.accent, style: StrokeStyle(lineWidth: 1.4, lineCap: .round))
            .frame(height: 10)
            .accessibilityHidden(true)
    }
}

struct WakeShape: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.minY + r.height * 0.6))
        p.addCurve(
            to: CGPoint(x: r.minX + r.width * 0.44, y: r.minY + r.height * 0.2),
            control1: CGPoint(x: r.minX + r.width * 0.18, y: r.minY + r.height * 0.6),
            control2: CGPoint(x: r.minX + r.width * 0.26, y: r.minY + r.height * 0.2))
        p.addCurve(
            to: CGPoint(x: r.maxX, y: r.minY + r.height * 0.6),
            control1: CGPoint(x: r.minX + r.width * 0.62, y: r.minY + r.height * 0.2),
            control2: CGPoint(x: r.minX + r.width * 0.8, y: r.minY + r.height * 0.7))
        return p
    }
}

/// One timetable row: departure, leave-by, optional status, optional bell.
public struct SailingRowModel: Identifiable, Hashable, Sendable {
    public var id: String
    public var departure: String
    public var leaveBy: String
    public var status: String?
    public var selected: Bool
    public var armed: Bool
    public var spokenDeparture: String
    public var spokenLeaveBy: String
    public var armedAt: String?

    public init(
        id: String, departure: String, leaveBy: String, status: String?, selected: Bool, armed: Bool,
        spokenDeparture: String, spokenLeaveBy: String, armedAt: String?
    ) {
        self.id = id; self.departure = departure; self.leaveBy = leaveBy; self.status = status; self.selected = selected
        self.armed = armed; self.spokenDeparture = spokenDeparture; self.spokenLeaveBy = spokenLeaveBy; self.armedAt = armedAt
    }
}

public struct SailingRow: View {
    let row: SailingRowModel
    public init(_ row: SailingRowModel) { self.row = row }

    public var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 0) {
            Text(row.departure)
                .font(.wbRow.weight(row.selected ? .semibold : .medium))
                .foregroundStyle(row.status == nil ? WB.ink : WB.ink2)
                .strikethrough(row.status != nil)
                .frame(minWidth: 72, alignment: .leading)
            Text(row.status ?? "leave \(row.leaveBy)")
                .font(.wbRow.weight(row.selected ? .semibold : .regular))
                .foregroundStyle(row.selected ? WB.ink : WB.ink2)
            Spacer(minLength: 8)
            if row.armed {
                Image(systemName: "bell.fill").foregroundStyle(WB.accent).font(.system(size: 15))
            }
        }
        .padding(.vertical, 12)
        .overlay(alignment: .bottom) { Rectangle().fill(WB.rule).frame(height: 1) }
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            [
                "\(row.spokenDeparture) ferry",
                row.status ?? "leave by \(row.spokenLeaveBy)",
                row.armedAt.map { "Reminder set for \($0)" },
            ].compactMap { $0 }.joined(separator: ", "))
    }
}

/// The header: mark + wordmark on the left, an optional trailing control.
public struct Masthead<Trailing: View>: View {
    let trailing: Trailing
    public init(@ViewBuilder trailing: () -> Trailing) { self.trailing = trailing() }
    public var body: some View {
        HStack(spacing: 8) {
            WhenBoatMark().frame(width: 40, height: 20)
            Text("WhenBoat").font(.system(.subheadline, weight: .semibold)).foregroundStyle(WB.ink)
            Spacer()
            trailing
        }
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .accessibilityElement(children: .contain)
    }
}

/// A visible marker for synthetic schedules. Never hidden in demo mode.
public struct DemoBadge: View {
    public init() {}
    public var body: some View {
        Text("Demo timetable — not real sailings")
            .font(.wbFootnote.weight(.semibold))
            .foregroundStyle(WB.paper)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 10).padding(.vertical, 5)
            .background(RoundedRectangle(cornerRadius: 6).fill(WB.accent))
            .accessibilityLabel("Demo timetable. These are not real sailings.")
    }
}
