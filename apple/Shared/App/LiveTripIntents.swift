#if os(iOS) && !WOODSTOCK
import AppIntents
import Foundation

/// `Stop` on the Live Activity (the Lock Screen and the expanded Dynamic
/// Island), before and during a trip: ends the activity and any other
/// countdown showing the same boat (`LiveActivityRun.stops`), and with a trip
/// location (`LiveTripGate`'s first condition; the app checks at once). The
/// leave alert stays armed. It runs in the app's process
/// (`LiveActivityIntent`), also in the background.
/// It only ends: nothing here starts a trip or location.
/// Rules: docs/domain/live-activity.md "Ending a trip".
struct StopTripIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Stop"
    static let isDiscoverable = false

    @Parameter(title: "Activity")
    var key: String

    init() {}
    init(key: String) { self.key = key }

    @MainActor
    func perform() async throws -> some IntentResult {
        await LiveActivities.stop(key: key, defaults: IntentContext.load().defaults)
        IntentContext.changed()
        return .result()
    }
}
#endif
