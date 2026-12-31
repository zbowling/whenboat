import Foundation
import WhenBoatKit

/// Build-time configuration (Config/Base.xcconfig → Info.plist) and the launch
/// arguments for demo mode, previews and screenshots
/// (docs/platforms/apple.md "Launch arguments"). Shared by the app and its
/// widget extension (App Intents run in either), which read the same App Group:
/// `group.com.whenboat.shared` on iOS and macOS alike, and
/// `group.com.whenboat.woodstock` for Woodstock by WhenBoat, which sets
/// `WBVariant` (docs/design/woodstock.md).
struct AppConfig: Sendable {
    let apiBase: URL
    let siteBase: URL
    /// The web departure board, whose `/boat/` links riders share (docs/flows/share-a-boat.md).
    static let boardOrigin = "https://whenboat.app"
    /// Where route alerts register (docs/domain/route-alerts.md); nil in a build without them.
    let pushBase: URL?
    let appGroup: String?
    let demo: Bool
    let fixedNow: Date?
    /// Debug only, `-WBStartNow 2026-12-07T16:59:50-08:00`: the app's clock
    /// runs from that instant (this many seconds from the real clock), so a
    /// minute step, the switch, boarding and a sail-off can be watched and
    /// recorded on the demo timetable. Unlike `-WBFixedNow`, time passes and
    /// the model ticks. Nil in release builds.
    let clockOffset: TimeInterval?
    /// Debug only, `-WBStopAt <instant>` with `-WBStartNow`: the running clock
    /// stops there and stays, so the store screenshots settle on a place with
    /// time passing (the confirming fix comes 20 s after the first) and then
    /// show the same minute in every language. Nil in release builds.
    let stopAt: Date?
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

    /// The names this app gives terminals on screen, keyed by id: Woodstock's
    /// dock labels (`Alameda Landing`, `Jack London Square`); empty in
    /// WhenBoat, which shows the data's names. The reminder's words are
    /// planned on a board `named` with them, so they match the rows.
    var terminalLabels: [String: String] {
        #if WOODSTOCK
        Woodstock.dockLabels
        #else
        [:]
        #endif
    }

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
        // `!`: both addresses come from the build's own Info.plist.
        return Self(
            apiBase: URL(string: info["WBAPIBase"] as? String ?? "https://api.whenboat.com")!,  // swiftlint:disable:this parsed_unwrap
            siteBase: URL(string: info["WBSiteBase"] as? String ?? "https://whenboat.com")!,  // swiftlint:disable:this parsed_unwrap
            pushBase: (info["WBPushBase"] as? String).flatMap { $0.isEmpty ? nil : URL(string: $0) },
            appGroup: (group?.isEmpty == false) ? group : nil,
            // Demo mode: `-WBDemo YES` (screenshots, previews). It is not the App Review fallback.
            demo: args.bool(forKey: "WBDemo"),
            fixedNow: args.string(forKey: "WBFixedNow").flatMap(WBTime.parse),
            clockOffset: Self.startOffset(args),
            stopAt: Self.stopAt(args),
            forcedClock: args.string(forKey: "WBClock").flatMap(UserSettings.ClockPreference.init(rawValue:)),
            openSheet: args.string(forKey: "WBOpen"),
            platform: platform,
            appVersion: info["CFBundleShortVersionString"] as? String ?? "0",
            appName: info["CFBundleDisplayName"] as? String ?? "WhenBoat",
            fixedPair: info["WBVariant"] as? String == "woodstock" ? .waterShuttle : nil
        )
    }()

    /// Launched with a clock or a screen of its own (`-WBFixedNow`, `-WBOpen`), as tests and
    /// screenshots are: not an ordinary launch, so nothing is asked over the screen.
    var staged: Bool { fixedNow != nil || clockOffset != nil || openSheet != nil }

    var clock: WBClock {
        if let fixedNow { return .fixed(fixedNow) }
        if let clockOffset {
            let stopAt = stopAt
            return WBClock {
                let t = WBClock.system.now().addingTimeInterval(clockOffset)
                return stopAt.map { min(t, $0) } ?? t
            }
        }
        return .system
    }

    /// How far the system clock is ahead of the app's (Live Activity timers
    /// and widgets run on the real clock): 0 on the real clock.
    var timerOffset: TimeInterval {
        if let fixedNow { return WBClock.system.now().timeIntervalSince(fixedNow) }
        // A stopped clock falls further behind the real one every second.
        if stopAt != nil { return WBClock.system.now().timeIntervalSince(clock.now()) }
        return -(clockOffset ?? 0)
    }

    /// How far a leave alert's OS request is moved onto the real clock when
    /// the app's clock is pinned (`-WBFixedNow`) to a day already past: whole
    /// days, so the alert keeps its time of day and the OS keeps the request
    /// (it drops a calendar trigger in the past, and the app then says `The
    /// system didn't keep the alert`, which fails every UI test pinned to a
    /// past day). Only the
    /// request moves: the reminder, its words and the screen keep the app's
    /// instant. 0 on the real clock and for a pinned instant still ahead.
    var alertShift: TimeInterval {
        guard let fixedNow else { return 0 }
        let behind = WBClock.system.now().timeIntervalSince(fixedNow)
        return behind > 0 ? (behind / 86_400).rounded(.up) * 86_400 : 0
    }

    /// `-WBStartNow <instant>` as an offset from the launch instant (debug builds only).
    private static func startOffset(_ args: UserDefaults) -> TimeInterval? {
        #if DEBUG
        args.string(forKey: "WBStartNow").flatMap(WBTime.parse).map { $0.timeIntervalSince(WBClock.system.now()) }
        #else
        nil
        #endif
    }

    /// `-WBStopAt <instant>`, read only with `-WBStartNow` (debug builds only).
    private static func stopAt(_ args: UserDefaults) -> Date? {
        #if DEBUG
        guard args.string(forKey: "WBStartNow") != nil else { return nil }
        return args.string(forKey: "WBStopAt").flatMap(WBTime.parse)
        #else
        nil
        #endif
    }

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
