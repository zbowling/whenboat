import SwiftUI
import WhenBoatKit

/// Over the answer when no boat gets the rider there in time: why, and the boat
/// they may be on. The row under TO has the soonest arrival; at accessibility
/// text sizes the panel comes before the route, so it is here too.
/// Flow: docs/flows/arrive-by.md#say-when-it-cant-be-done
struct ArriveProblem: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let problem: Arrive.Problem

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(problem.title.text).font(.wbLink).foregroundStyle(WB.ink)
            ForEach([problem.aboard, typeSize.isAccessibilitySize ? problem.soonest : nil].compactMap { $0 }, id: \.self) {
                Text(DotSeparatedText.keepingTogether($0.text)).font(.wbNext).foregroundStyle(WB.ink2)
            }
            Rectangle().fill(WB.rule).frame(height: 1).padding(.top, 10)
        }
        .fixedSize(horizontal: false, vertical: true)
        .dynamicTypeSize(...AnswerText.supportingTextLimit)
    }
}
