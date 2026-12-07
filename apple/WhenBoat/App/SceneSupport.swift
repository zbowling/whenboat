import SwiftUI

// What a scene showing the answer needs, shared by the WhenBoat app and the
// Woodstock app (docs/design/woodstock.md): visibility for realtime and
// advisory polling, and how a control asks for a sheet.

/// Tells the model whether the main scene shows the answer (realtime is
/// polled only then). iPhone and iPad follow the app-wide phase, so an iPad
/// window closing while another stays open doesn't stop polling. The Mac
/// follows the window itself: the app stays active when its window closes in
/// menu-bar mode.
struct AnswerVisibility: ViewModifier {
    let model: AppModel
    let phase: ScenePhase

    func body(content: Content) -> some View {
        #if os(macOS)
        content.background(WindowVisibility { model.setVisible(AppModel.sceneSurface, $0) })
        #else
        content
            .onAppear { model.setVisible(AppModel.sceneSurface, phase == .active) }
            .onChange(of: phase) { _, p in model.setVisible(AppModel.sceneSurface, p == .active) }
        #endif
    }
}

/// How a control asks for a sheet. The main window presents it in place; the
/// Mac menu-bar popover first brings the main window forward, where sheets attach.
struct PresentSheetAction: Sendable {
    let action: @MainActor @Sendable (AppModel.Sheet) -> Void
    @MainActor func callAsFunction(_ sheet: AppModel.Sheet) { action(sheet) }
}

extension EnvironmentValues {
    @Entry var presentSheet: PresentSheetAction?
    /// The Mac's menu-bar window shows this answer panel (sheets open on the
    /// main window, never over it).
    @Entry var inMenuBarPopover = false
}
