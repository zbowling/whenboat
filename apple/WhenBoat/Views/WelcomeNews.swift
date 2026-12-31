import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The sheet after an update (docs/flows/welcome.md): one new thing, at the
/// bottom of the main screen with the answer still in view above it.
struct WelcomeNews: ViewModifier {
    /// The most of the screen the sheet takes, so the countdown stays in view.
    private static let share = 0.55

    @Environment(AppModel.self) private var model
    @State private var height: CGFloat = 600
    /// The sheet's own height, once it is laid out.
    @State private var sheet: CGFloat = 0
    /// False in the menu-bar popover.
    var shows = true

    func body(content: Content) -> some View {
        let rows = shows ? model.welcomeNews : nil
        content
            .environment(\.newsRoom, rows == nil || sheet == 0 ? nil : height - sheet)
            .safeAreaInset(edge: .bottom, spacing: 0) {
                if let rows {
                    NewsSheet(rows: rows, tallest: height * Self.share)
                        .onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: { sheet = $0 })
                        .wbUnfolds()
                }
            }
            .onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: { height = $0 })
            .wbGlides(rows == nil)
    }
}

extension EnvironmentValues {
    /// The height the sheet after an update leaves the main screen's column, or nil without it.
    @Entry var newsRoom: CGFloat?
}

private struct NewsSheet: View {
    @Environment(AppModel.self) private var model
    @State private var picked: Set<RoutePair> = []
    @State private var needs: CGFloat = 300
    /// The routes to pin; none for Woodstock, whose sheet offers the shuttle's alerts.
    let rows: [FerryRow]
    let tallest: CGFloat

    var body: some View {
        let shape = UnevenRoundedRectangle(topLeadingRadius: 24, topTrailingRadius: 24, style: .continuous)
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                WelcomeText(rows.isEmpty ? "news.shuttle" : "news.pin", .wbLead).accessibilityAddTraits(.isHeader)
                WelcomeText(about).padding(.top, 4).padding(.bottom, 8)
                PinRows(rows: rows, picked: $picked)
                VStack(spacing: 4) {
                    if rows.isEmpty { ShuttleAlertButtons() } else { PinButtons(picked: rows.map(\.pair).filter(picked.contains)) }
                }
                .padding(.top, 12)
            }
            .padding(.horizontal, WB.Metric.gutter)
            .padding(.top, 20)
            .padding(.bottom, 8)
            .onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: { needs = $0 })
        }
        .scrollBounceBehavior(.basedOnSize)
        .frame(maxWidth: 520)
        .frame(height: min(needs, tallest))
        .clipShape(shape)
        // Down to the screen's edge, behind the tab bar.
        .background { shape.fill(WB.bg).shadow(color: .black.opacity(0.18), radius: 12, y: -2).ignoresSafeArea(edges: .bottom) }
        .overlay { shape.stroke(WB.rule).ignoresSafeArea(edges: .bottom) }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("welcome-news")
        .onAppear { model.welcome.newsShows = true }
        .onDisappear { model.welcome.newsShows = false }
    }

    private var about: String {
        if rows.isEmpty { return "news.shuttleBody" }
        return model.welcomeOffer.alerts ? "news.pinBody" : "news.pinBodyNoAlerts"
    }
}
