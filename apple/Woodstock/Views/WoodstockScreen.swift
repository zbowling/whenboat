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
                WoodstockBody(rowsLimit: 3, gutter: gutter, narrow: narrow).modifier(ClockMoves())
                // At least 16 under the link; at the foot of the screen when it is taller than the content.
                Spacer(minLength: 16)
                if let s = model.shown {
                    Footnote(WoodstockFooter.content(s)).padding(.horizontal, gutter)
                }
            }
            .padding(.bottom, 24)
            .coordinateSpace(.named(AnswerFrame.column))
            .frame(minHeight: height, alignment: .top)
        }
        .onGeometryChange(for: CGSize.self) {
            $0.size
        } action: {
            width = $0.width
            height = $0.height
        }
        .modifier(ScrollsToPickedBoat())
        .modifier(WelcomeNews())
        .scrollBounceBehavior(.basedOnSize)
        .background(WB.bg)
        .refreshable { await model.pullToRefresh() }
    }
}

/// iPad: as WhenBoat's, the answer column (at most 480 wide) on the left and
/// the full timetable on the right.
struct WideWoodstockScreen: View {
    @Environment(AppModel.self) private var model
    /// The column is under its usual minimum (`TwoColumns`).
    @State private var narrow = false
    private var gutter: CGFloat { narrow ? WB.Metric.narrowGutter : WB.Metric.gutter }

    var body: some View {
        TwoColumns {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    WoodstockMasthead()
                        .padding(.leading, gutter)
                        .padding(.trailing, gutter - 4)
                        .modifier(MastheadTop())
                    WoodstockBody(rowsLimit: nil, showsRows: false, gutter: gutter, narrow: narrow)
                        .modifier(ClockMoves())
                    if let s = model.shown {
                        Footnote(WoodstockFooter.content(s)).padding(.horizontal, gutter).padding(.top, 24)
                    }
                }
                .padding(.bottom, 32)
                .coordinateSpace(.named(AnswerFrame.column))
                .frame(maxWidth: 480, alignment: .leading)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .modifier(ScrollsToPickedBoat())
            .modifier(WelcomeNews())
            .scrollBounceBehavior(.basedOnSize)
            .onGeometryChange(for: Bool.self, of: { $0.size.width < WB.Metric.narrowWidth }, action: { narrow = $0 })
            Rectangle().fill(WB.rule).ignoresSafeArea()
            TimetableView(showsClose: false, showsAdvisory: false)
        }
        .fillsTopBand()
        .background(WB.bg)
    }
}

/// The mark and `Woodstock` `by WhenBoat` (one heading).
struct WoodstockMasthead: View {
    var body: some View {
        Masthead(name: Woodstock.name, byline: Woodstock.byline) {}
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
    /// A day the pair has no boats: 30 between the panel's words and the
    /// wave (the study's `.quiet .wave { margin-top: 30px }`).
    static let quietWaveGap: CGFloat = 30

    /// Study D on a day the pair has no boats (the engine's `noServiceToday`,
    /// every Monday): no rows and no `Remind me to leave` (the panel offers it
    /// only for a boat to leave for), more air above the wave, and the switch,
    /// route, `Full timetable ›` and footer as on any day
    /// (docs/design/woodstock.md, States). WhenBoat keeps its rows.
    static func isQuiet(_ s: ClockState) -> Bool { s.answer.state == .noServiceToday }

    var body: some View {
        DirectionSwitch()
            .padding(.horizontal, WB.Metric.panelMargin)
            .padding(.top, Self.mastheadToSwitch)
        if let s = model.shown {
            let waveGap = Self.isQuiet(s) ? Self.quietWaveGap : nil
            if typeSize.isAccessibilitySize {
                ClockAdvisory(gutter: gutter).padding(.top, 16)
                ClockPanel(state: s, narrow: narrow, waveGap: waveGap).padding(.top, hasBanner ? 12 : 16)
                ExactAsk(gutter: gutter)
                DockRoute(state: s).padding(.horizontal, gutter).padding(.top, WB.Metric.routeToPanel)
            } else {
                DockRoute(state: s).padding(.horizontal, gutter).padding(.top, Self.switchToRoute)
                ClockAdvisory(gutter: gutter).padding(.top, Self.routeToPanel - 8)
                ClockPanel(state: s, narrow: narrow, waveGap: waveGap).padding(.top, hasBanner ? 12 : Self.routeToPanel)
                ExactAsk(gutter: gutter)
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
        .background {
            if !stacked {
                WBSlidingCapsule(
                    chosen: FixedPair.Way.allCases.firstIndex(of: selected), count: FixedPair.Way.allCases.count, ring: WB.ink)
            }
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
                    // Side by side the switch draws the one that slides.
                    if on, typeSize.isAccessibilitySize {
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
        // A timetable without the docks has no trip to show; the switch still turns, and is remembered.
        if !model.browse(from: route.from, to: route.to) { model.settings = Woodstock.pair.choosing(way, in: model.settings) }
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
    /// The mode row to FROM's name.
    static let modesToFrom: CGFloat = 8

    var body: some View {
        // The journey line (woodstock.md): the engine's line above FROM, heard as the route's FROM part.
        let you = state.youLine(from: Woodstock.spoken(state.from, lang: state.lang))
        let dotTop = max(0, stopLine / 2 - 6)
        // The directions button (docs/design/directions.md): at the right end of the You line, else after the FROM dock's name.
        let directions = model.directionsControl(state)
        let atFrom = directions != nil && you.line == nil
        // Route alerts for the app's one route, on or off (docs/domain/route-alerts.md "The bell").
        let bell = model.routeBell(from: state.from, to: state.to, named: (state.from.label(labels), state.to.label(labels)))
        VStack(alignment: .leading, spacing: 0) {
            let modes = model.choosesGettingThere || model.locationOff
            if let line = you.line {
                YouRow(line: line, toFromDot: dotTop, directions: directions != nil, modesToFrom: modes ? Self.modesToFrom : nil)
                    .directionsButton(directions, font: .wbZone, wholeLine: true)
                    .zIndex(1)
            }
            // The mode row (docs/design/mode-picker.md), as in WhenBoat's route.
            if modes { GettingThereRow(state: state).modeRowPlace(toFrom: Self.modesToFrom) }
            VStack(alignment: .leading, spacing: 10) {
                stop(state.from.label(labels)) { if atFrom { DirectionsGlyph.placeholder } }
                stop(state.to.label(labels)) { if bell != nil { RouteBellGlyph.placeholder } }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.leading, 30)
            .overlay(alignment: .leading) {
                // The ferry dash stays at full strength, so it never reads as the dotted walk leg.
                RouteLine(top: dotTop, bottom: dotTop, continues: true).frame(width: 18)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(you.spokenFrom), to \(Woodstock.spoken(state.to, lang: state.lang))")
            // Their own focus stops, after the route's one element.
            .directionsButton(atFrom ? directions : nil, font: .wbStop)
            .routeBell(bell, font: .wbStop)
        }
        .background(alignment: .topLeading) { DirectionsOpenedMarker() }
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    /// A dock's name, followed on its first line by a button's hidden copy, 8 pt after it: FROM's directions, TO's bell.
    private func stop(_ name: String, @ViewBuilder glyph: () -> some View) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(name).font(.wbStop).foregroundStyle(WB.ink).lineSpacing(1).fixedSize(horizontal: false, vertical: true)
            glyph().font(.wbStop).fixedSize()
        }
    }
}

/// The engine's footnote, `8 min to the dock + 2 min early` (the rider's
/// time to the FROM dock and `Arrive early`), then `Demo timetable` for synthetic
/// data and the realtime state where the engine leaves its operator
/// placeholder, as in WhenBoat's footnote. No operator name: the attribution
/// is in About.
enum WoodstockFooter {
    static func content(_ s: ClockState) -> Footnote.Content {
        Footnote.content(s, operatorWords: [s.synthetic ? String(localized: "Demo timetable") : nil, Footnote.realtime(s)])
    }
}
