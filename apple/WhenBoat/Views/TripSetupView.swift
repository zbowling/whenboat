// The first run's one screen (docs/domain/commute-model.md "Setting up").

import SwiftUI
import WhenBoatKit
import WhenBoatUI

#if canImport(UIKit)
import UIKit
#endif

/// The first run and the first launch's other screens, over the main screen; done, they fade off the answer.
struct SetupCover: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        let step = model.welcomeStep
        ZStack {
            if model.setupStage != .none {
                TripSetupView().transition(.opacity)
            } else if let step {
                WelcomeView(step: step).transition(.opacity)
            }
        }
        .wbGlides(model.isCovered)
        // While it fades, the answer under it takes the taps.
        .allowsHitTesting(model.isCovered)
        .task(id: Reads(welcome: model.settings.welcome, version: model.store.manifest?.schedule.version)) {
            await model.loadWelcomeRoutes()
        }
        .onChange(of: model.settings.welcome.step != nil && step == nil, initial: true) { model.endEmptyWelcome() }
        .onChange(of: model.routeAlerts?.state.picked, initial: true) { model.pinAlertRoutes() }
    }

    /// The routes are read again when a screen may need them, and with a new timetable.
    private struct Reads: Equatable {
        let welcome: WelcomeState
        let version: String?
    }
}

/// The first run (docs/domain/commute-model.md "Setting up"): the question
/// before everything else, in the app's own design. `Continue` is the only
/// thing here that can raise the OS prompt, and the line above it says so.
/// Then `Finding your terminal…`, or the fallback list. Labels are spec copy
/// but for the engine's `welcome` words.
struct TripSetupView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize
    @ScaledMetric(relativeTo: .largeTitle) private var headline: CGFloat = 34

    private var companion: Bool { model.config.fixedPair != nil }
    private var app: String { model.config.appName }

    var body: some View {
        Group {
            switch model.setupStage {
            case .none: EmptyView()
            case .ask: ask
            case .finding: finding
            case .fallback(let line): fallback(line)
            }
        }
        .wbArrives(model.setupStage)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .fillsTopBand()
        .background(WB.bg.ignoresSafeArea())
        .tint(WB.accent)
    }

    private func title(_ text: String) -> some View {
        Text(text)
            .font(.wbHeadline(min(headline, WBType.headlineCap)))
            .foregroundStyle(WB.ink)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
    }

    // MARK: The ask

    /// At accessibility text sizes (frame 4a): the headline, the reason and
    /// the promise scroll in one column, the wave is dropped to make room,
    /// and only `Continue` stays pinned.
    private var ask: some View {
        let large = typeSize.isAccessibilitySize
        // Looks and reads as off while the system takes the tap, so it never looks ready and does nothing.
        let ready = !model.age.takesTouches
        return SetupColumn(name: app, dots: true) {
            VStack(alignment: .leading, spacing: 0) {
                SkyPanel(showsWave: !large) {
                    VStack(alignment: .leading, spacing: 14) {
                        title(companion ? String(localized: "Which side are you on?") : String(localized: "Where are you leaving from?"))
                        Text(
                            companion
                                ? String(localized: "\(app) can tell which dock you're closer to and when you need to leave.")
                                : String(
                                    localized:
                                        "\(app) can find your closest terminal and work out when you need to leave, from wherever you are."
                                )
                        )
                        .font(.wbNext).foregroundStyle(WB.ink).fixedSize(horizontal: false, vertical: true)
                        Text(L10n.tr(model.lang, "location.promise"))
                            .font(.wbNote).foregroundStyle(WB.ink2).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(.top, WB.Metric.mastheadToRoute)
                .padding(.horizontal, -(WB.Metric.gutter - WB.Metric.panelMargin))
                if large { askedNext.padding(.top, 16) }
            }
        }
        .scrollBounceBehavior(.basedOnSize)
        // `Continue` stays on screen at every text size.
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 12) {
                if !large { askedNext }
                Button(L10n.tr(model.lang, "welcome.continue")) { model.setupUseLocation() }
                    .buttonStyle(WBPrimaryButtonStyle(looksOff: !ready))
                    .wbGlides(ready)
                    .accessibilityRepresentation {
                        Button(L10n.tr(model.lang, "welcome.continue")) { model.setupUseLocation() }.disabled(!ready)
                    }
                    .accessibilityHint("Asks for your location.")
                    .accessibilityIdentifier("setup-use-location")
            }
            .padding(.horizontal, WB.Metric.gutter)
            .padding(.vertical, 12)
            .frame(maxWidth: 520)
            .frame(maxWidth: .infinity)
            .background(WB.bg)
        }
    }

    /// What `Continue` asks, and what a no leads to.
    private var askedNext: some View {
        WelcomeText(companion ? "whereNext.dock" : "whereNext.terminal", .wbNote, WB.ink2)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// `Pick a terminal myself` (Woodstock: `I'll pick`) while it looks.
    private func pick(_ action: @escaping () -> Void) -> some View {
        Button(companion ? String(localized: "I'll pick") : String(localized: "Pick a terminal myself"), action: action)
            .buttonStyle(WBLinkButtonStyle(font: .wbAction))
            .accessibilityIdentifier("setup-pick-myself")
    }

    /// `phone`, or `iPad`.
    static var device: String {
        #if os(iOS)
        UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : String(localized: "phone")
        #else
        "Mac"
        #endif
    }

    // MARK: Finding

    private var finding: some View {
        SetupColumn(name: app, scrolls: false) {
            VStack(alignment: .leading, spacing: 0) {
                SkyPanel(showsWave: false) {
                    // The text and the system's own progress indicator, never a moving boat (Reduce Motion or not).
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        title(companion ? String(localized: "Finding your dock…") : String(localized: "Finding your terminal…"))
                        ProgressView().accessibilityHidden(true)
                    }
                }
                .padding(.top, WB.Metric.mastheadToRoute)
                .padding(.horizontal, -(WB.Metric.gutter - WB.Metric.panelMargin))
                // A slow fix never holds the rider here.
                pick { model.setupStopFinding() }.padding(.top, 16)
                Spacer()
            }
        }
    }

    // MARK: The fallback

    private func fallback(_ line: AppModel.FallbackLine?) -> some View {
        let terminals = TerminalChoice.byName((model.store.terminals?.terminals ?? []).filter { !$0.destinations.isEmpty })
        return SetupColumn(name: app) {
            VStack(alignment: .leading, spacing: 0) {
                title(String(localized: "Where do you catch the boat?")).padding(.top, WB.Metric.mastheadToRoute)
                if let line {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(Self.words(line, app: app))
                            .font(.wbNext).foregroundStyle(WB.ink2).fixedSize(horizontal: false, vertical: true)
                        #if os(iOS)
                        if line == .approximate {
                            Button("Open Settings") {
                                if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                            }
                            .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                        }
                        #endif
                    }
                    .padding(.top, 12)
                }
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(terminals) { t in
                        Button {
                            model.setupChoose(terminal: t.id)
                        } label: {
                            Text(t.name)
                                .font(.wbStop).foregroundStyle(WB.ink)
                                .fixedSize(horizontal: false, vertical: true)
                                .frame(maxWidth: .infinity, minHeight: WB.Metric.rowHeight, alignment: .leading)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("setup-terminal-\(t.id)")
                        Rectangle().fill(WB.rule).frame(height: 1)
                    }
                }
                .padding(.top, 16)
                Text("You can change this any time by tapping the route.")
                    .font(.wbZone).foregroundStyle(WB.ink2).fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 14)
            }
            .padding(.bottom, 24)
        }
    }

    /// The one line above the list (spec copy). A refusal gets none.
    static func words(_ line: AppModel.FallbackLine, app: String) -> String {
        switch line {
        case .approximate: String(localized: "Your location is set to approximate, so \(app) can't tell which terminal is closest.")
        case .noFix: String(localized: "Couldn't find you just now. Pick a terminal and \(app) will try again next time.")
        case .far: String(localized: "You're a long way from the ferry right now. Pick the terminal you'll use.")
        }
    }
}

/// A first-run stage under the app's name. Beside the clock the name stays in
/// the strip and the rest scrolls below it, so nothing passes behind the
/// clock (docs/platforms/apple.md "The strip beside the clock"). Without a
/// strip the name scrolls with the rest.
private struct SetupColumn<Content: View>: View {
    @Environment(\.topBand) private var band
    let name: String
    /// How far along the first launch is, beside the name.
    var dots = false
    var scrolls = true
    @ViewBuilder let content: Content

    var body: some View {
        VStack(spacing: 0) {
            if band.isPresent {
                // In front: a scroll view also draws in the safe area above its frame.
                width(masthead).frame(height: band.height, alignment: .top).background(WB.bg).zIndex(1)
            }
            if scrolls { ScrollView { column } } else { column }
        }
    }

    private var column: some View {
        width(
            VStack(alignment: .leading, spacing: 0) {
                if !band.isPresent { masthead }
                content
            })
    }

    private var masthead: some View {
        Masthead(name: name) { if dots { WelcomeDots(step: nil) } }.modifier(MastheadTop(otherwise: 8))
    }

    private func width(_ view: some View) -> some View {
        view
            .padding(.horizontal, WB.Metric.gutter)
            .frame(maxWidth: 520, alignment: .leading)
            .frame(maxWidth: .infinity)
    }
}

extension View {
    /// A tab's content while the first run covers it: out of VoiceOver's
    /// reach, and the tab bar with it. Hiding only the `TabView` leaves its
    /// tabs' content readable. WhenBoat and Woodstock.
    func underSetup(_ covered: Bool) -> some View {
        accessibilityHidden(covered)
            #if os(iOS)
        .toolbarVisibility(covered ? .hidden : .automatic, for: .tabBar)
            #endif
    }
}
