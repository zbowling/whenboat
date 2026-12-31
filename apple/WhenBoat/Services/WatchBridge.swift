#if os(iOS)
import Foundation
import WatchConnectivity
import WhenBoatKit

/// Sends the rider's settings, and the trip the app would show (the decision,
/// never the trip memory), to the paired watch. The watch downloads its own
/// timetable (an App Group does not span phone and watch). The current
/// settings go over on activation, when the watch app is installed, on every
/// change, and when the watch asks. Demo mode never activates the bridge, so
/// demo settings never reach a real watch.
/// Rules: docs/platforms/apple.md "The watch's own choice (swap and trip picker)".
final class WatchBridge: NSObject, WCSessionDelegate, @unchecked Sendable {
    // @unchecked Sendable: its variables are only touched under `lock`.

    static let shared = WatchBridge()
    static let requestKey = "request"

    private let lock = NSLock()
    private var settingsStore: SettingsStore?
    /// The decision last written, sent with every context (a context replaces the one before).
    private var decision: TripDecision?
    /// The too-far flag last saved (nil: none), sent with every context so the watch's answer matches the phone's.
    private var tooFarFlag: TooFarFlag?

    /// `settingsStore` is the rider's real store; nil (demo mode) keeps the bridge off.
    func activate(settingsStore: SettingsStore?) {
        guard let settingsStore, WCSession.isSupported() else { return }
        lock.withLock { self.settingsStore = settingsStore }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    private var current: UserSettings? { lock.withLock { settingsStore }?.load() }

    func push(settings: UserSettings) {
        guard lock.withLock({ settingsStore != nil }), WCSession.isSupported() else { return }
        let session = WCSession.default
        guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { return }
        try? session.updateApplicationContext(context(settings))
    }

    /// The trip the app would show, to the rider's own watch (nothing else leaves the phone).
    func push(decision: TripDecision) {
        lock.withLock { self.decision = decision }
        pushCurrent()
    }

    /// The too-far flag (a terminal, a way and a time; no position), or nil once cleared.
    func push(tooFarFlag: TooFarFlag?) {
        lock.withLock { self.tooFarFlag = tooFarFlag }
        pushCurrent()
    }

    private func context(_ settings: UserSettings) -> [String: Any] {
        var out: [String: Any] = ["settings": SettingsCodec.encode(settings)]
        if let d = lock.withLock({ decision }), let data = try? JSONEncoder.wb.encode(d) { out[Self.decisionKey] = data }
        if let f = lock.withLock({ tooFarFlag }), let data = try? JSONEncoder.wb.encode(f) { out["tooFarFlag"] = data }
        return out
    }

    static let decisionKey = "decision"

    private func pushCurrent() {
        if let s = current { push(settings: s) }
    }

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: (any Error)?) {
        if activationState == .activated { pushCurrent() }
    }

    /// A newly paired watch, or the watch app installed after setup.
    func sessionWatchStateDidChange(_ session: WCSession) { pushCurrent() }

    /// The watch asks for the current settings when it starts.
    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        guard message[Self.requestKey] as? String == "settings", let s = current else { return replyHandler([:]) }
        replyHandler(context(s))
    }

    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
}
#endif
