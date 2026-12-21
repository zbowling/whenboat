#if os(watchOS)
import SwiftUI
import WhenBoatKit
import WhenBoatUI
import WidgetKit

/// The watch's countdown on the face (docs/surfaces.md "Watch countdown"):
/// a system timer to leave-by under the engine's `Leave here in`, then `Leave
/// now` until the boat leaves. Every word is the engine's
/// (`WatchCountdown.words`); the digits are the system timer's, so the face
/// counts without a timeline entry per second.
struct WatchCountdownFace: View {
    @Environment(\.widgetFamily) private var family
    let countdown: WatchCountdown
    let at: Date
    let style: ClockStyle

    private var words: WatchCountdown.Words { countdown.words(style: style, lang: EngineLanguage.current) }

    var body: some View {
        switch countdown.phase(at: at) {
        case .counting(let target):
            counting(to: target)
        default:
            leaveNow
        }
    }

    /// The timer to `target`, as `12:34` (`1:02:03` past an hour).
    private func timer(_ target: Date) -> Text {
        Text(timerInterval: min(at, target)...target, countsDown: true)
    }

    @ViewBuilder private func counting(to target: Date) -> some View {
        let w = words
        switch family {
        case .accessoryCircular:
            // A ring that drains from the start to leave-by, the boat and the timer inside.
            ProgressView(timerInterval: min(countdown.startedAt, target)...target, countsDown: true) {
                EmptyView()
            } currentValueLabel: {
                VStack(spacing: 0) {
                    AccessoryBoat(width: 14)
                    timer(target)
                        .font(.helvetica(fixed: 12, .bold).monospacedDigit())
                        .multilineTextAlignment(.center)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                        .padding(.horizontal, 4)
                }
            }
            .progressViewStyle(.circular)
            .widgetAccentable()
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(verbatim: w.lead + " ") + timer(target))
        case .accessoryCorner:
            timer(target)
                .font(.helvetica(fixed: 15, .bold).monospacedDigit())
                .multilineTextAlignment(.center)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .widgetLabel { Text("\(Image(systemName: "ferry.fill")) \(w.lead)") }
        case .accessoryInline:
            Label {
                Text(verbatim: w.lead + " ") + timer(target) + Text(verbatim: " · " + w.ferry)
            } icon: {
                Image(systemName: "ferry.fill")
            }
        default:
            // accessoryRectangular: the boat and `Leave here in 12:34`, then `5:20 ferry · Alameda Seaplane`.
            VStack(alignment: .leading, spacing: 0) {
                WatchLeadTimer(lead: w.lead, timer: timer(target), hours: target.timeIntervalSince(at) >= 3600)
                    .widgetAccentable()
                ferryLine(w)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }

    @ViewBuilder private var leaveNow: some View {
        let w = words
        switch family {
        case .accessoryCircular:
            VStack(spacing: 1) {
                AccessoryBoat(width: 16)
                Text(w.leaveNow)
                    .font(.helvetica(fixed: 11, .bold))
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
                    .minimumScaleFactor(0.6)
            }
            .widgetAccentable()
        case .accessoryCorner:
            Image(systemName: "ferry.fill")
                .font(.system(size: 20, weight: .semibold))
                .widgetLabel { Text(w.leaveNow) }
                .accessibilityLabel(w.leaveNow)
        case .accessoryInline:
            Label {
                Text(verbatim: "\(w.leaveNow) · \(w.ferry)")
            } icon: {
                Image(systemName: "ferry.fill")
            }
        default:
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .center, spacing: 5) {
                    AccessoryBoat(width: 22)
                    Text(w.leaveNow).font(.helvetica(17, .bold, relativeTo: .headline)).lineLimit(1).minimumScaleFactor(0.8)
                }
                .widgetAccentable()
                ferryLine(w)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }

    private func ferryLine(_ w: WatchCountdown.Words) -> some View {
        ViewThatFits(in: .horizontal) {
            Text(verbatim: "\(w.ferry) · \(w.destination)").lineLimit(1)
            Text(w.ferry).lineLimit(1)
        }
        .font(.helvetica(14, relativeTo: .footnote).monospacedDigit())
    }
}

/// The boat and `Leave here in 12:34` on one line, shrunk to 70% at most. A longer lead
/// (`Umalis dito sa loob ng`) has its own line, over the timer.
struct WatchLeadTimer: View {
    let lead: String
    let timer: Text
    let hours: Bool

    var body: some View {
        ViewThatFits(in: .horizontal) {
            // What the line needs at its smallest: a timer has no width of its own to measure.
            HStack(alignment: .center, spacing: 5) {
                AccessoryBoat(width: 22)
                Text(verbatim: "\(lead) \(hours ? "0:00:00" : "00:00")")
                    .font(.helvetica(12, .bold, relativeTo: .headline).monospacedDigit())
                    .lineLimit(1)
            }
            .hidden()
            .frame(maxWidth: .infinity, minHeight: 20, alignment: .leading)
            .overlay(alignment: .leading) {
                HStack(alignment: .center, spacing: 5) {
                    AccessoryBoat(width: 22)
                    (Text(verbatim: lead + " ") + timer).font(Self.font).lineLimit(1).minimumScaleFactor(0.7)
                }
            }
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .center, spacing: 5) {
                    AccessoryBoat(width: 22)
                    Text(lead).font(Self.font).lineLimit(1).minimumScaleFactor(0.6)
                }
                timer.font(Self.font).lineLimit(1)
            }
        }
    }

    private static var font: Font { .helvetica(17, .bold, relativeTo: .headline).monospacedDigit() }
}
#endif
