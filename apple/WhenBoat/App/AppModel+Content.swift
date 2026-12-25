import Foundation
import WhenBoatKit

// The region pack (docs/domain/content-packs.md): the travel table and the
// shuttle connection rules, from the app or a newer download.

extension AppModel {
    private nonisolated static let contentStore = RegionStore(
        bundled: { name in Bundle.main.resourceURL.flatMap { try? Data(contentsOf: $0.appendingPathComponent(name)) } },
        saved: .cachesDirectory.appendingPathComponent("region"))

    /// The pack in use until the app starts again, read on first use. Demo mode has the app's own copy.
    nonisolated static let content: RegionContent? =
        UserDefaults.standard.bool(forKey: "WBDemo") ? contentStore.loadBundled() : contentStore.load()

    /// Looks for a newer pack in the background, for the next start. Every rider's app asks, whatever its settings,
    /// so asking says nothing about them. Never in demo mode.
    func checkContent() {
        guard !config.demo, let pack = Self.content?.pack else { return }
        let api = config.apiBase
        Task.detached(priority: .background) { await Self.contentStore.update(from: api, current: pack) }
    }

    /// The timetable's rows that meet a ferry, by sailing id.
    func followConnections() {
        let lines =
            state.map { s in
                Connections.timetable(
                    shown: s.board, store: store, rules: Self.content?.pack.connections(for: s.board.region) ?? [], style: s.style,
                    now: now, lang: s.lang)
            } ?? [:]
        if lines != connections { connections = lines }
    }
}
