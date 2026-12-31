// Asks the rider to help improve WhenBoat, keeps the choice, and sends only what
// they chose to share (docs/flows/sharing.md).

import SwiftUI
import WhenBoatKit

#if canImport(WidgetKit)
import WidgetKit
#endif

/// Whether `Help improve WhenBoat?` may still show since the app started. In memory only.
@MainActor
@Observable
final class SharingPrompt {
    /// Off once it was answered or left, or when the app was opened from a widget, an alert or a link.
    var open = true
    @ObservationIgnored fileprivate var crashes: CrashReportRule?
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
        // The first launch has a screen for it (docs/flows/welcome.md).
        guard sharingOffered, sharing.open, settings.welcome.step == nil else { return .none }
        return settings.sharing.ask(age.group, setUp: setupStage == .none, ordinary: !config.staged, onTrip: !lockScreenTrips.isEmpty)
    }

    func chooseSharing(_ action: SharingAction) {
        let screen = welcomeStep == .sharing
        sharing.open = false
        welcome.asked = true
        settings.sharing = settings.sharing.applying(action)
        if screen { welcomeNext() }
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

/// What the rider chose to share, sent. The demo sends nothing.
extension AppModel {
    /// The rider used `feature`: counted once a day if they share feature counts.
    func used(_ feature: SharedFeature) {
        guard sharingOffered, let board = state?.board else { return }
        let sends = settings.sharing.sends(age.group)
        let today = WBTime.localDate(config.clock.now(), board.timeZone)
        Task { await shared.used(feature, today: today, sends: sends) }
    }

    /// The choice or the age group, as the app opens and whenever it changes.
    func followCrashReports() {
        guard SharingChoice.available, !config.demo else { return }
        var rule = sharing.crashes ?? CrashReportRule(saved: settings.sharing)
        if let earlier = rule.follow(settings.sharing, age.group) { CrashReporter.start(earlier) }
        sharing.crashes = rule
    }

    /// The main view showed: that is an open, and the widget, location and route alerts count as used while they are on.
    func countWhatIsOn() {
        guard sharingOffered else { return }
        used(.open)
        used(.openMonth)
        if location.enabled, location.permission == .granted(precise: true) { used(.location) }
        if let alerts = routeAlerts?.state, alerts.on, !alerts.picked.isEmpty { used(.routeAlerts) }
        #if canImport(WidgetKit)
        Task {
            if let widgets = try? await WidgetCenter.shared.currentConfigurations(), !widgets.isEmpty { used(.widget) }
        }
        #endif
    }

    /// On my way started for a boat of `board`: the feature and, from a fresh fix only, the rough distance.
    func leftFor(_ board: DepartureBoard) {
        used(.onMyWay)
        guard sharingOffered, sharedKinds.contains(.distance), let meters = location.straightMeters(to: board.from.id) else { return }
        let sends = settings.sharing.sends(age.group)
        Task { await shared.leftFor(region: board.region, terminal: board.from.id, meters: meters, sends: sends) }
    }
}

/// The question over the app's window, and what ends it.
struct SharingCover: ViewModifier {
    let model: AppModel
    @Environment(\.scenePhase) private var phase

    func body(content: Content) -> some View {
        let asking = model.sharingAsk == .full
        content
            // Also the Mac's tabs, which sit in the title bar, above the question.
            .disabled(asking)
            .accessibilityHidden(asking)
            .overlay { if asking { SharingView().environment(model) } }
            .onChange(of: phase) { _, now in if now == .background { model.leftSharing() } }
            .onChange(of: model.age.group, initial: true) { _, group in model.sharingAgeKnown(group) }
    }
}
