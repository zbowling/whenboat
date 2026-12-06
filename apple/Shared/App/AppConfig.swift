import Foundation
import WhenBoatKit

/// Build-time configuration (Config/Base.xcconfig → Info.plist) and launch
/// arguments used for demo mode, previews and screenshots. Shared by the app
/// and its widget extension (App Intents run in either), which read the same
/// App Group: `group.com.whenboat.shared` on iOS and macOS alike.
struct AppConfig: Sendable {
    let apiBase: URL
    let siteBase: URL
    let appGroup: String?
    let demo: Bool
    let fixedNow: Date?
    let forcedClock: UserSettings.ClockPreference?
    let openSheet: String?
    let platform: String
    let appVersion: String

    @MainActor static let current: AppConfig = {
        let info = Bundle.main.infoDictionary ?? [:]
        let args = UserDefaults.standard
        // The Mac shares the group too, with its desktop and Notification Center widgets.
        let group = info["WBAppGroup"] as? String
        #if os(macOS)
        let platform = "macos"
        #else
        let platform = ProcessInfo.processInfo.isiOSAppOnMac ? "macos" : (UIDevice.current.userInterfaceIdiom == .pad ? "ipados" : "ios")
        #endif
        return Self(
            apiBase: URL(string: info["WBAPIBase"] as? String ?? "https://api.whenboat.com")!,
            siteBase: URL(string: info["WBSiteBase"] as? String ?? "https://whenboat.com")!,
            appGroup: (group?.isEmpty == false) ? group : nil,
            // Demo mode: `-WBDemo YES` (screenshots, previews, App Review fallback is NOT this).
            demo: args.bool(forKey: "WBDemo"),
            fixedNow: args.string(forKey: "WBFixedNow").flatMap(WBTime.parse),
            forcedClock: args.string(forKey: "WBClock").flatMap(UserSettings.ClockPreference.init(rawValue:)),
            openSheet: args.string(forKey: "WBOpen"),
            platform: platform,
            appVersion: info["CFBundleShortVersionString"] as? String ?? "0"
        )
    }()

    var clock: WBClock { fixedNow.map(WBClock.fixed) ?? .system }

    /// Where settings, reminders and telemetry markers live. Demo mode uses its
    /// own suite so it never touches the rider's real data.
    var settingsSuite: String? { demo ? "whenboat.demo" : appGroup }

    func site(_ path: String) -> URL { siteBase.appendingPathComponent(path) }
}

#if canImport(UIKit)
import UIKit
#endif
