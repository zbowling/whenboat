import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// `Wave motion` (Settings → Display, WhenBoat and Woodstock): the answer
/// panel's wave drifts and its boat bobs while the times are current. The
/// label and the footer are the engine's (`TrackConstants.waveMotionWords`); the footer is the
/// one sentence that says what the boat is, and that its place isn't tracked.
/// Rules: docs/design/motion-accessibility.md.
struct WaveMotionToggle: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        Toggle(TrackConstants.waveMotionWords(model.lang).label, isOn: $model.settings.waveMotion)
    }

    static var footer: some View { Text(TrackConstants.waveMotionWords(EngineLanguage.current).footer).font(.wbZone).wbFormNote() }
}
