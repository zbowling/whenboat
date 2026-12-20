import MapKit
import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The Live boats tab: where the operator's boats are now (`VesselsDoc`), as a
/// map of the bay and a list. It polls only while the tab is on screen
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

    private static let poll: Duration = .seconds(15)
    /// A document older than this is dropped when the API stops answering.
    private static let keep: TimeInterval = 120

    private var region: String { model.state?.board.region ?? "sfbay" }
    private var zone: String { model.state?.board.timeZone ?? "America/Los_Angeles" }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                header
                if let d = doc, !d.terminals.isEmpty {
                    BayMap(terminals: d.terminals, vessels: d.isLive ? d.vessels : [])
                        .aspectRatio(1.15, contentMode: .fit)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .accessibilityElement()
                        .accessibilityLabel(Text("Map of the bay with each boat’s position"))
                        .padding(.horizontal, WB.Metric.narrowGutter)
                }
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
            .frame(maxWidth: 640)
            .frame(maxWidth: .infinity)
        }
        .background(WB.bg)
        .refreshable { await load() }
        .task(id: phase == .active) {
            guard phase == .active else { return }
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: Self.poll)
            }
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
                .font(.wbTitle).foregroundStyle(WB.ink)
                .accessibilityAddTraits(.isHeader)
            HStack(spacing: 8) {
                if doc?.isLive == true {
                    Circle().fill(WB.blue).frame(width: 8, height: 8).accessibilityHidden(true)
                }
                status.font(.wbNext).foregroundStyle(WB.ink2)
            }
        }
        .padding(.horizontal, WB.Metric.narrowGutter)
        .padding(.top, 16)
        .padding(.bottom, 12)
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
        let names = Dictionary(d.terminals.map { ($0.id, $0.shortName) }, uniquingKeysWith: { a, _ in a })
        let name: (String?) -> String? = { $0.flatMap { names[$0] } }
        let time: (String?) -> String? = { $0.flatMap(WBTime.parse).map(clock) }
        let (routes, idle) = LiveBoatsList.byRoute(d.vessels)
        ForEach(routes) { r in
            group(Text(verbatim: "\(r.name) (\(r.boats.count))"))
            ForEach(r.boats) { BoatRow(vessel: $0, line: words(VesselLine.of($0, name: name, time: time))) }
        }
        if !idle.isEmpty {
            group(Text("Not in service (\(idle.count))"))
            ForEach(idle) { BoatRow(vessel: $0, line: words(VesselLine.of($0, name: name, time: time))) }
        }
        if d.vessels.isEmpty {
            Text("No boats are reporting right now.")
                .font(.wbFootnote).foregroundStyle(WB.ink2)
                .padding(.horizontal, WB.Metric.narrowGutter)
                .padding(.top, 16)
        }
    }

    private func group(_ title: Text) -> some View {
        title.wbLabelStyle()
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
    let vessel: Vessel
    let line: String

    /// Filled on a sailing; a ring when waiting at its terminal for the next one; grey otherwise.
    @ViewBuilder private var dot: some View {
        if vessel.trip != nil {
            Circle().fill(WB.blue)
        } else if vessel.nextSailing != nil {
            Circle().strokeBorder(WB.blue, lineWidth: 2)
        } else {
            Circle().fill(WB.rule)
        }
    }

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            dot.frame(width: 10, height: 10).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: vessel.name).font(.wbStop).fontWeight(.semibold).foregroundStyle(WB.ink)
                Text(verbatim: line).font(.wbNext).foregroundStyle(WB.ink2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            if vessel.state == "underway", let knots = vessel.speedKnots {
                Text("\(Int(knots.rounded())) kn").font(.wbNext).foregroundStyle(WB.ink2)
            }
        }
        .padding(.vertical, 10)
        .padding(.horizontal, WB.Metric.narrowGutter)
        .overlay(alignment: .bottom) {
            Rectangle().fill(WB.rule).frame(height: 1).padding(.horizontal, WB.Metric.narrowGutter)
        }
        .accessibilityElement(children: .combine)
    }
}

/// The bay on Apple Maps (muted, no points of interest): terminals as small
/// labelled dots, boats as arrows along their bearing. The camera fits the
/// terminals once; the rider can pan and zoom from there.
private struct BayMap: View {
    let terminals: [LiveTerminal]
    let vessels: [Vessel]
    @State private var position: MapCameraPosition = .automatic

    var body: some View {
        Map(position: $position) {
            ForEach(terminals, id: \.id) { t in
                Annotation(t.shortName, coordinate: CLLocationCoordinate2D(latitude: t.lat, longitude: t.lon), anchor: .center) {
                    Circle().fill(WB.ink2).frame(width: 7, height: 7)
                        .overlay(Circle().stroke(WB.bg, lineWidth: 1.5))
                }
            }
            ForEach(vessels) { v in
                Annotation(
                    v.trip != nil && v.state == "underway" ? v.name : "",
                    coordinate: CLLocationCoordinate2D(latitude: v.lat, longitude: v.lon), anchor: .center
                ) {
                    BoatMark(vessel: v)
                }
            }
        }
        .mapStyle(.standard(elevation: .flat, emphasis: .muted, pointsOfInterest: .excludingAll, showsTraffic: false))
        .mapControlVisibility(.hidden)
        .onAppear { position = .region(Self.fit(terminals)) }
    }

    /// The terminals' bounds with a margin.
    static func fit(_ terminals: [LiveTerminal]) -> MKCoordinateRegion {
        let lats = terminals.map(\.lat)
        let lons = terminals.map(\.lon)
        let minLat = lats.min() ?? 37.8, maxLat = lats.max() ?? 37.8
        let minLon = lons.min() ?? -122.4, maxLon = lons.max() ?? -122.4
        return MKCoordinateRegion(
            center: CLLocationCoordinate2D(latitude: (minLat + maxLat) / 2, longitude: (minLon + maxLon) / 2),
            span: MKCoordinateSpan(latitudeDelta: max(maxLat - minLat, 0.02) * 1.25, longitudeDelta: max(maxLon - minLon, 0.02) * 1.25))
    }
}

/// A boat: an arrow along its bearing while underway, else a dot. Blue on a sailing, grey otherwise.
private struct BoatMark: View {
    let vessel: Vessel

    var body: some View {
        let fill: Color = vessel.trip != nil ? WB.blue : WB.ink2.opacity(0.6)
        if let bearing = vessel.bearing, vessel.state == "underway" {
            Arrow().fill(fill).overlay(Arrow().stroke(WB.bg, lineWidth: 1.5))
                .frame(width: 16, height: 20)
                .rotationEffect(.degrees(bearing))
        } else {
            Circle().fill(fill).frame(width: 12, height: 12).overlay(Circle().stroke(WB.bg, lineWidth: 2))
        }
    }
}

private struct Arrow: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.midX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.maxY))
        p.addLine(to: CGPoint(x: r.midX, y: r.minY + r.height * 0.78))
        p.addLine(to: CGPoint(x: r.minX, y: r.maxY))
        p.closeSubpath()
        return p
    }
}
