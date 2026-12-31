import SwiftUI
import WhenBoatUI

/// Who makes WhenBoat, in a Settings section of its own above About, in both
/// apps. The photo is decorative; at accessibility text sizes it sits above
/// the words, so they keep the full width.
/// Rules: docs/design/components.md "Settings".
struct AuthorSection: View {
    private static let site = URL(string: "https://zacbowling.com")!

    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let layout =
            typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12)) : AnyLayout(HStackLayout(alignment: .top, spacing: 16))
        Section {
            layout {
                Image("Author")
                    .resizable()
                    .scaledToFill()
                    .frame(width: 64, height: 64)
                    .clipShape(.circle)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Built with love in Alameda, CA by Zac Bowling").font(.wbButton).foregroundStyle(WB.ink)
                    Text("Free, no ads, open source.").font(.wbZone).foregroundStyle(WB.ink2)
                    Link(destination: Self.site) {
                        HStack(spacing: 8) {
                            // One line at every text size: an address split in two reads as two words.
                            Text(verbatim: "zacbowling.com").font(.wbBody).lineLimit(1).minimumScaleFactor(0.6)
                            // Says it is a link where the tint is the ink (Woodstock).
                            Image(systemName: "arrow.up.right.square").foregroundStyle(WB.ink2)
                        }
                        .frame(minHeight: 44)
                        .contentShape(.rect)
                    }
                    .buttonStyle(.borderless)
                    // VoiceOver reads a bare address badly.
                    .accessibilityLabel(Text(verbatim: "Zac Bowling, zacbowling.com"))
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.top, 8)
        }
    }
}
