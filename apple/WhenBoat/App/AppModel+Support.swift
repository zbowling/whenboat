// The app's sheets and tabs, its first timetable, demo mode, and what a launch argument
// or a tapped alert opens (docs/platforms/apple.md "Launch arguments").

import Foundation
import SwiftUI
import UserNotifications
import WhenBoatKit

#if os(macOS)
import AppKit
#else
import UIKit
#endif

// AppModel's helpers that need nothing of its state.
extension AppModel {
    enum Sheet: Identifiable, Hashable {
        case timetable, settings, route, notices
        /// The picker sheet on a stop: `Leaving from`, `Going to`.
        case pickFrom, pickTo
        case reminder(sailingId: String)
        /// Both ends of the trip (docs/design/arrive-by.md): `Leaving from` and `Arrive by`.
        case leavingFrom, arriveBy
        /// `Turn on location` (`LocationSheet`).
        case turnOnLocation(LocationReason)
        var id: String { "\(self)" }
        /// The boat a reminder sheet is for.
        var sailingId: String? { if case .reminder(let id) = self { id } else { nil } }
    }

    /// Debug only, `-WBTrackStill YES`: the track's ambient holds at phase 0
    /// and nothing enters or glides, so screenshots of the track are exact.
    static let stillTrack: Bool = {
        #if DEBUG
        UserDefaults.standard.bool(forKey: "WBTrackStill")
        #else
        false
        #endif
    }()

    /// What decides the answer panel's height: which lines its words have.
    private struct AnswerShape: Hashable {
        let state: AnswerState
        let countdown: Bool
        let next: Bool
        let notes: [String]
        let zoneNote: String?

        init(_ a: Answer, lang: String) {
            state = a.state
            countdown = a.headlineParts(lang: lang) != nil
            next = a.text.next != nil
            notes = a.text.notes
            zoneNote = a.text.zoneNote
        }
    }

    /// Whether a new state on the same route changes the lines the panel
    /// holds, so its height eases (200 ms) instead of jumping. Never for a
    /// first answer, a flip or a route change (those keep their own
    /// cross-fade), under Reduce Motion, or in still screenshots.
    static func easesPanel(from old: ClockState?, to new: ClockState?) -> Bool {
        guard let old, let new, !stillTrack, !reduceMotion else { return false }
        guard old.from.id == new.from.id, old.to.id == new.to.id else { return false }
        return AnswerShape(old.answer, lang: old.lang) != AnswerShape(new.answer, lang: new.lang)
    }

    /// The animation for a new state: when the words change shape (a note
    /// comes at the switch and goes at the sail-off), the panel's height and
    /// the rows follow over the text's 200 ms cross-fade, so the track never
    /// jumps on the frame its boats change (motion spec §6). Nil otherwise.
    static func panelEase(from old: ClockState?, to new: ClockState?) -> Animation? {
        easesPanel(from: old, to: new) ? .easeInOut(duration: 0.2) : nil
    }

    private static var reduceMotion: Bool {
        #if os(macOS)
        NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        #else
        UIAccessibility.isReduceMotionEnabled
        #endif
    }

    /// Installs the bundled snapshot when the cache is empty, or when the
    /// bundled version is newer than the cached one and covers today.
    static func installBundledTimetable(into store: SnapshotStore, now: Date) {
        let outcome = BundledTimetable.installIfNeeded(into: store, from: .main, now: now)
        #if DEBUG
        print("WhenBoat bundled timetable: \(outcome)")
        #endif
    }

    /// Reset: the bundled snapshot replaces whatever is cached. False when it
    /// can't be read (then Reset empties the cache, and the app downloads).
    static func reinstallBundledTimetable(into store: SnapshotStore, now: Date) -> Bool {
        let outcome = BundledTimetable.reinstall(into: store, from: .main, now: now)
        #if DEBUG
        print("WhenBoat bundled timetable after reset: \(outcome)")
        #endif
        if case .installed = outcome { return true }
        return false
    }

    /// Demo mode (`-WBDemo YES`): the synthetic timetable in its own store, the
    /// Debug hooks' synthetic overlays, and the demo choices: WhenBoat's demo
    /// commute, or for Woodstock the study's timing, Towards Oakland.
    /// The rider's real settings and cache are never touched.
    static func startDemo(_ s: inout UserSettings, store: SnapshotStore, config: AppConfig, now: Date) {
        DemoData.install(into: store, now: now, network: config.demoNetwork)
        #if DEBUG
        Diagnostics.injectDemoCancellation(into: store, now: now)
        Diagnostics.injectDemoEarlierEstimate(into: store, now: now)
        Diagnostics.injectDemoAdvisories(into: store, now: now, network: config.demoNetwork)
        Diagnostics.renameDemoTrip(in: store, now: now)
        Diagnostics.injectDemoParking(into: store, now: now)
        Diagnostics.injectDemoBusy(into: store, now: now)
        #endif
        // A Debug-injected location (`-WBFixedLocation`) turns `Use my location` on.
        if Self.debugFixedLocation != nil { s.useLocation = true }
        #if DEBUG
        Diagnostics.applyGettingThereIfAsked(&s)
        // `-WBDemoLegacy YES`: the demo choices as an earlier build stored them (a saved
        // commute, schema 2), migrated here as at an update, for screenshots and UI tests.
        if UserDefaults.standard.bool(forKey: "WBDemoLegacy") {
            var old = UserSettings()
            old.schemaVersion = 2
            old.commutes = [DemoData.commute]
            old.defaultCommuteId = DemoData.commute.id
            var raw = (try? JSONSerialization.jsonObject(with: SettingsCodec.encode(old))) as? [String: Any] ?? [:]
            raw["schemaVersion"] = 2
            if let data = try? JSONSerialization.data(withJSONObject: raw) { s = SettingsCodec.decode(data) }
            return
        }
        #endif
        if config.fixedPair != nil {
            if s.terminals.isEmpty { s = DemoData.waterShuttleSettings(s) }
        } else if UserDefaults.standard.string(forKey: "WBSetup") != nil {
            // `-WBSetup ask|fallback`: a rider with no trip yet, as on a first run.
            s.seed = nil
            s.terminals = [:]
            s.pendingTripMigration = nil
        } else if s.seed == nil {
            s = DemoData.tripSettings(s)
        }
        #if DEBUG
        Diagnostics.applyOwnTimeIfAsked(&s)
        Diagnostics.clearTypedTimesIfAsked(&s)
        #endif
    }

    enum MainTab: Hashable {
        case next, live
        /// iPhone and iPad; the Mac has its Settings window.
        case settings
    }

    /// Debug launch arguments that act once the first state exists (the debug way, `-WBOpenURL`), and
    /// `-WBOpen`: a sheet, or `live` or `settings` for a tab.
    func applyLaunchOpen() {
        #if DEBUG
        Diagnostics.addDemoPlacesIfAsked(self)
        applyDebugWay()
        #endif
        if let open = config.openSheet {
            switch open {
            case "live": mainTab = .live
            #if os(iOS)
            case "settings": mainTab = .settings
            #endif
            default: presentedSheet = Self.sheet(from: open, state: state)
            }
        }
        #if DEBUG
        Diagnostics.openURLIfAsked(self)
        Diagnostics.showDemoBoatsIfAsked(self)
        #endif
    }

    static func sheet(from arg: String, state: ClockState?) -> Sheet? {
        #if os(macOS)
        // The Mac opens its Settings window instead (`MenuBarLabel`), optionally at a page: `settings/timing-memory`.
        if arg == "settings" || arg.hasPrefix("settings/") { return nil }
        #endif
        switch arg {
        case "timetable": return .timetable
        case "route": return .pickFrom
        case "route-to": return .pickTo
        case "notices": return .notices
        case "leaving-from": return .leavingFrom
        case "arrive-by": return .arriveBy
        case "location": return .turnOnLocation(.distance)
        case "reminder": return state?.answer.primary.map { .reminder(sailingId: $0.sailing.id) }
        default: return nil
        }
    }
}

/// Opens the right sailing when a leave alert or heads-up is tapped, without
/// switching the app (or the widgets and watch) into browsing.
final class NotificationRouter: NSObject, UNUserNotificationCenterDelegate, @unchecked Sendable {
    @MainActor private weak var model: AppModel?
    /// Taps that came before the app's first view, on a launch from an alert.
    @MainActor private var waiting: [@MainActor (AppModel) -> Void] = []

    /// The app has something to show: taps go to `model` from now on, first the ones that waited.
    @MainActor
    func ready(_ model: AppModel) {
        self.model = model
        let taps = waiting
        waiting = []
        if !taps.isEmpty { model.sharing.open = false }
        for tap in taps { tap(model) }
    }

    @MainActor
    private func deliver(_ tap: @escaping @MainActor (AppModel) -> Void) {
        guard let model else { return waiting.append(tap) }
        model.sharing.open = false
        tap(model)
    }

    // Completion handlers, not `async`: an `async` one answers the system off
    // the main thread, and UIKit then ends the app when an alert's action opened it.

    func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
        withCompletionHandler done: @escaping @Sendable () -> Void
    ) {
        let info = response.notification.request.content.userInfo
        let id = info["sailingId"] as? String
        let from = info["from"] as? String
        let to = info["to"] as? String
        let routes = RouteAlerts.pushedRoutes(info)
        #if os(iOS) && !WOODSTOCK
        let action = response.actionIdentifier
        let category = response.notification.request.content.categoryIdentifier
        let carried = ArmedReminder(userInfoValue: info[ArmedReminder.userInfoKey])
        #endif
        Task { @MainActor in
            defer { done() }
            #if os(iOS) && !WOODSTOCK
            if category == TripCheckAlert.identifier {
                if action != TripCheckAlert.made, let from, let to { deliver { $0.openTripCheck(from: from, to: to) } }
                return
            }
            #endif
            if let routes { return deliver { $0.openRouteAlert(routes) } }
            guard let id else { return }
            #if os(iOS) && !WOODSTOCK
            // The leave alert's `On my way` action (`.foreground`): a rider's tap, delivered here, never through a URL.
            if action == LeaveAlertCategory.onMyWay {
                deliver { $0.onMyWayFromAlert(carried, sailingId: id) }
                return
            }
            #endif
            deliver { model in
                // The boat's timetable over the answer, never behind another tab.
                model.mainTab = .next
                model.openSailing(id, from: from, to: to)
                #if os(macOS)
                // The menu-bar app may have no window open.
                MenuBarContextMenu.shared.showMain()
                #endif
            }
        }
    }

    /// The app is in front when the alert arrives: it runs the engine's
    /// delivery rule first, so a late alert for a boat that has gone shows
    /// nothing, and one for a cancelled boat shows the removal instead. The
    /// request carries its reminder, for an alert no longer armed under its key.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
        withCompletionHandler done: @escaping @Sendable (UNNotificationPresentationOptions) -> Void
    ) {
        let request = notification.request
        let identifier = request.identifier
        #if os(iOS) && !WOODSTOCK
        // The question after a trip has no boat to check again.
        if identifier == TripCheckAlert.identifier { return done([.banner, .sound, .list]) }
        #endif
        let sounds = request.content.sound != nil
        let routeAlert = RouteAlerts.pushedRoutes(request.content.userInfo) != nil
        let carried = ArmedReminder(userInfoValue: request.content.userInfo[ArmedReminder.userInfoKey])
        Task { @MainActor in
            // A route alert that was on its way when the rider turned them off shows nothing.
            if routeAlert { return done(model?.routeAlerts?.state.on == false ? [] : [.banner, .sound, .list]) }
            let options: UNNotificationPresentationOptions =
                if let model { await model.presentation(identifier: identifier, carried: carried) } else { [.banner, .sound, .list] }
            // The track's tap splash keeps quiet around an alert that sounds (motion spec §17.1).
            if options.contains(.sound), sounds { TapFeedback.alertSounded() }
            done(options)
        }
    }
}

extension AppModel {
    /// A terminal Spotlight opened (`OpenTerminalIntent`) or a boat's reminder
    /// sheet (`OpenReminderIntent`): its pair is shown for a moment, never a
    /// pick. Navigation only.
    func takeOpenRequest() {
        guard let open = IntentOpen.take() else { return }
        sharing.open = false
        // The requested board shows, never behind the Live boats tab.
        mainTab = .next
        switch open {
        case .board(let pair): show(from: pair.from, to: pair.to)
        case .reminder(let id):
            if let boat = SailingAddress(sailingId: id) { show(from: boat.from, to: boat.to) }
            presentedSheet = .reminder(sailingId: id)
        }
        #if os(macOS)
        // On a cold launch the menu-bar label may not be up yet: the window opens when it is.
        MenuBarContextMenu.shared.showMain()
        #endif
    }

    /// Back to the trip WhenBoat picks: a transient pair ends.
    func returnToTrip() {
        guard transientRoute != nil else { return }
        transientRoute = nil
        recompute()
    }

    /// Whether the screen shows a pair for a moment (a tapped alert) instead of the rider's trip.
    var showsAnotherPair: Bool { transientRoute != nil }

    /// whenboat://board?from=…&to=…, whenboat://commute, whenboat://sailing/<id>?from=…&to=… and
    /// whenboat://remind/<id>?from=…&to=…. A URL only navigates: it never starts a trip or location.
    /// One that names terminals the timetable doesn't serve changes nothing.
    func open(_ url: URL) {
        if openShared(url) { sharing.open = false }
        guard url.scheme == "whenboat" else { return }
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        let q = { (n: String) in items.first { $0.name == n }?.value }
        if let f = q("from"), let t = q("to"), !serves(from: f, to: t) { return }
        sharing.open = false
        // A link shows the answer (or a sheet over it), never behind the Live boats tab.
        mainTab = .next
        switch url.host {
        case "board":
            if let f = q("from"), let t = q("to") { browse(from: f, to: t) }
        case "commute", "trip":
            // A widget shows the trip WhenBoat picks, as it is.
            transientRoute = nil
            recompute()
        case "sailing":
            if let id = url.pathComponents.dropFirst().first { openSailing(id, from: q("from"), to: q("to")) }
        case "remind":
            // The Live Activity's `On my way`: the sailing's reminder sheet, where the rider taps On my way. Navigation only.
            if let id = url.pathComponents.dropFirst().first { openReminder(id, from: q("from"), to: q("to")) }
        default: break
        }
    }
}
