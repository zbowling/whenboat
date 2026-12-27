import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The one boat as the panel's title. A tap centres it, every time.
struct OneBoatTitle: View {
    let boat: Vessel
    let line: String
    let terminals: [LiveTerminal]
    let pick: (Vessel) -> Void
    @Environment(AppModel.self) private var model

    var body: some View {
        HStack(spacing: 0) {
            Button {
                pick(boat)
            } label: {
                BoatRow(selected: false, vessel: boat, line: line, afloat: boat.words(lang: model.lang) != nil)
            }
            .buttonStyle(.plain)
            .accessibilityHint(Text("Shows it on the map"))
            .accessibilityAddTraits(.isHeader)
            .accessibilityIdentifier("live-boat")
            ShareBoatButton(vessel: boat, terminals: terminals).padding(.trailing, 4)
        }
        .padding(.horizontal, -WB.Metric.narrowGutter)
    }
}

/// Under the list: what the positions are, the one boat and its facts, and whose positions they are.
struct LiveBoatsFoot: View {
    let boat: Vessel?
    /// One boat runs the route.
    let one: Bool
    let doc: VesselsDoc?
    @Environment(AppModel.self) private var model

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            LiveBoatsNote(one: one).padding(.horizontal, WB.Metric.narrowGutter)
            if let boat, let facts = boat.words(lang: model.lang) {
                BoatOnWater(hull: boat.hull, facts: facts).padding(.vertical, 6)
            }
            if let attribution = doc?.attribution { Text(verbatim: attribution).padding(.horizontal, WB.Metric.narrowGutter) }
        }
        .font(.wbFootnote).foregroundStyle(WB.ink2)
        .fixedSize(horizontal: false, vertical: true)
        .padding(.vertical, 20)
    }
}

extension Vessel {
    /// Its facts in words, nil when nothing is known of it.
    func words(lang: String) -> Labels.BoatFactsLabel? {
        facts.map { Labels.boatFacts($0, lang: lang) }.flatMap { $0.isEmpty ? nil : $0 }
    }
}
