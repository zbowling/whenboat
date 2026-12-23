import StoreKit
import SwiftUI
import WhenBoatKit

// What a scene showing the answer needs, shared by the WhenBoat app and the
// Woodstock app (docs/design/woodstock.md): visibility for realtime and
// advisory polling, and how a control asks for a sheet.

/// Tells the model whether the main scene shows the answer (realtime is
/// polled only then). iPhone and iPad follow the app-wide phase, so an iPad
/// window closing while another stays open doesn't stop polling. The Mac
/// follows the window itself: the app stays active when its window closes in
/// menu-bar mode. On the Live boats tab the answer isn't on screen. Settings
/// counts as the answer: what it changes needs a fix and the latest times.
struct AnswerVisibility: ViewModifier {
    let model: AppModel
    let phase: ScenePhase
    #if os(macOS)
    @State private var windowVisible = false
    #endif

    private func update(_ shown: Bool, _ tab: AppModel.MainTab) {
        model.setVisible(AppModel.sceneSurface, shown && tab != .live)
    }

    func body(content: Content) -> some View {
        #if os(macOS)
        content
            .background(
                WindowVisibility {
                    windowVisible = $0
                    update($0, model.mainTab)
                }
            )
            .onChange(of: model.mainTab) { _, t in update(windowVisible, t) }
        #else
        content
            .onAppear { update(phase == .active, model.mainTab) }
            .onChange(of: phase) { _, p in update(p == .active, model.mainTab) }
            .onChange(of: model.mainTab) { _, t in update(phase == .active, t) }
        #endif
    }
}

/// Asks for a store rating, with the system's own prompt, once a good moment
/// has had a calm screen for a few seconds. Anything that covers the answer
/// starts the wait again. The Mac's direct download has no store to rate in.
struct ReviewPrompt: ViewModifier {
    let model: AppModel
    @Environment(\.requestReview) private var requestReview

    func body(content: Content) -> some View {
        #if DIRECT_DISTRIBUTION
        content
        #else
        content
            .onChange(of: model.visibleSurfaces.contains(AppModel.sceneSurface), initial: true) { _, seen in model.reviewSeen(seen) }
            .task(id: model.reviewReady) {
                guard model.reviewReady else { return }
                try? await Task.sleep(for: .seconds(ReviewAsk.settle))
                guard !Task.isCancelled, model.takeReviewAsk() else { return }
                requestReview()
            }
        #endif
    }
}

/// How a control asks for a sheet. The main window presents it as a sheet;
/// the Mac menu-bar popover shows it in place of the clock, so the main
/// window never comes forward for it.
struct PresentSheetAction: Sendable {
    let action: @MainActor @Sendable (AppModel.Sheet) -> Void
    @MainActor func callAsFunction(_ sheet: AppModel.Sheet) { action(sheet) }
}

/// How a sheet shown in place (the Mac menu-bar popover) closes: back to the clock.
struct CloseInPlaceAction: Sendable {
    let action: @MainActor @Sendable () -> Void
    @MainActor func callAsFunction() { action() }
}

extension EnvironmentValues {
    @Entry var presentSheet: PresentSheetAction?
    /// The Mac's menu-bar window shows this answer panel (its sheets show in
    /// place, never on the main window).
    @Entry var inMenuBarPopover = false
    /// Set where a sheet's view is shown in place rather than as a sheet.
    @Entry var closeInPlace: CloseInPlaceAction?
}

/// Opens a sheet from a view that may itself be shown in place: through the
/// environment's action where there is one (the Mac menu-bar popover, which
/// swaps its content), else on the main window.
struct ShowSheet: DynamicProperty {
    @Environment(AppModel.self) private var model
    @Environment(\.presentSheet) private var present

    @MainActor func callAsFunction(_ sheet: AppModel.Sheet) {
        if let present { present(sheet) } else { model.presentedSheet = sheet }
    }
}

/// A sheet's Close, Done or pick: `dismiss` as a sheet, and back to the clock
/// where the view is shown in place (the Mac menu-bar popover).
struct CloseSheet: DynamicProperty {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.closeInPlace) private var inPlace

    @MainActor func callAsFunction() {
        if let inPlace { inPlace() } else { dismiss() }
    }
}
