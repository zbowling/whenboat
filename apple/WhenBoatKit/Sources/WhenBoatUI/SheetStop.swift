import CoreGraphics

/// Where the Live boats sheet rests over the map on a phone, as a share of
/// the tab's height (Android's `SheetStop` and the web board's `live-sheet.ts`
/// have the same stops).
/// Rules: docs/surfaces.md "Live boats".
public enum SheetStop: CaseIterable, Sendable {
    case low, part, open

    public var share: CGFloat {
        switch self {
        case .low: 0.2
        case .part: 0.42
        case .open: 0.8
        }
    }

    /// The stop's share, or its share when the sheet holds `one` boat, which needs less room than a list.
    public func share(one: Bool) -> CGFloat { one && self == .part ? 0.3 : share }

    /// A tap on the handle: all the way up, or back to part open.
    public var tapped: Self { self == .part ? .open : .part }

    /// The stop nearest a share, such as the one a drag was heading for.
    public static func nearest(to share: CGFloat, one: Bool = false) -> Self {
        allCases.min { abs($0.share(one: one) - share) < abs($1.share(one: one) - share) } ?? .part
    }

    /// The sheet's height while it is dragged `dy` down from a stop, kept between the lowest and highest stops.
    public static func height(from stop: Self, dragged dy: CGFloat, in height: CGFloat, one: Bool = false) -> CGFloat {
        min(max(stop.share(one: one) * height - dy, Self.low.share * height), Self.open.share * height)
    }
}
