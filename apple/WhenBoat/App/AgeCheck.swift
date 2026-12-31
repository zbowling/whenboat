// Asks the App Store for the rider's age group, which decides what the app may offer them
// (docs/flows/age.md).

import SwiftUI
import WhenBoatKit

#if !DIRECT_DISTRIBUTION
// Its types aren't marked Sendable.
@preconcurrency import DeclaredAgeRange
#endif

/// The rider's age group, from the App Store's answer.
/// In memory only: never saved, logged or sent.
@MainActor
@Observable
final class AgeCheck {
    private(set) var group = AgeGroup.unanswered
    /// The system is asked for the age range right now, and takes the screen's touches while it is.
    private(set) var takesTouches = false
    @ObservationIgnored private var asking = false

    /// `answer` returns nil where the store doesn't share an age by itself.
    /// Asked once per launch, and again while the store can't be reached.
    func ask(_ answer: @MainActor () async -> AgeAnswer?) async {
        guard group == .unanswered, !asking else { return }
        asking = true
        defer { asking = false }
        group = AgeGroup(await answer() ?? .notShared)
    }

    /// Runs the system's request with `takesTouches` set: a moment before, so a button that turns off for it
    /// is seen off first, and never for more than three seconds, however long the store takes.
    func takingTouches<Answer>(_ request: () async throws -> Answer) async rethrows -> Answer {
        takesTouches = true
        let limit = Task {
            try await Task.sleep(for: .seconds(3))
            takesTouches = false
        }
        defer {
            limit.cancel()
            takesTouches = false
        }
        try? await Task.sleep(for: .milliseconds(100))
        return try await request()
    }
}

/// Asks the App Store for the age range when the app comes forward. A system
/// that can't be asked, and the Mac's direct download, have no age to give.
struct AgeCheckPrompt: ViewModifier {
    let model: AppModel

    /// Flow: docs/flows/age.md#decide-what-to-offer
    func body(content: Content) -> some View {
        asking(content).onChange(of: model.age.group) { _, group in
            if !group.allowsAlerts, model.routeAlerts?.state.on == true { Task { await model.setRouteAlerts(false) } }
        }
        .onChange(of: model.age.group) { model.allowExactTimes(model.location) }
        .onChange(of: model.settings.sharing, initial: true) { model.followCrashReports() }
        .onChange(of: model.age.group) { model.followCrashReports() }
        // The app opened before the store answered.
        .onChange(of: model.age.group) { if model.mainVisible { model.countWhatIsOn() } }
    }

    @ViewBuilder
    private func asking(_ content: Content) -> some View {
        #if !DIRECT_DISTRIBUTION
        if #available(iOS 26.4, macOS 26.4, *), !model.config.demo {
            content.modifier(StoreAgeCheck(age: model.age))
        } else {
            content.task { await model.age.ask { nil } }
        }
        #else
        content.task { await model.age.ask { nil } }
        #endif
    }
}

#if !DIRECT_DISTRIBUTION
@available(iOS 26.4, macOS 26.4, *)
private struct StoreAgeCheck: ViewModifier {
    let age: AgeCheck
    @Environment(\.requestAgeRange) private var requestAgeRange
    @Environment(\.scenePhase) private var phase

    func body(content: Content) -> some View {
        content
            .onChange(of: phase == .active, initial: true) { _, active in
                // Not `.task`: a system sheet makes the scene inactive, which would cancel the request.
                if active { Task { await age.ask(storeAnswer) } }
            }
            #if os(macOS)
        // The menu-bar window has no scene phase of its own.
        .onAppear { Task { await age.ask(storeAnswer) } }
            #endif
    }

    /// Only where the system must share the age range, so no one else sees a request.
    /// Flow: docs/flows/age.md#ask-the-store
    private func storeAnswer() async -> AgeAnswer? {
        // This fails with `notAvailable` too, before anyone was asked.
        guard let required = try? await AgeRangeService.shared.requiredRegulatoryFeatures else { return .unavailable }
        guard required.contains(.declaredAgeRangeRequired) else { return nil }
        do {
            let range = try await age.takingTouches {
                try await requestAgeRange(ageGates: AgeGroup.teenFrom, AgeGroup.adultFrom)
            }
            switch range {
            case .sharing(let range): return .range(lower: range.lowerBound, upper: range.upperBound)
            case .declinedSharing: return .notShared
            @unknown default: return .notShared
            }
        } catch AgeRangeService.Error.notAvailable {
            return .notShared
        } catch {
            // A no, or no age to give: asking again would bring the system's sheet back.
            if #available(iOS 27, macOS 27, *), let error = error as? AgeRangeService.Error,
                error == .declinedOnboarding || error == .invalidAccount
            {
                return .notShared
            }
            return .unavailable
        }
    }
}
#endif
