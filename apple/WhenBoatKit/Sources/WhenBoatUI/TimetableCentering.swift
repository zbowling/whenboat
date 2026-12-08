import Foundation

/// Where the full timetable sits (`TimetableView`: the right-hand column on
/// iPad and the Mac window, the sheet on iPhone). The list is its own scroll
/// area, so days of rows never lengthen the screen. On open, and whenever
/// the trip on screen changes, it centers one row; nothing else moves it.
/// A clock tick, new data or a row that leaves keeps the rider's place, and
/// once the rider scrolls, a centering still waiting for its rows is
/// dropped until the trip changes.
///
/// The row: a sailing the rider asked for (a tapped alert, `focused`) when
/// the list shows it, else the answer's boat, else the first row still to
/// leave. The list never holds the boats that have gone (the boat you're on
/// aside), so the answer's boat sits near the top and the clamp keeps it
/// there; whatever is above it stays a scroll away.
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
    private var done = false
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
    /// (and on open). Returns the scroll to make, or nil to stay put: the
    /// same key keeps its place (a tick, new data), a new key centers once.
    public mutating func update(key: Key, target: String?) -> Move? {
        if key != self.key {
            self.key = key
            done = false
            scrolled = false
        }
        guard !done, !scrolled, let target else { return nil }
        done = true
        defer { opened = true }
        return Move(id: target, animated: opened)
    }

    /// The rider scrolled: no centering for this key from now on.
    public mutating func riderScrolled() {
        scrolled = true
    }
}
