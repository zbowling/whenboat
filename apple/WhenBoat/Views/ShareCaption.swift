import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The words that go with the picture, for the rider to edit, over the link that follows them.
struct ShareCaption: View {
    @Binding var caption: String
    let url: String
    @FocusState private var writing: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("Caption").font(.wbNote).fontWeight(.semibold).foregroundStyle(WB.ink)
                    .accessibilityHidden(true)
                Spacer(minLength: 8)
                #if os(iOS)
                // Return starts a new line, so the keyboard needs its own way out: it covers Share.
                if writing {
                    Button("Done") { writing = false }
                        .font(.wbNote).fontWeight(.semibold).foregroundStyle(WB.accent)
                        .frame(minWidth: WB.Metric.tapTarget, minHeight: WB.Metric.tapTarget, alignment: .trailing)
                        .contentShape(.rect)
                        .buttonStyle(.plain)
                        .padding(.vertical, -14)
                }
                #endif
            }
            TextField("Caption", text: $caption, axis: .vertical)
                .textFieldStyle(.plain)
                .font(.wbNote).foregroundStyle(WB.ink)
                .lineLimit(2...5)
                .padding(12)
                .background(WB.panel, in: .rect(cornerRadius: 12))
                .overlay { RoundedRectangle(cornerRadius: 12).strokeBorder(WB.ink2.opacity(0.7)) }
                .focused($writing)
                .accessibilityIdentifier("share-caption")
            Text(verbatim: address).font(.wbFootnote).foregroundStyle(WB.ink2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// The link without what a reader doesn't need.
    private var address: String {
        String((url.split(separator: "://", maxSplits: 1).last ?? "").prefix { $0 != "?" })
    }
}

#if os(iOS)
import LinkPresentation
import UIKit

/// Behind the Share button: the device's share sheet, which grows out of the button on an iPad.
struct ShareActivity: UIViewControllerRepresentable {
    @Binding var shown: Bool
    let picture: CGImage?
    let subject: String
    let message: String

    func makeUIViewController(context: Context) -> UIViewController { UIViewController() }

    func updateUIViewController(_ host: UIViewController, context: Context) {
        guard shown, host.presentedViewController == nil else { return }
        let picture = picture.map { UIImage(cgImage: $0) }
        let words = SharedItem(message, subject: subject, picture: picture)
        let items = [picture.map { SharedItem($0, subject: subject, picture: $0) }, words].compactMap(\.self)
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = host.view
        sheet.completionWithItemsHandler = { _, _, _, _ in shown = false }
        // After this update, which may not present.
        Task { host.present(sheet, animated: true) }
    }
}

/// A picture or the words that go with it, handed to the app the rider picks.
///
/// Flow: docs/flows/share-a-boat.md#hand-it-to-the-device
private final class SharedItem: NSObject, UIActivityItemSource {
    /// Instagram refuses a picture that comes with words.
    private static let pictureOnly = ["com.burbn.instagram.shareextension"]

    private let item: Any
    private let subject: String
    private let picture: UIImage?

    init(_ item: Any, subject: String, picture: UIImage?) {
        self.item = item
        self.subject = subject
        self.picture = picture
    }

    func activityViewControllerPlaceholderItem(_ sheet: UIActivityViewController) -> Any { item }

    func activityViewController(_ sheet: UIActivityViewController, itemForActivityType type: UIActivity.ActivityType?) -> Any? {
        let alone = picture != nil && type.map { Self.pictureOnly.contains($0.rawValue) } == true
        return alone && item is String ? nil : item
    }

    func activityViewController(_ sheet: UIActivityViewController, subjectForActivityType type: UIActivity.ActivityType?) -> String {
        subject
    }

    /// The share sheet's header, from one item: with two it only counts them.
    func activityViewControllerLinkMetadata(_ sheet: UIActivityViewController) -> LPLinkMetadata? {
        guard item is UIImage || picture == nil else { return nil }
        let header = LPLinkMetadata()
        header.title = subject
        header.imageProvider = picture.map { NSItemProvider(object: $0) }
        return header
    }
}
#endif
