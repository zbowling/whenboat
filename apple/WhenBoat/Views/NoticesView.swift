import SwiftUI
import WhenBoatKit
import WhenBoatUI

/// `Notices for this route`: every visible advisory for the pair on screen,
/// in order, each with its header, description, `Details` link, attribution and
/// ✕ (docs/domain/advisories.md, "Presentation"). Opened from the banner or
/// its `N other notices`.
struct NoticesView: View {
    @Environment(AppModel.self) private var model
    private var dismiss = CloseSheet()
    @Environment(\.terminalLabels) private var labels

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text(Advisories.labels(model.lang).listTitle)
                    .font(.wbTitle).foregroundStyle(WB.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                Button("Done") { dismiss() }
                    .buttonStyle(WBLinkButtonStyle())
                    .keyboardShortcut(.cancelAction)
            }
            .padding(.horizontal, WB.Metric.gutter)
            .padding(.top, 20)
            if let s = model.state {
                Text(verbatim: "\(s.from.label(labels, short: true)) → \(s.to.label(labels, short: true))")
                    .font(.wbSubtitle).foregroundStyle(WB.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, WB.Metric.gutter)
                    .padding(.top, 2)
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(model.advisories.list, id: \.dismissKey) { item in
                        AdvisoryNotice(entry: item) { model.dismissAdvisory(item) }
                            .padding(.vertical, 14)
                            .overlay(alignment: .bottom) { Rectangle().fill(WB.rule).frame(height: 1) }
                    }
                }
                .padding(.horizontal, WB.Metric.gutter)
                .padding(.top, 6)
                .padding(.bottom, 24)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(WB.bg)
    }
}
