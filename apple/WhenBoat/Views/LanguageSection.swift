// Shows the app's language in Settings, and opens the system's page that changes it
// (docs/localization.md).

import SwiftUI
import WhenBoatUI

#if canImport(UIKit)
import UIKit
#endif

/// `Language`, in WhenBoat and Woodstock (docs/platforms/apple.md
/// "Language and localized chrome"). The app keeps no language setting of
/// its own: the system's per-app language is the one choice. iPhone and iPad
/// open that page (Settings → the app → Language), Apple's recommended way; the
/// Mac says where the same choice lives in System Settings and opens it.
/// The row shows the language the app is in now, by its own name.
struct LanguageSection: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL

    var body: some View {
        Section {
            #if os(macOS)
            // As `SettingsPageLink` on the Mac: the label, then the value and a button.
            LabeledContent {
                HStack(spacing: 8) {
                    Text(verbatim: Self.current).wbFormNote()
                    Button("Change…") { openLanguageSettings() }
                        .accessibilityHint(hint)
                        .accessibilityIdentifier("settings-language")
                }
            } label: {
                Text("Language")
            }
            #else
            Button {
                openLanguageSettings()
            } label: {
                HStack {
                    Text("Language")
                    Spacer()
                    Text(verbatim: Self.current).wbFormNote()
                }
                .contentShape(Rectangle())
            }
            .accessibilityElement(children: .combine)
            .accessibilityHint(hint)
            .accessibilityIdentifier("settings-language")
            #endif
        } footer: {
            Text(footer).font(.wbZone).wbFormNote()
        }
    }

    private var hint: String {
        #if os(macOS)
        String(localized: "Opens Language & Region in System Settings.")
        #else
        String(localized: "Opens Settings, where you choose the language.")
        #endif
    }

    private var footer: String {
        #if os(macOS)
        String(
            localized:
                "Choose a language for \(model.config.appName) in System Settings › General › Language & Region, under Applications.")
        #else
        String(localized: "Choose a language for \(model.config.appName) in Settings › \(model.config.appName) › Language.")
        #endif
    }

    private func openLanguageSettings() {
        #if os(macOS)
        if let url = URL(string: "x-apple.systempreferences:com.apple.Localization-Settings.extension") { openURL(url) }
        #elseif canImport(UIKit)
        if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
        #endif
    }

    /// The language the app shows now (the system's pick from the bundle's
    /// localizations), in that language: never translated.
    static var current: String {
        let code = Bundle.main.preferredLocalizations.first ?? "en"
        return names[code] ?? Locale(identifier: code).localizedString(forIdentifier: code) ?? code
    }

    /// docs/localization.md "Languages": `fil` is the same strings as `tl`.
    static let names = [
        "en": "English", "es": "Español", "zh-Hant": "繁體中文", "zh-Hans": "简体中文", "tl": "Tagalog", "fil": "Tagalog",
        "vi": "Tiếng Việt",
    ]
}
