import Foundation
import Testing

@testable import WhenBoatKit

/// A full disk (the folder takes no new file). Rules: docs/domain/commute-model.md "Trip memory".
@Suite("Trip files on a full disk")
struct TripFileStoreTests {
    private let now = DemoData.screenshotInstant

    private func onFullDisk<T>(_ file: TripFileStore<T>, _ body: () throws -> Void) throws {
        let folder = file.url.deletingLastPathComponent().path
        try FileManager.default.setAttributes([.posixPermissions: 0o500], ofItemAtPath: folder)
        defer { try? FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: folder) }
        try body()
    }

    /// What the rider deleted leaves the file; any other change leaves it whole.
    @Test func whatTheRiderDeletedNeverComesBack() throws {
        let file = TripWiring.temp(TripDevice.self)
        var device = TripDevice()
        device.pick = TripPick(from: "a", to: "b", setAt: now, lastShownAt: now, at: [])
        file.save(device)
        try onFullDisk(file) {
            file.save(TripDevice())
            #expect(file.load() == device)
            file.save(TripDevice(), erases: true)
            #expect(file.load() == TripDevice())
        }
        #expect(file.isExcludedFromBackup)
    }

    @MainActor
    @Test func deletedExactTimesNeverComeBack() throws {
        let file = TripWiring.temp(ExactState.self)
        let path = RoutedPath(seconds: 1400, meters: 1900)
        var saved = ExactState()
        saved.on = true
        saved.answers = [
            ExactAnswer(
                terminal: "a", point: .init(latE6: 1, lonE6: 1),
                routes: PlaceRoutes(walk: RoutedPaths(quickest: path, slowest: path), bike: nil, drive: nil), at: now)
        ]
        file.save(saved)
        let exact = ExactTimes()
        exact.start(store: file, now: { [now] in now }, ask: { _, _ in nil })
        #expect(exact.on == true)
        try onFullDisk(file) {
            exact.forget()
            #expect(file.load()?.answers == [])
            #expect(file.load()?.on == true, "the choice stays")
            exact.choose(false)
            #expect(file.load()?.on == false)
        }
    }
}
