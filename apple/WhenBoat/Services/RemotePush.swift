// Registers with Apple's push service, for route alerts only (docs/domain/route-alerts.md).

import Foundation
import WhenBoatKit

#if os(macOS)
import AppKit
#else
import UIKit
#endif

/// `RouteAlertsModel` registers while the rider's switch is on. The app
/// delegate hears the token and hands it here.
@MainActor
final class RemotePush: PushDevice {
    static let shared = RemotePush()
    var tokenArrived: ((Data) -> Void)?

    #if os(macOS)
    func register() { NSApplication.shared.registerForRemoteNotifications() }
    func unregister() { NSApplication.shared.unregisterForRemoteNotifications() }
    #else
    func register() { UIApplication.shared.registerForRemoteNotifications() }
    func unregister() { UIApplication.shared.unregisterForRemoteNotifications() }
    #endif
}

// A failed registration needs nothing: the next sync asks again.
#if os(macOS)
extension MacAppDelegate {
    @MainActor
    func application(_ application: NSApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        RemotePush.shared.tokenArrived?(deviceToken)
    }
}
#else
final class PushAppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        RemotePush.shared.tokenArrived?(deviceToken)
    }
}
#endif
