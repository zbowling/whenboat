import SwiftUI

// The small moves (docs/design/motion-accessibility.md, "Small moves"): what
// appears pops in, what goes away pops out, and what is left glides to its new
// place. What goes is gone before anything takes its place, so no words cross.
// The state behind them changes at once; the moves only play the way
// there, so nothing waits for them. `wbMoves` is off under Reduce Motion, and
// wherever nobody turns it on: widgets, the watch, still screenshots.

public extension EnvironmentValues {
    /// Whether the small moves play. The app's root turns it on (`wbAllowsMoves`).
    @Entry var wbMoves = false
}

public enum WBMoves {
    /// Quick at first, then it settles: what glides to a new place.
    public static let settle = Animation.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.3)
    /// A little past its place, then back: what pops in, and what a tap moved.
    public static let spring = Animation.spring(duration: 0.38, bounce: 0.3)
    static let leaving = 0.1
    static let out = Animation.easeOut(duration: leaving)
    /// Glides once what goes away is gone.
    public static let settleAfter = settle.delay(leaving)
    /// Comes once what was there is gone and the rest has made room.
    static let arriving = settle.delay(2 * leaving)
    /// A row waits this much longer than the one above it.
    static let stagger = 0.035
    static let rowRise: CGFloat = 10
    /// How far the answer's new words rise into place.
    static let answerRise: CGFloat = 12
    /// How far a button gives under a finger: the wide ones, and the round ones.
    static let press: CGFloat = 0.96
    static let pressRound: CGFloat = 0.88

    static var pop: AnyTransition {
        .asymmetric(
            insertion: .scale(scale: 0.92).combined(with: .opacity).animation(spring.delay(2 * leaving)),
            removal: .scale(scale: 0.96).combined(with: .opacity).animation(out))
    }

    static func rise(order: Int) -> AnyTransition {
        .asymmetric(
            insertion: .offset(y: rowRise).combined(with: .opacity).animation(settle.delay(leaving + stagger * Double(order))),
            removal: .opacity.animation(out))
    }

    static var words: AnyTransition {
        .asymmetric(
            insertion: .offset(y: answerRise).combined(with: .opacity).animation(arriving),
            removal: .opacity.animation(out))
    }

    static var swap: AnyTransition {
        .asymmetric(insertion: .opacity.animation(arriving), removal: .opacity.animation(out))
    }

    static var unfold: AnyTransition {
        .asymmetric(
            insertion: .offset(y: -8).combined(with: .opacity).animation(settleAfter),
            removal: .opacity.animation(out))
    }
}

private struct AllowsMoves: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let still: Bool

    func body(content: Content) -> some View { content.environment(\.wbMoves, !reduceMotion && !still) }
}

private struct Entrance: ViewModifier {
    @Environment(\.wbMoves) private var moves
    let transition: AnyTransition

    func body(content: Content) -> some View { content.transition(moves ? transition : .identity) }
}

private struct Glides<Value: Equatable>: ViewModifier {
    @Environment(\.wbMoves) private var moves
    let animation: Animation
    let value: Value

    func body(content: Content) -> some View { content.animation(moves ? animation : nil, value: value) }
}

private struct Press: ViewModifier {
    @Environment(\.wbMoves) private var moves
    let pressed: Bool
    let to: CGFloat

    func body(content: Content) -> some View {
        content
            .scaleEffect(moves && pressed ? to : 1)
            .animation(moves ? WBMoves.spring : nil, value: pressed)
    }
}

/// Rings once each time `set` turns true, or once it's no longer `covered`
/// (the sheet that set it); at rest the bell is untouched.
private struct Rings: ViewModifier {
    @Environment(\.wbMoves) private var moves
    @State private var times = 0
    @State private var waiting = false
    let set: Bool
    let covered: Bool

    func body(content: Content) -> some View {
        content
            .keyframeAnimator(initialValue: 0.0, trigger: times) { bell, angle in
                bell.rotationEffect(.degrees(angle), anchor: UnitPoint(x: 0.5, y: 0.15))
            } keyframes: { _ in
                // The sheet is off the bell first.
                LinearKeyframe(0, duration: 0.3)
                CubicKeyframe(16, duration: 0.1)
                CubicKeyframe(-13, duration: 0.14)
                CubicKeyframe(8, duration: 0.14)
                CubicKeyframe(-4, duration: 0.14)
                CubicKeyframe(0, duration: 0.18)
            }
            .onChange(of: set) {
                waiting = set && moves
                ring()
            }
            .onChange(of: covered) { ring() }
    }

    private func ring() {
        guard waiting, !covered else { return }
        waiting = false
        times += 1
    }
}

/// On a flip a stop comes from the other's place, `away` points off, or the
/// arrows turn over from `turned` degrees. Another route doesn't move.
private struct Swaps: ViewModifier {
    @Environment(\.wbMoves) private var moves
    @State private var flips = 0
    let ends: [String]
    var away: CGFloat = 0
    var turned: Double = 0

    func body(content: Content) -> some View {
        content
            .keyframeAnimator(initialValue: 0.0, trigger: flips) { view, left in
                view
                    .offset(y: away * left)
                    .rotationEffect(.degrees(turned * left))
                    .opacity(away == 0 ? 1 : 1 - 0.7 * min(max(left, 0), 1))
            } keyframes: { _ in
                MoveKeyframe(1)
                SpringKeyframe(0, duration: 0.38, spring: Spring(duration: 0.38, bounce: 0.3))
            }
            .onChange(of: ends) { old, new in if moves, new == old.reversed() { flips += 1 } }
    }
}

private struct Arrives<Value: Equatable & SendableMetatype>: ViewModifier {
    @Environment(\.wbMoves) private var moves
    @State private var times = 0
    let value: Value

    func body(content: Content) -> some View {
        content
            .keyframeAnimator(initialValue: 1.0, trigger: times) { view, shown in
                view.opacity(shown)
            } keyframes: { _ in
                MoveKeyframe(0)
                LinearKeyframe(1, duration: 0.18)
            }
            .onChange(of: value) { if moves { times += 1 } }
    }
}

/// Rolls one minute down. Any other number is there at once, and so is one
/// with fewer digits: its unit moves over, and would cross the old number.
private struct Rolls: ViewModifier {
    @Environment(\.wbMoves) private var moves
    @State private var last: String?
    let number: String

    private var minuteLess: Bool {
        guard let last, last.count == number.count, let old = Int(last), let new = Int(number) else { return false }
        return new == old - 1
    }

    func body(content: Content) -> some View {
        if moves {
            content
                .contentTransition(minuteLess ? .numericText(countsDown: true) : .identity)
                .animation(minuteLess ? WBMoves.settle : nil, value: number)
                .onChange(of: number, initial: true) { last = number }
        } else {
            content
        }
    }
}

public extension View {
    /// Turns the small moves on for a screen, unless the rider asked for less motion or the screen is held `still`.
    func wbAllowsMoves(still: Bool = false) -> some View { modifier(AllowsMoves(still: still)) }

    /// Pops in when it appears and out when it goes, where the change is animated (`wbGlides`).
    func wbPops() -> some View { modifier(Entrance(transition: WBMoves.pop)) }

    /// A list's row: rises into place, `order` rows after the first.
    func wbRises(order: Int) -> some View { modifier(Entrance(transition: WBMoves.rise(order: order))) }

    /// Takes the place of what was there: that fades out, then this fades in.
    func wbSwaps() -> some View { modifier(Entrance(transition: WBMoves.swap)) }

    /// Details that open under their own line.
    func wbUnfolds() -> some View { modifier(Entrance(transition: WBMoves.unfold)) }

    /// When `value` changes, everything in here moves over to its new place.
    func wbGlides(_ value: some Equatable, _ animation: Animation = WBMoves.settle) -> some View {
        modifier(Glides(animation: animation, value: value))
    }

    /// Fades in whenever `value` changes: the tab that opens.
    func wbArrives(_ value: some Equatable & SendableMetatype) -> some View { modifier(Arrives(value: value)) }

    /// A bell that rings once when its reminder is `set`, after the sheet `covered` it.
    func wbRings(_ set: Bool, covered: Bool) -> some View { modifier(Rings(set: set, covered: covered)) }

    /// Gives under a finger and springs back.
    func wbPress(_ pressed: Bool) -> some View { modifier(Press(pressed: pressed, to: WBMoves.press)) }
}

extension View {
    /// The countdown's number rolls down to the new minute.
    func wbRolls(_ number: String) -> some View { modifier(Rolls(number: number)) }

    /// On a flip this stop's name comes from the other's place, `from` points away.
    func wbTradesPlaces(_ ends: [String], from: CGFloat) -> some View { modifier(Swaps(ends: ends, away: from)) }

    /// On a flip the arrows turn over.
    func wbTurnsOver(_ ends: [String]) -> some View { modifier(Swaps(ends: ends, turned: -180)) }
}

/// The flip button's: no wash, a little give.
struct WBRoundButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.modifier(Press(pressed: configuration.isPressed, to: WBMoves.pressRound))
    }
}

/// The quiet `panel` capsule with its ring behind the chosen one of `count`
/// equal segments: on another choice it slides there.
public struct WBSlidingCapsule: View {
    let chosen: Int?
    let count: Int
    let ring: Color
    let inset: CGSize
    /// The corners' radius; nil for a capsule. Words on two lines need the room a capsule's ends take.
    let corner: CGFloat?

    public init(chosen: Int?, count: Int, ring: Color, inset: CGSize = .zero, corner: CGFloat? = nil) {
        self.chosen = chosen
        self.count = count
        self.ring = ring
        self.inset = inset
        self.corner = corner
    }

    public var body: some View {
        GeometryReader { g in
            if let chosen {
                let segment = g.size.width / CGFloat(max(count, 1))
                shape
                    .padding(.horizontal, inset.width)
                    .padding(.vertical, inset.height)
                    .frame(width: segment)
                    .padding(.leading, segment * CGFloat(chosen))
            }
        }
        .wbGlides(chosen, WBMoves.spring)
        .accessibilityHidden(true)
    }

    @ViewBuilder private var shape: some View {
        if let corner {
            ringed(RoundedRectangle(cornerRadius: corner, style: .continuous))
        } else {
            ringed(Capsule())
        }
    }

    private func ringed(_ shape: some InsettableShape) -> some View {
        shape.fill(WB.panel).overlay { shape.strokeBorder(ring, lineWidth: 1.5) }
    }
}
