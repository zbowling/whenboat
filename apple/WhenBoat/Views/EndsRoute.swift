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
        let from = from
        // Directions to FROM: on the You line, else after FROM's name (docs/design/directions.md).
        let directions = model.directionsControl(state)
        let onYouLine = ends.from == .here && from?.detail != nil
        let asked = Asked(
            questions: TripEnds.questions(ends.from, state.from.id, ends.to, state.to.id), now: model.now, may: model.asksAboutPins)
        VStack(alignment: .leading, spacing: 0) {
            RouteEndRow(
                .from, content: from, invite: tr("ends.setFrom"), clear: tr("ends.clearFrom"), captioned: state.caption != nil,
                directions: onYouLine ? directions : nil,
                onOpen: { show(.leavingFrom) }, onClear: { model.leave(FromChoice.none) }, modes: { modes }
            )
            .zIndex(1)
            RouteView(
                caption: state.caption, spokenCaption: state.spokenCaption, from: state.from, to: state.to, held: model.heldTrip != nil,
                onFlip: { model.flipDirection() }, onChooseFrom: { show(.pickFrom) }, onChooseTo: { show(.pickTo) },
                directions: onYouLine ? nil : directions,
                spokenFrom: ends.from == .here ? state.youLine().spokenFrom : nil,
                bell: model.routeBell(from: state.from, to: state.to)
            )
            RouteEndRow(
                .to, content: to, invite: tr("ends.setBy"), clear: tr("ends.clearBy"),
                onOpen: { show(.arriveBy) }, onClear: { model.clearArriveTime() }, modes: { EmptyView() }
            )
        }
        .onChange(of: asked, initial: true) { model.askFor(asked.questions) }
    }

    /// Asked again as time passes, until the router answers; it keeps quiet as long as the service wants.
    private struct Asked: Equatable {
        let questions: [RouteQuestion]
        let now: Date
        let may: Bool
    }

    // MARK: Above FROM

    private var from: EndContent? {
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
            title = EndsText.minutes(n, .other, .to, lang: model.lang)
            detail = tr("ends.ownTime")
        case .usual(let n):
            title = tr("ends.usual")
            detail = EndsText.minutes(n, .other, .to, lang: model.lang)
        case .place(let place, let mode, let n):
            title = place.label(model.lang)
            detail = n.map { EndsText.minutes($0, mode, .to, lang: model.lang) } ?? tr("ends.setMinutes")
            counted = n != nil
        }
        let spoken = [tr("ends.from"), title, heard ?? detail].compactMap { $0 }.joined(separator: tr("punct.spokenSeparator"))
        return .init(
            title: title, detail: detail, asks: ends.from.isPlace && !counted, spoken: EndsText.heard(spoken, lang: model.lang),
            counted: counted,
            finding: finding)
    }

    @ViewBuilder private var modes: some View {
        switch ends.from {
        case .place(let place, let mode, _):
            PlaceModeRow(place: place, mode: mode, terminal: state.from.id).modeRowPlace(toFrom: 4)
        case .here, .own, .usual:
            if model.showsModeRow { GettingThereRow(state: state, invites: false).modeRowPlace(toFrom: 4) }
        case .unset: EmptyView()
        }
    }

    // MARK: Below TO

    private var to: EndContent? {
        guard let time = ends.time else { return nil }
        let problem = ends.arrive?.problem
        let usual = Engine.arriveByLabel(time.at, now: model.now, zone: state.board.timeZone, style: state.style, lang: model.lang)
        let detail = EndsText.going(ends.to, lang: model.lang)
        let title = problem?.row ?? usual
        let spoken = [title.spoken, problem?.soonest?.spoken, detail].compactMap { $0 }
            .joined(separator: tr("punct.spokenSeparator"))
        return .init(
            title: title.text, soonest: problem?.soonest?.text, detail: detail, asks: ends.to.minutes == nil,
            spoken: EndsText.heard(spoken, lang: model.lang), counted: (ends.to.minutes ?? 0) > 0)
    }
}

/// The ways between a saved place and the ferry, as the mode row. `Custom
/// time` asks for the minutes, and changes nothing until it has them.
struct PlaceModeRow: View {
    @Environment(AppModel.self) private var model
    let place: SavedPlace
    let mode: GettingThere
    /// FROM.
    let terminal: String

    @State private var asking = false

    var body: some View {
        let options = Pace.gettingThereChoices(model.lang)
        let own = model.ends.ownMinutes(place.id, terminal, .to)
        TravelModeRow(options: options, selected: mode, label: L10n.tr(model.lang, "ends.gettingThere")) { way in
            if let choice = model.ends.tapped(way, beside: place.id, terminal, .to) { model.leave(.place(choice)) }
            if way == .other { asking = true }
        }
        .popover(isPresented: $asking) {
            TypedTimeChoice(
                title: L10n.tr(model.lang, "ends.howLongTo", ["place": place.label(model.lang)]),
                choices: TripEnds.minuteChoices(including: own), current: own
            ) { n in
                model.leave(.place(PlaceChoice(place: place.id, mode: .other, minutes: n)))
                asking = false
            }
        }
    }
}

/// The minutes the rider sets, under what they are for.
struct OwnMinutes: View {
    let title: String
    let selected: Int?
    let choose: (Int) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.wbLink).foregroundStyle(WB.ink)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            MinuteChips(selected: selected, choose: choose)
        }
    }
}

/// Typical minutes from 5 to 90, and the rider's own number when it is another.
private struct MinuteChips: View {
    @Environment(AppModel.self) private var model
    let selected: Int?
    let choose: (Int) -> Void
    @ScaledMetric(relativeTo: .footnote) private var chipWidth: CGFloat = 66

    var body: some View {
        let all = TripEnds.minuteChoices(including: selected)
        LazyVGrid(columns: [GridItem(.adaptive(minimum: chipWidth), spacing: 8)], alignment: .leading, spacing: 8) {
            ForEach(all, id: \.self) { n in
                let on = n == selected
                Button {
                    choose(n)
                } label: {
                    Text("\(n) min").font(.wbNote).foregroundStyle(on ? WB.bg : WB.ink)
                        .fixedSize()
                        .frame(maxWidth: .infinity, minHeight: WB.Metric.tapTarget)
                        .background(Capsule().fill(on ? WB.accent : WB.bg))
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(L10n.tr(model.lang, "arrive.spoken.min", ["n": "\(n)"]))
                .accessibilityAddTraits(on ? .isSelected : [])
                .accessibilityIdentifier("minutes-\(n)")
            }
        }
        .padding(.vertical, 4)
    }
}
#endif
