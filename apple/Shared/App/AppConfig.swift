import Foundation
import WhenBoatKit

/// Build-time configuration (Config/Base.xcconfig → Info.plist) and launch
/// arguments used for demo mode, previews and screenshots. Shared by the app
/// and its widget extension (App Intents run in either), which read the same
/// App Group: `group.com.whenboat.shared` on iOS and macOS alike, and
/// `group.com.whenboat.woodstock` for Woodstock by WhenBoat, which sets
/// `WBVariant` (docs/design/woodstock.md).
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
    /// The app's name on the Home Screen (`WhenBoat`, `Woodstock`), for its
    /// own sentences: `Notifications are off for Woodstock…`.
    let appName: String
    /// A single-route companion app's one route (Woodstock: the water
    /// shuttle); nil in WhenBoat. Settings are kept on it (`FixedPair.shape`).
    let fixedPair: FixedPair?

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
            appVersion: info["CFBundleShortVersionString"] as? String ?? "0",
            appName: info["CFBundleDisplayName"] as? String ?? "WhenBoat",
            fixedPair: info["WBVariant"] as? String == "woodstock" ? .waterShuttle : nil
        )
    }()

    var clock: WBClock { fixedNow.map(WBClock.fixed) ?? .system }

    /// The synthetic network demo mode installs: the water shuttle alone for Woodstock.
    var demoNetwork: DemoData.Network {
        #if DEBUG
        // `-WBDemoNetwork bay`: Woodstock on a timetable without the shuttle (WoodstockFlowTests).
        if UserDefaults.standard.string(forKey: "WBDemoNetwork") == "bay" { return .bay }
        #endif
        return fixedPair == .waterShuttle ? .waterShuttle : .bay
    }

    /// Where settings and reminders live. Demo mode uses its
    /// own suite so it never touches the rider's real data.
    var settingsSuite: String? { demo ? "whenboat.demo" : appGroup }
    /// The lock every writer of the saved reminders in `settingsSuite` takes,
    /// app and widget extension alike (`SavedReminders`); nil without an App Group.
    var remindersLockFile: URL? {
        appGroup.flatMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }?
            .appendingPathComponent(demo ? "reminders-demo.lock" : "reminders.lock")
    }

    func site(_ path: String) -> URL { siteBase.appendingPathComponent(path) }
}

#if canImport(UIKit)
import UIKit
#endif
