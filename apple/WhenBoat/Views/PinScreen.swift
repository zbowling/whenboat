import MapKit
import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// A pin on the Live boats 2D map (docs/design/arrive-by.md "The pin"): a tap,
/// a drag or the arrow keys move it, and the card says how far it is from the
/// ferry. The point stays on this device; the map service is asked only for
/// the part of the map on screen.
/// Flow: docs/flows/arrive-by.md#time-a-place
struct PinScreen: View {
    @Environment(AppModel.self) private var model
    let leg: PlaceLeg
    let terminal: TerminalRef
    let use: (SavedPlace, GettingThere) -> Void

    @State private var pin: DirectionsPoint?
    @State private var position: MapCameraPosition = .automatic
    @State private var mode: GettingThere?
    @State private var name = ""
    @State private var cardHeight: CGFloat = 0
    @FocusState private var mapFocused: Bool

    private static let space = "pin-map"
    /// An arrow key's step, about 50 m.
    private static let step = 450
    /// The card's share of the height at most, so the map is never covered; it scrolls at large text.
    private static let cardShare = 0.62

    private func tr(_ key: String, _ params: [String: String] = [:]) -> String { L10n.tr(model.lang, key, params) }

    var body: some View {
        // The space above the keyboard, while it is up.
        GeometryReader { space in
            map.safeAreaInset(edge: .bottom, spacing: 0) {
                ScrollView {
                    card.onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: { cardHeight = $0 })
                }
                .scrollBounceBehavior(.basedOnSize)
                .frame(height: min(cardHeight, space.size.height * Self.cardShare))
                .background(WB.bg)
                .accessibilityIdentifier("pin-card")
            }
        }
        .navigationTitle(tr(leg == .to ? "ends.whereFrom" : "ends.whereTo"))
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        .onAppear(perform: start)
    }

    /// The terminal's access point in the travel table.
    private var ferry: DirectionsPoint? {
        model.placesTable.flatMap { Directions.point(Directions.layers($0)[terminal.id], gettingThere: "walk") }
    }

    private func start() {
        guard pin == nil else { return }
        let ferry = ferry
        // A little inland of the bay's middle when the table lacks the terminal.
        pin = ferry ?? DirectionsPoint(latE6: 37_800_000, lonE6: -122_270_000)
        guard let pin else { return }
        position = .region(
            MKCoordinateRegion(
                center: CLLocationCoordinate2D(latitude: pin.latitude, longitude: pin.longitude),
                span: MKCoordinateSpan(latitudeDelta: ferry == nil ? 0.3 : 0.04, longitudeDelta: ferry == nil ? 0.3 : 0.04)))
    }

    private var map: some View {
        MapReader { proxy in
            Map(position: $position, interactionModes: [.pan, .zoom]) {
                if let ferry {
                    Annotation(
                        terminal.shortName, coordinate: CLLocationCoordinate2D(latitude: ferry.latitude, longitude: ferry.longitude),
                        anchor: .center
                    ) {
                        Circle().fill(WB.ink2).frame(width: 9, height: 9).overlay(Circle().stroke(WB.bg, lineWidth: 1.5))
                    }
                }
                if let pin {
                    Annotation("", coordinate: CLLocationCoordinate2D(latitude: pin.latitude, longitude: pin.longitude), anchor: .bottom) {
                        Image(systemName: "mappin")
                            .font(.system(size: 34, weight: .bold)).foregroundStyle(WB.accent)
                            .shadow(color: WB.bg, radius: 2)
                            .frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget, alignment: .bottom)
                            .contentShape(Rectangle())
                            .highPriorityGesture(
                                DragGesture(minimumDistance: 2, coordinateSpace: .named(Self.space))
                                    .onChanged { move(to: $0.location, proxy) }
                            )
                            .accessibilityLabel(tr("ends.pinned"))
                            .accessibilityIdentifier("pin")
                    }
                }
            }
            .mapStyle(.standard(elevation: .flat, emphasis: .muted, pointsOfInterest: .excludingAll, showsTraffic: false))
            .mapControlVisibility(.hidden)
            .coordinateSpace(.named(Self.space))
            .simultaneousGesture(SpatialTapGesture(coordinateSpace: .named(Self.space)).onEnded { move(to: $0.location, proxy) })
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

    private func move(to point: CGPoint, _ proxy: MapProxy) {
        guard let at = proxy.convert(point, from: .named(Self.space)) else { return }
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
        pin = p
    }

    private var place: SavedPlace? { pin.map { SavedPlace(id: "pin", name: name, latE6: $0.latE6, lonE6: $0.lonE6) } }

    // MARK: The card

    private var card: some View {
        let likely = place.map { model.likelyMode($0, terminal.id, leg) } ?? .other
        let way = mode ?? likely
        let found = place.map {
            TripEnds.minutes(
                PlaceChoice(place: $0.id, mode: way), $0, terminal: terminal.id, leg: leg, table: model.placesTable(at: terminal.id),
                pace: model.settings.pace)
        }
        return VStack(alignment: .leading, spacing: 8) {
            Text(tr("ends.movePin")).font(.wbZone).foregroundStyle(WB.ink2)
            let line = found?.minutes.map { EndsText.minutes($0, way, leg, lang: model.lang) } ?? tr("ends.noEstimate")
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
            Button(tr("ends.usePin")) {
                if let pin { use(SavedPlace(name: name, latE6: pin.latE6, lonE6: pin.lonE6), way) }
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
