/// When to draw a frame of the 3D Bay that the GPU isn't ready for: after half a second of
/// refused frames, and once in each half second after that. The same as `BayPatience` on Android.
/// Rules: docs/design/studies/bay/README.md.
public struct BayPatience: Sendable {
    /// Seconds.
    static let limit = 0.5

    /// When frames began to be refused, or one was last drawn anyway.
    private var since: Double?

    public init() {}

    /// Whether the frame at `now`, in seconds on a steady clock, is drawn even if it is refused.
    public func isOver(at now: Double) -> Bool { since.map { now - $0 >= Self.limit } ?? false }

    /// The GPU took the frame at `now` or refused it, and then it was drawn only if `anyway`.
    public mutating func asked(at now: Double, taken: Bool, anyway: Bool) {
        if taken { since = nil } else if anyway || since == nil { since = now }
    }
}
