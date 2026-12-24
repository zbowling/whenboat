import SwiftUI
import WhenBoatKit

/// Whether `Help improve WhenBoat?` may still show since the app started. In memory only.
@MainActor
@Observable
final class SharingPrompt {
    /// Off once it was answered or left, or when the app was opened from a widget, an alert or a link.
    var open = true
}

/// Helping improve WhenBoat (docs/flows/sharing.md): the question and the choice.
extension AppModel {
    /// The build has something to share, and the rider's age range allows asking.
    var sharingOffered: Bool { SharingChoice.available && !config.demo && age.group.allowsSharing }

    /// What this product can share: the distance is an On my way trip's.
    var sharedKinds: [SharedKind] {
        #if os(iOS) && !WOODSTOCK
        SharedKind.allCases
        #else
        SharedKind.allCases.filter { $0 != .distance }
        #endif
    }

    /// The question to show over the answer.
    var sharingAsk: SharingAsk {
        guard sharingOffered, sharing.open else { return .none }
        return settings.sharing.ask(age.group, setUp: setupStage == .none, ordinary: true, onTrip: !lockScreenTrips.isEmpty)
    }

    func chooseSharing(_ action: SharingAction) {
        sharing.open = false
        settings.sharing = settings.sharing.applying(action)
    }

    /// The question went away without a choice: closed, or the app left the front.
    func leftSharing() {
        if sharingAsk == .full { chooseSharing(.close) }
    }

    /// The store says the rider is under 18: an earlier yes is over.
    func sharingAgeKnown(_ group: AgeGroup) {
        guard group == .child || group == .teen else { return }
        settings.sharing = settings.sharing.applying(.minor)
    }
}

/// The question over the app's window, and what ends it.
struct SharingCover: ViewModifier {
    let model: AppModel
    @Environment(\.scenePhase) private var phase

    func body(content: Content) -> some View {
        let asking = model.sharingAsk == .full
        content
            .allowsHitTesting(!asking)
            .accessibilityHidden(asking)
            .overlay { if asking { SharingView().environment(model) } }
            .onChange(of: phase) { _, now in if now == .background { model.leftSharing() } }
            .onChange(of: model.age.group, initial: true) { _, group in model.sharingAgeKnown(group) }
    }
}
