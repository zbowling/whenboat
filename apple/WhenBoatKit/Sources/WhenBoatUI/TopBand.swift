import SwiftUI

/// The strip beside a status area that covers only the top trailing corner:
/// an iPhone Duo open and upright. iOS insets the whole top edge there, so a
/// screen without a system navigation bar places its own first line in the
/// strip, where a navigation bar would be
/// (docs/platforms/apple.md "The strip beside the clock").
public struct TopBand: Equatable, Sendable {
    /// The strip's height, from the screen's top edge to the end of the status area.
    public var height: CGFloat
    /// The status area's width inside the safe area, from the trailing edge.
    public var trailing: CGFloat

    /// Everywhere else: the status bar spans the top, or there is none.
    public static let none = TopBand(height: 0, trailing: 0)

    public init(height: CGFloat, trailing: CGFloat) {
        self.height = height
        self.trailing = trailing
    }

    /// The strip for a screen `width` wide with these safe area `insets` and
    /// `occlusions` (the areas the system covers), all from its top leading corner.
    public init(width: CGFloat, insets: EdgeInsets, occlusions: [CGRect]) {
        let top = occlusions.filter { $0.minY < insets.top && $0.maxY > 0 && $0.width > 0 }
        // An iPad's or an ordinary phone's status bar leaves no room for a line of controls.
        guard insets.top >= Self.line + 8, let start = top.map(\.minX).min(), start > width / 2 else {
            self = .none
            return
        }
        self.init(height: insets.top, trailing: max(0, width - start - insets.trailing))
    }

    public var isPresent: Bool { height > 0 }

    /// A line of controls, as tall as a system bar's.
    static let line: CGFloat = 44

    /// Where a line of controls starts so that it is level with the clock,
    /// which sits a little under the strip's middle.
    public var lineTop: CGFloat { isPresent ? max(0, height * 0.585 - Self.line / 2) : 0 }
}

extension EnvironmentValues {
    /// The strip the screen's top is drawn in, or `.none`.
    @Entry public var topBand = TopBand.none
}

extension View {
    /// Keeps `band` at this screen's strip, through folding and turning.
    public func readsTopBand(_ band: Binding<TopBand>) -> some View {
        background {
            GeometryReader { safe in
                // Regions are reported only where they overlap the view, so it covers the whole screen.
                Color.clear
                    .onGeometryChange(for: TopBand.self) { screen in
                        TopBand(width: screen.size.width, insets: safe.safeAreaInsets, occlusions: screen.occlusions)
                    } action: {
                        band.wrappedValue = $0
                    }
                    .ignoresSafeArea()
            }
            .accessibilityHidden(true)
        }
    }

    /// Lets the screen start at the top edge where there is a strip, and hands the strip to its views.
    public func fillsTopBand() -> some View { modifier(FillsTopBand()) }
}

private struct FillsTopBand: ViewModifier {
    @State private var band = TopBand.none

    func body(content: Content) -> some View {
        content
            .environment(\.topBand, band)
            .ignoresSafeArea(.container, edges: band.isPresent ? .top : [])
            .readsTopBand($band)
    }
}

/// The two-column screen's masthead: level with the clock in the strip, else 16 pt down.
public struct MastheadTop: ViewModifier {
    @Environment(\.topBand) private var band

    public init() {}

    public func body(content: Content) -> some View {
        content.padding(.top, band.isPresent ? band.lineTop : 16)
    }
}

extension GeometryProxy {
    fileprivate var occlusions: [CGRect] {
        #if os(iOS)
        if #available(iOS 27.1, *) { return reservedRegions(kind: .occlusion).map(\.frame) }
        #endif
        return []
    }
}
