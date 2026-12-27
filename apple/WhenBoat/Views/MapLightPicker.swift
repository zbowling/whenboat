import SwiftUI
import WhenBoatKit

/// `Light on the 3D map` (Settings → Display, WhenBoat and Woodstock): the
/// hour's light, or dawn, daylight, dusk or night. The words are the engine's.
/// Absent where there is only the 2D map.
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
