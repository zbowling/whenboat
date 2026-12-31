// The button that shares a boat, and the sheet with its picture, caption and link
// (docs/flows/share-a-boat.md).

import SwiftUI
import WhenBoatKit
import WhenBoatUI

#if os(macOS)
import AppKit
#else
import UIKit
#endif

/// `Share`, at the end of the boat's row: opens the sheet with its picture.
struct ShareBoatButton: View {
    let vessel: Vessel
    let terminals: [LiveTerminal]
    @Environment(AppModel.self) private var model
    @Environment(\.terminalLabels) private var labels
    @Environment(\.sharedBoat) private var shared

    /// The boat as it was reported when the rider tapped.
    struct Sharing: Identifiable {
        let id: String
        let hull: String
        let boat: SharedBoat
    }

    var body: some View {
        Button {
            let names = Dictionary(terminals.map { ($0.id, labels[$0.id] ?? $0.shortName) }, uniquingKeysWith: { a, _ in a })
            let boat = BoatShare.shareable(vessel, name: { names[$0] }, now: model.config.clock.now())
            shared.wrappedValue = Sharing(id: vessel.id, hull: vessel.hull, boat: boat)
        } label: {
            Image(systemName: "square.and.arrow.up").font(.system(size: 18, weight: .medium)).foregroundStyle(WB.accent)
                .frame(width: 44, height: 44)
                .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .help(Text("Share"))
        .accessibilityLabel(Text("Share"))
        .accessibilityIdentifier("live-share")
    }
}

extension EnvironmentValues {
    /// The boat `ShareBoatButton` shares, held by the whole tab (`SharesBoats`).
    @Entry var sharedBoat: Binding<ShareBoatButton.Sharing?> = .constant(nil)
}

/// Shows the share sheet over the tab, so a later report that moves or removes the boat's row never closes it.
struct SharesBoats: ViewModifier {
    @Environment(AppModel.self) private var model
    @Environment(BayStage.self) private var bay: BayStage?
    @State private var sharing: ShareBoatButton.Sharing?

    func body(content: Content) -> some View {
        content
            .environment(\.sharedBoat, $sharing)
            .sheet(item: $sharing) { s in
                ShareBoatSheet(sharing: s) { await bay?.still(of: s.id, size: BoatCard.size, at: model.config.clock.now()) }
            }
    }
}

/// The sheet a rider shares a boat from: the picture, what it says, then the device's own share sheet or the link.
struct ShareBoatSheet: View {
    let sharing: ShareBoatButton.Sharing
    /// The boat on the 3D Bay; nil without 3D.
    let scene: () async -> CGImage?
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var kind: ShareCard.Kind
    @State private var made = Made.drawing
    /// What was last copied.
    @State private var copied: String?
    /// The rider's own caption, which stays when what's shared changes; nil until they edit it.
    @State private var edited: String?
    #if os(iOS)
    @State private var handing = false
    #endif
    @State private var height: CGFloat = 620
    /// Drawn once, as both kinds have the same view: nil until it has been asked for.
    @State private var still: CGImage??
    /// The arrival's time has passed since the sheet opened.
    @State private var arrived = false

    private enum Made: Equatable {
        case drawing
        case failed
        case ready(URL, CGImage)

        var picture: CGImage? {
            if case .ready(_, let picture) = self { picture } else { nil }
        }
    }

    init(sharing: ShareBoatButton.Sharing, scene: @escaping () async -> CGImage?) {
        self.sharing = sharing
        self.scene = scene
        _kind = State(initialValue: sharing.boat.arrival == nil ? .boat : .arrival)
    }

    private var boat: SharedBoat {
        var boat = sharing.boat
        if arrived { boat.arrival = nil }
        return boat
    }

    private var card: ShareCard? {
        BoatShare.card(
            boat, kind, timeZone: model.state?.board.timeZone ?? "America/Los_Angeles", style: model.settings.clockStyle,
            origin: AppConfig.boardOrigin, lang: model.lang)
    }

    var body: some View {
        ScrollView {
            content
                .padding(.horizontal, WB.Metric.gutter).padding(.vertical, 20)
                .onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: { height = $0 })
        }
        .scrollBounceBehavior(.basedOnSize)
        .scrollDismissesKeyboard(.interactively)
        .background(WB.bg.ignoresSafeArea())
        .presentationDetents([.height(height), .large])
        .presentationDragIndicator(.visible)
        #if os(macOS)
        .frame(width: 400, height: height)
        #endif
        .task(id: kind) { await draw() }
        .task { await watch() }
    }

    /// Stops offering the arrival once its time has passed.
    private func watch() async {
        guard let due = sharing.boat.arrival.flatMap({ WBTime.parse($0.due) }) else { return }
        while model.config.clock.now() < due {
            guard (try? await Task.sleep(for: .seconds(1))) != nil else { return }
        }
        arrived = true
        kind = .boat
    }

    /// Flow: docs/flows/share-a-boat.md#draw-the-boat-where-it-is
    private func draw() async {
        copied = nil
        made = .drawing
        if still == nil { still = .some(await scene()) }
        guard !Task.isCancelled else { return }
        guard let card, let file = await BoatCard.file(card, hull: sharing.hull, name: sharing.boat.name, scene: still.flatMap(\.self)),
            let source = CGImageSourceCreateWithURL(file as CFURL, nil), let picture = CGImageSourceCreateImageAtIndex(source, 0, nil)
        else {
            if !Task.isCancelled { made = .failed }
            return
        }
        guard !Task.isCancelled else { return }
        withAnimation(reduceMotion ? nil : .bouncy) { made = .ready(file, picture) }
    }

    @ViewBuilder private var content: some View {
        VStack(spacing: 14) {
            HStack {
                Text("Share \(sharing.boat.name)").font(.wbStop).foregroundStyle(WB.ink)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                Button {
                    dismiss()
                } label: {
                    Image(systemName: "xmark").font(.system(size: 15, weight: .medium)).foregroundStyle(WB.ink2)
                        .frame(width: 44, height: 44).contentShape(.rect)
                }
                .buttonStyle(.plain)
                .keyboardShortcut(.cancelAction)
                .accessibilityLabel(Text("Close"))
            }
            if boat.arrival != nil {
                Picker("What to share", selection: $kind) {
                    Text("When I’ll arrive").tag(ShareCard.Kind.arrival)
                    Text("Where it is").tag(ShareCard.Kind.boat)
                }
                .pickerStyle(.segmented).labelsHidden()
            }
            picture
            if let card {
                let caption = Binding(get: { edited ?? card.text }, set: { edited = $0 })
                let message = BoatShare.message(caption.wrappedValue, url: card.url)
                ShareCaption(caption: caption, url: card.url)
                share(card, message)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 24) { copies(card.url, message) }
                    VStack(spacing: 4) { copies(card.url, message) }
                }
                Text("Some apps, like Instagram, take only the picture. Copy the caption to paste it there.")
                    .font(.wbFootnote).foregroundStyle(WB.ink2).multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var picture: some View {
        let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        return ZStack {
            shape.fill(WB.panel)
            switch made {
            case .ready(_, let picture):
                Image(picture, scale: 1, label: said)
                    .resizable().clipShape(shape)
                    .transition(.scale(scale: 0.92).combined(with: .opacity))
                    .accessibilityIdentifier("share-picture")
            case .failed: note(Text("The picture couldn’t be drawn. You can still share the link."))
            case .drawing: note(Text("Drawing the picture…"))
            }
        }
        .aspectRatio(BoatCard.size.width / BoatCard.size.height, contentMode: .fit)
        .frame(maxWidth: 220)
    }

    /// The picture's words, for a screen reader.
    private var said: Text {
        guard let card else { return Text(verbatim: sharing.boat.name) }
        let value = [card.value, card.period].compactMap(\.self).joined(separator: " ")
        return Text(verbatim: [card.lead, value, card.detail].joined(separator: L10n.tr(model.lang, "punct.spokenSeparator")))
    }

    private func note(_ words: Text) -> some View {
        words.font(.wbNote).foregroundStyle(WB.ink2).multilineTextAlignment(.center).padding(24)
    }

    /// The link goes in the message: apps that take a picture often drop a separate link.
    ///
    /// Flow: docs/flows/share-a-boat.md#hand-it-to-the-device
    private func share(_ card: ShareCard, _ message: String) -> some View {
        Group {
            #if os(iOS)
            Button {
                handing = true
            } label: {
                label
            }
            .disabled(made == .drawing)
            .background {
                ShareActivity(shown: $handing, picture: made.picture, subject: card.subject, message: message)
            }
            #else
            if case .ready(let file, let picture) = made {
                ShareLink(
                    item: file, subject: Text(verbatim: card.subject), message: Text(verbatim: message),
                    preview: SharePreview(Text(verbatim: sharing.boat.name), image: Image(decorative: picture, scale: 1))
                ) { label }
            } else if let url = URL(string: card.url) {
                ShareLink(item: url, subject: Text(verbatim: card.subject), message: Text(verbatim: message)) { label }
                    .disabled(made == .drawing)
            }
            #endif
        }
        .buttonStyle(WBPrimaryButtonStyle())
        .accessibilityIdentifier("share-send")
    }

    private var label: some View { Label("Share", systemImage: "square.and.arrow.up") }

    /// Copies the link, or the whole message for an app that takes only a picture.
    @ViewBuilder private func copies(_ url: String, _ message: String) -> some View {
        Button {
            copy(url)
            AccessibilityNotification.Announcement(String(localized: "Link copied.")).post()
        } label: {
            copied == url ? Text("Link copied.") : Text("Copy link")
        }
        .buttonStyle(WBLinkButtonStyle())
        .accessibilityIdentifier("share-copy")
        Button {
            copy(message)
            AccessibilityNotification.Announcement(String(localized: "Caption copied.")).post()
        } label: {
            copied == message ? Text("Caption copied.") : Text("Copy caption")
        }
        .buttonStyle(WBLinkButtonStyle())
        .accessibilityIdentifier("share-copy-caption")
    }

    private func copy(_ words: String) {
        copied = words
        #if os(macOS)
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(words, forType: .string)
        #else
        UIPasteboard.general.string = words
        #endif
    }
}

/// Over the list for a boat the rider was led to: what became of a shared link's trip, and whether the boat is reporting.
struct LinkedBoat: View {
    /// As `FindsSoughtBoat`.
    let boats: [Vessel]?
    let terminals: [LiveTerminal]
    @Environment(AppModel.self) private var model

    var body: some View {
        if let link = model.sharedLink, let due = link.due, let place = terminals.first(where: { $0.id == link.to })?.shortName {
            // Its time passes between reports too.
            TimelineView(.periodic(from: Date(timeIntervalSince1970: 0.05), by: 1)) { _ in
                if let line = BoatShare.trip(
                    due: due, place: place, now: model.config.clock.now(), timeZone: model.state?.board.timeZone ?? "America/Los_Angeles",
                    style: model.settings.clockStyle, lang: model.lang)
                {
                    Text(verbatim: line).font(.wbNext).foregroundStyle(WB.ink)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityIdentifier("live-trip")
                }
            }
        }
        MissingBoat(boats: boats)
    }
}
