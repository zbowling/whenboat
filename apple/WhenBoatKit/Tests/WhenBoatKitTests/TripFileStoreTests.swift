import Foundation
import Testing

@testable import WhenBoatKit

/// A full disk (the folder takes no new file). Rules: docs/domain/commute-model.md "Trip memory".
@Suite("Trip files on a full disk")
struct TripFileStoreTests {
    private let now = DemoData.screenshotInstant

    static func onFullDisk<T>(_ file: TripFileStore<T>, _ body: () throws -> Void) throws {
        let folder = file.url.deletingLastPathComponent().path
        try FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
        try FileManager.default.setAttributes([.posixPermissions: 0o500], ofItemAtPath: folder)
        defer { try? FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: folder) }
        try body()
    }

    /// What the rider deleted leaves the file; any other change leaves it whole.
    @Test func whatTheRiderDeletedNeverComesBack() throws {
        let file = TripWiring.temp(TripDevice.self)
        var device = TripDevice()
        device.pick = TripPick(from: "a", to: "b", setAt: now, lastShownAt: now, at: [])
        #expect(file.save(device))
        try Self.onFullDisk(file) {
            #expect(!file.save(TripDevice()), "it says that nothing was written")
            #expect(file.load() == device)
            #expect(file.save(TripDevice(), erases: true))
            #expect(file.load() == TripDevice())
        }
        #expect(file.isExcludedFromBackup)
    }

    @MainActor
    @Test func deletedExactTimesNeverComeBack() throws {
        let file = oneExactTime()
        let exact = ExactTimes()
        exact.start(store: file, now: { [now] in now }, ask: { _, _ in nil })
        #expect(exact.on == true)
        try Self.onFullDisk(file) {
            exact.forget()
            #expect(file.load()?.answers == [])
            #expect(file.load()?.on == true, "the choice stays")
            exact.choose(false)
            #expect(file.load()?.on == false)
        }
    }

    /// An answer that gets too old while the app is open leaves the file at the next fix, not at the next start.
    @MainActor
    @Test func anExactTimeTooOldLeavesTheFile() throws {
        let clock = MovingClock(now)
        let file = oneExactTime()
        let exact = ExactTimes()
        exact.start(store: file, now: { clock.now }, ask: { _, _ in nil })
        #expect(file.load()?.answers.count == 1)
        let table = try #require(DemoTravel.table(.bay))
        clock.now += ExactTimes.keptFor
        try Self.onFullDisk(file) {
            exact.consider(
                table: table, terminal: "a",
                fix: HereFix(latE6: 1, lonE6: 1, accuracyMeters: 10, speedMps: nil, observedAt: clock.now, injected: true), near: true,
                banded: true)
            #expect(file.load()?.answers == [])
            #expect(file.load()?.on == true, "the choice stays")
        }
    }

    /// The file with `More exact times` on and one answer, kept `now`.
    private func oneExactTime() -> TripFileStore<ExactState> {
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
        return file
    }

    @MainActor
    private final class MovingClock {
        var now: Date
        init(_ now: Date) { self.now = now }
    }
}
