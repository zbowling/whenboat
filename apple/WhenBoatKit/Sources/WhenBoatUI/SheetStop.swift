import CoreGraphics

/// Where the Live boats sheet rests over the map on a phone, as a share of
/// the tab's height (Android's `SheetStop` and the web board's `live-sheet.ts`
/// have the same stops).
public enum SheetStop: CaseIterable, Sendable {
    case low, part, open

    public var share: CGFloat {
        switch self {
        case .low: 0.2
        case .part: 0.42
        case .open: 0.8
        }
    }

    /// A tap on the handle: all the way up, or back to part open.
    public var tapped: Self { self == .part ? .open : .part }

    /// The stop nearest a share, such as the one a drag was heading for.
    public static func nearest(to share: CGFloat) -> Self {
        allCases.min { abs($0.share - share) < abs($1.share - share) } ?? .part
    }

    /// The sheet's height while it is dragged `dy` down from a stop, kept between the lowest and highest stops.
    public static func height(from stop: Self, dragged dy: CGFloat, in height: CGFloat) -> CGFloat {
        min(max(stop.share * height - dy, Self.low.share * height), Self.open.share * height)
    }
}
