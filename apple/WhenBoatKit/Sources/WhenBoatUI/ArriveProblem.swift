import SwiftUI
import WhenBoatKit

/// Over the answer when no boat gets the rider there in time: why, the boat
/// they may be on, and the soonest one, which the answer is about.
/// Flow: docs/flows/arrive-by.md#say-when-it-cant-be-done
struct ArriveProblem: View {
    let problem: Arrive.Problem

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(problem.title.text).font(.wbLink).foregroundStyle(WB.ink)
            ForEach([problem.aboard, problem.soonest].compactMap { $0?.text }, id: \.self) { line in
                Text(DotSeparatedText.keepingTogether(line)).font(.wbNext).foregroundStyle(WB.ink2)
            }
            Rectangle().fill(WB.rule).frame(height: 1).padding(.top, 10)
        }
        .fixedSize(horizontal: false, vertical: true)
        .dynamicTypeSize(...AnswerText.supportingTextLimit)
    }
}
