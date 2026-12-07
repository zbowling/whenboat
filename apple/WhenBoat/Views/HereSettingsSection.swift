#if os(iOS)
import SwiftUI
import UIKit
import WhenBoatKit
import WhenBoatUI

/// `From where you are` (docs/domain/travel-time.md, "Opt-in and
/// permissions"), iPhone and iPad only: off by default. The switch is the
/// only thing that can raise the OS's location prompt. With it on, how the
/// rider gets there while browsing (Woodstock: always), the parking minutes
/// with Drive, and a status row when iOS has location or Precise Location
/// off, with `Open Settings`. The main screen never nags.
struct HereSettingsSection: View {
    @Environment(AppModel.self) private var model
    /// Woodstock's wording: `Getting there`, the dock, no commutes.
    var companion = false
    /// The terminal whose usual parking and walk the stepper starts from.
    var terminal: String?

    var body: some View {
        @Bindable var model = model
        Section {
            Toggle(
                "Estimate from my location",
                isOn: Binding(get: { model.settings.estimateFromLocation }, set: { model.setEstimateFromLocation($0) }))
            if model.settings.estimateFromLocation {
                switch model.location.statusRow {
                case .locationOff: statusRow("Location is off for \(model.config.appName)")
                case .preciseOff: statusRow("Precise Location is off")
                case .none: EmptyView()
                }
                Picker(companion ? "Getting there" : "Getting there when browsing", selection: $model.settings.browseTravelMode) {
                    Text("Walk").tag(TravelMode.walk)
                    Text("Drive").tag(TravelMode.drive)
                }
                if model.settings.browseTravelMode == .drive, let minutes = parking {
                    Stepper(
                        "Parking and walk to the gate: \(minutes) min",
                        value: Binding(get: { minutes }, set: { model.settings.parkAndWalkMinutes = $0 }), in: 0...60)
                }
            }
        } header: {
            Text("From where you are")
        } footer: {
            Text(footer).font(.wbZone)
        }
    }

    /// The rider's minutes once set, else the terminal's usual value from the
    /// travel table (none without a table: there's no estimate then).
    private var parking: Int? {
        model.settings.parkAndWalkMinutes ?? terminal.flatMap { model.location.parkAndWalkDefault(terminal: $0) }
    }

    /// The same pattern as the notifications row: the sentence, then `Open Settings`.
    private func statusRow(_ text: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(text)
            Button("Open Settings") {
                if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            }
        }
    }

    /// The owner's copy (Woodstock says Woodstock and dock, and has no
    /// commutes), ending with `About this data` → whenboat.com/licenses#travel.
    private var footer: AttributedString {
        let app = model.config.appName
        let place = companion ? "dock" : "terminal"
        var words =
            "\(app) uses your location on this device, only while it's open, to estimate how long it takes you to get to the \(place). \(app) never sends or saves your location. "
        if !companion { words += "Commutes use each window's own way of getting there. " }
        words += "Travel times come from OpenStreetMap data. "
        var out = AttributedString(words)
        var link = AttributedString("About this data")
        var c = URLComponents(url: model.config.site("licenses"), resolvingAgainstBaseURL: false)
        c?.fragment = "travel"
        link.link = c?.url
        out.append(link)
        return out
    }
}
#endif
