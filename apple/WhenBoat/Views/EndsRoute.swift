import SwiftUI
import WhenBoatKit
import WhenBoatUI

#if !WOODSTOCK
/// WhenBoat's route block (docs/design/arrive-by.md): the two stops, with
/// where the rider leaves from above them, and where they go and by when
/// below. The menu-bar popover shows the stops alone.
struct EndsRoute: View {
    @Environment(AppModel.self) private var model
    let state: ClockState
    let ends: MainEnds
    let show: (AppModel.Sheet) -> Void

    private func tr(_ key: String, _ params: [String: String] = [:]) -> String { L10n.tr(model.lang, key, params) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            RouteEndRow(
                .from, content: from, invite: tr("ends.setFrom"), clear: tr("ends.clearFrom"), captioned: state.caption != nil,
                onOpen: { show(.leavingFrom) }, onClear: { model.leave(FromChoice.none) }
            ) {
                modes
            }
            .zIndex(1)
            RouteView(
                caption: state.caption, spokenCaption: state.spokenCaption, from: state.from, to: state.to,
                onFlip: { model.flipDirection() }, onChooseFrom: { show(.pickFrom) }, onChooseTo: { show(.pickTo) },
                // Directions to FROM (docs/design/directions.md).
                directions: model.directionsControl(state),
                spokenFrom: ends.from == .here ? state.youLine().spokenFrom : nil
            )
            RouteEndRow(
                .to, content: to, invite: tr("ends.setBy"), clear: tr("ends.clearBy"),
                onOpen: { show(.arriveBy) }, onClear: { model.clearArriveTime() }
            ) {
                EmptyView()
            }
        }
    }

    // MARK: Above FROM

    private var from: RouteEndRow<AnyView>.Content? {
        let title: String
        var detail: String?
        var heard: String?
        var finding = false
        var counted = true
        switch ends.from {
        case .unset: return nil
        case .here:
            let line = state.youLine().line
            title = tr("ends.here")
            // `You` is the title here.
            let parts = line?.text.components(separatedBy: DotSeparatedText.separator).dropFirst() ?? []
            detail = parts.isEmpty ? nil : parts.joined(separator: DotSeparatedText.separator)
            heard = line?.spoken
            finding = line?.finding == true
            counted = line?.leg != nil
        case .own(let n):
            title = tr("ends.ownTime")
            detail = EndsText.minutes(n, .other, .to, lang: model.lang)
        case .usual(let n):
            title = tr("ends.usual")
            detail = EndsText.minutes(n, .other, .to, lang: model.lang)
        case .place(let place, let mode, let n):
            title = place.label(model.lang)
            detail = n.map { EndsText.minutes($0, mode, .to, lang: model.lang) } ?? tr("ends.setMinutes")
            counted = n != nil
        }
        let spoken = [tr("ends.from"), title, heard ?? detail].compactMap { $0 }.joined(separator: ", ")
        return .init(title: title, detail: detail, spoken: L10n.said(model.lang, spoken), counted: counted, finding: finding)
    }

    private var modes: AnyView {
        switch ends.from {
        case .place(let place, let mode, let minutes):
            AnyView(PlaceModeRow(place: place, mode: mode, minutes: minutes, leg: .to).modeRowPlace(toFrom: 4))
        case .here, .own, .usual:
            model.choosesGettingThere ? AnyView(GettingThereRow(state: state).modeRowPlace(toFrom: 4)) : AnyView(EmptyView())
        case .unset: AnyView(EmptyView())
        }
    }

    // MARK: Below TO

    private var to: RouteEndRow<EmptyView>.Content? {
        guard let time = ends.time else { return nil }
        let by = Engine.arriveByLabel(time.at, now: model.now, zone: state.board.timeZone, style: state.style, lang: model.lang)
        let detail = EndsText.going(ends.to, lang: model.lang)
        return .init(
            title: by.text, struck: ends.arrive?.problem != nil, detail: detail,
            spoken: L10n.said(model.lang, [by.spoken, detail].joined(separator: ", ")), counted: (ends.to.minutes ?? 0) > 0)
    }
}

/// The ways between a saved place and the ferry, as the mode row. A way the
/// table has no minutes for, and the rider's own, ask for the minutes.
struct PlaceModeRow: View {
    @Environment(AppModel.self) private var model
    let place: SavedPlace
    let mode: GettingThere
    let minutes: Int?
    let leg: PlaceLeg

    @State private var asking = false

    var body: some View {
        let options = Pace.gettingThereChoices(model.lang)
        TravelModeRow(options: options, selected: mode, label: L10n.tr(model.lang, "ends.gettingThere")) { way in
            choose(way, nil)
            if way == .other { asking = true }
        }
        .popover(isPresented: $asking) {
            TypedTimeChoice(
                title: L10n.tr(model.lang, "ends.howLongTo", ["place": place.label(model.lang)]),
                choices: TimingSettingsSection.choices(including: minutes), current: minutes
            ) { n in
                choose(.other, n)
                asking = false
            }
        }
    }

    private func choose(_ way: GettingThere, _ n: Int?) {
        model.leave(.place(PlaceChoice(place: place.id, mode: way, minutes: n)))
    }
}
#endif
