import SwiftUI
import WhenBoatKit
import WhenBoatUI

// The first launch's screens after `Where are you leaving from?`
// (docs/flows/welcome.md): the ferries to pin, Woodstock's alerts, sharing and
// the clips, one at a time from the trailing side. Every word is the engine's.

/// The screen the rider is at, sliding in from the side it is on.
struct WelcomeView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.wbMoves) private var moves
    let step: WelcomeStep

    var body: some View {
        ZStack {
            screen
                .id(step)
                .transition(moves ? .push(from: model.welcome.forward ? .trailing : .leading) : .identity)
        }
        .wbGlides(step)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(WB.bg.ignoresSafeArea())
        .tint(WB.accent)
    }

    @ViewBuilder private var screen: some View {
        switch step {
        case .ferries: FerriesScreen()
        case .alerts: ShuttleAlertsScreen()
        case .sharing: SharingView(inWelcome: true)
        case .clips:
            #if WOODSTOCK
            EmptyView()
            #else
            ClipsScreen()
            #endif
        }
    }
}

/// How far along the first launch is: a bar for each screen, the ones reached filled.
struct WelcomeDots: View {
    @Environment(AppModel.self) private var model
    /// Nil on `Where are you leaving from?`, which comes before them all.
    let step: WelcomeStep?

    var body: some View {
        let steps = model.welcomeOffer.steps
        let at = step.flatMap(steps.firstIndex).map { $0 + 2 } ?? 1
        HStack(spacing: 6) {
            ForEach(0...steps.count, id: \.self) { i in
                Capsule().fill(i < at ? WB.accent : WB.rule).frame(width: 22, height: 4)
            }
        }
        // The bars are 4 pt tall: what assistive tech finds is as tall as a button.
        .contentShape(.accessibility, Rectangle().inset(by: (4 - WB.Metric.tapTarget) / 2))
        .accessibilityElement()
        .accessibilityLabel(L10n.tr(model.lang, "welcome.step", ["n": "\(at)", "count": "\(steps.count + 1)"]))
        .accessibilityIdentifier("welcome-step")
    }
}

/// The top of every screen: Back or the mark, and the bars.
struct WelcomeTop: View {
    @Environment(AppModel.self) private var model
    let step: WelcomeStep
    /// Goes back within the screen first (the sharing screen's own page).
    var back: (() -> Void)?

    var body: some View {
        HStack {
            // The first screen follows `Where are you leaving from?`, answered already.
            if back != nil || model.welcomeOffer.steps.first != step {
                Button(action: back ?? { model.welcomeBack() }) {
                    Label("Back", systemImage: "chevron.backward").labelStyle(.titleAndIcon)
                }
                .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                .keyboardShortcut(.cancelAction)
                .accessibilityIdentifier("welcome-back")
            } else {
                WhenBoatMark().frame(width: 34, height: 17)
            }
            Spacer()
            WelcomeDots(step: step)
        }
        .frame(minHeight: WB.Metric.tapTarget)
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }
}

/// A page of the first launch: `content` scrolls, and `buttons` stay in reach until the text is very large.
struct WelcomePage<Top: View, Content: View, Buttons: View>: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    @ScaledMetric(relativeTo: .largeTitle) private var headline: CGFloat = 34
    let title: String
    @ViewBuilder let top: Top
    @ViewBuilder let content: Content
    @ViewBuilder let buttons: Buttons

    var body: some View {
        let large = typeSize.isAccessibilitySize
        ScrollView {
            column(
                VStack(alignment: .leading, spacing: 0) {
                    top
                    Text(title)
                        .font(.wbHeadline(min(headline, WBType.headlineCap)))
                        .foregroundStyle(WB.ink)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)
                        .padding(.top, 8)
                    content
                    if large { VStack(spacing: 8) { buttons }.padding(.top, 24) }
                }
                .padding(.vertical, 16))
        }
        .scrollBounceBehavior(.basedOnSize)
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if !large {
                column(VStack(spacing: 4) { buttons }.padding(.vertical, 12))
                    .background(WB.bg)
                    .overlay(alignment: .top) { Rectangle().fill(WB.rule).frame(height: 1) }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(WB.bg.ignoresSafeArea())
        .accessibilityAddTraits(.isModal)
    }

    private func column(_ view: some View) -> some View {
        view
            .padding(.horizontal, WB.Metric.gutter)
            .frame(maxWidth: 520, alignment: .leading)
            .frame(maxWidth: .infinity)
    }
}

/// The engine's words on these screens.
struct WelcomeText: View {
    @Environment(AppModel.self) private var model
    let key: String
    var font: Font = .wbNext
    var color: Color = WB.ink

    init(_ key: String, _ font: Font = .wbNext, _ color: Color = WB.ink) {
        self.key = key
        self.font = font
        self.color = color
    }

    var body: some View {
        Text(L10n.tr(model.lang, "welcome." + key))
            .font(font).foregroundStyle(color)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// `Which ferries do you ride?`: nothing is picked for the rider.
private struct FerriesScreen: View {
    @Environment(AppModel.self) private var model
    @State private var picked: Set<RoutePair> = []

    var body: some View {
        let from = model.state?.from
        let order = (model.store.terminals?.terminals ?? []).map(\.id)
        let groups = YourFerries.groups(model.welcome.routes, order: order, from: from?.id ?? "", to: model.state?.to.id ?? "")
        let near = model.locationOn && model.location.located?.terminal == from?.id
        let alerts = model.welcomeOffer.alerts
        WelcomePage(title: tr("ferries.title")) {
            WelcomeTop(step: .ferries)
        } content: {
            WelcomeText(alerts ? "ferries.body" : "ferries.bodyNoAlerts").padding(.top, 8)
            if alerts, let example { AlertCard(text: example).padding(.top, 16) }
            group(near ? tr("ferries.near") : from?.name ?? "", groups.near)
            group(tr("ferries.more"), groups.more)
        } buttons: {
            PinButtons(picked: (groups.near + groups.more).filter(picked.contains))
        }
    }

    private func tr(_ key: String, _ params: [String: String] = [:]) -> String { L10n.tr(model.lang, "welcome." + key, params) }

    /// `Example: the 5:20 PM to Alameda is cancelled today.`
    private var example: String? {
        guard let state = model.state else { return nil }
        let time = WBTime.clock(Self.exampleTime, state.board.timeZone, state.style)
        return tr("ferries.example", ["time": time, "terminal": state.to.shortName])
    }

    private static let exampleTime = Date(timeIntervalSince1970: 1_796_692_800)

    @ViewBuilder private func group(_ title: String, _ pairs: [RoutePair]) -> some View {
        if !pairs.isEmpty {
            Text(title).wbLabelStyle().accessibilityAddTraits(.isHeader).padding(.top, 20).padding(.bottom, 4)
            PinRows(rows: pairs.map(model.ferryRow), picked: $picked)
        }
    }
}

/// Routes with a star each: a tap anywhere on the row fills it.
struct PinRows: View {
    let rows: [FerryRow]
    @Binding var picked: Set<RoutePair>

    var body: some View {
        ForEach(rows) { row in
            let on = picked.contains(row.pair)
            VStack(spacing: 0) {
                Button {
                    picked.formSymmetricDifference([row.pair])
                } label: {
                    HStack(spacing: 12) {
                        Text(row.label).font(.wbStop).foregroundStyle(WB.ink).multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 0)
                        Image(systemName: on ? "star.fill" : "star").font(.wbStop).foregroundStyle(WB.accent).accessibilityHidden(true)
                    }
                    .padding(.vertical, 6)
                    .frame(maxWidth: .infinity, minHeight: WB.Metric.rowHeight, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
                .accessibilityIdentifier("ferry-\(row.pair.a)-\(row.pair.b)")
                Rectangle().fill(WB.rule).frame(height: 1)
            }
        }
    }
}

/// What to do with the picked routes. With none picked the only way on is `Not now`.
struct PinButtons: View {
    @Environment(AppModel.self) private var model
    let picked: [RoutePair]

    var body: some View {
        let alerts = model.welcomeOffer.alerts
        let some = !picked.isEmpty
        if alerts, some { AlertsNote() }
        Button(L10n.tr(model.lang, "welcome." + (!some ? "ferries.pick" : alerts ? "ferries.pinAlerts" : "ferries.pin"))) {
            Task { await model.welcomePin(picked, alerts: alerts) }
        }
        .buttonStyle(WBPrimaryButtonStyle())
        .disabled(!some)
        .accessibilityIdentifier("welcome-pin")
        if some, alerts {
            Button(L10n.tr(model.lang, "welcome.ferries.pinOnly")) { Task { await model.welcomePin(picked, alerts: false) } }
                .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                .accessibilityIdentifier("welcome-pin-only")
        } else {
            NotNow()
        }
    }
}

private struct NotNow: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Button(L10n.tr(model.lang, "location.notNow")) { model.welcomeAnswered() }
            .buttonStyle(WBLinkButtonStyle(font: .wbAction))
            .accessibilityIdentifier("welcome-not-now")
    }
}

/// What turning alerts on sends, the same words as in Settings.
private struct AlertsNote: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Text(RouteAlerts.Words(lang: model.lang).server)
            .font(.wbZone).foregroundStyle(WB.ink2)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Woodstock's one route: its alerts, yes or no.
private struct ShuttleAlertsScreen: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        WelcomePage(title: L10n.tr(model.lang, "welcome.alerts.title")) {
            WelcomeTop(step: .alerts)
        } content: {
            WelcomeText("alerts.body").padding(.top, 8)
            AlertCard(text: L10n.tr(model.lang, "welcome.alerts.example")).padding(.top, 24)
        } buttons: {
            ShuttleAlertButtons()
        }
    }
}

struct ShuttleAlertButtons: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        AlertsNote()
        Button(L10n.tr(model.lang, "welcome.alerts.on")) { Task { await model.welcomeAlerts() } }
            .buttonStyle(WBPrimaryButtonStyle())
            .accessibilityIdentifier("welcome-alerts-on")
        NotNow()
    }
}

/// An alert as it would arrive. Its words say it is an example.
private struct AlertCard: View {
    @Environment(AppModel.self) private var model
    let text: String

    var body: some View {
        NotificationCard(title: RouteAlerts.Words(lang: model.lang).title, text: text)
            .padding(12)
            .background(RoundedRectangle(cornerRadius: WB.Metric.panelRadius, style: .continuous).fill(WB.panel))
    }
}

/// A notification with the app's mark beside it.
struct NotificationCard: View {
    let title: String
    let text: String

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: WB.Metric.buttonRadius, style: .continuous)
        HStack(spacing: 12) {
            WhenBoatMark(boat: WB.boat, edge: WB.boatEdge).frame(width: 34, height: 17)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.wbAction)
                Text(text).font(.wbNote)
            }
            .foregroundStyle(WB.ink)
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(shape.fill(WB.bg))
        .overlay(shape.strokeBorder(WB.rule))
        .accessibilityElement(children: .combine)
    }
}
