import ImageIO
import SwiftUI
import UniformTypeIdentifiers
import WhenBoatKit
import WhenBoatUI

/// The picture a rider shares: the 3D scene, then the engine's words on the water (docs/design/boat-card.md).
/// Laid out in the picture's own pixels, the same on every device, text size and appearance.
struct BoatCard: View {
    static let size = CGSize(width: 1080, height: 1350)
    private static let edge: CGFloat = 64
    private static let ink = Color(red: 11 / 255, green: 37 / 255, blue: 69 / 255)

    let card: ShareCard
    let hull: String
    /// Nil: no 3D here, so the boat's portrait stands in.
    let scene: CGImage?

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            if let scene { Image(decorative: scene, scale: 1).resizable() } else { stillLife }
            words(card.lead, 42, .bold).above(Self.edge + 250)
            HStack(alignment: .firstTextBaseline, spacing: 14) {
                Text(card.value, innerTracking: -6).font(.helvetica(fixed: 176, .bold)).layoutPriority(1)
                if let period = card.period { words(period, 76, .bold).fixedSize() }
            }
            .lineLimit(1).minimumScaleFactor(0.2)
            .above(Self.edge + 82)
            HStack(alignment: .firstTextBaseline, spacing: 0) {
                words(card.detail, 36)
                Spacer(minLength: 40)
                WhenBoatMark(boat: Self.ink, dash: Color(red: 179 / 255, green: 58 / 255, blue: 38 / 255))
                    .frame(width: 84, height: 42)
                    .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 8 }
                words("WhenBoat", 36, .bold).fixedSize().padding(.leading, 14)
            }
            .above(Self.edge)
            if scene != nil { words("© OpenStreetMap", 20).above(22) }
        }
        .foregroundStyle(Self.ink)
        .padding(.horizontal, Self.edge)
        .frame(width: Self.size.width, height: Self.size.height)
        .clipped()
        .environment(\.colorScheme, .light)
    }

    private func words(_ text: String, _ size: CGFloat, _ weight: WBType.Weight = .regular) -> some View {
        Text(verbatim: text).font(.helvetica(fixed: size, weight)).lineLimit(1).minimumScaleFactor(0.4)
    }

    private var stillLife: some View {
        ZStack(alignment: .top) {
            Color(red: 58 / 255, green: 163 / 255, blue: 207 / 255)
            LinearGradient(
                colors: [
                    Color(red: 156 / 255, green: 200 / 255, blue: 242 / 255), Color(red: 234 / 255, green: 244 / 255, blue: 254 / 255),
                ], startPoint: .top, endPoint: .bottom
            )
            .frame(height: 700)
            Image("fleet_\(hull)").resizable().scaledToFit().frame(width: 700, height: 457).padding(.top, 290)
        }
        .frame(width: Self.size.width, height: Self.size.height)
        .padding(.horizontal, -Self.edge)
    }

    /// The shared pictures kept: another app may still be reading an earlier one.
    nonisolated private static let kept = 8

    /// The picture as a file another app can be handed, in the caches; nil when it can't be drawn or kept. Each has
    /// its own folder, so that a new picture never changes one that was handed over.
    @MainActor static func file(_ card: ShareCard, hull: String, name: String, scene: CGImage?) async -> URL? {
        let drawing = ImageRenderer(content: Self(card: card, hull: hull, scene: scene))
        drawing.scale = 1
        drawing.isOpaque = true
        guard let picture = drawing.cgImage else { return nil }
        let shared = URL.cachesDirectory.appendingPathComponent("shared")
        let folder = shared.appendingPathComponent(UUID().uuidString)
        let file = folder.appendingPathComponent("whenboat-\(BoatShare.slug(name)).jpg")
        return await Task.detached(priority: .userInitiated) {
            discard(in: shared)
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            guard let out = CGImageDestinationCreateWithURL(file as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
            CGImageDestinationAddImage(out, picture, [kCGImageDestinationLossyCompressionQuality: 0.92] as CFDictionary)
            return CGImageDestinationFinalize(out) ? file : nil
        }.value
    }

    /// Makes room for one more picture, dropping the oldest.
    nonisolated private static func discard(in shared: URL) {
        let files = FileManager.default
        let made = { (url: URL) in
            (try? url.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast
        }
        let old = (try? files.contentsOfDirectory(at: shared, includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
        for url in old.sorted(by: { made($0) > made($1) }).dropFirst(kept - 1) { try? files.removeItem(at: url) }
    }
}

private extension View {
    /// Puts a line's baseline this far above the picture's foot.
    func above(_ foot: CGFloat) -> some View { alignmentGuide(.bottom) { $0[.lastTextBaseline] + foot } }
}
