import MapKit
import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The Live boats tab: where the operator's boats are now (`VesselsDoc`), on a
/// map of the bay that fills the tab, with the list over it (a sidebar on iPad
/// and the Mac, a sheet along the bottom on iPhone). It polls only while the tab is on screen
/// and the app is active. Positions are shown, never used: the answer still
/// comes from the timetable.
struct LiveBoatsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var phase
    @State private var doc: VesselsDoc?
    @State private var fetchedAt: Date?
    @State private var loaded = false
    /// When the last poll finished, success or not: the status's age is read against it, so it moves on every poll.
    @State private var polledAt: Date?
    @State private var inFlight = false
    #if os(macOS)
    @State private var windowVisible = false
    private var onScreen: Bool { phase == .active && windowVisible }
    #else
    private var onScreen: Bool { phase == .active }
    #endif

    /// `defaults` is where the app keeps its settings (demo mode has its own), and the map's view with them.
    /// `scope` narrows the map and the list to one route's docks and boats (Woodstock).
    init(defaults: UserDefaults, scope: LiveBoatsScope? = nil) {
        _savedView = AppStorage(wrappedValue: "", LiveBoatsList.viewKey, store: defaults)
        self.scope = scope
    }

    private let scope: LiveBoatsScope?
    @Environment(\.terminalLabels) private var labels

    /// The terminals drawn and fitted: all of them, or the scope's, under the app's own names for them.
    private func terminals(_ d: VesselsDoc) -> [LiveTerminal] {
        (scope?.terminals(d.terminals) ?? d.terminals).map { t in
            var t = t
            if let label = labels[t.id] { t.shortName = label }
            return t
        }
    }

    private func vessels(_ d: VesselsDoc) -> [Vessel] { scope?.boats(d.vessels) ?? d.vessels }

    /// The default view: the whole bay, or the scope's docks.
    private func fit(_ d: VesselsDoc) -> MKCoordinateRegion {
        BayMap.fit(terminals(d), minSpan: scope == nil ? 0.02 : 0.012)
    }

    private static let poll: Duration = .seconds(15)
    /// A document older than this is dropped when the API stops answering.
    private static let keep: TimeInterval = 120

    private var region: String { model.state?.board.region ?? "sfbay" }
    private var zone: String { model.state?.board.timeZone ?? "America/Los_Angeles" }

    @Environment(\.horizontalSizeClass) private var size
    @State private var position: MapCameraPosition = .automatic
    @State private var fitted = false
    /// The camera's height now, and when the whole bay was first fitted (the default view).
    @State private var cameraDistance: Double = 120_000
    @State private var bayDistance: Double?
    /// The rider has their own view of the map (they moved it, or picked a boat); kept for the next visit.
    @State private var own = false
    @State private var picking = false
    @AppStorage private var savedView: String
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// Counts taps on the map's boats: each one scrolls to the entry, the marked boat again included.
    @State private var showEntry = 0
    /// The phone's sheet: part open over the map, or most of the way up.
    @State private var expanded = false
    /// The boat whose entry is marked: picked on the map or in the list.
    @State private var picked: String?

    /// The list's width as a sidebar (iPad, Mac).
    private static let sidebarWidth: CGFloat = 380

    /// A sidebar beside the map on iPad and the Mac; a sheet along the bottom on iPhone.
    private var sidebar: Bool {
        #if os(macOS)
        true
        #else
        size == .regular
        #endif
    }

    var body: some View {
        GeometryReader { geo in
            let sheetHeight = geo.size.height * (expanded ? 0.8 : 0.42)
            ZStack(alignment: sidebar ? .topLeading : .bottom) {
                Group {
                    if let d = doc, !terminals(d).isEmpty {
                        BayMap(terminals: terminals(d), vessels: d.isLive ? vessels(d) : [], position: $position) { v in
                            picked = v.id
                            expanded = true
                            showEntry += 1
                        }
                        .onMapCameraChange(frequency: .onEnd) { context in
                            cameraDistance = context.camera.distance
                            if fitted, !own, bayDistance == nil { bayDistance = context.camera.distance }
                            // The rider's own moves (a gesture, or a boat they picked) are their view, kept for next time.
                            if position.positionedByUser || picking {
                                picking = false
                                own = true
                                let c = context.camera.centerCoordinate
                                savedView = "\(c.latitude),\(c.longitude),\(context.camera.distance)"
                            }
                        }
                        .overlay(alignment: .topTrailing) {
                            // Back to the whole bay, once the rider has their own view.
                            if own {
                                Button(scope == nil ? String(localized: "Whole bay") : String(localized: "Both docks")) {
                                    own = false
                                    picking = false
                                    savedView = ""
                                    move(.easeInOut(duration: 0.4)) { position = .region(fit(d)) }
                                }
                                .font(.wbAction)
                                .foregroundStyle(WB.accent)
                                .padding(.horizontal, 14)
                                .padding(.vertical, 10)
                                .background(WB.bg, in: Capsule())
                                .shadow(color: .black.opacity(0.2), radius: 6, y: 1)
                                .buttonStyle(.plain)
                                .padding(16)
                            }
                        }
                    } else {
                        WB.panel
                    }
                }
                // The map fills the area; the bay is fitted to what the list leaves visible.
                .safeAreaPadding(sidebar ? .leading : .bottom, sidebar ? Self.sidebarWidth + 16 : sheetHeight)
                .accessibilityElement(children: .contain)
                .accessibilityLabel(Text("Map of the bay with each boat’s position"))

                panel
                    .frame(width: sidebar ? Self.sidebarWidth : nil, height: sidebar ? nil : sheetHeight)
                    .frame(maxHeight: sidebar ? .infinity : nil, alignment: .top)
                    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: sidebar ? 16 : 20, style: .continuous))
                    .clipShape(RoundedRectangle(cornerRadius: sidebar ? 16 : 20, style: .continuous))
                    .shadow(color: .black.opacity(0.18), radius: 12, y: 2)
                    .padding(sidebar ? 16 : 0)
                    .animation(reduceMotion ? nil : .snappy, value: expanded)
            }
        }
        .background(WB.panel)
        .onChange(of: savedView) { _, view in
            // The kept view was removed elsewhere (Settings, Reset): the whole bay again.
            guard view.isEmpty, own else { return }
            own = false
            picking = false
            // With no terminals to fit now, the bay is fitted when they next arrive.
            if let d = doc, !terminals(d).isEmpty { position = .region(fit(d)) } else { fitted = false }
        }
        .onChange(of: doc?.terminals.count ?? 0) { _, n in
            // The bay is fitted once, when the terminals first arrive; the rider pans and zooms from there.
            guard n > 0, !fitted, let d = doc else { return }
            // The rider's last view if they had one, else the whole bay.
            let parts = savedView.split(separator: ",").compactMap { Double($0) }
            if parts.count == 3 {
                own = true
                cameraDistance = parts[2]
                position = .camera(
                    MapCamera(centerCoordinate: CLLocationCoordinate2D(latitude: parts[0], longitude: parts[1]), distance: parts[2]))
            } else {
                position = .region(fit(d))
            }
            fitted = true
        }
        #if os(macOS)
        // A minimized or closed window leaves the app active: the window itself says whether the tab is seen.
        .background(WindowVisibility { windowVisible = $0 })
        #endif
        .task(id: onScreen) {
            guard onScreen else { return }
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: Self.poll)
            }
        }
    }

    private var panel: some View {
        VStack(alignment: .leading, spacing: 0) {
            if !sidebar {
                Button {
                    expanded.toggle()
                } label: {
                    Capsule().fill(WB.rule).frame(width: 40, height: 5)
                        .frame(maxWidth: .infinity, minHeight: 24)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text("Boats"))
                .accessibilityValue(expanded ? Text("Expanded") : Text("Collapsed"))
            }
            header
            ScrollViewReader { reader in
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        if let d = doc, d.isLive { list(d) }
                        VStack(alignment: .leading, spacing: 6) {
                            Text("Where each boat last reported. Your answer still comes from the timetable.")
                            if let a = doc?.attribution { Text(verbatim: a) }
                        }
                        .font(.wbFootnote).foregroundStyle(WB.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.horizontal, WB.Metric.narrowGutter)
                        .padding(.vertical, 20)
                    }
                }
                .refreshable {
                    // A pull during a poll waits for that poll's answer, then asks again.
                    while inFlight, !Task.isCancelled { try? await Task.sleep(for: .milliseconds(100)) }
                    guard !Task.isCancelled else { return }
                    await load()
                }
                .onChange(of: showEntry) {
                    guard let id = picked else { return }
                    move(.default) { reader.scrollTo(id, anchor: .center) }
                }
            }
        }
    }

    /// Moves the map or the list: at once with Reduce Motion, to the same place.
    private func move(_ animation: Animation, _ change: () -> Void) {
        if reduceMotion { change() } else { withAnimation(animation, change) }
    }

    /// Centres a boat picked in the list.
    private func focus(_ v: Vessel) {
        // From the whole bay (or near it) a pick zooms in a bit; a rider already zoomed in keeps
        // their zoom and the boat is only centred.
        // Two docks are already a close view: there a pick only centres.
        let zoomedIn = scope != nil || (bayDistance.map { cameraDistance < $0 * 0.7 } ?? own)
        picking = true
        let distance = zoomedIn ? cameraDistance : (bayDistance ?? 120_000) * 0.18
        move(.easeInOut(duration: 0.6)) {
            position = .camera(
                MapCamera(centerCoordinate: CLLocationCoordinate2D(latitude: v.lat, longitude: v.lon), distance: distance))
        }
    }

    private func load() async {
        // One request at a time, so an older answer never lands after a newer one; demo mode never asks the API.
        guard !inFlight, !model.config.demo else {
            loaded = true
            return
        }
        inFlight = true
        defer { inFlight = false }
        let got = await VesselsClient.fetch(base: model.config.apiBase, region: region)
        let now = model.config.clock.now()
        polledAt = now
        if let got {
            doc = got
            fetchedAt = now
        } else if let at = fetchedAt, now.timeIntervalSince(at) > Self.keep {
            doc = nil
        }
        loaded = true
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Live boats")
                .font(.wbStop).fontWeight(.semibold).foregroundStyle(WB.ink)
                .accessibilityAddTraits(.isHeader)
            HStack(spacing: 8) {
                if doc?.isLive == true {
                    Circle().fill(WB.accent).frame(width: 8, height: 8).accessibilityHidden(true)
                }
                status.font(.wbNext).foregroundStyle(WB.ink2)
            }
        }
        .padding(.horizontal, WB.Metric.narrowGutter)
        .padding(.top, sidebar ? 16 : 4)
        .padding(.bottom, 8)
    }

    private var status: Text {
        guard let d = doc else {
            return loaded ? Text("Live boat positions aren’t available right now.") : Text(verbatim: "")
        }
        switch d.status {
        case "off": return Text("Live boat positions aren’t available for this region.")
        case "live":
            guard let observed = d.observedAt.flatMap(WBTime.parse) else { return Text("Live") }
            let ago = max(0, Int((polledAt ?? model.config.clock.now()).timeIntervalSince(observed)))
            if ago < 60 { return Text("Live · updated \(ago) s ago") }
            return Text("Live · updated \(clock(observed))")
        default: return Text("Live boat positions aren’t available right now.")
        }
    }

    private func clock(_ date: Date) -> String { WBTime.clock(date, zone, model.settings.clockStyle) }

    @ViewBuilder private func list(_ d: VesselsDoc) -> some View {
        let names = Dictionary(d.terminals.map { ($0.id, labels[$0.id] ?? $0.shortName) }, uniquingKeysWith: { a, _ in a })
        let name: (String?) -> String? = { $0.flatMap { names[$0] } }
        let time: (String?) -> String? = { $0.flatMap(WBTime.parse).map(clock) }
        let shown = vessels(d)
        if scope != nil {
            // One route: its boats, with no route headings.
            ForEach(shown) { v in row(v, words(VesselLine.of(v, name: name, time: time))) }
        } else {
            let (routes, idle) = LiveBoatsList.byRoute(shown)
            ForEach(routes) { r in
                group(Text(verbatim: "\(r.name) (\(r.boats.count))"), color: r.color)
                ForEach(r.boats) { v in row(v, words(VesselLine.of(v, name: name, time: time))) }
            }
            if !idle.isEmpty {
                group(Text("Not in service (\(idle.count))"))
                ForEach(idle) { v in row(v, words(VesselLine.of(v, name: name, time: time))) }
            }
        }
        if shown.isEmpty {
            Text("No boats are reporting right now.")
                .font(.wbFootnote).foregroundStyle(WB.ink2)
                .padding(.horizontal, WB.Metric.narrowGutter)
                .padding(.top, 16)
        }
    }

    private func row(_ v: Vessel, _ line: String) -> some View {
        Button {
            picked = v.id
            showEntry += 1
            focus(v)
        } label: {
            BoatRow(vessel: v, line: line)
                .background(v.id == picked ? WB.accent.opacity(0.12) : .clear)
        }
        .buttonStyle(.plain)
        .id(v.id)
        .accessibilityHint(Text("Shows it on the map"))
    }

    private func group(_ title: Text, color: String? = nil) -> some View {
        HStack(spacing: 8) {
            // The route's color, as its boats have on the map.
            if let hex = color, hex.count == 7, let rgb = Int(hex.dropFirst(), radix: 16) {
                RoundedRectangle(cornerRadius: 3).fill(routeColor(rgb)).frame(width: 12, height: 12)
                    .accessibilityHidden(true)
            }
            title
        }
        .wbLabelStyle()
        .accessibilityAddTraits(.isHeader)
        .padding(.horizontal, WB.Metric.narrowGutter)
        .padding(.top, 22)
        .padding(.bottom, 4)
    }

    private func words(_ line: VesselLine) -> String {
        switch line {
        case .dockedLeaves(let at, let time, let to): String(localized: "At \(at) · leaves \(time) for \(to)")
        case .dockedTo(let at, let to): String(localized: "At \(at) · going to \(to)")
        case .arrived(let at): String(localized: "Arrived at \(at)")
        case .toVia(let to, let next, let time): String(localized: "To \(to) · next \(next), due \(time)")
        case .toDue(let to, let time): String(localized: "To \(to) · due \(time)")
        case .to(let to): String(localized: "To \(to)")
        case .idleAt(let at): String(localized: "Docked at \(at)")
        case .waiting(let at, let time, let to): String(localized: "At \(at) · next sailing from here \(time) to \(to)")
        case .idle: String(localized: "Not on a sailing")
        }
    }
}

private struct BoatRow: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let vessel: Vessel
    let line: String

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
            Circle().fill(WB.rule)
        }
    }

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            if !typeSize.isAccessibilitySize {
                Image("fleet_\(vessel.hull)").resizable().scaledToFit()
                    .frame(width: 64, height: 42)
                    .accessibilityHidden(true)
            }
            VStack(alignment: .leading, spacing: 2) {
                // Beside the name's first line, also when a long name wraps.
                HStack(alignment: .firstTextBaseline, spacing: 7) {
                    dot.frame(width: 10, height: 10).accessibilityHidden(true)
                        .alignmentGuide(.firstTextBaseline) { $0[VerticalAlignment.center] + capHalf }
                    Text(verbatim: vessel.name).font(.wbStop).fontWeight(.semibold).foregroundStyle(WB.ink)
                }
                Text(verbatim: line).font(.wbNext).foregroundStyle(WB.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                // At the largest text sizes the speed goes under the line, which keeps the row's width.
                if typeSize.isAccessibilitySize { speed }
            }
            Spacer(minLength: 8)
            if !typeSize.isAccessibilitySize { speed }
        }
        .padding(.vertical, 10)
        .padding(.horizontal, WB.Metric.narrowGutter)
        .overlay(alignment: .bottom) {
            Rectangle().fill(WB.rule).frame(height: 1).padding(.horizontal, WB.Metric.narrowGutter)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// The bay on Apple Maps (muted, no points of interest): terminals as small
/// labelled dots, boats as WhenBoat's boat with wake tails while moving; a
/// tap shows the boat's entry in the list. LiveBoatsView fits the
/// camera to the terminals once; the rider can pan and zoom from there.
private struct BayMap: View {
    let terminals: [LiveTerminal]
    let vessels: [Vessel]
    @Binding var position: MapCameraPosition
    /// A boat tapped on the map: the list shows its entry.
    var onPick: (Vessel) -> Void = { _ in }

    var body: some View {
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
            ForEach(vessels) { v in
                Annotation(
                    v.trip != nil && v.state == "underway" ? v.name : "",
                    coordinate: CLLocationCoordinate2D(latitude: v.lat, longitude: v.lon), anchor: .center
                ) {
                    Button {
                        onPick(v)
                    } label: {
                        BoatMark(vessel: v)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(Text(verbatim: v.name))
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
private func routeColor(_ rgb: Int) -> Color {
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
