import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// `Help improve WhenBoat?` (docs/flows/sharing.md): the full screen with the
/// three choices, and its page of switches, every one off.
struct SharingView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize
    @ScaledMetric(relativeTo: .largeTitle) private var headline: CGFloat = 34
    @State private var picking = false
    @State private var kinds: [String] = []
    /// One of the first launch's screens (docs/flows/welcome.md): its top, with Back in place of Close.
    var inWelcome = false

    var body: some View {
        // At accessibility text sizes the buttons end the scrolling column, so the words stay readable.
        let large = typeSize.isAccessibilitySize
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                if inWelcome { WelcomeTop(step: .sharing, back: picking ? { back() } : nil) }
                HStack {
                    if inWelcome {
                        EmptyView()
                    } else if picking {
                        Button {
                            back()
                        } label: {
                            Label("Back", systemImage: "chevron.backward").labelStyle(.titleAndIcon)
                        }
                        .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                        .keyboardShortcut(.cancelAction)
                    }
                    Spacer()
                    if !picking, !inWelcome {
                        // Leaving without a choice keeps sharing off.
                        Button("Close", systemImage: "xmark") { model.leftSharing() }
                            .labelStyle(.iconOnly)
                            .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                            .frame(minWidth: WB.Metric.tapTarget, alignment: .trailing)
                            .keyboardShortcut(.cancelAction)
                            .accessibilityIdentifier("sharing-close")
                    }
                }
                Text(picking ? String(localized: "Choose what to share") : String(localized: "Help improve WhenBoat?"))
                    .font(.wbHeadline(min(headline, WBType.headlineCap)))
                    .foregroundStyle(WB.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                if picking {
                    // Outside a form: the app's font, and switches on the Mac too.
                    SharedKindSwitches(kinds: $kinds)
                        .font(.wbNext).foregroundStyle(WB.ink)
                        .toggleStyle(.switch)
                        .padding(.top, 16)
                } else {
                    offer
                }
                if large { buttons.padding(.top, 24) }
            }
            .padding(.horizontal, WB.Metric.gutter)
            .padding(.vertical, 16)
            .frame(maxWidth: 520, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        // Each page opens at its top, however far the other was scrolled.
        .id(picking)
        .scrollBounceBehavior(.basedOnSize)
        .safeAreaInset(edge: .bottom) {
            if !large {
                buttons
                    .padding(.horizontal, WB.Metric.gutter)
                    .padding(.vertical, 12)
                    .frame(maxWidth: 520)
                    .frame(maxWidth: .infinity)
                    .background(WB.bg)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(WB.bg.ignoresSafeArea())
        .tint(WB.accent)
        // VoiceOver stays on this screen, and its escape gesture leaves it as the button at the top does.
        .accessibilityAddTraits(.isModal)
        .accessibilityAction(.escape) {
            if picking { back() } else if inWelcome { model.welcomeBack() } else { model.leftSharing() }
        }
    }

    private var offer: some View {
        VStack(alignment: .leading, spacing: 0) {
            words("Share a little about how the app is working. Never your name, your exact location or your trips.", .wbNext, WB.ink)
                .padding(.top, 12)
            ForEach(model.sharedKinds, id: \.self) { kind in
                VStack(alignment: .leading, spacing: 2) {
                    Text(kind.title).font(.wbNext).foregroundStyle(WB.ink)
                    Text(kind.line).font(.wbNote).foregroundStyle(WB.ink2)
                }
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 16)
                .accessibilityElement(children: .combine)
            }
            words(SharedKind.aboutTheID, .wbNote, WB.ink).padding(.top, 20)
            words("For riders 18 and over. Change it any time in Settings.", .wbNote, WB.ink2).padding(.top, 12)
        }
    }

    private func words(_ text: LocalizedStringKey, _ font: Font, _ color: Color) -> some View {
        Text(text).font(font).foregroundStyle(color).fixedSize(horizontal: false, vertical: true)
    }

    private var buttons: some View {
        VStack(spacing: 8) {
            if picking {
                Button("Done") { model.chooseSharing(.custom(kinds)) }.buttonStyle(WBPrimaryButtonStyle())
            } else {
                // The same button twice: saying no is as easy as saying yes.
                Button("Share recommended") { model.chooseSharing(.recommended) }
                    .buttonStyle(WBPrimaryButtonStyle())
                    .accessibilityIdentifier("sharing-recommended")
                Button("Don’t share") { model.chooseSharing(.nothing) }
                    .buttonStyle(WBPrimaryButtonStyle())
                    .accessibilityIdentifier("sharing-nothing")
                Button("Choose what to share") { picking = true }
                    .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                    .accessibilityIdentifier("sharing-custom")
            }
        }
        // Any larger and a long word breaks inside its button.
        .dynamicTypeSize(...DynamicTypeSize.accessibility3)
    }

    /// Nothing half-chosen waits behind the three choices.
    private func back() {
        picking = false
        kinds = []
    }
}

/// One switch for each kind this product can share.
private struct SharedKindSwitches: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var typeSize
    @Binding var kinds: [String]

    var body: some View {
        ForEach(model.sharedKinds, id: \.self) { kind in
            let toggle = Toggle(isOn: isOn(kind)) { SharedKindLabel(kind: kind) }
            Group {
                if typeSize.isAccessibilitySize {
                    // The switch goes under its words, which VoiceOver reads from the switch.
                    VStack(alignment: .leading, spacing: 6) {
                        SharedKindLabel(kind: kind).accessibilityHidden(true)
                        toggle.labelsHidden()
                    }
                } else {
                    toggle
                }
            }
            .padding(.vertical, 6)
        }
    }

    private func isOn(_ kind: SharedKind) -> Binding<Bool> {
        Binding(
            get: { kinds.contains(kind.rawValue) },
            set: { on in kinds = kinds.filter { $0 != kind.rawValue } + (on ? [kind.rawValue] : []) })
    }
}

/// A kind of data the rider can share: its name, and what is sent.
struct SharedKindLabel: View {
    let kind: SharedKind

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(kind.title)
            Text(kind.detail).font(.wbNote).foregroundStyle(WB.ink2)
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Settings → `Help improve WhenBoat`: the same three choices. A rider who
/// hasn't chosen shares nothing, and that is what it shows.
struct SharingSettingsSection: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        if model.sharingOffered {
            Section {
                Picker("Help improve WhenBoat", selection: choice) {
                    Text("Share recommended").tag(SharingChoice.Choice.recommended)
                    Text("Don’t share").tag(SharingChoice.Choice.nothing)
                    Text("Choose what to share").tag(SharingChoice.Choice.custom)
                }
                .pickerStyle(.inline)
                .labelsHidden()
                if choice.wrappedValue == .custom {
                    SharedKindSwitches(
                        kinds: Binding(get: { model.settings.sharing.kinds }, set: { model.chooseSharing(.custom($0)) }))
                }
            } header: {
                Text("Help improve WhenBoat").wbFormNote()
            } footer: {
                VStack(alignment: .leading, spacing: 6) {
                    if choice.wrappedValue != .custom { Text(SharedKind.aboutTheID) }
                    Text("For riders 18 and over.")
                }
                .font(.wbZone).wbFormNote()
            }
        }
    }

    private var choice: Binding<SharingChoice.Choice> {
        Binding(
            get: { model.settings.sharing.choice == .notSet ? .nothing : model.settings.sharing.choice },
            set: { picked in
                switch picked {
                case .recommended: model.chooseSharing(.recommended)
                case .custom: model.chooseSharing(.custom([]))
                case .nothing, .notSet: model.chooseSharing(.nothing)
                }
            })
    }
}

private extension SharedKind {
    static var aboutTheID: LocalizedStringKey {
        "Crash reports go to Google’s Crashlytics with a random ID for this install. We don’t use it to work out who you are. The rest has no ID."
    }

    var title: LocalizedStringKey {
        switch self {
        case .crashes: "Crash reports"
        case .features: "Feature counts"
        case .distance: "Rough distance"
        }
    }

    var line: LocalizedStringKey {
        switch self {
        case .crashes: "What went wrong, and on what kind of device"
        case .features: "Which features get used"
        case .distance: "About how far you are from the terminal when you tap On my way, such as “1 to 2 miles”"
        }
    }

    var detail: LocalizedStringKey {
        switch self {
        case .crashes:
            "What went wrong, your device model and system version, and a random ID for this install. Sent to Google’s Crashlytics."
        case .features:
            #if os(iOS) && !WOODSTOCK
            "Which features get used, such as On my way. No ID."
            #else
            "Which features get used. No ID."
            #endif
        case .distance:
            "Your terminal and about how far away you are when you tap On my way. Your device works it out, and your location stays there. No ID."
        }
    }
}
