import MapKit
import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The Live boats tab: where the operator's boats are now (`VesselsDoc`), on a
/// map of the bay that fills the tab, with the list over it (a sidebar on iPad
/// and the Mac, a sheet along the bottom on iPhone). iPhone and iPad open
/// the miniature Bay (`BayView`), with the 2D map one tap away and
/// in its place if it can't be drawn. It polls only while the tab is on screen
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
        #if os(iOS)
        _bay = State(initialValue: BayStage(home: scope == nil ? .bay : .estuary))
        #endif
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
    /// The phone's sheet: where it rests, and its height while a finger drags it.
    @State private var stop = SheetStop.part
    @State private var dragged: CGFloat?
    /// True while that finger is down: it goes back by itself, even when the system cancels the drag.
    @GestureState private var dragging = false
    /// A finger is scrolling the list.
    @State private var browsing = false
    /// The boat whose entry is marked: picked on the map or in the list.
    @State private var picked: String?

    #if os(iOS)
    @State private var bay: BayStage
    /// The rider chose the 2D map.
    @State private var flat = false
    /// The buttons over the map, in the tab's coordinates.
    @State private var controls = CGRect.zero
    nonisolated private static let space = "live-boats"
    /// There is a miniature Bay to show from the first live report, unless it can't be drawn.
    private var canBeSolid: Bool { !bay.failed && (doc?.isLive == true || bay.opened) }
    /// Whether it is the map on screen.
    private var solid: Bool { canBeSolid && !flat }
    #else
    private let solid = false
    #endif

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
            let sheetHeight = geo.size.height * stop.share
            // The map is always framed above the part-open sheet, so it stays still as the sheet moves.
            let framed = geo.size.height * SheetStop.part.share
            ZStack(alignment: sidebar ? .topLeading : .bottom) {
                Group {
                    if solid {
                        #if os(iOS)
                        miniature(geo, framed: framed, sheet: dragged ?? sheetHeight)
                        #endif
                    } else {
                        flatMap(sheet: framed)
                    }
                }
                // Moving the map takes the sheet out of the way.
                .simultaneousGesture(DragGesture(minimumDistance: 10).onChanged { _ in rest(.low) }, including: sidebar ? .subviews : .all)

                panel(in: geo.size.height)
                    .frame(width: sidebar ? Self.sidebarWidth : nil, height: sidebar ? nil : dragged ?? sheetHeight)
                    .frame(maxHeight: sidebar ? .infinity : nil, alignment: .top)
                    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: sidebar ? 16 : 20, style: .continuous))
                    .clipShape(RoundedRectangle(cornerRadius: sidebar ? 16 : 20, style: .continuous))
                    .shadow(color: .black.opacity(0.18), radius: 12, y: 2)
                    .padding(sidebar ? 16 : 0)
            }
            .overlay(alignment: sidebar ? .topTrailing : .topLeading) { mapButtons }
            #if os(iOS)
            .coordinateSpace(.named(Self.space))
            #endif
        }
        .background(WB.panel)
        .onChange(of: dragging) { if !dragging, dragged != nil { withAnimation(settle) { dragged = nil } } }
        #if os(iOS)
        .onChange(of: doc) { showBoats() }
        .onChange(of: flat) { showBoats() }
        .onChange(of: model.liveBoatsResets) {
            flat = false
            bay.reset(animated: false)
        }
        // Turning motion off stops what is moving.
        .onChange(of: reduceMotion || !model.settings.waveMotion) { _, still in
            if still { bay.change { $0.calm(camera: reduceMotion) } }
        }
        .onChange(of: reduceMotion) { if reduceMotion { bay.change { $0.calm(camera: true) } } }
        .onChange(of: phase) { if phase != .active { bay.change { $0.pause() } } }
        #endif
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

    /// The 2D map; the panel's color until there are terminals to fit.
    private func flatMap(sheet: CGFloat) -> some View {
        Group {
            if let d = doc, !terminals(d).isEmpty {
                BayMap(terminals: terminals(d), vessels: d.isLive ? vessels(d) : [], position: $position) { v in
                    picked = v.id
                    rest(.part)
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
            } else {
                WB.panel
            }
        }
        // The map fills the area; the bay is fitted to what the list leaves visible.
        .safeAreaPadding(sidebar ? .leading : .bottom, sidebar ? Self.sidebarWidth + 16 : sheet)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text("Map of the bay with each boat’s position"))
    }

    /// Back to the whole bay (once the rider has their own view of the 2D map), and the choice of map.
    private var mapButtons: some View {
        // Stacked when the list leaves too little room for both.
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) { mapButtonPair }
            VStack(alignment: sidebar ? .trailing : .leading, spacing: 8) { mapButtonPair }
        }
        #if os(iOS)
        .onGeometryChange(for: CGRect.self, of: { $0.frame(in: .named(Self.space)) }, action: { controls = $0 })
        #endif
        .padding(sidebar ? 16 : 12)
        .padding(.leading, sidebar ? Self.sidebarWidth + 16 : 0)
    }

    @ViewBuilder private var mapButtonPair: some View {
        if sidebar { wholeBay }
        #if os(iOS)
        if canBeSolid { BayChoice(flat: $flat) }
        #endif
        if !sidebar { wholeBay }
    }

    @ViewBuilder private var wholeBay: some View {
        if solid || (own && doc.map { !terminals($0).isEmpty } == true) {
            Button(scope == nil ? String(localized: "Whole bay") : String(localized: "Both docks")) {
                #if os(iOS)
                if solid {
                    bay.reset(animated: !reduceMotion)
                    return
                }
                #endif
                own = false
                picking = false
                savedView = ""
                if let d = doc { move(.easeInOut(duration: 0.4)) { position = .region(fit(d)) } }
            }
            .font(.wbAction)
            .foregroundStyle(WB.accent)
            .padding(.horizontal, 14)
            .frame(minHeight: 44)
            .background(WB.bg, in: Capsule())
            .shadow(color: .black.opacity(0.2), radius: 6, y: 1)
            .buttonStyle(.plain)
        }
    }

    #if os(iOS)
    /// The miniature Bay, under the list and the system's bars, framed in what they leave.
    private func miniature(_ geo: GeometryProxy, framed: CGFloat, sheet: CGFloat) -> some View {
        var covered = geo.safeAreaInsets
        if sidebar { covered.leading += Self.sidebarWidth + 16 } else { covered.bottom += framed }
        return BayView(
            stage: bay, covered: covered, cover: geo.safeAreaInsets.bottom + (sidebar ? 0 : sheet),
            controls: controls.offsetBy(dx: geo.safeAreaInsets.leading, dy: geo.safeAreaInsets.top)
        ) { id in
            picked = id
            rest(.part)
            showEntry += 1
            bay.focus(id, animated: !reduceMotion)
        }
        .ignoresSafeArea()
    }

    /// The report, with only the scope's docks and boats.
    private var scoped: VesselsDoc? {
        doc.map { d in
            var d = d
            (d.terminals, d.vessels) = (terminals(d), vessels(d))
            return d
        }
    }

    /// The last report's boats, on the miniature Bay.
    private func showBoats() {
        if !flat { bay.show(scoped, picked: picked, animated: !reduceMotion && model.settings.waveMotion) }
    }
    #endif

    /// Dragging the sheet's top resizes it: it follows the finger, then rests at the nearest stop.
    private func resize(in height: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 6, coordinateSpace: .global)
            .updating($dragging) { _, down, _ in down = true }
            .onChanged { drag in
                dragged = SheetStop.height(from: stop, dragged: drag.translation.height, in: height)
            }
            .onEnded { drag in
                withAnimation(settle) {
                    stop = .nearest(to: stop.share - drag.predictedEndTranslation.height / height)
                    dragged = nil
                }
            }
    }

    private var settle: Animation? { reduceMotion ? nil : .snappy }

    /// Moves the phone's sheet to a stop.
    private func rest(_ at: SheetStop) {
        guard !sidebar, stop != at else { return }
        withAnimation(settle) { stop = at }
    }

    private func panel(in height: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            top.highPriorityGesture(resize(in: height), including: sidebar ? .subviews : .all)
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
                // Browsing the list opens it.
                .onScrollPhaseChange { _, phase in browsing = phase == .interacting }
                .onScrollGeometryChange(
                    for: CGFloat.self, of: { $0.contentOffset.y + $0.contentInsets.top },
                    action: { from, to in
                        if browsing, to > from, to > 8 { rest(.open) }
                    }
                )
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

    /// The handle and the title: what a finger drags to resize the sheet.
    private var top: some View {
        VStack(alignment: .leading, spacing: 0) {
            if !sidebar {
                SheetHandle(stop: stop) { rest(stop.tapped) }
            }
            header
        }
        .contentShape(Rectangle())
    }

    /// Moves the map or the list: at once with Reduce Motion, to the same place.
    private func move(_ animation: Animation, _ change: () -> Void) {
        if reduceMotion { change() } else { withAnimation(animation, change) }
    }

    /// Centres a boat picked in the list.
    private func focus(_ v: Vessel) {
        if !sidebar {
            // Room for both the boat and its entry.
            rest(.part)
            showEntry += 1
        }
        #if os(iOS)
        if solid, bay.shows(v.id) {
            bay.focus(v.id, animated: !reduceMotion)
            return
        }
        // A boat past the edge of the 3D map is shown on the 2D one.
        if solid { flat = true }
        #endif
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

}

extension LiveBoatsView {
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
}

extension LiveBoatsView {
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
