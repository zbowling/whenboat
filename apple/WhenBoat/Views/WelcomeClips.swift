import SwiftUI
import WhenBoatKit
import WhenBoatUI

// `You're all set`: what else the app can do, one drawn clip each
// (docs/flows/welcome.md). The same clips open from Settings. They are drawn
// with the app's own colors and words, so they follow the language and dark
// mode, and stay still under Reduce Motion.

/// The first launch's last screen.
struct ClipsScreen: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        WelcomePage(title: L10n.tr(model.lang, "welcome.done.title")) {
            WelcomeTop(step: .clips)
        } content: {
            WelcomeText("done.body").padding(.top, 8)
            Clips().padding(.top, 20)
        } buttons: {
            Text(L10n.tr(model.lang, "welcome.done.again", ["title": L10n.tr(model.lang, "welcome.clips.title")]))
                .font(.wbNote).foregroundStyle(WB.ink2).fixedSize(horizontal: false, vertical: true)
                .padding(.bottom, 4)
            Button(L10n.tr(model.lang, "welcome.done.show")) { model.welcomeNext() }
                .buttonStyle(WBPrimaryButtonStyle())
                .accessibilityIdentifier("welcome-done")
        }
    }
}

/// Settings' `What it can do`.
struct ClipsPage: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        ScrollView {
            Clips()
                .padding(WB.Metric.gutter)
                .frame(maxWidth: 520)
                .frame(maxWidth: .infinity)
        }
        .background(WB.bg.ignoresSafeArea())
        .navigationTitle(L10n.tr(model.lang, "welcome.clips.title"))
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
    }
}

private enum Clip: String, CaseIterable {
    case onMyWay, boats, horn

    /// On my way needs the Lock Screen's countdown, which the Mac doesn't have.
    static var offered: [Self] {
        #if os(iOS)
        allCases
        #else
        [.boats, .horn]
        #endif
    }
}

private struct Clips: View {
    /// How much of the next clip shows at the edge, so the swipe explains itself.
    private static let peek: CGFloat = 24
    private static let height: CGFloat = 220

    @Environment(AppModel.self) private var model
    @State private var at: Clip? = Clip.offered.first

    var body: some View {
        VStack(spacing: 16) {
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: 12) {
                    ForEach(Clip.offered, id: \.self) { clip in
                        page(clip).containerRelativeFrame(.horizontal) { width, _ in max(0, width - Self.peek) }
                    }
                }
                .scrollTargetLayout()
            }
            // The next clip runs to the page's edge, past the column's.
            .contentMargins(.horizontal, WB.Metric.gutter, for: .scrollContent)
            .padding(.horizontal, -WB.Metric.gutter)
            .scrollIndicators(.hidden)
            .scrollTargetBehavior(.viewAligned(limitBehavior: .always))
            .scrollPosition(id: $at)
            HStack(spacing: 8) {
                ForEach(Clip.offered, id: \.self) { clip in
                    Circle().fill(clip == at ? WB.accent : WB.rule).frame(width: 8, height: 8)
                }
            }
            .accessibilityHidden(true)
        }
    }

    private func page(_ clip: Clip) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            // A drawing of what the words under it say.
            Sailing { t in
                switch clip {
                case .onMyWay: OnMyWayClip(at: t)
                case .boats: BoatsClip(at: t)
                case .horn: HornClip(at: t)
                }
            }
            .frame(maxWidth: .infinity)
            .frame(height: Self.height)
            .background(WB.panel)
            .clipShape(RoundedRectangle(cornerRadius: WB.Metric.panelRadius, style: .continuous))
            .dynamicTypeSize(...DynamicTypeSize.xLarge)
            .accessibilityHidden(true)
            WelcomeText("clips.\(clip.rawValue)", .wbStop).accessibilityAddTraits(.isHeader).padding(.top, 10)
            WelcomeText("clips.\(clip.rawValue)Body")
        }
        // The words alone: a drawing's own are made up.
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(["", "Body"].map { L10n.tr(model.lang, "welcome.clips.\(clip.rawValue)\($0)") }.joined(separator: ". "))
    }
}

/// Runs a drawing from 0 to 1 and back, over and over; halfway and still under Reduce Motion.
private struct Sailing<Drawing: View>: View {
    private static var seconds: Double { 7 }

    @Environment(\.wbMoves) private var moves
    @ViewBuilder let drawing: (Double) -> Drawing

    var body: some View {
        if moves {
            TimelineView(.animation(minimumInterval: 1 / 30)) { frame in
                let t = (frame.date.timeIntervalSinceReferenceDate / Self.seconds).truncatingRemainder(dividingBy: 2)
                drawing(t < 1 ? t : 2 - t)
            }
        } else {
            drawing(0.5)
        }
    }
}

/// The app's boat in the drawings.
private struct DrawnBoat: View {
    let width: CGFloat

    var body: some View { WhenBoatMark(boat: WB.boat, edge: WB.boatEdge).frame(width: width, height: width / 2) }
}

/// The Lock Screen's countdown.
private struct OnMyWayClip: View {
    @Environment(AppModel.self) private var model
    let at: Double

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: WB.Metric.alertBlockRadius, style: .continuous)
        VStack(alignment: .leading, spacing: 2) {
            Text(L10n.tr(model.lang, "live.youHave")).font(.wbLead).foregroundStyle(WB.lead)
            Text("\(14) min").font(.wbTitle).foregroundStyle(WB.number)
            Text(L10n.tr(model.lang, "live.onTrack")).font(.wbNote).foregroundStyle(WB.ink)
            GeometryReader { g in
                let boat: CGFloat = 44
                Capsule().fill(WB.sea.opacity(0.35)).frame(height: 4).offset(y: g.size.height - 5)
                DrawnBoat(width: boat).offset(x: (g.size.width - boat) * at)
            }
            .frame(height: 28)
            .padding(.top, 10)
        }
        .lineLimit(1)
        .padding(18)
        .background(shape.fill(WB.bg))
        .overlay(shape.strokeBorder(WB.rule))
        .padding(.horizontal, 20)
    }
}

/// A boat between two shores.
private struct BoatsClip: View {
    let at: Double

    var body: some View {
        GeometryReader { g in
            let w = g.size.width
            let h = g.size.height
            let from = CGPoint(x: w * 0.24, y: h * 0.3)
            let bend = CGPoint(x: w * 0.52, y: h * 0.36)
            let to = CGPoint(x: w * 0.76, y: h * 0.72)
            Canvas { c, _ in
                c.fill(Path(CGRect(x: 0, y: 0, width: w, height: h)), with: .color(WB.sea.opacity(0.18)))
                let west = Path { p in
                    p.move(to: .zero)
                    p.addLine(to: CGPoint(x: w * 0.34, y: 0))
                    p.addQuadCurve(to: CGPoint(x: w * 0.18, y: h * 0.36), control: CGPoint(x: w * 0.27, y: h * 0.24))
                    p.addQuadCurve(to: CGPoint(x: 0, y: h * 0.6), control: CGPoint(x: w * 0.1, y: h * 0.5))
                    p.closeSubpath()
                }
                let east = Path { p in
                    p.move(to: CGPoint(x: w, y: h * 0.3))
                    p.addQuadCurve(to: CGPoint(x: w * 0.8, y: h * 0.7), control: CGPoint(x: w * 0.84, y: h * 0.5))
                    p.addQuadCurve(to: CGPoint(x: w * 0.6, y: h), control: CGPoint(x: w * 0.76, y: h * 0.88))
                    p.addLine(to: CGPoint(x: w, y: h))
                    p.closeSubpath()
                }
                c.fill(west, with: .color(WB.bg))
                c.fill(east, with: .color(WB.bg))
                let way = Path { p in
                    p.move(to: from)
                    p.addQuadCurve(to: to, control: bend)
                }
                c.stroke(way, with: .color(WB.accent), style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: [3, 7]))
                for dock in [from, to] {
                    c.fill(Path(ellipseIn: CGRect(x: dock.x - 7, y: dock.y - 7, width: 14, height: 14)), with: .color(WB.bg))
                    c.fill(Path(ellipseIn: CGRect(x: dock.x - 5, y: dock.y - 5, width: 10, height: 10)), with: .color(WB.accent))
                }
            }
            let t = 0.15 + at * 0.7
            DrawnBoat(width: 52)
                .position(
                    x: (1 - t) * (1 - t) * from.x + 2 * t * (1 - t) * bend.x + t * t * to.x,
                    y: (1 - t) * (1 - t) * from.y + 2 * t * (1 - t) * bend.y + t * t * to.y)
        }
    }
}

/// The reminder, and the horn sounding.
private struct HornClip: View {
    private static let rings = 3

    @Environment(AppModel.self) private var model
    let at: Double

    var body: some View {
        VStack(spacing: 14) {
            NotificationCard(
                title: L10n.tr(model.lang, "reminder.title"),
                text: L10n.tr(model.lang, "live.leaveIn") + " " + String(localized: "\(5) min"))
            ZStack {
                Canvas { c, size in
                    let middle = CGPoint(x: size.width / 2, y: size.height / 2)
                    for i in 1...Self.rings {
                        // Each ring brightens as the sound reaches it.
                        let near = 1 - min(1, abs(at * Double(Self.rings) - Double(i)))
                        for start in [-35.0, 145.0] {
                            let arc = Path { p in
                                p.addArc(
                                    center: middle, radius: CGFloat(24 + i * 16), startAngle: .degrees(start),
                                    endAngle: .degrees(start + 70), clockwise: false)
                            }
                            c.stroke(
                                arc, with: .color(WB.accent.opacity(0.2 + 0.8 * near)), style: StrokeStyle(lineWidth: 3, lineCap: .round))
                        }
                    }
                }
                Image(systemName: "bell.fill").font(.system(size: 34)).foregroundStyle(WB.accent)
            }
            .frame(height: 96)
        }
        .padding(20)
    }
}
