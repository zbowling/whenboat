import MapKit
import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The Live boats tab: where the operator's boats are now (`VesselsDoc`), on a
/// map of the bay that fills the tab, with the list over it (a sidebar where
/// there is room beside the map, else a sheet along the bottom). iPhone and iPad open
/// the miniature Bay (`BayView`), with the 2D map one tap away and
/// in its place if it can't be drawn. It polls only while the tab is on screen
/// and the app is active. Positions are shown, never used: the answer still
/// comes from the timetable. Rules: docs/flows/live-boats.md.
struct LiveBoatsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var phase
    @State private var doc: VesselsDoc?
    /// When it came.
    @State private var fetchedAt: Date?
    /// The rider came back to a report too old to show, and the answer to a newer request hasn't come.
    @State private var late = false
    @State private var loaded = false
    /// When the next poll is due.
    @State private var nextAt: Date?
    @State private var inFlight = false
    #if os(macOS)
    @State private var windowVisible = false
    private var onScreen: Bool { phase == .active && windowVisible }
    #else
    private var onScreen: Bool { phase == .active }
    #endif

    /// `defaults` is where the app keeps its settings (demo mode has its own), and the map's view with them.
    /// `api` has newer 3D models; nil in demo mode. `scope` narrows the map and the list to one route's docks and boats (Woodstock).
    init(defaults: UserDefaults, api: URL?, scope: LiveBoatsScope? = nil) {
        _savedView = AppStorage(wrappedValue: "", LiveBoatsList.viewKey, store: defaults)
        self.scope = scope
        _bay = State(initialValue: BayStage(home: scope == nil ? .bay : .estuary, api: api))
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

    /// One route with at most one boat out: the panel is that boat, and a list only when another joins it.
    private var one: Bool { scope != nil && reported.count < 2 }
    /// The boats in a live report; nil without one.
    private var live: [Vessel]? { doc.flatMap { $0.isLive ? vessels($0) : nil } }
    private var reported: [Vessel] { live ?? [] }
    private var mapLabel: Text {
        one ? Text("Map of the estuary with the boat’s position") : Text("Map of the bay with each boat’s position")
    }

    /// The default view: the whole bay, or the scope's docks.
    private func fit(_ d: VesselsDoc) -> MKCoordinateRegion {
        BayMap.fit(terminals(d), minSpan: scope == nil ? 0.02 : 0.012)
    }

    /// The last report is too old to show (`LivePoll.keeps`).
    private var tooOld: Bool {
        fetchedAt.map { !LivePoll.keeps(fetchedAt: $0, observedAt: doc?.newest, now: model.config.clock.now()) } ?? false
    }

    private var region: String { model.state?.board.region ?? "sfbay" }
    private var zone: String { model.state?.board.timeZone ?? "America/Los_Angeles" }

    @Environment(\.horizontalSizeClass) private var size
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var position: MapCameraPosition = .automatic
    @State private var fitted = false
    /// The camera's height now, and when the whole bay was first fitted (the default view).
    @State private var cameraDistance: Double = 120_000
    @State private var bayDistance: Double?
    /// The rider has their own view of the map (they moved it, or picked a boat); kept for the next visit.
    @State private var own = false
    @State private var picking = false
    /// The 2D map opened near the rider or was centered on them: no view near them is saved until they pick a boat or the whole bay.
    @State private var nearMe = false
    /// What the maps opened on, once the rider's place is known: them and their dock.
    @State private var opening: LiveOpening?
    /// The 2D map may open near the rider: not after `Whole bay` or a pick, until the tab opens again.
    @State private var opens = true
    /// The rider moved the 2D map since then.
    @State private var moved = false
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

    @State private var bay: BayStage
    /// The rider chose the 2D map.
    @State private var flat = false
    /// The buttons over the map, in the tab's coordinates.
    @State private var controls = CGRect.zero
    nonisolated private static let space = "live-boats"
    /// There is a miniature Bay to show from the first live report, unless it can't be drawn.
    private var canBeSolid: Bool { AppContent.settings.bay3d && !bay.failed && (doc?.isLive == true || bay.opened) }
    /// Whether it is the map on screen.
    private var solid: Bool { canBeSolid && !flat }

    /// The height of what scrolls in the panel, which one boat's card is no taller than.
    @State private var scrolled: CGFloat?
    /// Whether the tab is `sidebarFrom` wide now.
    @State private var wide = true
    @State private var band = TopBand.none

    /// A sidebar beside the map on a wide screen (iPad, the Mac, an unfolded iPhone on its side); a sheet
    /// along the bottom on a narrower one (iPhone, an unfolded iPhone held upright, a narrow iPad window).
    private var sidebar: Bool {
        #if os(macOS)
        true
        #else
        size == .regular && wide
        #endif
    }

    var body: some View {
        GeometryReader { geo in
            // One route's sheet keeps its shorter stop when a second boat joins, so the map never shifts.
            let sheetHeight = geo.size.height * stop.share(one: scope != nil)
            // The map is always framed above the part-open sheet, so it stays still as the sheet moves.
            let framed = geo.size.height * SheetStop.part.share(one: scope != nil)
            ZStack(alignment: sidebar ? .topLeading : .bottom) {
                Group {
                    if solid {
                        miniature(geo, framed: framed, sheet: dragged ?? sheetHeight)
                    } else {
                        flatMap(sheet: framed)
                    }
                }
                // Moving the map takes the sheet out of the way.
                .simultaneousGesture(DragGesture(minimumDistance: 10).onChanged { _ in rest(.low) }, including: sidebar ? .subviews : .all)

                // The sheet runs on under the tab bar to the screen's edge, at every stop.
                let under = sidebar ? 0 : geo.safeAreaInsets.bottom
                let edge = Self.edge(sidebar: sidebar)
                panel(in: geo.size.height, under: under)
                    .frame(width: sidebar ? Self.sidebarWidth : nil, height: sidebar ? nil : (dragged ?? sheetHeight) + under)
                    .frame(maxHeight: sidebar && !one ? .infinity : nil, alignment: .top)
                    .background(WB.bg, in: edge)
                    .clipShape(edge)
                    .shadow(color: .black.opacity(0.18), radius: 12, y: 2)
                    .padding(sidebar ? 16 : 0)
                    .padding(.bottom, -under)
            }
            .overlay(alignment: sidebar ? .topTrailing : .topLeading) { mapButtons }
            .coordinateSpace(.named(Self.space))
        }
        .background(WB.panel).modifier(SharesBoats()).environment(bay).readsTopBand($band)
        .onGeometryChange(for: Bool.self, of: { $0.size.width >= Self.sidebarFrom }, action: { wide = $0 })
        .onChange(of: dragging) { if !dragging, dragged != nil { withAnimation(settle) { dragged = nil } } }
        .onChange(of: doc) { showBoats() }
        .onChange(of: flat) {
            showBoats()
            if !flat, bay.me != nil { bay.open(opening, animated: false) }
        }
        .modifier(FindsSoughtBoat(boats: live, landed: fetchedAt, taps: showEntry, find: find))
        .onChange(of: model.liveBoatsResets) {
            flat = false
            unpick()
            bay.reset(animated: false)
            leave(closed: true)
        }
        .onChange(of: model.settings.mapLight, initial: true) { bay.light = model.settings.mapLight }
        // Turning motion off stops what is moving.
        .onChange(of: reduceMotion || !model.settings.waveMotion) { _, still in
            if still { bay.change { $0.calm(camera: reduceMotion) } }
        }
        .onChange(of: reduceMotion) { if reduceMotion { bay.change { $0.calm(camera: true) } } }
        .onChange(of: phase) { if phase != .active { bay.change { $0.pause() } } }
        .onChange(of: model.choosesGettingThere) { if !model.choosesGettingThere { leave(closed: false) } }
        .onAppear { bay.onTab = true }
        .onDisappear {
            bay.onTab = false
            leave(closed: true)
        }
        .onChange(of: savedView) { _, view in
            // The kept view was removed elsewhere (Settings, Reset): the whole bay again.
            guard view.isEmpty, own else { return }
            (own, picking, nearMe) = (false, false, false)
            // With no terminals to fit now, the bay is fitted when they next arrive.
            if let d = doc, !terminals(d).isEmpty { position = .region(fit(d)) } else { fitted = false }
        }
        .onChange(of: doc?.terminals.count ?? 0) { _, n in
            // The bay is fitted once, when the terminals first arrive; the rider pans and zooms from there.
            guard n > 0, !fitted, let d = doc else { return }
            frameFlat(d)
            fitted = true
            openNear()
        }
        #if os(macOS)
        // A minimized or closed window leaves the app active: the window itself says whether the tab is seen.
        .background(WindowVisibility { windowVisible = $0 })
        #endif
        // The rider, when the tab opens: at once from the answer's last fix, else from a new one.
        .task(id: onScreen && model.choosesGettingThere) {
            guard onScreen, model.choosesGettingThere else { return }
            while !Task.isCancelled, bay.me == nil {
                var me = model.location.recentOnMap().map(RiderPlace.init)
                if me == nil { me = await place() }
                if let me, bay.me == nil {
                    bay.show(me: me)
                    openNear()
                }
                try? await Task.sleep(for: .seconds(Self.poll))
            }
        }
        .task(id: onScreen) {
            guard onScreen else { return }
            late = tooOld
            while !Task.isCancelled {
                await load()
                nextAt = model.config.clock.now().addingTimeInterval(Self.poll)
                try? await Task.sleep(for: .seconds(Self.poll))
            }
        }
        // Once shown, the rider moves with the boats: looked up after each poll, which never waits for it.
        .task(id: onScreen ? nextAt : nil) {
            guard onScreen, nextAt != nil, bay.me != nil, let me = await place(), !Task.isCancelled else { return }
            bay.show(me: me)
            openNear()
        }
    }

    /// The 2D map's view without the rider's place: their last one if they had one, else the whole bay.
    private func frameFlat(_ d: VesselsDoc) {
        let parts = savedView.split(separator: ",").compactMap { Double($0) }
        own = parts.count == 3
        if own {
            cameraDistance = parts[2]
            position = .camera(
                MapCamera(centerCoordinate: CLLocationCoordinate2D(latitude: parts[0], longitude: parts[1]), distance: parts[2]))
        } else {
            position = .region(fit(d))
        }
    }

    /// The 2D map; the panel's color until there are terminals to fit.
    private func flatMap(sheet: CGFloat) -> some View {
        Group {
            if let d = doc, !terminals(d).isEmpty {
                BayMap(terminals: terminals(d), vessels: d.isLive ? vessels(d) : [], position: $position, me: bay.me) { v in
                    guard let v else { return unpick() }
                    picked = v.id
                    opens = false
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
                        moved = true
                        guard !nearMe else { return }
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
        .accessibilityLabel(mapLabel)
    }

    /// Back to the whole bay (once the rider has their own view of the 2D map), and the choice of map.
    private var mapButtons: some View {
        // Stacked when the list leaves too little room for both.
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) { mapButtonPair }
            VStack(alignment: sidebar ? .trailing : .leading, spacing: 8) { mapButtonPair }
        }
        .wbGlides(bay.scene.picked == nil)
        .onGeometryChange(for: CGRect.self, of: { $0.frame(in: .named(Self.space)) }, action: { controls = $0 })
        .padding(sidebar ? 16 : 12)
        .padding(.leading, sidebar ? Self.sidebarWidth + 16 : 0)
        // Level with the clock where there's room beside it (`TopBand`).
        .padding(.top, sidebar || !band.isPresent ? 0 : band.lineTop - band.height - 14)
        .padding(.trailing, sidebar ? 0 : band.trailing)
    }

    @ViewBuilder private var mapButtonPair: some View {
        // On the side with room, so the others stay where they are.
        if solid, sidebar { KeepOnBoat(stage: bay) }
        if canBeSolid { BayChoice(flat: $flat) }
        wholeBay
        if model.choosesGettingThere, solid || doc.map({ !terminals($0).isEmpty }) == true {
            MapIconButton(symbol: "mappin", label: Text("My location"), action: locate).accessibilityIdentifier("bay-locate")
        }
        if solid, !sidebar { KeepOnBoat(stage: bay) }
    }

    @ViewBuilder private var wholeBay: some View {
        if solid || (own && doc.map { !terminals($0).isEmpty } == true) {
            MapIconButton(symbol: "map", label: scope == nil ? Text("Whole bay") : Text("Both docks")) {
                unpick()
                if solid {
                    bay.reset(animated: !reduceMotion)
                    return
                }
                (own, picking, nearMe, opens) = (false, false, false, false)
                savedView = ""
                if let d = doc { move(.easeInOut(duration: 0.4)) { position = .region(fit(d)) } }
            }
        }
    }

    /// The miniature Bay, under the list and the system's bars, framed in what they leave.
    private func miniature(_ geo: GeometryProxy, framed: CGFloat, sheet: CGFloat) -> some View {
        var covered = geo.safeAreaInsets
        if sidebar { covered.leading += Self.sidebarWidth + 16 } else { covered.bottom += framed }
        return BayView(
            stage: bay, now: model.config.clock.now, covered: covered, cover: geo.safeAreaInsets.bottom + (sidebar ? 0 : sheet),
            controls: controls.offsetBy(dx: geo.safeAreaInsets.leading, dy: geo.safeAreaInsets.top), label: mapLabel
        ) { id in
            guard let id else { return unpick() }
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
        if !flat, AppContent.settings.bay3d { bay.show(scoped, picked: picked, animated: !reduceMotion && model.settings.waveMotion) }
    }

    /// Dragging the sheet's top resizes it: it follows the finger, then rests at the nearest stop.
    private func resize(in height: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 6, coordinateSpace: .global)
            .updating($dragging) { _, down, _ in down = true }
            .onChanged { drag in
                dragged = SheetStop.height(from: stop, dragged: drag.translation.height, in: height, one: scope != nil)
            }
            .onEnded { drag in
                withAnimation(settle) {
                    let share = stop.share(one: scope != nil) - drag.predictedEndTranslation.height / height
                    stop = .nearest(to: share, one: scope != nil)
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

    private func panel(in height: CGFloat, under: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            top.highPriorityGesture(resize(in: height), including: sidebar ? .subviews : .all)
            ScrollViewReader { reader in
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        // At the largest sizes the boat's title is taller than the part-open sheet: it scrolls too.
                        if one && typeSize.isAccessibilitySize { header }
                        if doc?.isLive == true { list }
                        LiveBoatsFoot(boat: one ? reported.first : nil, one: one, doc: doc)
                    }
                    .onGeometryChange(for: CGFloat.self, of: \.size.height) { scrolled = $0 }
                }
                .contentMargins(.bottom, under, for: .scrollContent)
                .frame(maxHeight: sidebar && one ? scrolled : nil)
                // Browsing the list opens it.
                .onScrollPhaseChange { _, phase in browsing = phase == .interacting }
                .onScrollGeometryChange(
                    for: CGFloat.self, of: { Self.overflows($0, one: one) ? $0.contentOffset.y + $0.contentInsets.top : 0 },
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
                    // An entry with its facts can be taller than the sheet: its name stays in view.
                    let anchor: UnitPoint = sidebar && !typeSize.isAccessibilitySize ? .center : .top
                    move(.default) { reader.scrollTo(id, anchor: anchor) }
                }
            }
        }
    }

    /// The handle and the title: what a finger drags to resize the sheet.
    private var top: some View {
        VStack(alignment: .leading, spacing: 0) {
            if !sidebar {
                SheetHandle(stop: stop, one: one) { rest(stop.tapped) }
            }
            if !(one && typeSize.isAccessibilitySize) { header }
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
        if solid, bay.shows(v.id) {
            bay.focus(v.id, animated: !reduceMotion)
            return
        }
        // A boat past the edge of the 3D map is shown on the 2D one.
        if solid { flat = true }
        // From the whole bay (or near it) a pick zooms in a bit; a rider already zoomed in keeps
        // their zoom and the boat is only centred.
        // Two docks are already a close view: there a pick only centres.
        let zoomedIn = scope != nil || (bayDistance.map { cameraDistance < $0 * 0.7 } ?? own)
        picking = true
        nearMe = false
        opens = false
        let distance = zoomedIn ? cameraDistance : (bayDistance ?? 120_000) * 0.18
        move(.easeInOut(duration: 0.6)) {
            position = .camera(
                MapCamera(centerCoordinate: CLLocationCoordinate2D(latitude: v.lat, longitude: v.lon), distance: distance))
        }
    }

    /// No boat is picked any more. The 3D map goes back to the view from before the pick; the 2D one stays.
    private func unpick() {
        guard picked != nil else { return }
        picked = nil
        bay.unpick(animated: solid && !reduceMotion)
    }

    private func load() async {
        // One request at a time, so an older answer never lands after a newer one; demo mode never asks the API.
        guard !inFlight, !model.config.demo else {
            loaded = true
            return
        }
        inFlight = true
        defer { (inFlight, late, loaded) = (false, false, true) }
        // A quick answer replaces an old report in place; without one its boats go and the docks stay.
        let clearing = Task {
            guard late, (try? await Task.sleep(for: .seconds(1))) != nil, !Task.isCancelled else { return }
            doc = doc?.cleared
        }
        let got = await VesselsClient.fetch(base: model.config.apiBase, region: region)
        clearing.cancel()
        if let got {
            (doc, fetchedAt) = (got, model.config.clock.now())
        } else if tooOld, !Task.isCancelled {
            doc = doc?.cleared
        }
    }
}

extension LiveBoatsView {
    /// Centers the map on the rider.
    private func locate() {
        Task {
            guard let me = await place(), bay.onTab else { return }
            bay.show(me: me, centred: solid, animated: !reduceMotion)
            openNear()
            guard !solid else { return }
            own = true
            nearMe = true
            moved = true
            picking = false
            move(.easeInOut(duration: 0.6)) {
                position = .camera(
                    MapCamera(centerCoordinate: CLLocationCoordinate2D(latitude: me.lat, longitude: me.lon), distance: BayMap.riderDistance)
                )
            }
        }
    }

    private func place() async -> RiderPlace? { await model.location.onMap().map(RiderPlace.init) }

    /// Opens the maps on the rider and their dock, again only when that changes, and never once the rider has moved them.
    private func openNear() {
        guard fitted, let me = bay.me, let d = doc, !terminals(d).isEmpty else { return }
        let next = LiveOpening.of(lat: me.lat, lon: me.lon, terminals: terminals(d), bothDocks: scope != nil)
        guard next != opening else { return }
        opening = next
        // The 3D map learns the docks from the same report.
        showBoats()
        bay.open(next, animated: !reduceMotion)
        // A view of the rider's own stays as they left it.
        guard opens, !own || (nearMe && !moved) else { return }
        own = next != nil
        nearMe = own
        moved = false
        move(.easeInOut(duration: 0.6)) { position = .region(next?.region ?? fit(d)) }
    }

    /// The tab closed, or location went off: the rider's place is dropped, and so is a view near it.
    private func leave(closed: Bool) {
        bay.leave(closed: closed)
        opening = nil
        if closed { opens = true }
        guard nearMe else { return }
        (nearMe, picking) = (false, false)
        if let d = doc, !terminals(d).isEmpty { frameFlat(d) } else { fitted = false }
    }
}

extension LiveBoatsView {
    private var header: some View {
        VStack(alignment: .leading, spacing: 4) {
            if one, let v = reported.first {
                OneBoatTitle(boat: v, line: line(v), terminals: doc?.terminals ?? [], pick: pick)
            } else {
                (one ? Text("Live boat") : Text("Live boats"))
                    .font(.wbStop).fontWeight(.semibold).foregroundStyle(WB.ink)
                    .accessibilityAddTraits(.isHeader)
            }
            LiveBoatsStatus(
                doc: doc, loaded: loaded, late: late, next: inFlight ? nil : nextAt, now: { model.config.clock.now() }, time: clock,
                still: reduceMotion || !model.settings.waveMotion, one: one)
            LinkedBoat(boats: live, terminals: doc?.terminals ?? [])
        }
        .padding(.horizontal, WB.Metric.narrowGutter)
        .padding(.top, sidebar ? 16 : 4)
        .padding(.bottom, 8)
    }

    private func clock(_ date: Date) -> String { WBTime.clock(date, zone, model.settings.clockStyle) }

    /// What a boat is doing, with the terminals under the app's own names, and how old an old report is.
    private func line(_ v: Vessel) -> String {
        let names = Dictionary(
            (doc?.terminals ?? []).map { ($0.id, labels[$0.id] ?? $0.shortName) }, uniquingKeysWith: { a, _ in a })
        let words = VesselLine.of(v, name: { $0.flatMap { names[$0] } }, time: { $0.flatMap(WBTime.parse).map(clock) }).words
        guard let minutes = LivePoll.minutesSinceSeen(v, at: model.config.clock.now()) else { return words }
        return String(localized: "\(words) · seen \(minutes) min ago")
    }

    private var list: some View {
        BoatList(boats: reported, doc: doc, grouped: scope == nil, one: one, picked: picked, line: line, unpick: unpick, pick: pick)
    }

    /// A boat picked in the panel, centred on the map.
    private func pick(_ v: Vessel) {
        picked = v.id
        showEntry += 1
        focus(v)
    }

    /// The boat the answer led here. The first report's maps are framed before it is centred, not after.
    private func find(_ v: Vessel) {
        if let d = doc, !fitted, !terminals(d).isEmpty {
            frameFlat(d)
            fitted = true
        }
        showBoats()
        pick(v)
    }
}
