import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// The address field over the pin's map (docs/design/arrive-by.md "The
/// address field"): suggestions while the rider types, and a pick puts the pin there.
struct AddressField: View {
    @Environment(AppModel.self) private var model
    /// The rider is in the field.
    @FocusState.Binding var typing: Bool
    /// How often the rider has moved the pin themselves, which ends the search.
    let moves: Int
    let pick: (FoundPlace) -> Void

    @State private var text = ""
    /// The text a pick or a spot chosen on the map left in the field, which isn't a question.
    @State private var picked: String?
    @State private var reply: SearchReply?
    /// The text the reply is about. A tap may take from an earlier text's list, the keyboard's Search may not.
    @State private var answered: String?
    @State private var listHeight: CGFloat = 0

    /// The suggestions scroll past this height.
    private static let listLimit: CGFloat = 340
    /// The icons and the credit grow no further than this, so the words the rider reads get the room.
    private static let fixedLimit = DynamicTypeSize.xxxLarge

    private func tr(_ key: String) -> String { L10n.tr(model.lang, key) }

    private var places: [FoundPlace] {
        if case .found(let places, _) = reply { places } else { [] }
    }

    var body: some View {
        VStack(spacing: 6) {
            field
            switch reply {
            case .found(let places, let attribution):
                if places.isEmpty { note("ends.noMatch") } else { suggestions(places, attribution) }
            case .down: note("ends.searchDown")
            case .noSearch, nil: EmptyView()
            }
        }
        .font(.wbBody)
        .frame(maxWidth: 480)
        .padding(.horizontal, WB.Metric.narrowGutter)
        .padding(.vertical, 8)
        // A pick ends a question still open, even when its name is the text already there.
        .task(id: [text, picked]) { await ask() }
        .onChange(of: moves) { picked = text }
    }

    private func ask() async {
        let asked = text.trimmingCharacters(in: .whitespaces)
        guard text != picked, asked.count >= PlaceSearch.shortest else {
            reply = nil
            answered = nil
            return
        }
        do { try await Task.sleep(for: PlaceSearch.pause) } catch { return }
        let answer = await model.find(text)
        // Typed on, picked or closed meanwhile.
        guard !Task.isCancelled else { return }
        reply = answer
        answered = text
    }

    /// A question for the text is still to be answered.
    private var waiting: Bool {
        answered != text && text != picked && text.trimmingCharacters(in: .whitespaces).count >= PlaceSearch.shortest
    }

    /// The keyboard's Search. Before the list has answered it takes nothing, and the rider stays in the field.
    private func search() {
        if waiting {
            typing = true
        } else if answered == text, let first = places.first {
            take(first)
        }
    }

    private func take(_ place: FoundPlace) {
        picked = place.name
        text = place.name
        reply = nil
        typing = false
        pick(place)
    }

    private var field: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(WB.ink2).dynamicTypeSize(...Self.fixedLimit).accessibilityHidden(true)
            TextField(tr("ends.search"), text: $text, prompt: Text(tr("ends.search")).foregroundStyle(WB.ink2))
                .textFieldStyle(.plain)
                .focused($typing)
                .submitLabel(.search)
                .autocorrectionDisabled()
                #if os(iOS)
            .textInputAutocapitalization(.words)
                #endif
                .onSubmit { search() }
                .onChange(of: text) { _, new in
                    if new != picked, new.count > PlaceSearch.longest { text = String(new.prefix(PlaceSearch.longest)) }
                    // Once it's edited, the same name typed again is a question.
                    if new != picked { picked = nil }
                }
                .accessibilityIdentifier("address")
            if !text.isEmpty {
                Button {
                    text = ""
                    typing = true
                } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(WB.ink2).dynamicTypeSize(...Self.fixedLimit)
                        .frame(width: WB.Metric.tapTarget, height: WB.Metric.tapTarget)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(tr("ends.clearSearch"))
                .accessibilityIdentifier("clear-address")
            }
        }
        .foregroundStyle(WB.ink)
        .padding(.leading, 14)
        .padding(.trailing, text.isEmpty ? 14 : 0)
        .frame(minHeight: WB.Metric.tapTarget)
        .background(shape.fill(WB.bg))
        .overlay(shape.stroke(typing ? WB.accent : WB.ink2, lineWidth: typing ? 2 : 1))
    }

    private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: 14, style: .continuous) }

    private func panel(_ content: some View) -> some View {
        content
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(WB.bg)
            .clipShape(shape)
            .overlay(shape.stroke(WB.rule, lineWidth: 1))
    }

    private func note(_ key: String) -> some View {
        panel(
            Text(tr(key)).font(.wbZone).foregroundStyle(WB.ink2)
                .fixedSize(horizontal: false, vertical: true)
                .padding(14)
                .accessibilityIdentifier("address-note"))
    }

    private func suggestions(_ places: [FoundPlace], _ attribution: String) -> some View {
        panel(
            VStack(alignment: .leading, spacing: 0) {
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach(Array(places.enumerated()), id: \.offset) { i, place in
                            if i > 0 { Divider().overlay(WB.rule) }
                            row(place).accessibilityIdentifier("suggestion-\(i)")
                        }
                    }
                    .onGeometryChange(for: CGFloat.self, of: { $0.size.height }, action: { listHeight = $0 })
                }
                .scrollBounceBehavior(.basedOnSize)
                .frame(maxHeight: min(listHeight, Self.listLimit))
                .accessibilityElement(children: .contain)
                .accessibilityLabel(tr("ends.suggestions"))
                // The credit under them always shows, and leaves them the room at large text.
                if !attribution.isEmpty {
                    Divider().overlay(WB.rule)
                    Text(verbatim: attribution).font(.wbFootnote).foregroundStyle(WB.ink2)
                        .dynamicTypeSize(...Self.fixedLimit)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.horizontal, 14).padding(.vertical, 6)
                }
            })
    }

    private func row(_ place: FoundPlace) -> some View {
        let detail = [place.kind == .near ? tr("ends.nearest") : "", place.detail].filter { !$0.isEmpty }.joined(separator: " · ")
        return Button {
            take(place)
        } label: {
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: place.name).font(.wbNext).foregroundStyle(WB.ink)
                if !detail.isEmpty { DotSeparatedText(detail).font(.wbZone).foregroundStyle(WB.ink2) }
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 14).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: WB.Metric.tapTarget, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
