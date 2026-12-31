import SwiftUI
import WatchKit
import WhenBoatKit
import WhenBoatUI

/// The watch's trip picker, opened from the route: `Use iPhone's trip`, then
/// `Your trips` (the phone's trip and the seed, and their reverses), then
/// `Leaving from`, whose terminal opens `Going to` with only the terminals it
/// serves. One tap on a trip or a destination picks (with the swap's click)
/// and closes. Rows are short names only, as the route on the clock shows
/// them. One checkmark at most: `Use iPhone's trip`, or the watch's own
/// choice; `Leaving from` rows only open the next list and are never checked.
/// The Digital Crown scrolls the list.
/// Rules: docs/platforms/apple.md "The watch's own choice (swap and trip picker)".
struct WatchTripPicker: View {
    @Environment(WatchModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let catalog = model.store.terminals
        let shown = model.state.map { TripPair(from: $0.route.from, to: $0.route.to) }
        let own = model.showsOwnChoice
        NavigationStack {
            List {
                Section {
                    WatchPickerRow(title: String(localized: "Use iPhone's trip"), selected: !own) {
                        WKInterfaceDevice.current().play(.click)
                        model.usePhoneTrip()
                        dismiss()
                    }
                    .accessibilityIdentifier("watch-use-phone")
                } header: {
                    // What the sheet is for (the iPhone's hint for the route), as a header
                    // that wraps: a navigation title this long would scroll under the close button.
                    WatchPickerHeader(title: String(localized: "Choose terminals"))
                }
                let trips = model.usualTrips
                if !trips.isEmpty {
                    Section {
                        ForEach(trips, id: \.self) { pair in
                            let from = Self.name(pair.from, catalog)
                            let to = Self.name(pair.to, catalog)
                            WatchPickerRow(
                                title: "\(from) → \(to)", spoken: String(localized: "From \(from) to \(to)"), selected: own && pair == shown
                            ) {
                                WKInterfaceDevice.current().play(.click)
                                model.choose(pair)
                                dismiss()
                            }
                            .accessibilityIdentifier("watch-trip-\(pair.from)-\(pair.to)")
                        }
                    } header: {
                        WatchPickerHeader(title: String(localized: "Your trips"))
                    }
                }
                Section {
                    ForEach(WatchTrip.origins(catalog: catalog)) { t in
                        NavigationLink(value: t.id) {
                            WatchPickerLabel(title: t.shortName, selected: false)
                        }
                        .listRowBackground(WatchPickerRow.background)
                        .accessibilityIdentifier("watch-from-\(t.id)")
                    }
                } header: {
                    WatchPickerHeader(title: String(localized: "Leaving from"))
                }
            }
            .navigationDestination(for: String.self) { from in
                WatchDestinationList(from: from, current: own ? shown : nil, close: { dismiss() })
            }
            .containerBackground(WB.bg, for: .navigation)
        }
    }

    /// A trip's stop as the main screen shows it: the short name.
    private static func name(_ id: String, _ catalog: TerminalCatalog?) -> String {
        catalog?.terminals.first { $0.id == id }?.shortName ?? id
    }
}

/// `Going to`: only the terminals served from `from`, short names. The
/// watch's own choice is checked when it leaves from `from`.
struct WatchDestinationList: View {
    @Environment(WatchModel.self) private var model
    let from: String
    let current: TripPair?
    let close: () -> Void

    var body: some View {
        List {
            ForEach(WatchTrip.destinations(from: from, catalog: model.store.terminals)) { t in
                let selected = current == TripPair(from: from, to: t.id)
                WatchPickerRow(title: t.shortName, selected: selected) {
                    WKInterfaceDevice.current().play(.click)
                    model.choose(TripPair(from: from, to: t.id))
                    close()
                }
                .accessibilityIdentifier("watch-to-\(t.id)")
            }
        }
        .navigationTitle("Going to")
        .containerBackground(WB.bg, for: .navigation)
    }
}

/// A row that picks: the title, a checkmark when it is what the watch follows.
struct WatchPickerRow: View {
    static let background = RoundedRectangle(cornerRadius: 14, style: .continuous).fill(WB.panel)

    let title: String
    var spoken: String?
    let selected: Bool
    let action: () -> Void

    init(title: String, spoken: String? = nil, selected: Bool, action: @escaping () -> Void) {
        self.title = title
        self.spoken = spoken
        self.selected = selected
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            WatchPickerLabel(title: title, selected: selected)
        }
        .buttonStyle(.plain)
        .listRowBackground(Self.background)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken ?? title)
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }
}

struct WatchPickerLabel: View {
    let title: String
    let selected: Bool

    var body: some View {
        HStack(spacing: 6) {
            Text(title)
                .font(.helvetica(15, .medium, relativeTo: .body))
                .foregroundStyle(WB.ink)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 4)
            if selected {
                // Scales with the row's text (a text style, not a fixed size).
                Image(systemName: "checkmark").font(.system(.footnote, weight: .semibold)).foregroundStyle(WB.accent)
                    .accessibilityHidden(true)
            }
        }
        .frame(maxWidth: .infinity, minHeight: WB.Metric.tapTarget, alignment: .leading)
        .contentShape(Rectangle())
    }
}

struct WatchPickerHeader: View {
    let title: String

    var body: some View {
        Text(title).wbLabelStyle().accessibilityAddTraits(.isHeader)
    }
}
