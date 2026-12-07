import SwiftUI
import WhenBoatKit
import WhenBoatUI
import WidgetKit

// Woodstock by WhenBoat's widgets (docs/design/woodstock.md, "Widgets and
// Lock Screen"): WhenBoat's timeline (`LeaveProvider`) and glance strings in
// the direction remembered in the app, always in the dark Harbor-night set.
// No flip, no Live Activity, no control in v1.

struct WoodstockWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: LeaveEntry

    var body: some View {
        // Always the dark set, in both appearances (Increase Contrast resolves
        // the dark increased-contrast set). Lock Screen accessories take the
        // system's vibrant rendering instead.
        content
            .environment(\.colorScheme, isHomeScreen ? .dark : colorScheme)
            .containerBackground(for: .widget) {
                if isHomeScreen { WB.panel.environment(\.colorScheme, .dark) } else { Color.clear }
            }
    }

    @Environment(\.colorScheme) private var colorScheme

    private var isHomeScreen: Bool { family == .systemSmall || family == .systemMedium || family == .systemLarge }

    @ViewBuilder private var content: some View {
        if let s = entry.state {
            let glance = WidgetGlance(s, destination: s.to.label(Woodstock.dockLabels, short: true))
            let way = Woodstock.way(s).map(Woodstock.label)
            switch family {
            case .systemSmall:
                LeaveBlock(glance: glance, caption: way, accentable: true)
                    .padding(.horizontal, 16)
                    .padding(.top, 14)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .overlay(alignment: .bottom) { WaveFoot(height: 22, accentable: true) }
            case .systemMedium:
                WoodstockMedium(state: s, glance: glance, way: way)
                    .padding(.horizontal, 16)
                    .padding(.top, 14)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .overlay(alignment: .bottom) { WaveFoot(height: 22, accentable: true) }
            case .systemLarge:
                VStack(alignment: .leading, spacing: 0) {
                    WoodstockMedium(state: s, glance: glance, way: way)
                    WidgetRows(rows: s.rows(limit: LeaveProvider.rowCount, armed: entry.armed, now: entry.date)).padding(.top, 14)
                }
                .padding(.horizontal, 16)
                .padding(.top, 14)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .overlay(alignment: .bottom) { WaveFoot(height: 24, accentable: true) }
            case .accessoryInline:
                InlineLeave(glance: glance)
            case .accessoryCircular:
                CircularLeave(glance: glance)
            default:
                // accessoryRectangular: `5:26 ferry · Jack London Square` (the TO dock label).
                LockScreenRectangular(glance: glance, state: s)
            }
        } else {
            Text(entry.message ?? LeaveProvider.emptyMessage)
                .font(.helvetica(13, relativeTo: .footnote))
                .foregroundStyle(isHomeScreen ? WB.ink2 : .secondary)
                .padding(isHomeScreen ? 16 : 0)
        }
    }
}

/// The medium widget (and the large widget's top): the leave block on the
/// left; on the right the route with the dock labels (no flip: the widget
/// follows the app), then the engine's next line and, for demo data, the
/// Demo marker.
struct WoodstockMedium: View {
    let state: ClockState
    let glance: WidgetGlance
    let way: String?

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            LeaveBlock(glance: glance, showsDemo: false, caption: way, accentable: true)
                .frame(width: WidgetColumns.leave, alignment: .leading)
            VStack(alignment: .leading, spacing: 0) {
                MiniRoute(
                    from: state.from.label(Woodstock.dockLabels, short: true), to: state.to.label(Woodstock.dockLabels, short: true),
                    labels: false)
                if let line = state.answer.text.zoneNote ?? state.answer.text.next {
                    Text(line)
                        .font(.helvetica(13, relativeTo: .footnote).monospacedDigit())
                        .foregroundStyle(WB.ink2)
                        .lineLimit(2)
                        .padding(.top, 8)
                }
                if glance.synthetic { DemoMarker().padding(.top, 4) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 4)
        }
    }
}

struct WoodstockLeaveWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "WoodstockLeave", provider: LeaveProvider()) { entry in
            WoodstockWidgetView(entry: entry)
        }
        // WhenBoat's gallery copy until the owner decides the noun `ferry` for the shuttle.
        .configurationDisplayName("Leave for the ferry")
        .contentMarginsDisabled()
        .description("When to leave for the ferry, from the timetable on this device.")
        .supportedFamilies(Self.families)
    }

    /// The large widget is for iPad, as WhenBoat's.
    @MainActor static var families: [WidgetFamily] {
        [.systemSmall, .systemMedium] + (UIDevice.current.userInterfaceIdiom == .pad ? [.systemLarge] : [])
            + [.accessoryRectangular, .accessoryInline, .accessoryCircular]
    }
}

@main
struct WoodstockWidgetBundle: WidgetBundle {
    var body: some Widget {
        WoodstockLeaveWidget()
        // The next shuttle on the Lock Screen and in the Dynamic Island (decision 13a): WhenBoat's views, Harbor night.
        CatchLiveActivity()
    }
}

#Preview("Small", as: .systemSmall) { WoodstockLeaveWidget() } timeline: { LeaveProvider.demoEntry() }
#Preview("Medium", as: .systemMedium) { WoodstockLeaveWidget() } timeline: { LeaveProvider.demoEntry() }
#Preview("Lock Screen", as: .accessoryRectangular) { WoodstockLeaveWidget() } timeline: { LeaveProvider.demoEntry() }
