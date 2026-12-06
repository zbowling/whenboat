#if os(iOS)
import Foundation
import WatchConnectivity
import WhenBoatKit

/// Sends the rider's settings to the paired watch. The watch downloads its own
/// timetable (an App Group does not span phone and watch). The current
/// settings go over on activation, when the watch app is installed, on every
/// change, and when the watch asks. Demo mode never activates the bridge, so
/// demo settings never reach a real watch.
final class WatchBridge: NSObject, WCSessionDelegate, @unchecked Sendable {
    static let shared = WatchBridge()
    static let requestKey = "request"

    private let lock = NSLock()
    private var settingsStore: SettingsStore?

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
        try? session.updateApplicationContext(["settings": SettingsCodec.encode(settings)])
    }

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
        replyHandler(["settings": SettingsCodec.encode(s)])
    }

    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
}
#endif
