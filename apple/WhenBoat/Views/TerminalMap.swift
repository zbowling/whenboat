import MapKit
import SwiftUI
import WhenBoatKit
import WhenBoatUI

// Draws the terminal picker's map with MapKit: the dots, the names and the
// ferries' lines (docs/flows/terminal-picker.md).
#if canImport(UIKit)
import UIKit
private typealias MapFont = UIFont
#else
import AppKit
private typealias MapFont = NSFont
#endif

/// The terminal picker's map (docs/flows/terminal-picker.md): a dot and a name
/// for each ferry terminal, lines where the ferries go, and the rider's own
/// dot, which is only ever drawn here. VoiceOver skips it: the list beside it
/// has every terminal.
struct TerminalMap: View {
    /// What the map shows: these terminals, and the rider with `rider`.
    struct Look: Equatable {
        var ids: [String]
        var rider = false
        /// Goes up to go there again after the rider has moved the map.
        var turn = 0
    }

    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.colorScheme) private var scheme
    let lang: String
    let content: TerminalMapContent
    let rider: CLLocationCoordinate2D?
    let look: Look
    /// The words of the button over the map's corner (`TerminalMapButton`), while it shows.
    let button: String?
    /// The terminals at the dot that was tapped.
    let tap: ([String]) -> Void
    /// A dot of many places was tapped: the map goes to them.
    let closer: ([String]) -> Void

    @State private var position: MapCameraPosition = .automatic
    @State private var seen: MKMapRect?
    @State private var size = CGSize.zero
    /// The map's own look: on the Mac it stays light in dark mode, its dots and names with it.
    @State private var ground: ColorScheme?
    @ScaledMetric(relativeTo: .footnote) private var unit: CGFloat = 1
    @ScaledMetric(relativeTo: .body) private var buttonUnit: CGFloat = 1

    private static let inset = 52.0
    /// For the whole Bay, which is taller than the map is.
    private static let wholeInset = 26.0
    private static let many = 9
    /// The least a look shows, in meters across the map.
    private static let nearest = 1_500.0
    /// From here in the rider's dot has its name, in meters for each point.
    private static let namedRider = 15.0
    /// Names grow with the rider's text size up to this: the list has them at any size.
    private static let largestNames = 1.3
    private static let bounds = MapCameraBounds(minimumDistance: 1_200, maximumDistance: 260_000)

    var body: some View {
        ZStack {
            // Not before its size is known, which the first look needs.
            if size == .zero { Color.clear } else { map }
        }
        .onGeometryChange(for: CGSize.self, of: \.size) { new in
            let first = size == .zero
            size = new
            if first { go(animated: false) }
        }
        .onChange(of: look) { go(animated: !still) }
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .accessibilityHidden(true)
    }

    private var map: some View {
        let drawn = drawn
        return Map(position: $position, bounds: Self.bounds, interactionModes: [.pan, .zoom]) {
            ForEach(drawn) { d in
                Annotation("", coordinate: CLLocationCoordinate2D(latitude: d.lat, longitude: d.lon), anchor: .center) {
                    TerminalMark(dot: d, on: !d.many && isOn(d), from: isFrom(d))
                        .modifier(ReadsGround(ground: $ground))
                        .onTapGesture { d.many ? closer(d.ids) : tap(d.ids) }
                }
            }
            if let rider {
                Annotation("", coordinate: rider, anchor: .center) {
                    RiderMark(name: namesRider ? L10n.tr(lang, "picker.you") : nil).allowsHitTesting(false)
                }
            }
        }
        .mapStyle(.standard(elevation: .flat, emphasis: .muted, pointsOfInterest: .excludingAll, showsTraffic: false))
        .mapControlVisibility(.hidden)
        .onMapCameraChange(frequency: .continuous) { seen = $0.rect }
        .overlay { ferries(around: drawn).environment(\.colorScheme, ground ?? scheme).allowsHitTesting(false) }
    }

    /// Apple's credit in the other corner, which names keep off too.
    private var credit: CGRect { CGRect(x: 0, y: size.height - 26, width: 104, height: 26) }

    /// Where the button is, in the map's points: names and the look's dots keep off it.
    private var covered: CGRect? {
        guard let button else { return nil }
        let font = MapFont.systemFont(ofSize: 17 * buttonUnit, weight: .bold)
        let words = (button as NSString).size(withAttributes: [.font: font])
        let (w, h) = (words.width + 2 * TerminalMapButton.side, max(words.height, WB.Metric.tapTarget))
        return CGRect(
            x: size.width - TerminalMapButton.edge - w, y: size.height - TerminalMapButton.bottom - h, width: w, height: h)
    }

    private func isOn(_ d: DrawnDot) -> Bool { content.selected.map(d.ids.contains) ?? false }

    private func isFrom(_ d: DrawnDot) -> Bool { !d.many && content.from.map(d.ids.contains) ?? false }

    private var metersPerPoint: Double? {
        guard let seen, size.width > 0 else { return nil }
        return seen.width / size.width / MKMapPointsPerMeterAtLatitude(MKMapPoint(x: seen.midX, y: seen.midY).coordinate.latitude)
    }

    private var namesRider: Bool { metersPerPoint.map { $0 < Self.namedRider } ?? false }

    /// How the map's places and names come out on screen, once it has drawn.
    private var space: TerminalMapSpace? {
        guard let seen, size.width > 0, size.height > 0, seen.width > 0 else { return nil }
        let scale = size.width / seen.width
        let grow = min(unit, Self.largestNames)
        let font = MapFont.systemFont(ofSize: 13 * grow, weight: .bold)
        return TerminalMapSpace(
            width: size.width, height: size.height,
            at: { lat, lon in
                let p = MKMapPoint(CLLocationCoordinate2D(latitude: lat, longitude: lon))
                return ((p.x - seen.minX) * scale, (p.y - seen.midY) * scale + size.height / 2)
            },
            textWidth: { ($0 as NSString).size(withAttributes: [.font: font]).width + 14 },
            textHeight: 18 * grow + 4, covered: [covered, credit].compactMap(\.self))
    }

    private var drawn: [DrawnDot] {
        space.map {
            TerminalMapLayout(lang: lang, content: content, space: $0).drawn(rider: rider.map { ($0.latitude, $0.longitude) })
        } ?? []
    }

    /// The lines, in points of the screen: on an iPhone MapKit draws its own more than twice as wide
    /// as asked. They are over the map's dots and names, so those are cut out of them.
    /// Flow: docs/flows/terminal-picker.md#draw-the-ferries
    private func ferries(around drawn: [DrawnDot]) -> some View {
        let space = space
        let color = WB.accent
        return Canvas { context, _ in
            guard let space else { return }
            var ways = Path()
            for pair in content.lines {
                guard let a = content.dots.first(where: { $0.id == pair[0] }), let b = content.dots.first(where: { $0.id == pair[1] })
                else { continue }
                let way = [[a.lat, a.lon]] + TerminalPicker.lane(from: a.id, to: b.id) + [[b.lat, b.lon]]
                ways.addLines(way.map { space.point($0[0], $0[1]) })
            }
            context.stroke(
                ways, with: .color(color), style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round, dash: [5, 6]))
            context.blendMode = .destinationOut
            for d in drawn {
                let at = space.point(d.lat, d.lon)
                context.fill(Path(ellipseIn: CGRect(origin: at, size: .zero).insetBy(dx: -radius(d), dy: -radius(d))), with: .color(.black))
                if let name = TerminalMark.nameFrame(d, at: at, in: space) {
                    context.fill(Path(roundedRect: name, cornerRadius: TerminalMark.corner), with: .color(.black))
                }
            }
            if let rider {
                let at = space.point(rider.latitude, rider.longitude)
                context.fill(
                    Path(ellipseIn: CGRect(origin: at, size: .zero).insetBy(dx: -RiderMark.radius, dy: -RiderMark.radius)),
                    with: .color(.black))
            }
        }
    }

    private func radius(_ d: DrawnDot) -> Double { d.many || isOn(d) ? 14 : !d.open ? 5 : isFrom(d) ? 10 : 8 }

    private func go(animated: Bool) {
        var at = content.dots.filter { look.ids.contains($0.id) }.map { CLLocationCoordinate2D(latitude: $0.lat, longitude: $0.lon) }
        if look.rider, let rider { at.append(rider) }
        guard let first = at.first, size.width > 0, size.height > 0 else { return }
        var box = at.reduce(MKMapRect.null) { $0.union(MKMapRect(origin: MKMapPoint($1), size: MKMapSize())) }
        let least = Self.nearest * MKMapPointsPerMeterAtLatitude(first.latitude)
        if box.width < least { box = box.insetBy(dx: (box.width - least) / 2, dy: 0) }
        let inset = min(look.ids.count > Self.many ? Self.wholeInset : Self.inset, min(size.width, size.height) / 5)
        var shown = fitted(box, inset: inset, bottom: inset)
        if let covered = covered?.insetBy(dx: -14, dy: -14) {
            let scale = size.width / shown.width
            let under = at.map { MKMapPoint($0) }.contains {
                covered.contains(CGPoint(x: ($0.x - shown.minX) * scale, y: ($0.y - shown.minY) * scale))
            }
            if under { shown = fitted(box, inset: inset, bottom: size.height - covered.minY) }
        }
        withAnimation(animated ? .easeInOut(duration: 0.42) : nil) { position = .rect(shown) }
    }

    /// The map's own shape around `box`, with this much room in points at its edges.
    private func fitted(_ box: MKMapRect, inset: Double, bottom: Double) -> MKMapRect {
        let scale = max(box.width / (size.width - 2 * inset), box.height / (size.height - inset - bottom))
        let (w, h) = (size.width * scale, size.height * scale)
        return MKMapRect(x: box.midX - w / 2, y: box.midY - h / 2 + (bottom - inset) / 2 * scale, width: w, height: h)
    }
}

/// Says which look the map gives what stands on it.
private struct ReadsGround: ViewModifier {
    @Environment(\.colorScheme) private var scheme
    @Binding var ground: ColorScheme?

    func body(content: Content) -> some View {
        content.onChange(of: scheme, initial: true) { ground = scheme }
    }
}

/// `Whole Bay` or `Near me`, over the map's corner and clear of the map's own credit.
struct TerminalMapButton: View {
    static let side = 16.0
    static let edge = 12.0
    static let bottom = 28.0

    let words: String
    let action: () -> Void

    var body: some View {
        Button(words, action: action)
            .font(.wbAction)
            .foregroundStyle(WB.accent)
            .buttonStyle(.plain)
            .padding(.horizontal, Self.side)
            .frame(minHeight: WB.Metric.tapTarget)
            .background(WB.bg, in: Capsule())
            .contentShape(Capsule())
            .padding(.trailing, Self.edge)
            .padding(.bottom, Self.bottom)
            .accessibilityHidden(true)
    }
}

/// A dot and its name, which carries its own ground over the map's colors.
private struct TerminalMark: View {
    let dot: DrawnDot
    let on: Bool
    let from: Bool

    /// From the mark's edge to its name's.
    private static let off = 36.0
    static let corner = 8.0

    /// Where the name is drawn, for a dot at this point.
    static func nameFrame(_ d: DrawnDot, at p: CGPoint, in space: TerminalMapSpace) -> CGRect? {
        let (w, h) = (space.textWidth(d.name), space.textHeight)
        let gap = off - WB.Metric.tapTarget / 2
        return switch d.side {
        case nil: nil
        case .below: CGRect(x: p.x - w / 2, y: p.y + gap, width: w, height: h)
        case .above: CGRect(x: p.x - w / 2, y: p.y - gap - h, width: w, height: h)
        case .right: CGRect(x: p.x + gap, y: p.y - h / 2, width: w, height: h)
        case .left: CGRect(x: p.x - gap - w, y: p.y - h / 2, width: w, height: h)
        }
    }

    var body: some View {
        mark
            .frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget)
            .contentShape(Rectangle())
            .overlay(alignment: alignment) { name.offset(offset) }
    }

    @ViewBuilder private var mark: some View {
        if on {
            Circle().fill(WB.accent).frame(width: 16, height: 16)
                .padding(4).background(WB.bg, in: Circle())
                .padding(2).background(WB.accent, in: Circle())
        } else if !dot.open {
            Circle().fill(WB.ink2.opacity(0.7)).frame(width: 10, height: 10)
        } else if dot.many {
            Text(String(dot.ids.count)).font(.wbZone.bold()).foregroundStyle(WB.bg)
                .frame(width: 28, height: 28).background(WB.accent, in: Circle())
        } else {
            Circle().strokeBorder(WB.accent, lineWidth: from ? 5 : 4)
                .background(WB.bg, in: Circle())
                .frame(width: from ? 20 : 16, height: from ? 20 : 16)
        }
    }

    @ViewBuilder private var name: some View {
        if dot.side != nil {
            Text(dot.name)
                .font(dot.open ? .wbZone.bold() : .wbZone)
                .foregroundStyle(on ? WB.bg : dot.open ? WB.ink : WB.ink2)
                .lineLimit(1)
                .fixedSize()
                .padding(.horizontal, 7)
                .padding(.vertical, 2)
                .background(on ? WB.accent : WB.bg, in: RoundedRectangle(cornerRadius: Self.corner))
                .allowsHitTesting(false)
        }
    }

    private var alignment: Alignment {
        switch dot.side {
        case .below, nil: .top
        case .above: .bottom
        case .right: .leading
        case .left: .trailing
        }
    }

    private var offset: CGSize {
        switch dot.side {
        case nil: .zero
        case .below: CGSize(width: 0, height: Self.off)
        case .above: CGSize(width: 0, height: -Self.off)
        case .right: CGSize(width: Self.off, height: 0)
        case .left: CGSize(width: -Self.off, height: 0)
        }
    }
}

private struct RiderMark: View {
    static let radius = 16.0
    let name: String?

    var body: some View {
        Circle().fill(WB.ink).frame(width: 12, height: 12)
            .padding(3).background(WB.bg, in: Circle())
            .padding(7).background(WB.ink.opacity(0.18), in: Circle())
            .overlay(alignment: .top) {
                if let name {
                    Text(name).font(.wbZone.bold()).foregroundStyle(WB.bg).fixedSize()
                        .padding(.horizontal, 7).padding(.vertical, 2)
                        .background(WB.ink, in: RoundedRectangle(cornerRadius: 8))
                        .offset(y: 28)
                }
            }
    }
}
