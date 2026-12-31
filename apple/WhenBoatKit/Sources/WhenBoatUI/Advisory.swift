import SwiftUI
import WhenBoatKit

// The advisory banner and the notices list (docs/domain/advisories.md,
// "Presentation"; docs/design/components.md, "Notices"). The Notice
// component: the glyph and the advisory's sentence verbatim in `ink`, then
// `Details` and `N other notices` in `blue`, then the quiet attribution in `ink2`, with
// ✕ at the trailing edge. No surface, no red, no badges: a no-service notice
// differs by the glyph's shape only.

/// `Details`, `Dismiss`, `Notices for this route` and `No service` in the
/// engine's language on this device (`EngineLanguage.current`).
let advisoryWords = Advisories.labels(EngineLanguage.current)

/// ✕ in `ink2`, labelled `Dismiss`: a 44 pt target (`WB.Metric.tapTarget`,
/// as Android's 48 dp and the web's 44 px) that takes the 32 pt it always
/// took in the layout, so the notices it closes keep their spacing. The
/// target reaches 6 pt past that box on each side.
public struct DismissButton: View {
    let action: () -> Void
    public init(action: @escaping () -> Void) { self.action = action }

    /// The room the button takes in its row.
    static let footprint: CGFloat = 32

    public var body: some View {
        let reach = (WB.Metric.tapTarget - Self.footprint) / 2
        Button(action: action) {
            Image(systemName: "xmark").font(.system(size: 13, weight: .medium)).foregroundStyle(WB.ink2)
                .frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(advisoryWords.dismiss)
        .padding(-reach)
    }
}

/// ⓘ, or for `NO_SERVICE` a circle with a slash: the same size, in `accent` (`blue`).
public struct AdvisoryGlyphView: View {
    let glyph: AdvisoryGlyph
    public init(_ glyph: AdvisoryGlyph) { self.glyph = glyph }

    public var body: some View {
        Image(systemName: glyph == .noService ? "nosign" : "info.circle")
            .font(.wbNote)
            .foregroundStyle(WB.accent)
            .accessibilityHidden(true)
    }
}

/// One notice: the banner above the answer panel (`moreLabel` and a tap
/// that opens the list) or an entry of the list (with its description).
public struct AdvisoryNotice: View {
    let item: AdvisoryItem
    let moreLabel: String?
    let showsDescription: Bool
    let onOpenList: (() -> Void)?
    let onDismiss: () -> Void
    @Environment(\.openURL) private var openURL
    /// The glyph's column, so the links and the attribution start exactly
    /// under the sentence at every text size.
    @ScaledMetric(relativeTo: .subheadline) private var glyphWidth: CGFloat = 18
    private var indent: CGFloat { glyphWidth + 8 }

    /// The banner: tapping it, or `N other notices`, opens the list.
    public init(banner item: AdvisoryItem, moreLabel: String?, onOpenList: @escaping () -> Void, onDismiss: @escaping () -> Void) {
        self.item = item
        self.moreLabel = moreLabel
        self.showsDescription = false
        self.onOpenList = onOpenList
        self.onDismiss = onDismiss
    }

    /// An entry of `Notices for this route`: header, description, `Details`, attribution, ✕.
    public init(entry item: AdvisoryItem, onDismiss: @escaping () -> Void) {
        self.item = item
        self.moreLabel = nil
        self.showsDescription = true
        self.onOpenList = nil
        self.onDismiss = onDismiss
    }

    public var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            VStack(alignment: .leading, spacing: 0) {
                header
                if showsDescription, let d = item.description {
                    Text(d)
                        .font(.wbNote).foregroundStyle(WB.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.leading, indent).padding(.top, 4)
                }
                links.padding(.leading, indent)
                // Broken at the dot (`WhenBoat advisory` / `updated 3:48 PM`), never inside the time.
                DotSeparatedText(item.attribution)
                    .font(.wbZone).foregroundStyle(WB.ink2)
                    .padding(.leading, indent)
                    .padding(.top, hasLinks ? 0 : 6)
                    .accessibilityHidden(true)  // read as the header's description
                    .onTapGesture { onOpenList?() }
            }
            Spacer(minLength: 0)
            DismissButton(action: onDismiss)
        }
        // Like the panel's supporting text, it stops growing at AX3, so at the
        // largest sizes the answer still follows close below.
        .dynamicTypeSize(...AnswerText.supportingTextLimit)
        .accessibilityElement(children: .contain)
    }

    /// Glyph and sentence. In the banner it opens the list.
    @ViewBuilder private var header: some View {
        let line = HStack(alignment: .firstTextBaseline, spacing: 8) {
            AdvisoryGlyphView(item.glyph).frame(width: glyphWidth, alignment: .leading)
            Text(item.header).font(.wbNote).foregroundStyle(WB.ink).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(item.header)
        .accessibilityValue(spokenDescription)
        if let onOpenList {
            Button(action: onOpenList) { line }
                .buttonStyle(.plain)
                .accessibilityHint(advisoryWords.listTitle)
        } else {
            line
        }
    }

    /// `No service, WhenBoat advisory · updated 9:12 AM`.
    private var spokenDescription: String {
        [item.glyph == .noService ? advisoryWords.noServiceGlyph : nil, item.attribution].compactMap { $0 }
            .joined(separator: L10n.tr(EngineLanguage.current, "punct.spokenSeparator"))
    }

    private var hasLinks: Bool { item.url != nil || moreLabel != nil }

    /// `Details` and `N other notices` side by side, or one above the other when they don't fit.
    @ViewBuilder private var links: some View {
        if hasLinks {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 20) { linkButtons }
                VStack(alignment: .leading, spacing: 0) { linkButtons }
            }
        }
    }

    @ViewBuilder private var linkButtons: some View {
        if let raw = item.url, let url = URL(string: raw) {
            Button(advisoryWords.moreLink) { openURL(url) }
                .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                .fixedSize()
        }
        if let moreLabel, let onOpenList {
            Button(moreLabel, action: onOpenList)
                .buttonStyle(WBLinkButtonStyle(font: .wbAction))
                .fixedSize()
                .accessibilityHint(advisoryWords.listTitle)
        }
    }
}
