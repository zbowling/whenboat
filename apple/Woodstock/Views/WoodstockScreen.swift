import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The compact screen (iPhone), study D "Harbor night": masthead, direction
/// switch, route, advisory, answer panel, three rows (none on a day with no
/// boats), `Full timetable ›`, and the footer at the foot of the screen
/// (docs/design/woodstock.md).
struct WoodstockScreen: View {
    @Environment(AppModel.self) private var model
    @State private var width: CGFloat = 390
    @State private var height: CGFloat = 0

    private var narrow: Bool { width <= WB.Metric.narrowWidth }
    private var gutter: CGFloat { narrow ? WB.Metric.narrowGutter : WB.Metric.gutter }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                WoodstockMasthead()
                    .padding(.leading, gutter)
                    .padding(.trailing, gutter - 4)
                    .padding(.top, 8)
                WoodstockBody(rowsLimit: 3, gutter: gutter, narrow: narrow)
                // At least 16 under the link; at the foot of the screen when it is taller than the content.
                Spacer(minLength: 16)
                if let s = model.state {
                    Footnote(WoodstockFooter.content(s)).padding(.horizontal, gutter)
                }
            }
            .padding(.bottom, 24)
            .frame(minHeight: height, alignment: .top)
        }
        .onGeometryChange(for: CGSize.self) {
            $0.size
        } action: {
            width = $0.width
            height = $0.height
        }
        .scrollBounceBehavior(.basedOnSize)
        .background(WB.bg)
        .refreshable { await model.pullToRefresh() }
    }
}

/// iPad: as WhenBoat's, the answer column (at most 480 wide) on the left and
/// the full timetable on the right.
struct WideWoodstockScreen: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    WoodstockMasthead(settingsShortcut: true)
                        .padding(.leading, WB.Metric.gutter)
                        .padding(.trailing, WB.Metric.gutter - 4)
                        .padding(.top, 16)
                    WoodstockBody(rowsLimit: nil, showsRows: false, gutter: WB.Metric.gutter, narrow: false)
                    if let s = model.state {
                        Footnote(WoodstockFooter.content(s)).padding(.horizontal, WB.Metric.gutter).padding(.top, 24)
                    }
                }
                .padding(.bottom, 32)
                .frame(maxWidth: 480, alignment: .leading)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .scrollBounceBehavior(.basedOnSize)
            .frame(minWidth: 360, idealWidth: 460, maxWidth: 480)
            Rectangle().fill(WB.rule).frame(width: 1).ignoresSafeArea()
            TimetableView(showsClose: false, showsAdvisory: false)
                .frame(minWidth: 320, maxWidth: .infinity)
        }
        .background(WB.bg)
    }
}

/// The mark, `Woodstock` `by WhenBoat` (one heading), and the gear.
struct WoodstockMasthead: View {
    @Environment(AppModel.self) private var model
    var settingsShortcut = false

    var body: some View {
        Masthead(name: Woodstock.name, byline: Woodstock.byline) {
            Button {
                model.presentedSheet = .settings
            } label: {
                GearIcon()
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Settings")
            .keyboardShortcut(settingsShortcut ? KeyboardShortcut(",", modifiers: .command) : nil)
        }
    }
}

/// Switch → route → advisory → answer panel → notices → rows → link. The
/// switch stays on top at every text size, because it decides what the
/// answer is; from AX1 the advisory and the panel lead and the route
/// follows them, as in WhenBoat. Everything from the advisory down is
/// WhenBoat's (`ClockAdvisory`, `ClockPanel`, `ClockFooter`).
struct WoodstockBody: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize
    var rowsLimit: Int?
    var showsRows = true
    var gutter: CGFloat = WB.Metric.gutter
    var narrow = false

    /// The study's tighter rhythm above the panel (WhenBoat's route → panel is 34).
    static let mastheadToSwitch: CGFloat = 16
    static let switchToRoute: CGFloat = 24
    static let routeToPanel: CGFloat = 24
    /// The dock route to the mode row: WhenBoat's 16 plus 8. The dots after
    /// TO hang below the route's frame from TO's dot, which sits `stopLine /
    /// 2 − 6` above the dock route's bottom where WhenBoat's sits `stopLine /
    /// 2 + 2` above its 44 pt TO button's: 8 pt lower at every text size. So
    /// the last dot clears a chosen segment's ring by WhenBoat's 9 pt (at 16
    /// it was 1), as on Android (WoodstockLocationTests checks it).
    static let routeToRow: CGFloat = GettingThereRow.routeToRow + 8
    /// A day the pair has no boats: 30 between the panel's words and the
    /// wave (the study's `.quiet .wave { margin-top: 30px }`).
    static let quietWaveGap: CGFloat = 30

    /// Study D on a day the pair has no boats (the engine's `noServiceToday`,
    /// every Monday): no rows and no `Remind me to leave` (the panel offers it
    /// only for a boat to leave for), more air above the wave, and the switch,
    /// route, `Full timetable ›` and footer as on any day. Decision
    /// 2026-12-06 (docs/design/woodstock.md, States). WhenBoat keeps its rows.
    static func isQuiet(_ s: ClockState) -> Bool { s.answer.state == .noServiceToday }

    var body: some View {
        DirectionSwitch()
            .padding(.horizontal, WB.Metric.panelMargin)
            .padding(.top, Self.mastheadToSwitch)
        if let s = model.state {
            let waveGap = Self.isQuiet(s) ? Self.quietWaveGap : nil
            // The mode row follows the dock route in both orders (docs/design/mode-picker.md); the switch stays on top.
            let modes = model.choosesGettingThere
            if typeSize.isAccessibilitySize {
                ClockAdvisory(gutter: gutter).padding(.top, 16)
                ClockPanel(state: s, narrow: narrow, waveGap: waveGap).padding(.top, hasBanner ? 12 : 16)
                DockRoute(state: s).padding(.horizontal, gutter).padding(.top, WB.Metric.routeToPanel)
                if modes { GettingThereRow(state: s).padding(.top, Self.routeToRow) }
            } else {
                DockRoute(state: s).padding(.horizontal, gutter).padding(.top, Self.switchToRoute)
                // The dock route to the row leaves the dots after TO WhenBoat's clearance (`routeToRow`),
                // and the row to the panel is `routeToPanel`, 24, as WhenBoat's.
                if modes { GettingThereRow(state: s).padding(.top, Self.routeToRow) }
                ClockAdvisory(gutter: gutter).padding(.top, Self.routeToPanel - 8)
                ClockPanel(state: s, narrow: narrow, waveGap: waveGap).padding(.top, hasBanner ? 12 : Self.routeToPanel)
            }
            ClockFooter(
                state: s, rowsLimit: rowsLimit, showsRows: showsRows, listsRows: !Self.isQuiet(s), gutter: gutter, footnote: nil,
                linkChevron: true)
        } else {
            EmptyClock().padding(.horizontal, WB.Metric.panelMargin).padding(.top, Self.switchToRoute)
        }
    }

    private var hasBanner: Bool { model.advisories.banner != nil }
}

/// The two-way switch that replaces WhenBoat's route pickers, commutes and
/// flip: `Towards Oakland` | `Towards Alameda`. The chosen half is a `panel`
/// capsule with a 1.5 pt `ink` outline; the other is plain `ink2` text. The
/// choice is remembered on the device (the App Group's settings, where the
/// widgets read it) and Reset forgets it. VoiceOver reads it as a segmented
/// control (`accessibilityRepresentation`, sized to the drawn switch), or
/// from AX1, where the halves stack, as a tab row of the drawn halves; Space
/// switches it from a keyboard.
struct DirectionSwitch: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize
    /// The drawn switch's height: the represented picker takes it, so its
    /// segments' frames are the drawn halves (VoiceOver's focus outlines and
    /// touch exploration), never taller and over the route below.
    @State private var drawnHeight: CGFloat = WB.Metric.tapTarget

    /// What the screen shows (a tapped alert may show the other way for a moment).
    private var selected: FixedPair.Way {
        model.state.flatMap(Woodstock.way) ?? Woodstock.pair.way(in: model.settings)
    }

    var body: some View {
        // From AX1 the halves stack, Towards Oakland on top, each full width.
        let stacked = typeSize.isAccessibilitySize
        let layout = stacked ? AnyLayout(VStackLayout(spacing: 4)) : AnyLayout(HStackLayout(alignment: .center, spacing: 0))
        let drawn = layout {
            ForEach(FixedPair.Way.allCases, id: \.self) { segment($0) }
        }
        .fixedSize(horizontal: false, vertical: true)
        // Caps at AX2 like the route, so at the largest sizes the answer stays near the top.
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        if stacked {
            // A segmented control's segments sit side by side, so over stacked
            // halves its frames would cross them (the right of `Towards
            // Oakland` would speak `Towards Alameda`). Stacked, the drawn
            // halves are the elements: a tab row, the chosen one `Selected`.
            drawn
                .accessibilityElement(children: .contain)
                .accessibilityLabel("Direction")
                .accessibilityAddTraits(.isTabBar)
                .accessibilityIdentifier("direction")
        } else {
            drawn
                .onGeometryChange(for: CGFloat.self) {
                    $0.size.height
                } action: {
                    drawnHeight = $0
                }
                .accessibilityRepresentation {
                    // An explicit closure, not `set: choose`: Swift 6.3 (Xcode 26.6, CI's
                    // runner) crashes in IRGen on the isolated method reference.
                    Picker("Direction", selection: Binding(get: { selected }, set: { choose($0) })) {
                        ForEach(FixedPair.Way.allCases, id: \.self) { Text(Woodstock.label($0)).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    .frame(height: drawnHeight)
                    .accessibilityIdentifier("direction")
                }
        }
    }

    private func segment(_ way: FixedPair.Way) -> some View {
        let on = way == selected
        return Button {
            choose(way)
        } label: {
            Text(Woodstock.label(way))
                .font(.helvetica(16, on ? .bold : .medium, relativeTo: .body))
                .foregroundStyle(on ? WB.ink : WB.ink2)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .frame(maxWidth: .infinity, minHeight: WB.Metric.tapTarget)
                .frame(maxHeight: .infinity)
                .background {
                    if on {
                        Capsule().fill(WB.panel)
                        Capsule().strokeBorder(WB.ink, lineWidth: 1.5)
                    }
                }
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
        // Space switches direction (WhenBoat's flip key): it presses the other half.
        .keyboardShortcut(on ? nil : KeyboardShortcut(.space, modifiers: []))
    }

    /// Tapping the chosen half does nothing; the other switches at once. The
    /// answer cross-fades (none with Reduce Motion); armed reminders stay.
    private func choose(_ way: FixedPair.Way) {
        guard way != selected else { return }
        let route = Woodstock.pair.route(way)
        model.browse(from: route.from, to: route.to)
    }
}

/// The route block: the dock labels on WhenBoat's transit line (hollow FROM
/// dot, filled TO dot), with no captions and no flip. One element, spoken
/// with the official names: `From Alameda Landing, Alameda Bohol Circle Dock,
/// to Jack London Square, Jack London Square Water Shuttle Dock`.
///
/// The ride line (`7 min ride`) waits for an engine string pinned in
/// service/fixtures (docs/design/woodstock.md, "Ride line"); until then the
/// block shows the two stops only.
struct DockRoute: View {
    let state: ClockState
    @Environment(AppModel.self) private var model
    @Environment(\.terminalLabels) private var labels
    @ScaledMetric(relativeTo: .body) private var stopLine: CGFloat = 21

    var body: some View {
        // The journey line (woodstock.md): the engine's line above FROM, heard as the route's FROM part.
        let you = state.youLine(from: Woodstock.spoken(state.from))
        let dotTop = max(0, stopLine / 2 - 6)
        // The directions button (docs/design/directions.md): at the end of the You line, else after the FROM dock's name.
        let directions = model.directionsControl(state)
        let atFrom = directions != nil && you.line == nil
        VStack(alignment: .leading, spacing: 0) {
            if let line = you.line { YouRow(line: line, toFromDot: dotTop, directions: directions != nil) }
            VStack(alignment: .leading, spacing: 10) {
                stop(state.from.label(labels), glyph: atFrom)
                stop(state.to.label(labels))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.leading, 30)
            .overlay(alignment: .leading) {
                // The ferry dash stays at full strength, so it never reads as the dotted walk leg.
                RouteLine(top: dotTop, bottom: dotTop, continues: true).frame(width: 18)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(you.spokenFrom), to \(Woodstock.spoken(state.to))")
        // Its own focus stop, after the route's one element.
        .directionsButton(directions, font: atFrom ? .wbStop : .wbZone)
        .background(alignment: .topLeading) { DirectionsOpenedMarker() }
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    /// A dock's name; FROM's is followed on its first line by the directions glyph's hidden copy, 8 pt after it.
    @ViewBuilder private func stop(_ name: String, glyph: Bool = false) -> some View {
        let text = Text(name).font(.wbStop).foregroundStyle(WB.ink).lineSpacing(1).fixedSize(horizontal: false, vertical: true)
        if glyph {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                text
                DirectionsGlyph.placeholder.font(.wbStop).fixedSize()
            }
        } else {
            text
        }
    }
}

/// The engine's footnote, `8 min to the dock + 2 min margin` (the rider's
/// time to the FROM dock and margin), then `Demo timetable` for synthetic
/// data and the realtime state where the engine leaves its operator
/// placeholder, as in WhenBoat's footnote. No operator name: the attribution
/// is in About.
enum WoodstockFooter {
    static func content(_ s: ClockState) -> Footnote.Content {
        Footnote.content(s, operatorWords: [s.synthetic ? String(localized: "Demo timetable") : nil, Footnote.realtime(s)])
    }
}
