import SwiftUI
import WhenBoatKit

/// `Light on the 3D map` (Settings → Display, WhenBoat and Woodstock):
/// daylight unless the rider picks another, or the hour's. The words are the engine's.
/// Absent where there is only the 2D map.
/// Rules: docs/flows/live-boats.md "Light the map".
struct MapLightPicker: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        if AppContent.settings.bay3d {
            Picker(L10n.tr(model.lang, "mapLight"), selection: $model.settings.mapLight) {
                ForEach(MapLight.allCases, id: \.self) { Text($0.label(model.lang)) }
            }
        }
    }
}
