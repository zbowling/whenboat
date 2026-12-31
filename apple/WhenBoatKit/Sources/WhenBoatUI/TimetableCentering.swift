import Foundation

/// Which row the full timetable centers, and when it moves. `TimetableView` is
/// the right-hand column on iPad and the Mac window, and a sheet on iPhone, with
/// its own scroll area, so days of rows never lengthen the screen. The rule is the web
/// board's (`web/src/lib/client/tt-scroll.ts`, docs/platforms/apple.md "The
/// timetable's own scroll area"): it centers one row on open and whenever
/// the trip on screen changes; until the rider scrolls, it follows that row
/// when it changes (the boat sailed); the same row again (a clock tick, new
/// data) never moves it. Once the rider scrolls, only a new trip does.
///
/// The row: a sailing the rider asked for (a tapped alert, `focused`) when
/// the list shows it, else the answer's boat, else the first row still to
/// leave. The list never holds the boats that have gone (the boat you're on
/// aside), so the answer's boat sits near the top and the clamp keeps the
/// list at the top; centering does real work for a tapped alert's sailing
/// further down. (The web board lists today's departed rows above it.)
public struct TimetableCentering: Equatable, Sendable {
    /// What a centering is for: the trip, and the sailing asked for, if any.
    public struct Key: Hashable, Sendable {
        public var from: String
        public var to: String
        public var focused: String?
        public init(from: String, to: String, focused: String? = nil) {
            self.from = from
            self.to = to
            self.focused = focused
        }
    }

    /// A scroll to make: the row, and whether to glide there (never on open,
    /// and never under Reduce Motion, which the view applies).
    public struct Move: Equatable, Sendable {
        public var id: String
        public var animated: Bool
    }

    private var key: Key?
    private var centered: String?
    private var scrolled = false
    private var opened = false

    public init() {}

    /// The row to center among `ids` (the list's rows in order, the boat
    /// you're on excluded): `focused` when listed, else `selected` (the
    /// answer's boat) when listed, else the first. Nil for an empty list.
    public static func target(ids: [String], selected: String?, focused: String?) -> String? {
        if let focused, ids.contains(focused) { return focused }
        if let selected, ids.contains(selected) { return selected }
        return ids.first
    }

    /// Called with the list's current key and target whenever either changes
    /// (and on open). Returns the scroll to make, or nil to stay put: a new
    /// key centers, and so does a new target while the rider hasn't
    /// scrolled; the same target again never moves it.
    public mutating func update(key: Key, target: String?) -> Move? {
        if key != self.key {
            self.key = key
            centered = nil
            scrolled = false
        }
        guard !scrolled, let target, target != centered else { return nil }
        centered = target
        defer { opened = true }
        return Move(id: target, animated: opened)
    }

    /// The rider scrolled: no centering for this key from now on.
    public mutating func riderScrolled() {
        scrolled = true
    }

    /// Whether `id` is still the row to keep centered (a scroll that landed
    /// short may try again): not once the rider has scrolled or it moved on.
    public func isCentering(_ id: String) -> Bool {
        !scrolled && centered == id
    }
}
