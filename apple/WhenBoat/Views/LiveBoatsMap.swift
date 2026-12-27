import MapKit
import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The bay on Apple Maps (muted, no points of interest): terminals as small
/// labelled dots, boats as WhenBoat's boat with wake tails while moving; a
/// tap shows the boat's entry in the list. LiveBoatsView fits the
/// camera to the terminals once; the rider can pan and zoom from there.
struct BayMap: View {
    let terminals: [LiveTerminal]
    let vessels: [Vessel]
    @Binding var position: MapCameraPosition
    /// Where the rider is, once they asked.
    var me: RiderPlace?
    /// A boat tapped on the map, whose entry the list shows; nil for a tap on no boat.
    var onPick: (Vessel?) -> Void = { _ in }

    /// The rider's dot, on both maps.
    static let you = Color(red: 10 / 255, green: 110 / 255, blue: 240 / 255)
    /// How far the camera is, in metres, when it centers the rider: about 25 km across on a phone. The map
    /// service then learns no more than the part of the Bay they are in.
    static let riderDistance: Double = 60_000

    /// How near a boat's middle a tap is the boat's, in points.
    private static let reach: CGFloat = 26

    var body: some View {
        MapReader { proxy in
            // Beside the map's own gestures: on the Mac they keep a plain tap gesture from hearing a click.
            map.simultaneousGesture(
                SpatialTapGesture().onEnded { tap in onPick(boat(near: tap.location, proxy)) })
        }
    }

    /// The nearest boat within reach of a tap, or nil on open water.
    private func boat(near tap: CGPoint, _ proxy: MapProxy) -> Vessel? {
        vessels.compactMap { v -> (boat: Vessel, away: CGFloat)? in
            guard let at = proxy.convert(CLLocationCoordinate2D(latitude: v.lat, longitude: v.lon), to: .local) else { return nil }
            let away = hypot(at.x - tap.x, at.y - tap.y)
            return away < Self.reach ? (v, away) : nil
        }
        .min { $0.away < $1.away }?.boat
    }

    private var map: some View {
        // Pan and zoom only: north stays up, so a boat's mark points along its heading.
        Map(position: $position, interactionModes: [.pan, .zoom]) {
            ForEach(terminals, id: \.id) { t in
                // A yard's boats crowd it, and the map hides a crowded annotation's title: its name is drawn with its dot.
                let yard = t.kind == "yard"
                Annotation(yard ? "" : t.shortName, coordinate: CLLocationCoordinate2D(latitude: t.lat, longitude: t.lon), anchor: .top) {
                    VStack(spacing: 2) {
                        Circle().fill(WB.ink2).frame(width: 7, height: 7)
                            .overlay(Circle().stroke(WB.bg, lineWidth: 1.5))
                        if yard {
                            Text(verbatim: t.shortName)
                                .font(.helvetica(fixed: 11, .medium)).foregroundStyle(WB.ink)
                                .padding(.horizontal, 5).padding(.vertical, 2)
                                .background(WB.bg.opacity(0.85), in: Capsule())
                                .offset(y: 12)
                        }
                    }
                    .offset(y: -3.5)
                }
            }
            if let me {
                Annotation("", coordinate: CLLocationCoordinate2D(latitude: me.lat, longitude: me.lon), anchor: .center) {
                    Circle().fill(Self.you).frame(width: 13, height: 13)
                        .padding(2.5).background(.white, in: Circle())
                        .padding(9).background(Self.you.opacity(0.2), in: Circle())
                        .accessibilityLabel(Text("My location"))
                }
            }
            ForEach(vessels) { v in
                Annotation(
                    v.trip != nil && v.state == "underway" ? v.name : "",
                    coordinate: CLLocationCoordinate2D(latitude: v.lat, longitude: v.lon), anchor: .center
                ) {
                    // The map's tap picks it, near misses included; VoiceOver has the action.
                    BoatMark(vessel: v)
                        .allowsHitTesting(false)
                        .accessibilityElement()
                        .accessibilityLabel(Text(verbatim: v.name))
                        .accessibilityAddTraits(.isButton)
                        .accessibilityAction { onPick(v) }
                }
            }
        }
        .mapStyle(.standard(elevation: .flat, emphasis: .muted, pointsOfInterest: .excludingAll, showsTraffic: false))
        .mapControlVisibility(.hidden)
    }

    /// The terminals' bounds with a margin.
    static func fit(_ terminals: [LiveTerminal], minSpan: Double = 0.02) -> MKCoordinateRegion {
        let lats = terminals.map(\.lat)
        let lons = terminals.map(\.lon)
        let minLat = lats.min() ?? 37.8, maxLat = lats.max() ?? 37.8
        let minLon = lons.min() ?? -122.4, maxLon = lons.max() ?? -122.4
        return MKCoordinateRegion(
            center: CLLocationCoordinate2D(latitude: (minLat + maxLat) / 2, longitude: (minLon + maxLon) / 2),
            span: MKCoordinateSpan(
                latitudeDelta: max(maxLat - minLat, minSpan) * 1.25, longitudeDelta: max(maxLon - minLon, minSpan) * 1.25))
    }
}

/// A boat: an arrow along its bearing while underway, else a dot. Blue on a sailing, grey otherwise.
private struct BoatMark: View {
    let vessel: Vessel
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let moving = vessel.state == "underway"
        // The mark faces east; heading west (bearing 180–360) it's mirrored, then turned to its heading.
        let west = vessel.bearing.map { $0 > 180 && $0 < 360 } ?? false
        let waiting = vessel.trip == nil && vessel.nextSailing != nil
        let route = vessel.routeRGB.map(routeColor) ?? WB.accent
        // A light route color (the water shuttle's yellow) gets a dark edge instead of a pale halo.
        let light = vessel.routeRGB.map(isLight) ?? false
        let fill: Color = vessel.trip != nil ? route : waiting ? WB.bg : WB.ink2.opacity(0.75)
        // The dark edge is for a light map only; on a dark one the color already stands out.
        let edge: Color = light && scheme == .light ? WB.ink : WB.bg
        let tint: Color = waiting ? route : vessel.trip != nil && light && scheme == .light ? WB.ink : fill
        HStack(spacing: 1) {
            // Wake tails behind the stern while it moves.
            VStack(alignment: .trailing, spacing: 2.5) {
                Capsule().frame(width: 7, height: 1.6)
                Capsule().frame(width: 5, height: 1.6)
                Capsule().frame(width: 8, height: 1.6)
            }
            .foregroundStyle(tint)
            .opacity(moving ? 1 : 0)
            ZStack {
                // A halo so the boat reads on any part of the map; a waiting boat is outlined in blue.
                // The halo traces the boat's outline only, and the windows are filled, so nothing shows through.
                MarkOutline(width: 6).fill(waiting ? route : vessel.trip != nil ? edge : WB.bg)
                MarkShape(part: .hull).fill(fill)
                MarkShape(part: .funnel).fill(fill)
                MarkShape(part: .windows).fill(waiting ? route : Color.black.opacity(0.45))
            }
            .frame(width: 32, height: 16)
        }
        .scaleEffect(x: west ? -1 : 1, y: 1)
        // Turned to its heading while it moves: the mark faces east (90°), or west (270°) mirrored, so it's never upside down.
        .rotationEffect(.degrees(moving ? (vessel.bearing ?? 90) - (west ? 270 : 90) : 0))
    }
}

/// 0xRRGGBB as a color.
func routeColor(_ rgb: Int) -> Color {
    Color(red: Double((rgb >> 16) & 0xFF) / 255, green: Double((rgb >> 8) & 0xFF) / 255, blue: Double(rgb & 0xFF) / 255)
}

/// Whether 0xRRGGBB is light (relative luminance above 0.55): it needs a dark edge.
private func isLight(_ rgb: Int) -> Bool {
    let lin = { (c: Int) -> Double in
        let x = Double(c) / 255
        return x <= 0.03928 ? x / 12.92 : pow((x + 0.055) / 1.055, 2.4)
    }
    return 0.2126 * lin((rgb >> 16) & 0xFF) + 0.7152 * lin((rgb >> 8) & 0xFF) + 0.0722 * lin(rgb & 0xFF) > 0.55
}

/// The hull's and funnel's outline in the mark's 100-unit grid, `width` units wide: the boat's halo.
private struct MarkOutline: Shape {
    var width: CGFloat

    func path(in rect: CGRect) -> Path {
        var hull = MarkShape(part: .hull).path(in: rect)
        hull.addPath(MarkShape(part: .funnel).path(in: rect))
        let scale = min(rect.width / 100, rect.height / 50)
        return hull.strokedPath(StrokeStyle(lineWidth: width * scale, lineJoin: .round))
    }
}

/// The sheet's handle on a phone: a tap opens it, or takes it back to part open.
struct SheetHandle: View {
    let stop: SheetStop
    /// One boat runs the route.
    let one: Bool
    let tap: () -> Void

    var body: some View {
        Button(action: tap) {
            Capsule().fill(WB.ink2).frame(width: 40, height: 5)
                .frame(maxWidth: .infinity, minHeight: 24)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(one ? Text("Boat") : Text("Boats"))
        .accessibilityValue(stop == .open ? Text("Expanded") : Text("Collapsed"))
        .accessibilityIdentifier("live-handle")
    }
}

/// A route's name over its boats, with the color they have on the map.
struct RouteHeading: View {
    let title: Text
    /// `#RRGGBB`, or nil.
    var color: String?
    /// Whose boats these are, when the list has several operators' boats.
    var `operator`: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            name
            if let name = self.operator {
                Text(verbatim: name).font(.wbFootnote).foregroundStyle(WB.ink2)
            }
        }
        .padding(.horizontal, WB.Metric.narrowGutter)
        .padding(.top, 22)
        .padding(.bottom, 4)
    }

    private var name: some View {
        HStack(spacing: 8) {
            if let hex = color, hex.count == 7, let rgb = Int(hex.dropFirst(), radix: 16) {
                RoundedRectangle(cornerRadius: 3).fill(routeColor(rgb)).frame(width: 12, height: 12)
                    .accessibilityHidden(true)
            }
            title
        }
        .wbLabelStyle()
        .accessibilityAddTraits(.isHeader)
    }
}

/// The picked boat's `✕`.
struct UnselectBoat: View {
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "xmark").font(.system(size: 13, weight: .medium)).foregroundStyle(WB.ink2)
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .keyboardShortcut(.cancelAction)
        .accessibilityLabel(Text("Unselect boat"))
        .accessibilityIdentifier("live-unselect")
    }
}

extension LiveOpening {
    /// The 2D view.
    var region: MKCoordinateRegion {
        MKCoordinateRegion(
            center: CLLocationCoordinate2D(latitude: lat, longitude: lon),
            span: MKCoordinateSpan(latitudeDelta: span.lat, longitudeDelta: span.lon))
    }
}

struct BoatRow: View {
    let selected: Bool
    @Environment(\.dynamicTypeSize) private var typeSize
    let vessel: Vessel
    let line: String
    /// The most people and bikes it carries.
    var capacity: String?
    /// Shown large on the water under this row (`BoatOnWater`), which has the picture and the capacity.
    var afloat = false

    /// Half the name's cap height: the dot's centre sits this far above the first line's baseline.
    @ScaledMetric(relativeTo: .body) private var capHalf: CGFloat = 6

    @ViewBuilder private var speed: some View {
        if vessel.state == "underway", let knots = vessel.speedKnots {
            Text("\(Int(knots.rounded())) kn").font(.wbNext).foregroundStyle(WB.ink2)
        }
    }

    /// Filled on a sailing; a ring when waiting at its terminal for the next one; grey otherwise.
    @ViewBuilder private var dot: some View {
        let route = vessel.routeRGB.map(routeColor) ?? WB.accent
        if vessel.trip != nil {
            Circle().fill(route)
        } else if vessel.nextSailing != nil {
            Circle().strokeBorder(route, lineWidth: 2)
        } else {
            Circle().fill(WB.ink2)
        }
    }

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            if !typeSize.isAccessibilitySize, !afloat {
                Image("fleet_\(vessel.hull)").resizable().scaledToFit()
                    .frame(width: 64, height: 42)
                    .accessibilityHidden(true)
            }
            VStack(alignment: .leading, spacing: 2) {
                // Beside the name's first line, also when a long name wraps.
                HStack(alignment: .firstTextBaseline, spacing: 7) {
                    dot.frame(width: 10, height: 10).accessibilityHidden(true)
                        .alignmentGuide(.firstTextBaseline) { [capHalf] in $0[VerticalAlignment.center] + capHalf }
                    Text(verbatim: vessel.name).font(.wbStop).fontWeight(.semibold).foregroundStyle(WB.ink)
                    if selected {
                        Image(systemName: "checkmark").font(.wbNext).fontWeight(.bold)
                            .foregroundStyle(WB.accent).accessibilityHidden(true)
                    }
                }
                Text(verbatim: line).font(.wbNext).foregroundStyle(WB.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                if let capacity, !afloat {
                    Text(verbatim: capacity).font(.wbFootnote).foregroundStyle(WB.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                // At the largest text sizes the speed goes under the line, which keeps the row's width.
                if typeSize.isAccessibilitySize { speed }
            }
            Spacer(minLength: 8)
            if !typeSize.isAccessibilitySize { speed }
        }
        .padding(.vertical, 10)
        .padding(.horizontal, WB.Metric.narrowGutter)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// Floating controls use glass over the map. The list keeps its own background for reading.
extension View {
    @ViewBuilder func bayControl(in shape: some Shape, interactive: Bool = false) -> some View {
        if #available(iOS 26, macOS 26, *) {
            let glass = Glass.regular.tint(WB.bg.opacity(0.36))
            glassEffect(interactive ? glass.interactive() : glass, in: shape)
        } else {
            background(WB.bg, in: shape)
                .shadow(color: .black.opacity(0.2), radius: 6, y: 1)
        }
    }
}

/// A round button over the map, as tall as the choice of map beside it.
struct MapIconButton: View {
    static let size: CGFloat = 50

    let symbol: String
    let label: Text
    /// It stays on until the next tap.
    var on = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: symbol).font(.system(size: 19, weight: .medium)).foregroundStyle(on ? WB.bg : .primary)
                .frame(width: Self.size, height: Self.size)
                .background { if on { Circle().fill(WB.accent).padding(3) } }
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .bayControl(in: Circle(), interactive: true)
        .accessibilityLabel(label)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// Keeps the 3D map on the picked boat: a drag then turns the map around it.
struct KeepOnBoat: View {
    let stage: BayStage
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let on = stage.scene.pinned
        if stage.scene.picked != nil {
            MapIconButton(symbol: on ? "pin.fill" : "pin", label: Text("Keep the view on this boat"), on: on) {
                stage.keep(!on, animated: !reduceMotion)
            }
            .accessibilityIdentifier("bay-keep")
            .wbPops()
        }
    }
}

/// The boats in the panel, under their routes when there is more than one route.
struct BoatList: View {
    let boats: [Vessel]
    /// Names the operators.
    let doc: VesselsDoc?
    /// Under route headings.
    let grouped: Bool
    /// One boat runs the route: it is the panel's title, not a row.
    let one: Bool
    let picked: String?
    let line: (Vessel) -> String
    let unpick: () -> Void
    let pick: (Vessel) -> Void
    @Environment(AppModel.self) private var model

    var body: some View {
        if grouped {
            let (routes, events, idle) = LiveBoatsList.byRoute(boats, operators: doc?.operators ?? [])
            ForEach(routes) { r in
                RouteHeading(title: Text(verbatim: "\(r.name) (\(r.boats.count))"), color: r.color, operator: r.operator)
                ForEach(r.boats) { row($0) }
            }
            ForEach(events, id: \.operator) { group in
                RouteHeading(title: Text("Special events (\(group.boats.count))"), operator: group.operator)
                ForEach(group.boats) { row($0) }
            }
            ForEach(idle, id: \.operator) { group in
                RouteHeading(title: Text("Not in service (\(group.boats.count))"), operator: group.operator)
                ForEach(group.boats) { row($0) }
            }
        } else if !one {
            ForEach(boats) { row($0) }
        }
        if boats.isEmpty {
            (one ? Text("The boat isn’t reporting right now.") : Text("No boats are reporting right now."))
                .font(.wbFootnote).foregroundStyle(WB.ink2)
                .padding(.horizontal, WB.Metric.narrowGutter)
                .padding(.top, 16)
        }
    }

    private func row(_ v: Vessel) -> some View {
        let marked = v.id == picked
        let facts = v.words(lang: model.lang)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 0) {
                Button {
                    if marked { unpick() } else { pick(v) }
                } label: {
                    BoatRow(selected: marked, vessel: v, line: line(v), capacity: facts?.line, afloat: marked && facts != nil)
                }
                .buttonStyle(.plain)
                .accessibilityHint(marked ? Text("Unselect boat") : Text("Shows it on the map"))
                .accessibilityAddTraits(marked ? .isSelected : [])
                if marked {
                    UnselectBoat(action: unpick)
                }
            }
            // Above the facts, which can be taller than the part-open sheet.
            if marked { ShareBoatButton(vessel: v, terminals: doc?.terminals ?? []).padding(.bottom, 12) }
            if marked, let facts { BoatOnWater(hull: v.hull, facts: facts).padding(.bottom, 12) }
        }
        .overlay(alignment: .bottom) {
            Rectangle().fill(WB.rule).frame(height: 1).padding(.horizontal, WB.Metric.narrowGutter)
        }
        .background(marked ? WB.panel : .clear)
        .id(v.id)
    }
}
