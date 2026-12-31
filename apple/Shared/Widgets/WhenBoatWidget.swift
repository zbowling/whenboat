import AppIntents
import SwiftUI
import WhenBoatKit
import WhenBoatUI
import WidgetKit

// WhenBoat's widget extension (iPhone, iPad and Mac) and the watchOS
// complication extension: the leave widget's layouts, the flip, the bundle.
// The timeline (`LeaveProvider`) and the shared pieces are in
// LeaveTimeline.swift and WidgetParts.swift.

struct LeaveWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: LeaveEntry

    var body: some View {
        content
            .widgetURL(url)
            .containerBackground(for: .widget) { isHomeScreen ? WB.panel : Color.clear }
    }

    /// Home Screen, iPad, Mac desktop and Notification Center sizes sit on
    /// `panel`; Lock Screen and watch-face accessories take the system's.
    private var isHomeScreen: Bool {
        #if os(iOS)
        family == .systemSmall || family == .systemMedium || family == .systemLarge
        #elseif os(macOS)
        true
        #else
        false
        #endif
    }

    private var url: URL? {
        guard entry.state != nil else { return URL(string: "whenboat://commute") }
        #if os(watchOS)
        // A tap on the face starts the watch's countdown for the boat shown; while one runs, it opens the app.
        if entry.countdown == nil, entry.state?.answer.state == .leave { return URL(string: "whenboat://countdown") }
        #endif
        // The app shows the trip it picks (it may know where the rider is); never a pick of the widget's.
        return URL(string: "whenboat://trip")
    }

    @ViewBuilder private var content: some View {
        #if os(watchOS)
        // The timeline leaves the countdown out when it is too far to its terminal (`LeaveProvider.getTimeline`).
        if let c = entry.countdown, c.phase(at: entry.date) != .ended {
            WatchCountdownFace(countdown: c, at: entry.date, style: entry.state?.style ?? .device, demo: entry.state?.synthetic == true)
        } else {
            answer
        }
        #else
        answer
        #endif
    }

    @ViewBuilder private var answer: some View {
        if let s = entry.state {
            let glance = WidgetGlance(s)
            switch family {
            #if !os(watchOS)
            case .systemSmall:
                LeaveBlock(glance: glance)
                    .padding(.horizontal, 16)
                    .padding(.top, 14)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .overlay(alignment: .bottom) { WaveFoot(height: 22) }
            case .systemMedium:
                MediumLayout(state: s, glance: glance)
                    .padding(.horizontal, 16)
                    .padding(.top, 14)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .overlay(alignment: .bottom) { WaveFoot(height: 22) }
            case .systemLarge:
                VStack(alignment: .leading, spacing: 0) {
                    MediumLayout(state: s, glance: glance)
                    WidgetRows(rows: s.rows(limit: LeaveProvider.rowCount, armed: entry.armed, now: entry.date)).padding(.top, 14)
                }
                .padding(.horizontal, 16)
                .padding(.top, 14)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .overlay(alignment: .bottom) { WaveFoot(height: 24) }
            #endif
            #if !os(macOS)
            case .accessoryInline:
                InlineLeave(glance: glance)
            case .accessoryCircular:
                CircularLeave(glance: glance)
            #endif
            #if os(watchOS)
            case .accessoryCorner:
                CornerLeave(glance: glance)
            #endif
            default:
                #if os(macOS)
                LeaveBlock(glance: glance).padding(16)
                #else
                // accessoryRectangular (Lock Screen and watch face)
                LockScreenRectangular(glance: glance, state: s)
                #endif
            }
        } else {
            WidgetMessage(entry: entry, isHomeScreen: isHomeScreen)
        }
    }
}

#if os(watchOS)
/// The watch face's corner: `5:00` with the ferry symbol and `Leave by` along
/// the curve, or `5:20` with `Departs at`. With no time to show, the symbol,
/// and the title along the curve (a corner label draws only symbols and text).
struct CornerLeave: View {
    let glance: WidgetGlance

    var body: some View {
        Group {
            if let time = glance.leaveTime {
                corner(time, glance.synthetic ? String(localized: "Demo · Leave by") : String(localized: "Leave by"))
            } else if let time = glance.departTime {
                corner(time, glance.synthetic ? String(localized: "Demo · Departs at") : String(localized: "Departs at"))
            } else {
                Image(systemName: "ferry.fill")
                    .widgetLabel(glance.synthetic ? String(localized: "\(glance.title) · Demo") : glance.title)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(glance.spoken)
    }

    private func corner(_ time: String, _ label: String) -> some View {
        Text(time)
            .font(.helvetica(fixed: 17, .bold).monospacedDigit())
            .widgetLabel { Text("\(Image(systemName: "ferry.fill")) \(label)") }
    }
}
#endif

#if !os(watchOS)
/// The medium widget (and the large widget's top): the leave block on the
/// left; on the right the route in miniature with the ↕︎ flip button (an App
/// Intent, so it works without opening the app), then the next option and,
/// for demo data, the Demo marker.
struct MediumLayout: View {
    let state: ClockState
    let glance: WidgetGlance
    static let leaveColumn = WidgetColumns.leave

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            // A fixed column for the time, so full terminal names fit beside the flip.
            LeaveBlock(glance: glance, showsDemo: false).frame(width: Self.leaveColumn, alignment: .leading)
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top, spacing: 4) {
                    MiniRoute(from: state.from.shortName, to: state.to.shortName)
                    Spacer(minLength: 0)
                    WidgetFlipButton(from: state.from.shortName, to: state.to.shortName)
                }
                if let line = state.glanceThird {
                    Text(line)
                        .font(.helvetica(13, relativeTo: .footnote).monospacedDigit())
                        .foregroundStyle(WB.ink2)
                        .lineLimit(2)
                        .padding(.top, 8)
                        .accessibilityHidden(true)
                }
                if glance.synthetic { DemoMarker().padding(.top, 4).accessibilityHidden(true) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 4)
        }
    }
}

/// The flip in a widget: blue arrows in a 36 pt circle of the page color (the
/// app's flip button, inverted onto the panel). The other way shows at once
/// and until the decision's next leg; the app makes it the rider's pick when
/// it next runs.
struct WidgetFlipButton: View {
    let from: String
    let to: String

    var body: some View {
        Button(intent: SwitchDirectionIntent()) {
            Image(systemName: "arrow.up.arrow.down")
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(WB.blue)
                .frame(width: 36, height: 36)
                .background(Circle().fill(WB.bg))
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Switch direction")
        .accessibilityHint("Shows \(to) to \(from)")
    }
}

#endif

struct WhenBoatLeaveWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "WhenBoatLeave", provider: LeaveProvider()) { entry in
            LeaveWidgetView(entry: entry)
        }
        .configurationDisplayName("Leave for the ferry")
        #if !os(watchOS)
        .contentMarginsDisabled()
        #endif
        .description("When to leave for your usual ferry, from the timetable on this device.")
        .supportedFamilies(Self.families)
    }

    /// The large widget is for iPad and the Mac (docs/design/surfaces.md).
    @MainActor static var families: [WidgetFamily] {
        #if os(watchOS)
        [.accessoryRectangular, .accessoryInline, .accessoryCircular, .accessoryCorner]
        #elseif os(macOS)
        // Desktop and Notification Center.
        [.systemSmall, .systemMedium, .systemLarge]
        #else
        [.systemSmall, .systemMedium] + (UIDevice.current.userInterfaceIdiom == .pad ? [.systemLarge] : [])
            + [.accessoryRectangular, .accessoryInline, .accessoryCircular]
        #endif
    }
}

@main
struct WhenBoatWidgetBundle: WidgetBundle {
    var body: some Widget {
        WhenBoatLeaveWidget()
        #if os(iOS)
        CatchLiveActivity()
        RemindNextBoatControl()
        #elseif os(macOS)
        // Control Center on the Mac (macOS 26): the same control, run by the app.
        if #available(macOS 26.0, *) { RemindNextBoatControl() }
        #endif
    }
}

#if !os(watchOS)
#Preview("Small", as: .systemSmall) { WhenBoatLeaveWidget() } timeline: { LeaveProvider.demoEntry() }
#Preview("Medium", as: .systemMedium) { WhenBoatLeaveWidget() } timeline: { LeaveProvider.demoEntry() }
#Preview("Large", as: .systemLarge) { WhenBoatLeaveWidget() } timeline: { LeaveProvider.demoEntry() }
#endif
#if !os(macOS)
#Preview("Lock Screen", as: .accessoryRectangular) { WhenBoatLeaveWidget() } timeline: { LeaveProvider.demoEntry() }
#endif
