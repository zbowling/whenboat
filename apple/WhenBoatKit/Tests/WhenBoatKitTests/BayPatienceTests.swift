import Testing

@testable import WhenBoatKit

/// When a refused frame is drawn anyway, with the cases `BayPatienceTest` (Android) also checks.
@Suite struct BayPatienceTests {
    /// The frames drawn anyway, out of 60 a second for `seconds` that the GPU refuses unless `takes`.
    func drawn(for seconds: Int, takes: (Int) -> Bool = { _ in false }) -> [Int] {
        var patience = BayPatience()
        return (0..<seconds * 60).filter { i in
            let now = 100 + Double(i) / 60
            let (anyway, taken) = (patience.isOver(at: now), takes(i))
            patience.asked(at: now, taken: taken, anyway: anyway)
            return anyway && !taken
        }
    }

    @Test func aStuckGPUGetsOneFrameEachHalfSecond() {
        let frames = drawn(for: 3)
        #expect((5...6).contains(frames.count) && (30...31).contains(frames[0]))
        #expect(zip(frames, frames.dropFirst()).allSatisfy { $1 - $0 >= 30 })
    }

    @Test func aBusyGPUIsLeftAlone() {
        #expect(drawn(for: 3) { $0 % 20 == 0 }.isEmpty)
        #expect(drawn(for: 3) { _ in true }.isEmpty)
    }

    @Test func aFrameTakenStartsTheWaitAgain() {
        #expect((50...51).contains(drawn(for: 1) { $0 == 20 }.first ?? 0))
    }
}
