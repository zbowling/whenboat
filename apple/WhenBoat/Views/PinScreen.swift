import MapKit
import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// A pin on the Live boats 2D map (docs/design/arrive-by.md "The pin"): a tap,
/// a drag or the arrow keys move it, and the card says how far it is from the
/// ferry. Once the pin stays put its rounded point is asked about
/// (`PlaceRouter`), and the card says so; the map service is asked only for
/// the part of the map on screen.
/// Flow: docs/flows/arrive-by.md#time-a-place
struct PinScreen: View {
    @Environment(AppModel.self) private var model
    let leg: PlaceLeg
    let terminal: TerminalRef
    /// The way picked in the sheet; nil for the likely one.
    var way: GettingThere?
    /// The place at this end now, where the pin starts; nil for the terminal.
    var inUse: SavedPlace?
    /// The place as it was saved, and the way.
    let use: (SavedPlace, GettingThere) -> Void

    @State private var pin: DirectionsPoint?
    @State private var position: MapCameraPosition = .automatic
    @State private var mode: GettingThere?
    @State private var name = ""
    /// Where the rider put the pin; where it starts isn't asked about.
    @State private var moved: DirectionsPoint?
    /// The router's answer for where the pin is.
    @State private var routes: PlaceRoutes?
    @State private var working = false
    /// The pin is near the found place, not on it.
    @State private var rough = false
    /// How often the rider has moved the pin themselves, which ends the address search.
    @State private var moves = 0
    /// The name the field was given from a found place, which another one may replace: never the rider's own.
    @State private var given = ""
    @State private var network = OnlineWatch()
    @FocusState private var typing: Bool
    /// The rider was in the field a moment ago. The keyboard's Search takes the focus before the field can keep it.
    @State private var lately = false
    @State private var cardHeight: CGFloat = 0
    /// Where the drag began, and from there to the pin's point.
    @State private var grab: (start: CGPoint, offset: CGSize)?
    @FocusState private var mapFocused: Bool

    /// An arrow key's step, about 50 m.
    private static let step = 450
    /// Close enough to see the block a found address is on.
    private static let foundSpan: CLLocationDistance = 600
    /// The card's share of the height at most, so the map is never covered; it scrolls at large text.
    private static let cardShare = 0.62

    /// The card comes back once the field has been without the focus this long.
    private static let refocus = Duration.milliseconds(200)
    /// The pin has to stay put this long before it is asked about, so a drag or a run of arrow keys is one question.
    private static let settle = Duration.milliseconds(700)
    /// After this long the table's minutes show. The answer still replaces them when it comes.
    private static let patience = Duration.seconds(4)

    private func tr(_ key: String, _ params: [String: String] = [:]) -> String { L10n.tr(model.lang, key, params) }

    var body: some View {
        // The space above the keyboard, while it is up.
        GeometryReader { space in
            map.safeAreaInset(edge: .bottom, spacing: 0) {
                // The keyboard leaves no room for the card, the map and the suggestions.
                if !searching {
                    ScrollView {
                        card.onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: { cardHeight = $0 })
                    }
                    .scrollBounceBehavior(.basedOnSize)
                    .frame(height: min(cardHeight, space.size.height * Self.cardShare))
                    .background(WB.bg)
                    .accessibilityIdentifier("pin-card")
                }
            }
            .overlay(alignment: .top) { if searches { AddressField(typing: $typing, moves: moves, pick: found) } }
        }
        .navigationTitle(tr(leg == .to ? "ends.whereFrom" : "ends.whereTo"))
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .onAppear {
            start()
            network.start()
        }
        .onDisappear { network.stop() }
        .onChange(of: pin) { old, new in if old != nil { moved = new } }
        .task(id: moved) { await ask() }
        .task(id: typing) {
            if !typing { do { try await Task.sleep(for: Self.refocus) } catch { return } }
            lately = typing
        }
    }

    /// With no connection, or nothing to ask, the pin stands alone.
    private var searches: Bool { network.online && model.findsPlaces }
    /// The field can go with the connection while the rider is in it.
    private var searching: Bool { searches && (typing || lately) }

    private func found(_ place: FoundPlace) {
        let at = DirectionsPoint(latE6: place.latE6, lonE6: place.lonE6)
        pin = at
        rough = place.rough
        if name == given {
            // Another saved place's name would move that place.
            given = model.ends.hasElsewhere(place.placeName, latE6: place.latE6, lonE6: place.lonE6) ? "" : place.placeName
            name = given
        }
        position = .region(MKCoordinateRegion(center: at.coordinate, latitudinalMeters: Self.foundSpan, longitudinalMeters: Self.foundSpan))
    }

    /// The terminal's access point in the travel table.
    private var ferry: DirectionsPoint? {
        model.placesTable.flatMap { Directions.point(Directions.layers($0)[terminal.id], gettingThere: "walk") }
    }

    private func start() {
        guard pin == nil else { return }
        mode = way
        let ferry = ferry
        let known = inUse.map { DirectionsPoint(latE6: $0.latE6, lonE6: $0.lonE6) } ?? ferry
        // A little inland of the bay's middle when the table lacks the terminal.
        pin = known ?? DirectionsPoint(latE6: 37_800_000, lonE6: -122_270_000)
        guard let pin else { return }
        position = .region(
            MKCoordinateRegion(
                center: pin.coordinate,
                span: MKCoordinateSpan(latitudeDelta: known == nil ? 0.3 : 0.04, longitudeDelta: known == nil ? 0.3 : 0.04)))
    }

    /// Flow: docs/flows/arrive-by.md#ask-the-router
    private func ask() async {
        guard let at = moved, model.asksAboutPins else { return }
        routes = nil
        working = true
        do { try await Task.sleep(for: Self.settle) } catch { return }
        let patience = Task {
            try await Task.sleep(for: Self.patience)
            // A question about an earlier spot may still be out.
            if at == moved { working = false }
        }
        let answer = await model.ask(RouteQuestion(latE6: at.latE6, lonE6: at.lonE6, terminal: terminal.id, leg: leg))
        patience.cancel()
        // The pin moved on: this answer is about another spot.
        guard !Task.isCancelled, at == moved else { return }
        routes = answer
        working = false
    }

    private var map: some View {
        MapReader { proxy in
            Map(position: $position, interactionModes: [.pan, .zoom]) {
                if let ferry {
                    Annotation(
                        terminal.shortName, coordinate: ferry.coordinate,
                        anchor: .center
                    ) {
                        Circle().fill(WB.ink2).frame(width: 9, height: 9).overlay(Circle().stroke(WB.bg, lineWidth: 1.5))
                    }
                }
                if let pin {
                    Annotation("", coordinate: pin.coordinate, anchor: .bottom) {
                        MapPin()
                            .frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget, alignment: .bottom)
                            .contentShape(Rectangle())
                            .highPriorityGesture(
                                DragGesture(minimumDistance: 2, coordinateSpace: .global)
                                    .onChanged { drag($0, proxy) }
                                    .onEnded { _ in grab = nil }
                            )
                            .accessibilityLabel(tr("ends.pinned"))
                            .accessibilityIdentifier("pin")
                    }
                }
            }
            .mapStyle(.standard(elevation: .flat, emphasis: .muted, pointsOfInterest: .excludingAll, showsTraffic: false))
            .mapControlVisibility(.hidden)
            .simultaneousGesture(SpatialTapGesture(coordinateSpace: .global).onEnded { move(to: $0.location, proxy) })
        }
        .focusable()
        .focused($mapFocused)
        .focusEffectDisabled()
        .onKeyPress(keys: [.upArrow, .downArrow, .leftArrow, .rightArrow]) { press in
            nudge(press.key)
            return .handled
        }
        .onAppear { mapFocused = true }
        .accessibilityIdentifier("pin-map")
    }

    /// The point stays as far from the pointer as it was when the drag began.
    private func drag(_ value: DragGesture.Value, _ proxy: MapProxy) {
        let start = value.startLocation
        // A drag the system cancels never ends, so a new start is a new drag.
        if grab?.start != start {
            grab = pin.flatMap { proxy.convert($0.coordinate, to: .global) }.map { tip in
                (start, CGSize(width: tip.x - start.x, height: tip.y - start.y))
            }
        }
        guard let offset = grab?.offset else { return }
        move(to: CGPoint(x: value.location.x + offset.width, y: value.location.y + offset.height), proxy)
    }

    /// `point` is in the window. The map runs on under the title bar and the card, and the proxy converts a point in a
    /// space of the map's own as if it didn't: that put the pin a title bar's height too low.
    private func move(to point: CGPoint, _ proxy: MapProxy) {
        guard let at = proxy.convert(point, from: .global) else { return }
        typing = false
        rough = false
        moves += 1
        pin = DirectionsPoint(latE6: Int((at.latitude * 1_000_000).rounded()), lonE6: Int((at.longitude * 1_000_000).rounded()))
    }

    private func nudge(_ key: KeyEquivalent) {
        guard var p = pin else { return }
        switch key {
        case .upArrow: p.latE6 += Self.step
        case .downArrow: p.latE6 -= Self.step
        case .leftArrow: p.lonE6 -= Self.step
        default: p.lonE6 += Self.step
        }
        rough = false
        moves += 1
        pin = p
    }

    private func place(id: String) -> SavedPlace? {
        pin.map {
            SavedPlace(
                id: id, name: name, latE6: $0.latE6, lonE6: $0.lonE6, asks: model.asksAboutPins,
                routes: routes.map { [PlaceRoutes.key(leg, terminal.id): $0] } ?? [:])
        }
    }

    // MARK: The card

    private var card: some View {
        let place = place(id: "pin")
        let likely = place.map { model.likelyMode($0, terminal.id, leg) } ?? .other
        let way = mode ?? likely
        let found = place.map {
            TripEnds.minutes(
                PlaceChoice(place: $0.id, mode: way), $0, terminal: terminal.id, leg: leg, table: model.placesTable(at: terminal.id),
                pace: model.settings.pace)
        }
        return VStack(alignment: .leading, spacing: 8) {
            Text(tr(rough ? "ends.checkPin" : "ends.movePin")).font(.wbZone).foregroundStyle(WB.ink2)
                .accessibilityIdentifier("pin-move")
            let time = found?.minutes.map { EndsText.minutes($0, way, leg, lang: model.lang) } ?? tr("ends.noEstimate")
            let line = working ? tr("ends.working") : time
            Text(line).font(.wbStop).foregroundStyle(WB.ink)
                .accessibilityLabel(EndsText.heard(line, lang: model.lang))
                .accessibilityIdentifier("pin-minutes")
            TravelModeRow(
                options: Pace.gettingThereChoices(model.lang), selected: way,
                label: tr(leg == .to ? "ends.gettingThere" : "ends.afterFerry")
            ) { mode = $0 }
            TextField(tr("ends.name"), text: $name, prompt: Text(tr("ends.nameHint")))
                .textFieldStyle(.plain)
                .submitLabel(.done)
                .padding(.horizontal, 14)
                .frame(minHeight: WB.Metric.tapTarget)
                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(WB.panel))
                .accessibilityIdentifier("pin-name")
            if model.asksAboutPins {
                Text(tr("ends.pinSent")).font(.wbZone).foregroundStyle(WB.ink2).accessibilityIdentifier("pin-sent")
            }
            Button(tr("ends.usePin")) {
                if let place = self.place(id: UUID().uuidString), let kept = model.save(place) { use(kept, way) }
            }
            .buttonStyle(WBPrimaryButtonStyle())
            .accessibilityIdentifier("use-pin")
            Text(verbatim: TravelConstants.attributionText).font(.wbFootnote).foregroundStyle(WB.ink2)
        }
        .font(.wbBody)
        .fixedSize(horizontal: false, vertical: true)
        .padding(.horizontal, WB.Metric.narrowGutter)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(WB.bg)
    }
}

extension DirectionsPoint {
    fileprivate var coordinate: CLLocationCoordinate2D { CLLocationCoordinate2D(latitude: latitude, longitude: longitude) }
}

/// The pin: a round head that narrows to a point on the lower edge of its box, at the middle.
struct MapPin: View {
    var body: some View {
        // The outline is behind the fill, so half of it shows, around the outside.
        MapPinShape().fill(WB.accent)
            .background(MapPinShape().stroke(WB.bg, style: StrokeStyle(lineWidth: 3, lineJoin: .round)))
            .overlay(alignment: .top) { Circle().fill(WB.bg).frame(width: 11, height: 11).padding(.top, 8.5) }
            .frame(width: 28, height: 38)
    }
}

struct MapPinShape: Shape {
    func path(in rect: CGRect) -> Path {
        let r = rect.width / 2
        // Where the head's side turns toward the point.
        let turn = rect.minY + r + (rect.height - r) * 0.42
        let point = CGPoint(x: rect.midX, y: rect.maxY)
        var p = Path()
        p.move(to: point)
        p.addCurve(
            to: CGPoint(x: rect.maxX, y: rect.minY + r), control1: point, control2: CGPoint(x: rect.maxX, y: turn))
        // Over the top.
        p.addArc(center: CGPoint(x: rect.midX, y: rect.minY + r), radius: r, startAngle: .zero, endAngle: .degrees(180), clockwise: true)
        p.addCurve(to: point, control1: CGPoint(x: rect.minX, y: turn), control2: point)
        p.closeSubpath()
        return p
    }
}
