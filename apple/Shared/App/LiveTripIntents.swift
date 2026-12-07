#if os(iOS) && !WOODSTOCK
import AppIntents
import Foundation

/// `Stop` on the Live Activity (the Lock Screen and the expanded Dynamic
/// Island) during a trip with location: ends the trip's activity, and with it
/// location (`LiveTripGate`'s first condition; the app checks at once). It
/// runs in the app's process (`LiveActivityIntent`), also in the background.
/// It only ends: nothing here starts a trip or location.
struct StopTripIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Stop"
    static let isDiscoverable = false

    @Parameter(title: "Activity")
    var key: String

    init() {}
    init(key: String) { self.key = key }

    @MainActor
    func perform() async throws -> some IntentResult {
        await LiveActivities.end(key: key)
        IntentContext.changed()
        return .result()
    }
}
#endif
