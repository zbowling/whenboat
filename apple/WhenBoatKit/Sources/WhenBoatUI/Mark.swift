import SwiftUI

/// The WhenBoat logo mark (owner-supplied, web/brand/whenboat-wake.svg) as a
/// native vector: crisp at every size, tintable, and usable in widgets,
/// complications and the menu bar without image assets.
public struct WhenBoatMark: View {
    var boat: Color
    var dash: Color

    public init(boat: Color = WB.ink, dash: Color = WB.accent) {
        self.boat = boat
        self.dash = dash
    }

    public var body: some View {
        ZStack {
            MarkShape(part: .boat).fill(boat, style: FillStyle(eoFill: true))
            MarkShape(part: .funnel).fill(boat)
            MarkShape(part: .dash).fill(dash)
        }
        .aspectRatio(2, contentMode: .fit)
        .accessibilityHidden(true)
    }
}

/// One part of the mark, mapped from the 100-unit grid (cropped to y 30…80).
public struct MarkShape: Shape {
    public enum Part: Sendable { case boat, funnel, dash, all }
    var part: Part

    public init(part: Part = .all) { self.part = part }

    public func path(in rect: CGRect) -> Path {
        let source: [String]
        switch part {
        case .boat: source = [MarkPaths.boat]
        case .funnel: source = [MarkPaths.funnel]
        case .dash: source = [MarkPaths.dash]
        case .all: source = [MarkPaths.boat, MarkPaths.funnel, MarkPaths.dash]
        }
        var path = Path()
        for d in source { path.addPath(SVGPath.parse(d)) }
        let scale = min(rect.width / 100, rect.height / 50)
        let transform = CGAffineTransform(translationX: rect.midX - 50 * scale, y: rect.midY - 25 * scale)
            .scaledBy(x: scale, y: scale)
            .translatedBy(x: 0, y: -30)
        return path.applying(transform)
    }
}

/// A minimal SVG path-data parser (M L H V Q C Z, absolute and relative, with
/// implicit command repetition): enough for the brand mark.
enum SVGPath {
    static func parse(_ d: String) -> Path {
        var path = Path()
        let chars = Array(d)
        var i = 0
        var cmd: Character = "M"
        var cur = CGPoint.zero
        var start = CGPoint.zero

        func skip() { while i < chars.count, chars[i] == " " || chars[i] == "," || chars[i] == "\n" { i += 1 } }
        func number() -> CGFloat? {
            skip()
            var j = i
            if j < chars.count, chars[j] == "-" || chars[j] == "+" { j += 1 }
            var seenDot = false
            while j < chars.count, chars[j].isNumber || (chars[j] == "." && !seenDot) {
                if chars[j] == "." { seenDot = true }
                j += 1
            }
            guard j > i, let v = Double(String(chars[i..<j])) else { return nil }
            i = j
            return CGFloat(v)
        }
        func point(_ relative: Bool) -> CGPoint? {
            guard let x = number(), let y = number() else { return nil }
            return relative ? CGPoint(x: cur.x + x, y: cur.y + y) : CGPoint(x: x, y: y)
        }

        while true {
            skip()
            guard i < chars.count else { break }
            if chars[i].isLetter {
                cmd = chars[i]
                i += 1
            }
            let rel = cmd.isLowercase
            switch cmd.uppercased() {
            case "M":
                guard let p = point(rel) else { return path }
                path.move(to: p); cur = p; start = p
                cmd = rel ? "l" : "L"  // subsequent pairs are implicit linetos
            case "L":
                guard let p = point(rel) else { return path }
                path.addLine(to: p); cur = p
            case "H":
                guard let x = number() else { return path }
                cur = CGPoint(x: rel ? cur.x + x : x, y: cur.y); path.addLine(to: cur)
            case "V":
                guard let y = number() else { return path }
                cur = CGPoint(x: cur.x, y: rel ? cur.y + y : y); path.addLine(to: cur)
            case "Q":
                guard let c = point(rel), let p = point(rel) else { return path }
                path.addQuadCurve(to: p, control: c); cur = p
            case "C":
                guard let c1 = point(rel), let c2 = point(rel), let p = point(rel) else { return path }
                path.addCurve(to: p, control1: c1, control2: c2); cur = p
            case "Z":
                path.closeSubpath(); cur = start
            default:
                return path
            }
        }
        return path
    }
}
