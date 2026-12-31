import Foundation
import Network
import Observation

/// Whether the device has a connection, for the map a pin is dropped on.
/// Watches only while a view holds it. What the map does without one:
/// docs/design/arrive-by.md.
@MainActor @Observable
final class OnlineWatch {
    private(set) var online = true
    @ObservationIgnored private var watch: Task<Void, Never>?

    func start() {
        #if DEBUG
        // `-WBOffline YES`: the sheets as they are with no connection.
        if UserDefaults.standard.bool(forKey: "WBOffline") { return online = false }
        #endif
        guard watch == nil else { return }
        watch = Task { [weak self] in
            for await path in NWPathMonitor() { self?.online = path.status != .unsatisfied }
        }
    }

    func stop() {
        watch?.cancel()
        watch = nil
    }
}
